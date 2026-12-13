import "server-only";
import { AI_MODEL, MODEL_PRICE, TIERS, type Tier } from "../config";
import { feedbackFor, type Analysis } from "../physics/analyze";
import { buildPlan, isPlan, type Plan } from "../plan/build";
import { DesignSchema, type Design } from "../plan/schema";
import { grant, publicId } from "../server/accounts";
import { claimPlan, planImage, runningIds, savePlan, type JobState, type PlanRow, type Progress, type RoundReport, type Usage } from "../server/plans";
import { aiClient, outputText, type AiClient, type AiResponse } from "./client";
import {
  DESIGN_TOOL_NAME,
  SYSTEM_PROMPT,
  TRIAGE_PROMPT,
  TRIAGE_SCHEMA,
  TRIAGE_WORDS_PROMPT,
  changeText,
  designTool,
  finalRoundNote,
  polishNote,
  requestText,
  wordsText,
} from "./prompt";

/**
 * The generation job.
 *
 *   photo or words → screen it → model designs → engine tests → model revises → … → booklet
 *   change to a plan →             model reworks the accepted design → engine tests → …
 *
 * The model runs in the background on the provider's side and can take many
 * minutes at the higher reasoning settings, so nothing here waits on it. The
 * job is a small state machine stored in the plan row. `tick` advances it by
 * one step and returns; it is called whenever someone polls the plan and by a
 * sweeper on long-lived servers, so a job survives restarts and closed tabs.
 *
 * Credits are taken when the job is created. Every path that ends without a
 * delivered plan refunds them in full.
 */

const POLL_MS = 2500;
const MAX_WAIT_MS = 75 * 60 * 1000;
const MAX_ERRORS = 2;

type Ctx = { row: PlanRow; tier: Tier; rounds: number; ai: AiClient; state: JobState; progress: Progress; usage: Usage };

export async function tick(planId: string): Promise<void> {
  const row = await claimPlan(planId);
  if (!row) return;
  const tier = TIERS[row.tier] ?? TIERS.standard;
  const ctx: Ctx = {
    row,
    tier,
    // Attempts allowed were fixed when the plan was created (a change gets its own allowance).
    rounds: row.progress.rounds || tier.rounds,
    ai: aiClient(),
    state: structuredClone(row.state),
    progress: structuredClone(row.progress),
    usage: { ...row.usage },
  };
  try {
    await advance(ctx);
  } catch (err) {
    console.error(`[hewn] plan ${row.id}: step failed`, err);
    const state = { ...row.state, errors: (row.state.errors ?? 0) + 1 };
    if (state.errors > MAX_ERRORS) {
      await fail({ ...ctx, state, progress: structuredClone(row.progress), usage: { ...row.usage } }, "The design service had a problem we could not recover from.");
    } else {
      await savePlan(row.id, { state });
    }
  }
}

/** Advance every unfinished plan once. Used by the in-process sweeper. */
export async function sweep(): Promise<void> {
  for (const id of await runningIds()) await tick(id);
}

async function advance(ctx: Ctx): Promise<void> {
  const { row, state, progress, usage, ai } = ctx;

  if (state.phase === "triage") {
    const words = row.source === "words";
    const image = words ? null : await imageUrl(row.id);
    if (!words && !image) return fail(ctx, "The photo could not be read. Please upload it again.");
    progress.stage = "reading";
    const res = await ai.create({
      model: AI_MODEL,
      instructions: words ? TRIAGE_WORDS_PROMPT : TRIAGE_PROMPT,
      reasoning: { effort: "low" },
      input: [{ role: "user", content: [words ? { type: "input_text", text: row.brief } : { type: "input_image", image_url: image, detail: "low" }] }],
      text: { format: { type: "json_schema", name: "photo_screen", schema: TRIAGE_SCHEMA, strict: true } },
      max_output_tokens: 4000,
      store: false,
      safety_identifier: publicId(row.account_id),
    });
    addUsage(usage, res);
    let verdict = { buildable: true, subject: "", reason: "" };
    try {
      verdict = { ...verdict, ...JSON.parse(outputText(res)) };
    } catch {
      // A hiccup in the screening call should not block the design run; the designer can still decline.
    }
    if (!verdict.buildable) {
      return fail(ctx, verdict.reason || (words ? "That doesn't read as furniture we can turn into a woodworking plan." : "This photo doesn't look like furniture we can turn into a woodworking plan."));
    }
    progress.subject = ai.demo ? null : verdict.subject || null;
    const read = words ? "Description read" : "Photo read";
    log(progress, "good", progress.subject ? `${read}: ${progress.subject}` : read);
    state.phase = "design";
    await startRound(ctx, 1, await firstInput(ctx), null);
    return save(ctx);
  }

  if (!state.responseId) {
    // A previous attempt to start this round did not get as far as a response.
    await restartRound(ctx);
    return save(ctx);
  }

  const now = Date.now();
  if (now - state.checkedAt < (ai.demo ? 600 : POLL_MS)) return savePlan(row.id, {});
  state.checkedAt = now;

  const res = await ai.retrieve(state.responseId);
  if (res.status === "queued" || res.status === "in_progress") {
    if (now - state.startedAt > MAX_WAIT_MS) return fail(ctx, "The design took too long to come back.");
    return save(ctx);
  }
  addUsage(usage, res);

  if (res.status !== "completed") {
    const why = res.status === "incomplete" ? `ran out of room (${res.incomplete_details?.reason ?? "incomplete"})` : (res.error?.message ?? res.status);
    console.error(`[hewn] plan ${row.id}: round ${state.round} ${why}`);
    state.errors += 1;
    if (state.errors > MAX_ERRORS) return fail(ctx, "The designer could not finish this piece.");
    log(progress, "info", "The designer was interrupted. Picking the design back up");
    await restartRound(ctx);
    return save(ctx);
  }

  const call = res.output.find((o) => o.type === "function_call" && o.name === DESIGN_TOOL_NAME);
  const parsed = call ? parseDesign(call.arguments ?? "") : null;
  if (!call || !parsed) {
    state.errors += 1;
    if (state.errors > MAX_ERRORS) return fail(ctx, "The designer did not return a usable design.");
    await restartRound(ctx);
    return save(ctx);
  }
  if ("problem" in parsed) return verdict(ctx, res.id, call.call_id ?? "", call.arguments ?? "", null, parsed.problem);

  const design = parsed.design;
  // A "change" that hands the same build back has not done what was paid for. (The demo designer cannot edit, so it is let through.)
  if (row.source === "change" && design.feasible && !ai.demo && state.base && sameBuild(design, state.base)) {
    return verdict(ctx, res.id, call.call_id ?? "", call.arguments ?? "", null, null, true);
  }
  if (!design.feasible) {
    return fail(ctx, design.infeasibleReason || (row.source === "change" ? "That change can't be built into this piece." : "This piece can't be rebuilt from store-bought lumber."));
  }
  const built = buildPlan(design);
  return verdict(ctx, res.id, call.call_id ?? "", call.arguments ?? "", built, null);
}

/** Decide what happens after the engine has looked at a submitted design. */
async function verdict(
  ctx: Ctx,
  responseId: string,
  callId: string,
  rawDesign: string,
  built: Plan | { rejected: Analysis } | null,
  schemaProblem: string | null,
  unchanged = false,
): Promise<void> {
  const { row, state, progress, tier, rounds } = ctx;
  const round = state.round;

  if (built && isPlan(built)) {
    const a = built.analysis;
    report(progress, round, a);
    if (state.polishing) {
      const better = !state.best || a.score > state.best.score;
      log(progress, "good", better ? `Refined design scores ${a.score}/100` : "Refinement did not improve on the accepted design; keeping it");
      return finish(ctx, better ? built : rebuild(state.best!.design, built));
    }
    log(progress, "good", `Passed every structural check on attempt ${round} (score ${a.score}/100)`);
    // A change keeps the notes the original design was delivered with; only a fresh design gets a refining pass.
    const polish = row.source !== "change" && tier.id !== "standard" && a.counts.warn > 0 && round < rounds;
    if (!polish) return finish(ctx, built);
    state.best = { design: built.design, score: a.score };
    state.polishing = true;
    const feedback = `${feedbackFor(a)}\n\n${polishNote()}`;
    state.last = { design: rawDesign, feedback };
    log(progress, "info", `Refining ${a.counts.warn === 1 ? "one note" : `${a.counts.warn} notes`} from the engineer's report`);
    await nextRound(ctx, round + 1, callId, feedback, responseId, "polishing");
    return save(ctx);
  }

  // Rejected, either by the schema or by the engine.
  let feedback: string;
  if (built && !isPlan(built)) {
    report(progress, round, built.rejected);
    feedback = feedbackFor(built.rejected);
    const fails = built.rejected.checks.filter((c) => c.level === "fail");
    log(progress, "bad", `Attempt ${round}: ${fails.length === 1 ? fails[0].title : `${fails.length} problems found, starting with: ${fails[0]?.title ?? "geometry"}`}`);
  } else if (unchanged) {
    feedback =
      "REJECTED: this is the accepted design again, with the same parts, joints and finish, so the change I asked for has not been made. Apply the change and resubmit the complete design. If the change cannot be built, set feasible to false and say why in infeasibleReason.";
    progress.reports = [
      ...progress.reports.filter((x) => x.round !== round),
      { round, accepted: false, score: 0, fails: [{ title: "The design came back unchanged", detail: "The change that was asked for had not been made, so it was sent back to the designer." }], warns: [], passes: 0 },
    ];
    progress.stage = "testing";
    log(progress, "bad", `Attempt ${round}: the design came back unchanged`);
  } else {
    feedback = `REJECTED: the design could not be read. ${schemaProblem} Resubmit the complete corrected design.`;
    log(progress, "bad", `Attempt ${round}: the design was incomplete`);
  }

  if (state.polishing && state.best) {
    log(progress, "info", "Keeping the accepted design");
    return finish(ctx, rebuild(state.best.design, null));
  }
  if (round >= rounds) {
    return fail(
      ctx,
      unchanged
        ? "The designer could not work that change into the design. The plan you started from is untouched."
        : row.source === "change"
          ? `We couldn't get the changed design through the structural checks in ${rounds} attempts. The plan you started from is untouched.`
        : `We couldn't get a design for this piece through the structural checks in ${rounds} attempts.`,
    );
  }
  if (round + 1 === rounds) feedback += `\n\n${finalRoundNote()}`;
  state.last = { design: rawDesign, feedback };
  log(progress, "info", "Sending the engineer's report back to the designer");
  await nextRound(ctx, round + 1, callId, feedback, responseId, "revising");
  return save(ctx);
}

/* ─────────────────────────────── helpers ─────────────────────────────── */

/** JSON with object keys in a fixed order, so two designs can be compared whatever order their fields arrived in. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** True when a submitted design is physically the design it was meant to change: same parts, joints, finish and hardware. */
function sameBuild(design: Design, baseJson: string): boolean {
  let base: Partial<Design>;
  try {
    base = JSON.parse(baseJson) as Partial<Design>;
  } catch {
    return false;
  }
  const physical = (d: Partial<Design>) => stable([d.parts, d.joints, d.finish, d.extras, d.overall]);
  return physical(design) === physical(base);
}

function parseDesign(args: string): { design: Design } | { problem: string } | null {
  let json: unknown;
  try {
    json = JSON.parse(args);
  } catch {
    return null;
  }
  const result = DesignSchema.safeParse(json);
  if (result.success) return { design: result.data };
  const issues = result.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "design"}: ${i.message}`);
  return { problem: issues.join("; ") + "." };
}

async function imageUrl(planId: string): Promise<string | null> {
  const img = await planImage(planId);
  return img?.image ? `data:${img.image_mime ?? "image/jpeg"};base64,${img.image}` : null;
}

/**
 * The opening message of a design conversation: the photo and notes, the
 * description, or the accepted design with the change asked of it.
 */
async function firstInput(ctx: Ctx): Promise<unknown[]> {
  const { row, state } = ctx;
  if (row.source === "words") {
    return [{ role: "user", content: [{ type: "input_text", text: wordsText(row.brief) }] }];
  }
  const image = await imageUrl(row.id);
  if (row.source === "change") {
    if (!state.base) throw new Error("change has no design to start from");
    const text = changeText({ design: state.base, change: row.change, brief: row.brief, notes: row.notes, hasPhoto: !!image });
    const content: unknown[] = [{ type: "input_text", text }];
    if (image) content.push({ type: "input_image", image_url: image, detail: "high" });
    return [{ role: "user", content }];
  }
  if (!image) throw new Error("plan image missing");
  return [
    {
      role: "user",
      content: [
        { type: "input_text", text: requestText(row.notes) },
        { type: "input_image", image_url: image, detail: "high" },
      ],
    },
  ];
}

async function startRound(ctx: Ctx, round: number, input: unknown[], previous: string | null, stage: Progress["stage"] = "designing") {
  const { row, state, progress, tier, ai } = ctx;
  const body: Record<string, unknown> = {
    model: AI_MODEL,
    instructions: SYSTEM_PROMPT,
    reasoning: { effort: tier.effort },
    tools: [designTool()],
    tool_choice: "required",
    parallel_tool_calls: false,
    max_output_tokens: tier.maxOutputTokens,
    background: true,
    store: true,
    safety_identifier: publicId(row.account_id),
    input,
  };
  if (previous) body.previous_response_id = previous;
  const res = await ai.create(body);
  state.round = round;
  state.responseId = res.id;
  state.startedAt = Date.now();
  state.checkedAt = 0;
  progress.round = round;
  progress.stage = stage;
  if (round === 1) log(progress, "info", `${row.source === "change" ? "Reworking the design" : "Designing the build"} (${tier.name}: ${tier.effort} reasoning)`);
}

/** Continue the conversation with the engine's reply; if the stored conversation is gone, rebuild it. */
async function nextRound(ctx: Ctx, round: number, callId: string, feedback: string, previous: string, stage: Progress["stage"]) {
  try {
    await startRound(ctx, round, [{ type: "function_call_output", call_id: callId, output: feedback }], previous, stage);
  } catch (err) {
    console.error(`[hewn] plan ${ctx.row.id}: could not continue the conversation, rebuilding it`, err);
    ctx.state.round = round;
    await restartRound(ctx);
  }
}

/**
 * Start the current round as a fresh conversation: the opening request, plus
 * the last design and the engine's reply to it if there was one. Used for the
 * first round of a change, and when a response fails or the stored
 * conversation is no longer available.
 */
async function restartRound(ctx: Ctx) {
  const { state } = ctx;
  const input = await firstInput(ctx);
  if (state.last) {
    input.push({
      role: "user",
      content: [
        {
          type: "input_text",
          text: `You already submitted this design for my request:\n\n${state.last.design}\n\nThe engine replied:\n\n${state.last.feedback}\n\nSubmit the complete corrected design.`,
        },
      ],
    });
  }
  await startRound(ctx, Math.max(1, state.round), input, null, state.polishing ? "polishing" : state.last ? "revising" : "designing");
}

/** Rebuild the booklet for an earlier accepted design. */
function rebuild(design: Design, fallback: Plan | null): Plan {
  const again = buildPlan(design);
  if (isPlan(again)) return again;
  if (fallback) return fallback;
  throw new Error("accepted design no longer builds");
}

function report(progress: Progress, round: number, a: Analysis) {
  const r: RoundReport = {
    round,
    accepted: a.accepted,
    score: a.score,
    fails: a.checks.filter((c) => c.level === "fail").slice(0, 6).map((c) => ({ title: c.title, detail: c.detail })),
    warns: a.checks.filter((c) => c.level === "warn").slice(0, 6).map((c) => ({ title: c.title })),
    passes: a.counts.pass,
  };
  progress.reports = [...progress.reports.filter((x) => x.round !== round), r];
  progress.stage = "testing";
}

function log(progress: Progress, kind: "info" | "good" | "bad", text: string) {
  progress.log = [...progress.log, { at: new Date().toISOString(), kind, text }].slice(-40);
}

function addUsage(usage: Usage, res: AiResponse) {
  const u = res.usage;
  if (!u) return;
  const input = u.input_tokens ?? 0;
  const cached = u.input_tokens_details?.cached_tokens ?? 0;
  const output = u.output_tokens ?? 0;
  usage.calls += 1;
  usage.input += input;
  usage.cached += cached;
  usage.output += output;
  usage.reasoning += u.output_tokens_details?.reasoning_tokens ?? 0;
  usage.cost += ((input - cached) * MODEL_PRICE.input + cached * MODEL_PRICE.cached + output * MODEL_PRICE.output) / 1_000_000;
  usage.cost = Math.round(usage.cost * 10000) / 10000;
}

const save = (ctx: Ctx) => savePlan(ctx.row.id, { state: ctx.state, progress: ctx.progress, usage: ctx.usage });

async function finish(ctx: Ctx, plan: Plan) {
  const { row, state, progress, usage } = ctx;
  progress.stage = "done";
  log(progress, "good", `Booklet ready: ${plan.steps.length} steps, ${plan.facts.parts} parts`);
  state.responseId = null;
  state.best = null;
  state.last = null;
  state.base = null;
  console.info(`[hewn] plan ${row.id} done: ${plan.design.title} · ${row.tier} · round ${state.round} · ${usage.calls} calls · $${usage.cost.toFixed(2)}`);
  await savePlan(row.id, { status: "done", title: plan.design.title, category: plan.design.category, plan, state, progress, usage, error: null });
}

async function fail(ctx: Ctx, reason: string) {
  const { row, state, progress, usage } = ctx;
  const refunded = row.credits > 0 ? await grant(row.account_id, row.credits, "refund", row.id).then(() => true) : false;
  progress.stage = "failed";
  log(progress, "bad", reason);
  if (refunded) log(progress, "info", `${row.credits} credits returned to your workshop`);
  state.responseId = null;
  state.best = null;
  state.last = null;
  state.base = null;
  console.info(`[hewn] plan ${row.id} failed: ${reason} · ${usage.calls} calls · $${usage.cost.toFixed(2)}`);
  await savePlan(row.id, { status: "failed", error: reason, refunded, state, progress, usage });
}

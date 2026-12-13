import { beforeAll, beforeEach, describe, expect, it } from "vitest";

process.env.HEWN_DATA_DIR = "memory";
process.env.HEWN_DEMO = "1";
process.env.HEWN_DEMO_DELAY_MS = "0";

import { setAiClient, type AiClient, type AiResponse } from "../lib/ai/client";
import { tick } from "../lib/ai/pipeline";
import { DESIGN_TOOL_NAME } from "../lib/ai/prompt";
import { TIERS } from "../lib/config";
import { one, query } from "../lib/db";
import { isPlan } from "../lib/plan/build";
import { SAMPLES } from "../lib/samples";
import { debit, grant } from "../lib/server/accounts";
import { createPlan, getPlan } from "../lib/server/plans";

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
let n = 0;

async function account(credits: number) {
  const id = `acct-${++n}`;
  await query(`INSERT INTO accounts (id, credits) VALUES ($1, 0)`, [id]);
  await grant(id, credits, "test", id);
  return id;
}

const balance = async (id: string) => (await one<{ credits: number }>(`SELECT credits FROM accounts WHERE id = $1`, [id]))!.credits;

async function start(accountId: string, tier: "standard" | "pro" | "max" = "standard") {
  const id = `plan-${++n}`;
  const t = TIERS[tier];
  expect(await debit(accountId, t.credits, "plan", id)).toBe(true);
  await createPlan({ id, accountId, tier, rounds: t.rounds, notes: "", image: PIXEL, mime: "image/png", credits: t.credits, demo: true });
  return id;
}

async function run(id: string, max = 40) {
  for (let i = 0; i < max; i++) {
    await tick(id);
    const row = (await getPlan(id))!;
    if (row.status !== "running") return row;
    // The pipeline throttles lookups; step past the throttle without waiting.
    await query(`UPDATE plans SET state = jsonb_set(state, '{checkedAt}', '0') WHERE id = $1`, [id]);
  }
  throw new Error("plan did not finish");
}

/** A client that replays a fixed list of designer outputs, one per round. */
function scripted(rounds: (() => AiResponse["output"] | "fail")[], triage = { buildable: true, subject: "test piece", reason: "" }): AiClient & { bodies: Record<string, unknown>[] } {
  const bodies: Record<string, unknown>[] = [];
  let round = 0;
  const made = new Map<string, number>();
  return {
    demo: false,
    bodies,
    async create(body) {
      bodies.push(body);
      if (body.text) {
        return { id: "triage", status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(triage) }] }] };
      }
      const id = `resp-${round}`;
      made.set(id, round++);
      return { id, status: "queued", output: [] };
    },
    async retrieve(id) {
      const r = rounds[Math.min(made.get(id) ?? 0, rounds.length - 1)]();
      if (r === "fail") return { id, status: "failed", output: [], error: { message: "boom" } };
      return { id, status: "completed", output: r, usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 400 }, output_tokens: 2000, output_tokens_details: { reasoning_tokens: 1500 } } };
    },
  };
}

const call = (design: unknown) => () => [{ type: "function_call", name: DESIGN_TOOL_NAME, call_id: "call-1", arguments: JSON.stringify(design) }];

describe("generation pipeline", () => {
  beforeAll(async () => {
    await query("SELECT 1");
  });
  beforeEach(() => setAiClient(undefined));

  it("demo run: first draft is rejected by the engine, the revision is accepted", async () => {
    // Pin the demo to a sample with a known first-draft flaw.
    const good = SAMPLES["pine-coffee-table"]();
    const flawed = { ...good, joints: good.joints.map((j) => (j.method === "z_clip" ? { ...j, method: "wood_screw", glue: true } : j)) };
    setAiClient(scripted([call(flawed), call(good)]));
    const acct = await account(10);
    const id = await start(acct);
    const row = await run(id);
    expect(row.status).toBe("done");
    expect(row.title).toBe(good.title);
    expect(row.plan && isPlan(row.plan)).toBe(true);
    expect(row.progress.reports.map((r) => r.accepted)).toEqual([false, true]);
    expect(row.progress.reports[0].fails[0].title).toMatch(/crack/);
    expect(row.refunded).toBe(false);
    expect(await balance(acct)).toBe(0);
    // Two design rounds were billed (the scripted screening call reports no usage).
    expect(row.usage.calls).toBe(2);
    expect(row.usage.cost).toBeGreaterThan(0);
  });

  it("sends the engine's report back as the function call output, chained to the previous response", async () => {
    const good = SAMPLES["farmhouse-entry-bench"]();
    const flawed = { ...good, parts: good.parts.map((p) => (p.role === "seat" ? { ...p, stock: "1x8", species: "pine", thickness: 0.75 } : p)) };
    const client = scripted([call(flawed), call(good)]);
    setAiClient(client);
    const id = await start(await account(10));
    await run(id);
    const [triage, first, second] = client.bodies;
    expect(triage.text).toBeTruthy();
    expect(first.background).toBe(true);
    expect(first.tool_choice).toBe("required");
    expect((first.reasoning as { effort: string }).effort).toBe("high");
    expect(second.previous_response_id).toBe("resp-0");
    const out = (second.input as { type: string; call_id: string; output: string }[])[0];
    expect(out.type).toBe("function_call_output");
    expect(out.call_id).toBe("call-1");
    expect(out.output).toMatch(/^REJECTED/);
    expect(out.output).toMatch(/sag or may break/);
  });

  it("uses the tier's reasoning effort", async () => {
    const client = scripted([call(SAMPLES["birch-plywood-bookcase"]())]);
    setAiClient(client);
    const id = await start(await account(45), "max");
    const row = await run(id);
    expect(row.status).toBe("done");
    expect((client.bodies[1].reasoning as { effort: string }).effort).toBe("max");
    expect(client.bodies[1].max_output_tokens).toBe(TIERS.max.maxOutputTokens);
  });

  it("refunds in full when no design passes in the allowed attempts", async () => {
    const good = SAMPLES["birch-plywood-bookcase"]();
    const flawed = { ...good, parts: good.parts.map((p) => (p.role === "shelf" ? { ...p, species: "mdf" } : p)) };
    setAiClient(scripted([call(flawed)]));
    const acct = await account(10);
    const id = await start(acct);
    expect(await balance(acct)).toBe(0);
    const row = await run(id);
    expect(row.status).toBe("failed");
    expect(row.refunded).toBe(true);
    expect(row.progress.reports).toHaveLength(TIERS.standard.rounds);
    expect(await balance(acct)).toBe(10);
  });

  it("refunds when the photo is not furniture, without starting a design run", async () => {
    const client = scripted([call(SAMPLES["pine-coffee-table"]())], { buildable: false, subject: "a cat", reason: "That looks like a cat, not furniture." });
    setAiClient(client);
    const acct = await account(10);
    const row = await run(await start(acct));
    expect(row.status).toBe("failed");
    expect(row.error).toMatch(/cat/);
    expect(client.bodies).toHaveLength(1);
    expect(await balance(acct)).toBe(10);
  });

  it("refunds when the designer says the piece cannot be built", async () => {
    setAiClient(scripted([call({ ...SAMPLES["pine-coffee-table"](), feasible: false, infeasibleReason: "It is a fully upholstered sofa." })]));
    const acct = await account(10);
    const row = await run(await start(acct));
    expect(row.status).toBe("failed");
    expect(row.error).toMatch(/sofa/);
    expect(await balance(acct)).toBe(10);
  });

  it("retries a failed model response, then refunds if it keeps failing", async () => {
    setAiClient(scripted([() => "fail"]));
    const acct = await account(10);
    const row = await run(await start(acct));
    expect(row.status).toBe("failed");
    expect(row.refunded).toBe(true);
    expect(await balance(acct)).toBe(10);
  });

  it("recovers when a response fails once", async () => {
    const good = SAMPLES["mid-century-nightstand"]();
    setAiClient(scripted([() => "fail", call(good)]));
    const acct = await account(10);
    const row = await run(await start(acct));
    expect(row.status).toBe("done");
    expect(await balance(acct)).toBe(0);
  });

  it("pro tier: polishes an accepted design with warnings and keeps the better one", async () => {
    const good = SAMPLES["birch-plywood-bookcase"]();
    const flexy = { ...good, parts: good.parts.map((p) => (p.role === "shelf" ? { ...p, stock: "sheet_1_2", thickness: 0.5 } : p)) };
    const client = scripted([call(flexy), call(good)]);
    setAiClient(client);
    const row = await run(await start(await account(20), "pro"));
    expect(row.status).toBe("done");
    expect(row.plan!.analysis.score).toBe(100);
    expect(row.progress.reports.map((r) => r.score)).toEqual([94, 100]);
    const out = (client.bodies[2].input as { output: string }[])[0].output;
    expect(out).toMatch(/^ACCEPTED/);
  });

  it("built-in demo client produces a finished plan end to end", async () => {
    const acct = await account(10);
    const row = await run(await start(acct));
    expect(row.status).toBe("done");
    expect(row.plan!.steps.length).toBeGreaterThan(4);
    expect(row.plan!.shopping.items.length).toBeGreaterThan(3);
  });

  it("credits cannot go negative and refunds are idempotent", async () => {
    const acct = await account(5);
    expect(await debit(acct, 10, "plan", "x1")).toBe(false);
    expect(await balance(acct)).toBe(5);
    expect(await grant(acct, 10, "refund", "same")).toBe(true);
    expect(await grant(acct, 10, "refund", "same")).toBe(false);
    expect(await balance(acct)).toBe(15);
  });
});

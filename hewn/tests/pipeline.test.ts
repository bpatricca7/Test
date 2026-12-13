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

  describe("from words", () => {
    async function startWords(accountId: string, brief: string) {
      const id = `plan-${++n}`;
      const t = TIERS.standard;
      expect(await debit(accountId, t.credits, "plan", id)).toBe(true);
      await createPlan({ id, accountId, tier: "standard", rounds: t.rounds, source: "words", brief, credits: t.credits, demo: true });
      return id;
    }

    it("screens the description as text and designs from it without a photo", async () => {
      const client = scripted([call(SAMPLES["farmhouse-entry-bench"]())]);
      setAiClient(client);
      const acct = await account(10);
      const row = await run(await startWords(acct, "A 48 in. entry bench with a slatted shelf, painted white."));
      expect(row.status).toBe("done");
      expect(row.source).toBe("words");
      expect(row.image_mime).toBeNull();
      const [triage, design] = client.bodies;
      expect(triage.instructions).toMatch(/description/);
      expect(JSON.stringify(triage.input)).toContain("entry bench");
      expect(JSON.stringify(triage.input)).not.toContain("input_image");
      const content = (design.input as { content: { type: string; text?: string }[] }[])[0].content;
      expect(content.map((c) => c.type)).toEqual(["input_text"]);
      expect(content[0].text).toMatch(/painted white/);
      expect(row.progress.log[0].text).toBe("Description received");
      expect(await balance(acct)).toBe(0);
    });

    it("refunds a description that is not furniture", async () => {
      const client = scripted([call(SAMPLES["pine-coffee-table"]())], { buildable: false, subject: "a poem", reason: "That reads like a poem, not a piece of furniture." });
      setAiClient(client);
      const acct = await account(10);
      const row = await run(await startWords(acct, "Roses are red, violets are blue."));
      expect(row.status).toBe("failed");
      expect(row.error).toMatch(/poem/);
      expect(client.bodies).toHaveLength(1);
      expect(await balance(acct)).toBe(10);
    });

    it("demo client picks the library design the description points at", async () => {
      const row = await run(await startWords(await account(10), "A queen bed with a tall plank headboard"));
      expect(row.status).toBe("done");
      expect(row.title).toBe(SAMPLES["queen-platform-bed"]().title);
      // The piece named first wins over a detail mentioned later.
      const bench = await run(await startWords(await account(10), "A 48 in. entry bench with a slatted shoe shelf underneath, painted white."));
      expect(bench.title).toBe(SAMPLES["farmhouse-entry-bench"]().title);
    });
  });

  describe("change a plan", () => {
    /** A finished plan to ask a change of. */
    async function finished(accountId: string, slug: string) {
      setAiClient(scripted([call(SAMPLES[slug]())]));
      const row = await run(await start(accountId));
      expect(row.status).toBe("done");
      return row;
    }

    async function startChange(accountId: string, parent: Awaited<ReturnType<typeof finished>>, change: string, tier: "standard" | "pro" | "max" = "standard") {
      const id = `plan-${++n}`;
      const t = TIERS[tier];
      expect(await debit(accountId, t.changeCredits, "change", id)).toBe(true);
      await createPlan({
        id,
        accountId,
        tier,
        rounds: t.changeRounds,
        source: "change",
        image: PIXEL,
        mime: "image/png",
        change,
        parentId: parent.id,
        base: parent.plan!.design,
        credits: t.changeCredits,
        demo: true,
      });
      return id;
    }

    it("reworks the accepted design, skips the screening call and leaves the original alone", async () => {
      const acct = await account(TIERS.standard.credits + TIERS.standard.changeCredits);
      const parent = await finished(acct, "farmhouse-entry-bench");
      const base = SAMPLES["farmhouse-entry-bench"]();
      const changed = { ...base, title: "Farmhouse Entry Bench in Navy", finish: { ...base.finish, colorHex: "#1F2A44" } };
      const client = scripted([call(changed)]);
      setAiClient(client);
      const row = await run(await startChange(acct, parent, "Paint it navy blue"));

      expect(row.status).toBe("done");
      expect(row.source).toBe("change");
      expect(row.parent_id).toBe(parent.id);
      expect(row.change).toBe("Paint it navy blue");
      expect(row.title).toBe("Farmhouse Entry Bench in Navy");
      expect(row.plan!.design.finish.colorHex).toBe("#1F2A44");
      expect(row.progress.rounds).toBe(TIERS.standard.changeRounds);
      expect(row.progress.log[0].text).toBe("Change received");
      expect(row.state.base ?? null).toBeNull();

      // One model call: no screening, and the opening message carries the design, the change and the photo.
      expect(client.bodies).toHaveLength(1);
      expect(client.bodies[0].text).toBeUndefined();
      expect(client.bodies[0].previous_response_id).toBeUndefined();
      const content = (client.bodies[0].input as { content: { type: string; text?: string }[] }[])[0].content;
      expect(content.map((c) => c.type)).toEqual(["input_text", "input_image"]);
      expect(content[0].text).toContain("The accepted design:");
      expect(content[0].text).toContain(JSON.stringify(base.title));
      expect(content[0].text).toContain("Paint it navy blue");

      const original = (await getPlan(parent.id))!;
      expect(original.status).toBe("done");
      expect(original.title).toBe(base.title);
      expect(original.plan!.design.finish.colorHex).toBe(base.finish.colorHex);
      expect(await balance(acct)).toBe(0);
    });

    it("sends a changed design back when it fails, and refunds the change if it never passes", async () => {
      const acct = await account(TIERS.standard.credits + TIERS.standard.changeCredits);
      const parent = await finished(acct, "birch-plywood-bookcase");
      const good = SAMPLES["birch-plywood-bookcase"]();
      const saggy = { ...good, parts: good.parts.map((p) => (p.role === "shelf" ? { ...p, species: "mdf" } : p)) };
      const client = scripted([call(saggy)]);
      setAiClient(client);
      const row = await run(await startChange(acct, parent, "Make the shelves MDF so they paint well"));
      expect(row.status).toBe("failed");
      expect(row.error).toMatch(/untouched/);
      expect(row.refunded).toBe(true);
      expect(row.progress.reports).toHaveLength(TIERS.standard.changeRounds);
      expect(client.bodies[1].previous_response_id).toBe("resp-0");
      expect(await balance(acct)).toBe(TIERS.standard.changeCredits);
      expect((await getPlan(parent.id))!.status).toBe("done");
    });

    it("refunds a change the designer says cannot be built", async () => {
      const acct = await account(TIERS.standard.credits + TIERS.standard.changeCredits);
      const parent = await finished(acct, "pine-coffee-table");
      setAiClient(scripted([call({ ...SAMPLES["pine-coffee-table"](), feasible: false, infeasibleReason: "A glass top can't be made from lumber." })]));
      const row = await run(await startChange(acct, parent, "Make the top glass"));
      expect(row.status).toBe("failed");
      expect(row.error).toMatch(/glass/);
      expect(await balance(acct)).toBe(TIERS.standard.changeCredits);
    });

    it("sends back a design that comes back unchanged, and refunds if the change is never made", async () => {
      const acct = await account(TIERS.standard.credits + 2 * TIERS.standard.changeCredits);
      const parent = await finished(acct, "farmhouse-entry-bench");
      const base = SAMPLES["farmhouse-entry-bench"]();
      // Same build under a new name: nothing physical changed.
      const renamed = { ...base, title: "Longer Farmhouse Bench" };
      const client = scripted([call(renamed)]);
      setAiClient(client);
      const lazy = await run(await startChange(acct, parent, "Make it 12 in. longer"));
      expect(lazy.status).toBe("failed");
      expect(lazy.refunded).toBe(true);
      expect(client.bodies).toHaveLength(TIERS.standard.changeRounds);
      const sentBack = (client.bodies[1].input as { output: string }[])[0].output;
      expect(sentBack).toMatch(/^REJECTED/);
      expect(sentBack).toMatch(/has not been made/);
      expect(lazy.progress.log.some((l) => /came back unchanged/.test(l.text))).toBe(true);

      // Unchanged first, then actually changed: the second attempt is accepted.
      const changed = { ...base, finish: { ...base.finish, colorHex: "#1F2A44" } };
      setAiClient(scripted([call(base), call(changed)]));
      const ok = await run(await startChange(acct, parent, "Paint it navy blue"));
      expect(ok.status).toBe("done");
      expect(ok.plan!.design.finish.colorHex).toBe("#1F2A44");
      expect(await balance(acct)).toBe(TIERS.standard.changeCredits);
    });

    it("does not spend a refining round on a change", async () => {
      const acct = await account(TIERS.standard.credits + TIERS.pro.changeCredits);
      const parent = await finished(acct, "birch-plywood-bookcase");
      const good = SAMPLES["birch-plywood-bookcase"]();
      const flexy = { ...good, parts: good.parts.map((p) => (p.role === "shelf" ? { ...p, stock: "sheet_1_2", thickness: 0.5 } : p)) };
      const client = scripted([call(flexy), call(good)]);
      setAiClient(client);
      const row = await run(await startChange(acct, parent, "Use half-inch plywood for the shelves", "pro"));
      expect(row.status).toBe("done");
      expect(row.plan!.analysis.counts.warn).toBeGreaterThan(0);
      expect(client.bodies).toHaveLength(1);
      expect((client.bodies[0].reasoning as { effort: string }).effort).toBe("xhigh");
    });

    it("demo client replays the design it was asked to change, in one round", async () => {
      const acct = await account(TIERS.standard.credits + TIERS.standard.changeCredits);
      const parent = await finished(acct, "mid-century-nightstand");
      setAiClient(undefined);
      const row = await run(await startChange(acct, parent, "Make it taller"));
      expect(row.status).toBe("done");
      expect(row.title).toBe(parent.title);
      expect(row.progress.reports).toHaveLength(1);
    });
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

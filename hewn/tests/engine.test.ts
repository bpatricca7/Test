import { describe, expect, it } from "vitest";
import { designTool } from "../lib/ai/prompt";
import { analyze, feedbackFor, type Analysis } from "../lib/physics/analyze";
import type { CheckGroup } from "../lib/physics/context";
import { buildPlan, isPlan, type Plan } from "../lib/plan/build";
import { compareFacts, factsOf } from "../lib/plan/facts";
import { DesignSchema, type Design } from "../lib/plan/schema";
import { SAMPLES } from "../lib/samples";
import { FIRST_DRAFT } from "../lib/samples/drafts";
import { PLAYGROUND_DEFAULT, playgroundDesign } from "../lib/samples/playground";

const SLUGS = Object.keys(SAMPLES);
const failsIn = (a: Analysis, group: CheckGroup) => a.checks.filter((c) => c.level === "fail" && c.group === group);
const warnsIn = (a: Analysis, group: CheckGroup) => a.checks.filter((c) => c.level === "warn" && c.group === group);

function planOf(slug: string): Plan {
  const built = buildPlan(SAMPLES[slug]());
  if (!isPlan(built)) throw new Error(`${slug} was rejected: ${built.rejected.verdict}`);
  return built;
}

describe("library designs", () => {
  it.each(SLUGS)("%s matches the schema the designer has to fill in", (slug) => {
    expect(DesignSchema.safeParse(SAMPLES[slug]()).success).toBe(true);
  });

  it.each(SLUGS)("%s passes every structural check", (slug) => {
    const a = analyze(SAMPLES[slug]());
    expect(a.checks.filter((c) => c.level === "fail" || c.level === "warn").map((c) => c.title)).toEqual([]);
    expect(a.accepted).toBe(true);
    expect(a.score).toBe(100);
    expect(a.metrics.ratedLoad).toBeGreaterThan(100);
  });

  it.each(SLUGS)("%s turns into a complete booklet", (slug) => {
    const plan = planOf(slug);
    expect(plan.steps.length).toBeGreaterThanOrEqual(4);
    expect(plan.steps[0].kind).toBe("cut");
    expect(plan.steps.at(-1)!.kind).toBe("finish");
    expect(plan.steps.map((s) => s.n)).toEqual(plan.steps.map((_, i) => i + 1));
    expect(plan.tools.length).toBeGreaterThan(0);
    expect(plan.shopping.low).toBeLessThanOrEqual(plan.shopping.total);
    expect(plan.shopping.high).toBeGreaterThanOrEqual(plan.shopping.total);
  });

  it.each(SLUGS)("%s links every shopping line to both stores", (slug) => {
    for (const item of planOf(slug).shopping.items) {
      const hosts = item.links.map((l) => new URL(l.url).hostname);
      expect(hosts).toContain("www.homedepot.com");
      expect(hosts).toContain("www.lowes.com");
      for (const link of item.links) expect(decodeURIComponent(link.url)).toContain(item.query);
      expect(item.qty).toBeGreaterThan(0);
    }
  });

  it.each(SLUGS)("%s has a cut list that fits on the boards it buys", (slug) => {
    const plan = planOf(slug);
    const cut = plan.design.parts.filter((p) => p.stock !== "premade");
    for (const p of cut) expect(plan.cut.labelOf[p.id], `${p.id} has a letter`).toBeTruthy();
    for (const board of plan.cut.boards) {
      const used = board.cuts.reduce((sum, c) => sum + c.length, 0);
      expect(used).toBeLessThanOrEqual(board.length);
      expect(board.waste).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("the engine catches designs that would fail in real life", () => {
  const bench = () => SAMPLES["farmhouse-entry-bench"]();

  it("a solid top screwed down hard cracks with the seasons", () => {
    for (const slug of ["slatted-oak-console-table", "pine-coffee-table"]) {
      const a = analyze(FIRST_DRAFT[slug](SAMPLES[slug]()));
      expect(a.accepted).toBe(false);
      expect(failsIn(a, "movement").length).toBeGreaterThan(0);
      expect(a.metrics.lockedMovement).toBeGreaterThan(0);
    }
  });

  it("MDF bookshelves sag under books", () => {
    const a = analyze(FIRST_DRAFT["birch-plywood-bookcase"](SAMPLES["birch-plywood-bookcase"]()));
    expect(a.accepted).toBe(false);
    expect(failsIn(a, "strength").some((c) => /sag/i.test(c.title))).toBe(true);
  });

  it("a queen bed with no centre beam cannot carry its slats", () => {
    const a = analyze(FIRST_DRAFT["queen-platform-bed"](SAMPLES["queen-platform-bed"]()));
    expect(a.accepted).toBe(false);
    expect(failsIn(a, "strength").length).toBeGreaterThan(0);
  });

  it("two boards cannot share the same space", () => {
    const d = bench();
    d.parts.find((p) => p.id === "seat-back")!.y -= 3;
    const a = analyze(d);
    expect(a.accepted).toBe(false);
    expect(failsIn(a, "geometry").some((c) => /overlap/i.test(c.title))).toBe(true);
  });

  it("parts that are meant to be joined have to touch", () => {
    const d = bench();
    d.parts.find((p) => p.id === "brace")!.z -= 4;
    const a = analyze(d);
    expect(a.accepted).toBe(false);
    expect(failsIn(a, "joinery").some((c) => /do not touch/i.test(c.title))).toBe(true);
  });

  it("every part needs a joint holding it", () => {
    const d = bench();
    d.joints = d.joints.filter((j) => j.a !== "leg-fl" && j.b !== "leg-fl");
    const kept = new Set(d.joints.map((j) => j.id));
    d.steps = d.steps.map((s) => ({ ...s, joints: s.joints.filter((id) => kept.has(id)) }));
    const a = analyze(d);
    expect(a.accepted).toBe(false);
    expect(failsIn(a, "joinery").some((c) => /no joint/i.test(c.title))).toBe(true);
  });

  it("a part has to match lumber the stores carry", () => {
    const d = bench();
    d.parts.find((p) => p.id === "apron-front")!.thickness = 1.1;
    const a = analyze(d);
    expect(a.accepted).toBe(false);
    expect(failsIn(a, "buildability").length).toBeGreaterThan(0);
  });

  it("a rejected design never becomes a booklet, and the report says what to change", () => {
    const d = FIRST_DRAFT["birch-plywood-bookcase"](SAMPLES["birch-plywood-bookcase"]());
    const built = buildPlan(d);
    expect(isPlan(built)).toBe(false);
    const report = feedbackFor(analyze(d));
    expect(report.startsWith("REJECTED")).toBe(true);
    expect(report).toMatch(/shelf/i);
    expect(feedbackFor(analyze(bench())).startsWith("ACCEPTED")).toBe(true);
  });
});

describe("the physics moves the right way", () => {
  const run = (over: Partial<typeof PLAYGROUND_DEFAULT>) => analyze(playgroundDesign({ ...PLAYGROUND_DEFAULT, ...over }));

  it("a longer shelf sags more, and far more than in proportion", () => {
    const sag = [24, 30, 36, 42, 48].map((width) => run({ width }).metrics.maxSag);
    for (let i = 1; i < sag.length; i++) expect(sag[i]).toBeGreaterThan(sag[i - 1]);
    // Deflection of a loaded beam grows with about the fourth power of span: doubling it is much worse than double.
    expect(sag[4] / sag[0]).toBeGreaterThan(8);
  });

  it("plywood holds at 30 in. and gives up by 42 in.", () => {
    expect(run({ width: 30 }).accepted).toBe(true);
    const wide = run({ width: 42 });
    expect(wide.accepted).toBe(false);
    expect(failsIn(wide, "strength").length).toBeGreaterThan(0);
  });

  it("MDF is too soft for the same shelf", () => {
    const mdf = run({ material: "mdf" });
    expect(mdf.accepted).toBe(false);
    expect(mdf.metrics.maxSag).toBeGreaterThan(run({}).metrics.maxSag * 2);
  });

  it("taking the back off leaves the case less braced and the shelves less supported", () => {
    const withBack = run({});
    const open = run({ back: false });
    expect(open.metrics.rackX!).toBeGreaterThan(withBack.metrics.rackX!);
    expect(open.metrics.maxSag).toBeGreaterThan(withBack.metrics.maxSag);
    expect(open.score).toBeLessThan(withBack.score);
  });

  it("solid wood glued across its grain is flagged, plywood is not", () => {
    expect(warnsIn(run({ material: "pine", width: 24 }), "movement").length).toBeGreaterThan(0);
    expect(warnsIn(run({ width: 24 }), "movement")).toEqual([]);
  });

  it("tall storage is told to anchor to the wall, a low bench is not", () => {
    const tall = run({});
    expect(tall.metrics.needsAnchor).toBe(true);
    expect(tall.metrics.tipAngle!).toBeGreaterThan(3);
    expect(tall.metrics.tipAngle!).toBeLessThan(25);
    const low = analyze(SAMPLES["farmhouse-entry-bench"]());
    expect(low.metrics.needsAnchor).toBe(false);
    expect(low.metrics.tipAngle!).toBeGreaterThan(tall.metrics.tipAngle!);
  });

  it("a bed is checked for far more load than a nightstand", () => {
    const bed = analyze(SAMPLES["queen-platform-bed"]()).metrics.ratedLoad;
    const stand = analyze(SAMPLES["mid-century-nightstand"]()).metrics.ratedLoad;
    expect(bed).toBeGreaterThan(600);
    expect(bed).toBeGreaterThan(stand * 2);
  });
});

describe("before and after a change", () => {
  const planOf = (d: Design) => {
    const p = buildPlan(d);
    if (!isPlan(p)) throw new Error("design should pass");
    return p;
  };

  it("reports nothing changed for the same plan", () => {
    const facts = factsOf(planOf(SAMPLES["farmhouse-entry-bench"]()));
    expect(compareFacts(facts, facts).filter((r) => r.changed)).toEqual([]);
  });

  it("picks out exactly what a repaint changed", () => {
    const base = SAMPLES["farmhouse-entry-bench"]();
    const navy = { ...base, finish: { ...base.finish, colorHex: "#1f2a44" } };
    const rows = compareFacts(factsOf(planOf(base)), factsOf(planOf(navy)));
    expect(rows.filter((r) => r.changed).map((r) => r.label)).toEqual(["Finish colour"]);
    expect(rows.find((r) => r.label === "Finish colour")!.after).toBe("#1F2A44");
  });

  it("shows size, parts and cost moving between two different pieces", () => {
    const rows = compareFacts(factsOf(planOf(SAMPLES["farmhouse-entry-bench"]())), factsOf(planOf(SAMPLES["queen-platform-bed"]())));
    const changed = rows.filter((r) => r.changed).map((r) => r.label);
    expect(changed).toEqual(expect.arrayContaining(["Name", "Size (W × D × H)", "Parts", "Materials"]));
    expect(rows.find((r) => r.label === "Size (W × D × H)")!.before).toMatch(/^48 × 14-1\/2 × 18 in\.$/);
  });
});

describe("the tool the designer model calls", () => {
  it("is a strict function schema: every object is closed and every field required", () => {
    const tool = designTool();
    expect(tool.strict).toBe(true);
    let objects = 0;
    const walk = (node: unknown, path: string) => {
      if (Array.isArray(node)) return node.forEach((n, i) => walk(n, `${path}[${i}]`));
      if (!node || typeof node !== "object") return;
      const s = node as Record<string, unknown>;
      if (s.type === "object" || (Array.isArray(s.type) && s.type.includes("object"))) {
        objects++;
        const props = Object.keys((s.properties ?? {}) as object);
        expect(s.additionalProperties, `${path} is closed`).toBe(false);
        expect([...((s.required ?? []) as string[])].sort(), `${path} requires every field`).toEqual([...props].sort());
      }
      for (const [k, v] of Object.entries(s)) walk(v, `${path}.${k}`);
    };
    walk(tool.parameters, "design");
    expect(objects).toBeGreaterThan(4);
    expect(JSON.stringify(tool.parameters)).not.toContain("$ref");
  });

  it("accepts every library design as valid arguments", () => {
    for (const slug of SLUGS) {
      const round = JSON.parse(JSON.stringify(SAMPLES[slug]())) as Design;
      expect(DesignSchema.parse(round).parts.length).toBe(round.parts.length);
    }
  });
});

import { type Analysis, analyzeDesign } from "../physics/analyze";
import type { Ctx } from "../physics/context";
import type { RJoint } from "../physics/joints";
import { SPECIES_INFO, STOCK_INFO, TOOL_INFO } from "./catalog";
import { buildCutList, type CutList } from "./cutlist";
import { frac, plural } from "./format";
import type { Design, Tool } from "./schema";
import { buildShopping, type Shopping } from "./shopping";

/**
 * Design → Plan.
 *
 * The AI designer decides what the piece is and how it goes together. This
 * module derives everything that has to be exactly right from that: cut
 * sizes, which boards to buy, fastener counts, and the cutting, drilling and
 * finishing steps wrapped around the designer's assembly steps.
 */

export type StepKind = "cut" | "glueup" | "prep" | "assemble" | "secure" | "finish";

export interface PlanStep {
  n: number;
  kind: StepKind;
  title: string;
  instructions: string[];
  tip: string | null;
  caution: string | null;
  /** Parts added in this step (highlighted in the drawing). */
  focus: string[];
  /** Every part in place once this step is done. */
  shown: string[];
  joints: string[];
  fasteners: { label: string; count: number }[];
  /** Engineering notes the engine attached to this step's joints. */
  notes: string[];
}

export interface Plan {
  v: 1;
  design: Design;
  analysis: Analysis;
  cut: CutList;
  shopping: Shopping;
  steps: PlanStep[];
  tools: { id: Tool; label: string; why: string }[];
  facts: {
    parts: number;
    uniqueParts: number;
    joints: number;
    boards: number;
    sheets: number;
    hours: number;
  };
}

function prepLines(ctx: Ctx, cut: CutList): string[] {
  const nameOf = (id: string) => {
    const g = cut.groups.find((x) => x.label === cut.labelOf[id]);
    return g ? `${g.name} (${g.label})` : ctx.byId.get(id)!.part.name;
  };
  const counts = new Map<string, number>();
  for (const j of ctx.joints) {
    if (!j.touching || !j.prep) continue;
    // Swap part names for cut-list letters so identical operations collapse.
    const pair = [
      { name: j.a.part.name, tok: "\u0001" },
      { name: j.b.part.name, tok: "\u0002" },
    ].sort((x, y) => y.name.length - x.name.length);
    let text = j.prep;
    for (const p of pair) text = text.split(p.name).join(p.tok);
    text = text.split("\u0001").join(nameOf(j.a.id)).split("\u0002").join(nameOf(j.b.id));
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts.entries()].map(([t, n]) => `${t.charAt(0).toUpperCase()}${t.slice(1)}${n === 2 ? ". Same again on the matching joint." : n > 2 ? `. Repeat for all ${n} of these joints.` : "."}`);
}

function fastenersFor(joints: RJoint[]): { label: string; count: number }[] {
  const m = new Map<string, { label: string; count: number }>();
  for (const j of joints) {
    for (const h of j.hardware) {
      const e = m.get(h.key) ?? { label: h.label, count: 0 };
      e.count += h.count;
      m.set(h.key, e);
    }
  }
  return [...m.values()];
}

function buildSteps(design: Design, ctx: Ctx, cut: CutList, analysis: Analysis): PlanStep[] {
  const steps: Omit<PlanStep, "n">[] = [];
  const all = design.parts.map((p) => p.id);
  const base = { tip: null, caution: null, focus: [] as string[], shown: [] as string[], joints: [] as string[], fasteners: [], notes: [] as string[] };

  // 1. Cutting.
  const cutLines: string[] = [];
  const hasBoards = cut.boards.length > 0;
  const hasSheets = cut.sheets.length > 0;
  if (hasSheets) {
    cutLines.push(
      "Start with the sheet goods. Lay the panel on a sheet of rigid foam on the floor, set the saw blade 1/4 in. deeper than the panel, and follow the cutting diagram. Clamp a straightedge as a fence for every cut.",
    );
  }
  if (hasBoards) {
    cutLines.push("Cut the boards following the diagrams, longest parts first. Square a line, cut on the waste side of it, and measure the next part from the fresh end: the blade removes 1/8 in. each time.");
  }
  const multiples = cut.groups.filter((g) => g.qty > 1 && STOCK_INFO[g.stock].cls !== "sheet");
  if (multiples.length) {
    cutLines.push(
      `Parts that share a letter must match exactly (${multiples
        .slice(0, 4)
        .map((g) => `${g.label}: ${g.qty} at ${frac(g.length)} in.`)
        .join("; ")}${multiples.length > 4 ? "…" : ""}). Clamp a stop block to your saw fence and cut each set against it rather than measuring each one.`,
    );
  }
  const rips = cut.groups.filter((g) => g.rip && g.boardsPerPart === 1);
  if (rips.length) {
    cutLines.push(`Rip to width: ${rips.map((g) => `${g.label} to ${frac(g.width)} in.`).join(", ")}. Use a table saw, or a circular saw with an edge guide.`);
  }
  const shaped = cut.groups.filter((g) => g.shape === "tapered" || g.shape === "disc");
  for (const g of shaped) {
    cutLines.push(
      g.shape === "tapered"
        ? `Taper ${g.name} (${g.label}): mark the foot ${frac(ctx.byId.get(g.partIds[0])!.part.taperTo ?? 1)} in. square, draw lines back to full size 1 in. below the top, and cut just outside them. Plane or sand to the line.`
        : `Cut ${g.name} (${g.label}) round: drive a nail at the centre, swing a ${frac(g.length / 2)} in. string-and-pencil radius, and cut outside the line with a jigsaw. Sand to the line.`,
    );
  }
  cutLines.push("Write each part's letter on a strip of painter's tape and stick it on as you go.");
  steps.push({
    ...base,
    kind: "cut",
    title: "Cut every part to size",
    instructions: cutLines,
    tip: "Check the first cut of each set against the cut list before making the rest.",
    caution: "Safety glasses and hearing protection on. Let the blade stop before lifting the saw.",
  });

  // 2. Panel glue-ups.
  const glueUps = cut.groups.filter((g) => g.boardsPerPart > 1);
  if (glueUps.length) {
    const lines: string[] = [];
    for (const g of glueUps) {
      const hard = SPECIES_INFO[g.species].kind === "hardwood" && SPECIES_INFO[g.species].G > 0.5;
      const psi = hard ? 200 : 125;
      const area = g.length * g.thickness * (g.boardsPerPart - 1);
      const force = Math.round((area * psi) / 100) * 100;
      const clamps = Math.max(3, Math.ceil(g.length / 8));
      lines.push(
        `${g.name} (${g.label}): lay the ${g.boardsPerPart} boards side by side and flip every other one so the end-grain rings alternate up and down. Run a 1/8 in. bead of glue along each mating edge.`,
      );
      lines.push(
        `Clamp with ${clamps} bar clamps, about every ${Math.round(g.length / clamps)} in., alternating above and below the panel. That glue line needs roughly ${force.toLocaleString("en-US")} lb in total (${psi} psi on ${Math.round(area)} in²): tighten until a thin, even bead squeezes out along the whole joint, and no further.`,
      );
    }
    lines.push("Scrape the squeeze-out when it turns rubbery, after about 30 minutes. Leave the clamps on for an hour and wait overnight before trimming to final size.");
    steps.push({
      ...base,
      kind: "glueup",
      title: glueUps.length > 1 ? "Glue up the wide panels" : `Glue up the ${glueUps[0].name.toLowerCase()}`,
      instructions: lines,
      focus: glueUps.flatMap((g) => g.partIds),
      tip: "Too much clamp pressure squeezes the joint dry and bows the panel. A small, even bead is the target.",
    });
  }

  // 3. Joinery prep.
  const prep = prepLines(ctx, cut);
  if (prep.length) {
    steps.push({
      ...base,
      kind: "prep",
      title: "Drill and machine the joinery",
      instructions: [...prep, "Dry-fit the main joints without glue to confirm everything lines up, then sand all parts to 120 grit while they are still flat on the bench."],
      tip: "Drill pocket holes and pilot holes on the faces that will be hidden: inside, underneath, or toward the wall.",
    });
  }

  // 4. Assembly, as designed.
  const jointById = new Map(ctx.joints.map((j) => [j.id, j]));
  const shown: string[] = [];
  for (const s of design.steps) {
    const js = s.joints.map((id) => jointById.get(id)).filter((j): j is RJoint => !!j && j.touching);
    shown.push(...s.parts.filter((id) => ctx.byId.has(id) && !shown.includes(id)));
    const notes: string[] = [];
    for (const j of js) {
      if (j.clamp && !notes.includes(j.clamp)) notes.push(j.clamp);
      for (const n of j.notes) if (!notes.includes(n)) notes.push(n);
    }
    steps.push({
      kind: "assemble",
      title: s.title,
      instructions: s.instructions,
      tip: s.tip,
      caution: s.caution,
      focus: s.parts.filter((id) => ctx.byId.has(id)),
      shown: [...shown],
      joints: js.map((j) => j.id),
      fasteners: fastenersFor(js),
      notes: notes.slice(0, 3),
    });
  }

  // 5. Safety fixings.
  if (design.category === "wall_shelf") {
    steps.push({
      ...base,
      kind: "secure",
      title: "Hang it on the wall",
      shown: all,
      instructions: [
        "Find the wall studs with a stud finder and mark their centres at shelf height. Studs are usually 16 in. apart.",
        "Hold the mounting cleat level on the wall and drill 1/8 in. pilot holes through it into at least two studs.",
        "Drive a #10 × 3 in. cabinet screw at each stud until the cleat is tight to the wall, then load the shelf gradually.",
      ],
      caution: "Drywall anchors alone will not hold a loaded shelf. If no stud lines up, use toggle bolts rated for at least four times the load.",
    });
  } else if (analysis.metrics.needsAnchor) {
    steps.push({
      ...base,
      kind: "secure",
      title: "Anchor it to the wall",
      shown: all,
      instructions: [
        "Stand the piece in its final position and find a wall stud behind it.",
        "Screw one bracket of the anti-tip kit to the back of the top, and the other into the stud just below that height.",
        "Join them with the strap and pull it snug. The piece should not rock forward when you tug the top.",
      ],
      caution: `At ${frac(analysis.metrics.height, 1)} in. tall, this piece can be pulled over by a climbing child. Do not skip this step.`,
    });
  }

  // 6. Finishing.
  steps.push({
    ...base,
    kind: "finish",
    title: `Finish: ${design.finish.summary.charAt(0).toLowerCase()}${design.finish.summary.slice(1)}`,
    shown: all,
    instructions: design.finish.steps,
    tip: "Test the finish on an offcut from this project first. The same stain looks different on every board.",
    caution: "Oily rags can self-ignite. Lay them flat outdoors to dry before throwing them away.",
  });

  return steps.map((s, i) => ({ ...s, n: i + 1, shown: s.kind === "assemble" || s.shown.length ? s.shown : [] }));
}

function deriveTools(design: Design, ctx: Ctx, cut: CutList): Plan["tools"] {
  const set = new Set<Tool>(["tape_measure", "speed_square", "drill_driver", "orbital_sander"]);
  for (const t of design.tools) set.add(t);
  const methods = new Set(ctx.joints.map((j) => j.joint.method));
  if (methods.has("pocket_screw")) set.add("pocket_hole_jig");
  if (methods.has("dowel")) set.add("doweling_jig");
  if (methods.has("dado") || methods.has("rabbet")) set.add("router");
  if (methods.has("mortise_tenon")) set.add("chisels");
  if (methods.has("brad_nail")) set.add("brad_nailer");
  if (ctx.joints.some((j) => j.joint.glue) || cut.groups.some((g) => g.boardsPerPart > 1)) set.add("clamps");
  if (cut.sheets.length) set.add("circular_saw");
  if (cut.boards.length && !set.has("miter_saw") && !set.has("circular_saw")) set.add("circular_saw");
  if (cut.groups.some((g) => g.shape === "disc")) set.add("jigsaw");
  if (design.category === "wall_shelf") set.add("level");
  const order = Object.keys(TOOL_INFO) as Tool[];
  return order.filter((t) => set.has(t)).map((id) => ({ id, ...TOOL_INFO[id] }));
}

export function buildPlan(input: Design): Plan | { rejected: Analysis } {
  const { analysis, ctx } = analyzeDesign(input);
  if (!ctx || !analysis.accepted) return { rejected: analysis };
  // The booklet always reports the size the parts actually add up to.
  const design: Design = {
    ...input,
    overall: {
      width: Math.round(analysis.metrics.width * 16) / 16,
      depth: Math.round(analysis.metrics.depth * 16) / 16,
      height: Math.round(analysis.metrics.height * 16) / 16,
    },
  };
  const cut = buildCutList(ctx);
  const shopping = buildShopping(design, ctx, cut, analysis.metrics.needsAnchor);
  const steps = buildSteps(design, ctx, cut, analysis);
  return {
    v: 1,
    design,
    analysis,
    cut,
    shopping,
    steps,
    tools: deriveTools(design, ctx, cut),
    facts: {
      parts: design.parts.length,
      uniqueParts: cut.groups.length,
      joints: ctx.joints.length,
      boards: cut.boards.length,
      sheets: cut.sheets.length,
      hours: design.estimatedHours,
    },
  };
}

export const isPlan = (x: Plan | { rejected: Analysis }): x is Plan => "v" in x;

export function planSummary(plan: Plan): string {
  const d = plan.design;
  return `${d.title}: ${frac(d.overall.width)} W × ${frac(d.overall.depth)} D × ${frac(d.overall.height)} H in., ${plural(plan.facts.parts, "part")}, ${plural(plan.steps.length, "step")}.`;
}

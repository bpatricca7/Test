import type { Plan } from "./build";
import { frac, plural, usd } from "./format";

/**
 * The handful of numbers that sum a plan up. Kept with a changed plan so its
 * page can show what the change did, even after the earlier plan is deleted.
 */
export interface PlanFacts {
  title: string;
  width: number;
  depth: number;
  height: number;
  parts: number;
  joints: number;
  low: number;
  high: number;
  hours: number;
  score: number;
  /** Species used, most parts first, and the finish colour. */
  wood: string;
  color: string;
}

export function factsOf(plan: Plan): PlanFacts {
  const d = plan.design;
  const count = new Map<string, number>();
  for (const p of d.parts) if (p.species !== "premade") count.set(p.species, (count.get(p.species) ?? 0) + 1);
  const wood = [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([s]) => s.replace(/_/g, " "))
    .join(" + ");
  return {
    title: d.title,
    width: d.overall.width,
    depth: d.overall.depth,
    height: d.overall.height,
    parts: plan.facts.parts,
    joints: plan.facts.joints,
    low: plan.shopping.low,
    high: plan.shopping.high,
    hours: d.estimatedHours,
    score: plan.analysis.score,
    wood,
    color: d.finish.colorHex,
  };
}

export interface FactRow {
  label: string;
  before: string;
  after: string;
  changed: boolean;
  /** Set on the colour line, so it can be shown as a swatch and not only as a code. */
  color?: boolean;
}

/** Before and after, line by line, ready to show. */
export function compareFacts(before: PlanFacts, after: PlanFacts): FactRow[] {
  const size = (f: PlanFacts) => `${frac(f.width)} × ${frac(f.depth)} × ${frac(f.height)} in.`;
  const rows: [string, (f: PlanFacts) => string][] = [
    ["Name", (f) => f.title],
    ["Size (W × D × H)", size],
    ["Wood", (f) => f.wood || "—"],
    ["Finish colour", (f) => f.color.toUpperCase()],
    ["Parts", (f) => `${plural(f.parts, "part")}, ${plural(f.joints, "joint")}`],
    ["Materials", (f) => `${usd(f.low)}–${usd(f.high)} est.`],
    ["Build time", (f) => `About ${f.hours} hours`],
    ["Structure score", (f) => `${f.score}/100`],
  ];
  return rows.map(([label, show]) => {
    const b = show(before);
    const a = show(after);
    return { label, before: b, after: a, changed: a !== b, ...(label === "Finish colour" ? { color: true } : {}) };
  });
}

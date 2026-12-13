import { buildPlan, isPlan } from "../lib/plan/build";
import { SAMPLES } from "../lib/samples";
import { frac, money } from "../lib/plan/format";

const only = process.argv[2];
for (const [name, fn] of Object.entries(SAMPLES)) {
  if (only && name !== only) continue;
  const plan = buildPlan(fn());
  if (!isPlan(plan)) { console.log(name, "REJECTED"); continue; }
  console.log(`\n=== ${plan.design.title} — ${money(plan.shopping.total)} (${plan.shopping.low}-${plan.shopping.high}) ${JSON.stringify(plan.facts)}`);
  for (const g of plan.cut.groups) console.log(`  ${g.label} ×${g.qty} ${g.name} — ${g.stock} ${g.species} ${frac(g.length)} × ${frac(g.width)} × ${frac(g.thickness)} ${g.notes.join(" | ")}`);
  for (const b of plan.cut.boards) console.log(`  BOARD ${b.stock} ${b.species} ${b.length}: ${b.cuts.map(c => c.label + ":" + frac(c.length)).join(", ")} waste ${frac(b.waste)}`);
  for (const s of plan.cut.sheets) console.log(`  SHEET ${s.stock} ${s.species} ${s.width}x${s.length}: ${s.rects.map(r => `${r.label}@${frac(r.x)},${frac(r.y)} ${frac(r.w)}x${frac(r.h)}`).join("; ")} yield ${(s.yield*100).toFixed(0)}%`);
  for (const i of plan.shopping.items) console.log(`  $ [${i.section}] ${i.qty} ${i.unit} — ${i.name} — ${money(i.total)} — ${i.detail} — q="${i.query}"`);
  if (only) for (const s of plan.steps) console.log(`  STEP ${s.n} [${s.kind}] ${s.title}\n     - ${s.instructions.join("\n     - ")}\n     fasteners: ${s.fasteners.map(f => f.count + "× " + f.label).join("; ")}\n     notes: ${s.notes.join(" || ")}`);
  console.log("  tools:", plan.tools.map(t => t.label).join(", "));
}

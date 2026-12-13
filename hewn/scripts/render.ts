import { writeFileSync, mkdirSync } from "node:fs";
import { buildPlan, isPlan } from "../lib/plan/build";
import { SAMPLES } from "../lib/samples";
import { renderScene, sceneToSvg } from "../lib/render/iso";

const out = process.argv[2] ?? "/tmp/claude-0/s/452121970122/scratchpad/render";
mkdirSync(out, { recursive: true });
const cells: string[] = [];
for (const [slug, fn] of Object.entries(SAMPLES)) {
  const plan = buildPlan(fn());
  if (!isPlan(plan)) continue;
  const d = plan.design;
  const wood = sceneToSvg(renderScene(d.parts, { style: "wood", finish: d.finish.colorHex, dims: true }), { width: 640 });
  const line = sceneToSvg(renderScene(d.parts, { style: "line", explode: 1, labels: plan.cut.labelOf, labelMode: "groups" }), { width: 640 });
  const asm = plan.steps.filter((s) => s.kind === "assemble");
  const mid = asm[Math.min(1, asm.length - 1)];
  const step = sceneToSvg(renderScene(d.parts, { style: "line", only: mid.shown, focus: mid.focus, lift: 5, labels: plan.cut.labelOf, labelMode: "focus" }), { width: 640 });
  writeFileSync(`${out}/${slug}-wood.svg`, wood);
  cells.push(`<h2>${d.title}</h2><div class="row">${wood}${line}${step}</div>`);
}
writeFileSync(`${out}/index.html`, `<!doctype html><style>body{background:#F3EEE3;font-family:sans-serif;margin:20px}.row{display:flex;gap:12px}.row svg{background:#FBF8F1;border:1px solid #ddd;width:33%;height:auto}</style>${cells.join("")}`);
console.log("wrote", out);

import { analyze, feedbackFor } from "../lib/physics/analyze";
import * as S from "../lib/samples";

const only = process.argv[2];
for (const [name, fn] of Object.entries(S.SAMPLES)) {
  if (only && name !== only) continue;
  const d = fn();
  const a = analyze(d);
  console.log(`\n=== ${name}: ${d.title} — accepted=${a.accepted} score=${a.score} (${a.verdict})`);
  console.log(JSON.stringify(a.metrics));
  for (const c of a.checks) {
    console.log(`  [${c.level}] ${c.group}: ${c.title}${c.value ? ` (${c.value})` : ""}\n        ${c.detail}${c.fix ? `\n        FIX: ${c.fix}` : ""}`);
  }
}

import { SPECIES_INFO } from "../plan/catalog";
import { frac } from "../plan/format";
import type { Ctx, Level } from "./context";

/**
 * Seasonal wood movement.
 *
 * Solid wood swells and shrinks across its grain as indoor humidity swings
 * (roughly ±2% moisture content through the year) but barely moves along it.
 * A wide solid panel locked to something that does not move with it will
 * crack or tear its fasteners out. Plywood and MDF are dimensionally stable.
 */

const SEASONAL_MC_SWING = 4; // percent, winter heating to humid summer

export function analyzeMovement(ctx: Ctx) {
  let worst = 0;
  let anyWide = false;

  for (const p of ctx.parts) {
    if (!p.solid || p.rotated) continue;
    const across = p.wi;
    const width = p.max[across] - p.min[across];
    if (width < 5.4) continue;
    anyWide = true;
    const coef = SPECIES_INFO[p.part.species].shrink;
    const free = width * coef * SEASONAL_MC_SWING;

    // Rigid joints to parts that do not move with this panel pin it at those positions.
    let lo = Infinity;
    let hi = -Infinity;
    const culprits = new Set<string>();
    const jointIds: string[] = [];
    for (const n of ctx.neighbors.get(p.id) ?? []) {
      const j = n.joint;
      if (!j || !j.touching || !j.rigid) continue;
      const o = n.other;
      // A solid panel of similar depth whose own cross-grain runs the same way moves along with it.
      const movesAlong = o.solid && o.li !== across && o.max[across] - o.min[across] >= 0.8 * width;
      // Solid wood with its grain running the same way swells and shrinks in step.
      const sameGrain = o.solid && o.li === p.li;
      if (movesAlong || sameGrain) continue;
      // Fasteners sit in from the edges of the contact patch.
      const ext = n.contact.max[across] - n.contact.min[across];
      const inset = Math.min(0.75, ext / 4);
      lo = Math.min(lo, n.contact.min[across] + inset);
      hi = Math.max(hi, n.contact.max[across] - inset);
      culprits.add(o.part.name);
      jointIds.push(j.id);
    }
    const restrained = hi > lo ? hi - lo : 0;
    const locked = restrained * coef * SEASONAL_MC_SWING;
    worst = Math.max(worst, locked);
    if (locked <= 0.062) continue;
    const level: Level = locked > 0.11 ? "fail" : "warn";
    ctx.add({
      id: `move-${p.id}`,
      group: "movement",
      level,
      title: `${p.part.name}: ${level === "fail" ? "will crack as the seasons change" : "restrained across the grain"}`,
      detail: `This ${frac(width, 4)} in. wide solid ${SPECIES_INFO[p.part.species].label.toLowerCase()} panel wants to move about ${frac(free, 32)} in. between winter and summer, but rigid joints to ${[...culprits].slice(0, 3).join(", ")} pin it across ${frac(restrained, 4)} in. of that width (${frac(locked, 32)} in. of locked-in movement).`,
      value: `${locked.toFixed(2)} in.`,
      parts: [p.id],
      joints: jointIds,
      fix: "Attach it with figure8, z_clip or slotted_screw joints so it can slide, or make the panel from plywood, which does not move.",
    });
  }

  ctx.metrics.lockedMovement = worst;
  if (anyWide && worst <= 0.062) {
    ctx.add({
      id: "movement-ok",
      group: "movement",
      level: "pass",
      title: "Solid panels are free to move with the seasons",
      detail:
        worst > 0.005
          ? `The most any wide solid board is restrained is ${frac(worst, 64)} in. of seasonal movement, well inside what the wood can absorb.`
          : "Wide solid boards are held with fasteners that let them swell and shrink, or only along one line.",
    });
  }
}

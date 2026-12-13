import { frac } from "../plan/format";
import type { Ctx, Level } from "./context";
import { convexHull, type RPart } from "./geometry";
import { momentCapacity } from "./joints";

/**
 * Racking (will it wobble or fold sideways?) and tip-over (will it fall?).
 */

const DIR_NAME = ["side to side", "front to back"];

const isPanelAlong = (p: RPart, d: number) => {
  // A wide, upright panel resists racking in its own plane.
  const other = d === 0 ? 1 : 0;
  const along = p.max[d] - p.min[d];
  const thick = p.max[other] - p.min[other];
  const tall = p.max[2] - p.min[2];
  return !p.rotated && along >= 6 && along >= 4 * thick && tall >= 4 && along >= tall * 0.14;
};

export function analyzeRacking(ctx: Ctx) {
  const feet = ctx.ground;
  if (!feet.length) return;
  const H = ctx.bbox.max[2] - ctx.bbox.min[2];
  if (H < 6) return;
  const lateral = ctx.loads.lateral;

  for (const d of [0, 1]) {
    const other = d === 0 ? 1 : 0;
    const span = ctx.bbox.max[d] - ctx.bbox.min[d];

    // 1. A shear panel (back, or a full side) locks this direction outright.
    const panel = ctx.parts.find((p) => {
      if (p.rotated || p.part.species === "premade") return false;
      const thinAxis = [0, 1, 2].reduce((m, k) => (p.max[k] - p.min[k] < p.max[m] - p.min[m] ? k : m), 0);
      if (thinAxis !== other) return false;
      const along = p.max[d] - p.min[d];
      const tall = p.max[2] - p.min[2];
      if (along < Math.max(8, span * 0.4) || tall < Math.max(8, H * 0.35)) return false;
      const attached = new Set(
        (ctx.neighbors.get(p.id) ?? []).filter((n) => n.joint && n.joint.touching && !n.joint.loose).map((n) => n.other.id),
      );
      if (attached.size < 2) return false;
      // A panel only braces the piece if it reaches down to the feet. A cabinet
      // box perched on legs still racks in the "soft storey" below it.
      const reachesFloor = p.min[2] - ctx.bbox.min[2] <= Math.max(2, 0.12 * H);
      const holdsEveryFoot = feet.every((f) => f.id === p.id || attached.has(f.id) || isPanelAlong(f, d));
      return reachesFloor || holdsEveryFoot;
    });
    if (panel) {
      ctx.add({
        id: `rack-${d}`,
        group: "stability",
        level: "pass",
        title: `Braced ${DIR_NAME[d]}`,
        detail: `${panel.part.name} works as a shear panel: fastened to the parts around it, it stops the frame from folding ${DIR_NAME[d]}.`,
        parts: [panel.id],
      });
      ctx.metrics[`rack${d}`] = 0.1;
      continue;
    }

    // 2. A diagonal brace triangulates the frame.
    const brace = ctx.parts.find(
      (p) => p.rotated && p.part.role === "brace" && p.max[d] - p.min[d] > 4 && p.max[2] - p.min[2] > 4,
    );

    // 3. Otherwise each foot must resist through the moment capacity of its joints.
    // Only upright members can rack; plinths and runners lying on the floor cannot.
    const legFeet = feet.filter((f) => !isPanelAlong(f, d) && (f.li === 2 || f.part.species === "premade" || f.rotated));
    if (!legFeet.length) {
      ctx.add({
        id: `rack-${d}`,
        group: "stability",
        level: "pass",
        title: `Braced ${DIR_NAME[d]}`,
        detail: `The parts standing on the floor are stiff in their own plane, so the piece cannot rack ${DIR_NAME[d]}.`,
      });
      ctx.metrics[`rack${d}`] = 0.1;
      continue;
    }
    if (brace) {
      ctx.add({
        id: `rack-${d}`,
        group: "stability",
        level: "pass",
        title: `Triangulated ${DIR_NAME[d]}`,
        detail: `${brace.part.name} forms a triangle with the frame; triangles cannot change shape without something breaking.`,
        parts: [brace.id],
      });
      ctx.metrics[`rack${d}`] = 0.15;
      continue;
    }

    // Every upright shares the push. Each contributes the sideways force its
    // joints can hold before they start to open: moment capacity ÷ lever arm.
    let resistance = 0;
    let weakest: { foot: RPart; force: number; cap: number; arm: number } | null = null;
    for (const f of legFeet) {
      let cap = 0;
      const heights: number[] = [];
      for (const n of ctx.neighbors.get(f.id) ?? []) {
        const j = n.joint;
        if (!j || !j.touching || j.loose) continue;
        const c = n.contact;
        let m = 0;
        if (c.axis === 2) m = momentCapacity(j, d);
        else if (c.axis === d) m = momentCapacity(j, 2);
        else m = Math.max(momentCapacity(j, 2), momentCapacity(j, d));
        // A rail only helps in this direction if it runs along it (or is a wide panel/top).
        const o = n.other;
        const runsAlong = o.li === d || o.max[d] - o.min[d] >= 6;
        if (!runsAlong) m *= 0.25;
        if (m > 0) {
          cap += m;
          heights.push((c.min[2] + c.max[2]) / 2);
        }
      }
      const top = heights.length ? Math.max(...heights) : f.max[2];
      const low = heights.length ? Math.min(...heights) : top;
      const twoLevel = top - low > 0.25 * (f.max[2] - f.min[2]);
      const arm = Math.max(1, (top - f.min[2]) * (twoLevel ? 0.5 : 1));
      const force = cap / arm;
      resistance += force;
      if (!weakest || force < weakest.force) weakest = { foot: f, force, cap, arm };
    }
    if (!weakest) continue;
    const util = resistance > 0 ? lateral / resistance : Infinity;
    ctx.metrics[`rack${d}`] = util;
    let level: Level = "pass";
    if (util > 1.2) level = "fail";
    else if (util > 0.85) level = "warn";
    const pct = Number.isFinite(util) ? `${Math.round(util * 100)}%` : "no resistance";
    ctx.add({
      id: `rack-${d}`,
      group: "stability",
      level,
      title:
        level === "pass"
          ? `Resists wobble ${DIR_NAME[d]}`
          : level === "warn"
            ? `May wobble ${DIR_NAME[d]}`
            : `Will rack ${DIR_NAME[d]}`,
      detail: Number.isFinite(util)
        ? `A ${lateral} lb sideways push is shared by ${legFeet.length} uprights. Their joints can hold about ${Math.round(resistance)} lb before the frame starts to fold (each joint works on a ${frac(weakest.arm, 2)} in. lever arm and can resist roughly ${Math.round(weakest.cap)} lb·in at ${weakest.foot.part.name}).`
        : `Nothing connected to the legs can resist a sideways push ${DIR_NAME[d]}: their joints have no lever arm in this direction.`,
      value: pct,
      parts: [weakest.foot.id],
      fix:
        level === "pass"
          ? undefined
          : `Add an apron or stretcher running ${d === 0 ? "left to right" : "front to back"} into each leg, use a wider apron (the lever arm is the apron height), add a second fastener row or corner braces, or close the frame with a back panel.`,
    });
  }
}

export function analyzeTipping(ctx: Ctx) {
  const feet = ctx.ground;
  if (!feet.length) return;
  const cat = ctx.design.category;
  if (cat === "wall_shelf") return;

  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const p of ctx.parts) {
    cx += p.center[0] * p.weight;
    cy += p.center[1] * p.weight;
    cz += p.center[2] * p.weight;
  }
  const W = ctx.weight || 1;
  cx /= W;
  cy /= W;
  cz /= W;

  const pts: [number, number][] = [];
  for (const f of feet) {
    pts.push([f.min[0], f.min[1]], [f.max[0], f.min[1]], [f.max[0], f.max[1]], [f.min[0], f.max[1]]);
  }
  const hull = convexHull(pts);
  if (hull.length < 3) return;

  // Distance from the centre of gravity to every edge of the footprint.
  let dMin = Infinity;
  const edges: { a: [number, number]; b: [number, number]; nx: number; ny: number; dist: number }[] = [];
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const l = Math.hypot(ex, ey) || 1;
    // Outward normal for a counter-clockwise hull.
    const nx = ey / l;
    const ny = -ex / l;
    const dist = -((cx - a[0]) * nx + (cy - a[1]) * ny);
    edges.push({ a, b, nx, ny, dist });
    dMin = Math.min(dMin, dist);
  }
  const tipAngle = (Math.atan2(Math.max(0, dMin), Math.max(0.1, cz)) * 180) / Math.PI;
  ctx.metrics.tipAngle = tipAngle;
  ctx.metrics.cgHeight = cz;

  const H = ctx.bbox.max[2] - ctx.bbox.min[2];
  const storage = ["bookshelf", "cabinet", "dresser", "media_console", "nightstand"].includes(cat);
  const hasAnchor = ctx.design.extras.some((e) => /anti[- ]?tip|anchor|wall strap|furniture strap/i.test(`${e.name} ${e.purpose}`));
  const needsAnchor = storage && H >= 27;
  ctx.metrics.needsAnchor = needsAnchor ? 1 : 0;

  let level: Level = "pass";
  let fix: string | undefined;
  if (tipAngle < 10) {
    level = needsAnchor || hasAnchor ? "info" : "fail";
    fix = needsAnchor || hasAnchor ? undefined : "Widen or deepen the base, move the legs outward, or lower the heavy parts.";
  } else if (tipAngle < 15 && !storage) level = "warn";
  ctx.add({
    id: "tip-angle",
    group: "stability",
    level,
    title:
      tipAngle >= 15
        ? "Stands firmly on its footprint"
        : tipAngle >= 10
          ? "Stable, with a modest margin"
          : "Top-heavy: must be anchored to the wall",
    detail: `Weighs about ${Math.round(W)} lb with its centre of gravity ${frac(cz, 2)} in. off the floor and ${frac(Math.max(0, dMin), 2)} in. inside the nearest edge of its footprint. It would have to tilt ${tipAngle.toFixed(0)}° before it goes over (10° is the usual minimum).`,
    value: `${tipAngle.toFixed(0)}°`,
    fix,
  });

  if (needsAnchor) {
    ctx.add({
      id: "anchor",
      group: "stability",
      level: "info",
      title: "Anchor this piece to the wall",
      detail: `Storage furniture ${frac(H, 2)} in. tall can be pulled over by a climbing child or a loaded open drawer. An anti-tip strap screwed into a wall stud is included in the hardware list and the final step.`,
    });
  }

  // Someone sits or leans on the worst overhanging edge.
  const edgeLoad = ctx.loads.edgeLoad;
  const tops = ctx.parts.filter((p) => ["top", "seat"].includes(p.part.role) && p.ti === 2);
  if (!tops.length || needsAnchor) return;
  let worst: { fs: number; over: number; part: RPart } | null = null;
  for (const e of edges) {
    for (const t of tops) {
      // How far this surface reaches beyond the footprint edge.
      let over = -Infinity;
      for (const [px, py] of [
        [t.min[0], t.min[1]],
        [t.max[0], t.min[1]],
        [t.max[0], t.max[1]],
        [t.min[0], t.max[1]],
      ]) {
        over = Math.max(over, (px - e.a[0]) * e.nx + (py - e.a[1]) * e.ny);
      }
      // A hand or hip on the edge bears about an inch in from it.
      const lever = over - 1;
      if (lever <= 0.25) continue;
      const fs = (W * e.dist) / (edgeLoad * lever);
      if (!worst || fs < worst.fs) worst = { fs, over, part: t };
    }
  }
  if (!worst) {
    ctx.add({
      id: "tip-edge",
      group: "stability",
      level: "pass",
      title: "Cannot be tipped by loading an edge",
      detail: "No surface overhangs the footprint by more than an inch or so, so weight on any edge still lands inside the legs.",
    });
    return;
  }
  ctx.metrics.edgeTipSafety = worst.fs;
  const lvl: Level = worst.fs >= 1.5 ? "pass" : worst.fs >= 1 ? "warn" : "fail";
  ctx.add({
    id: "tip-edge",
    group: "stability",
    level: lvl,
    title:
      lvl === "pass"
        ? "Stays put when someone leans on the edge"
        : lvl === "warn"
          ? "A heavy lean on the overhang could lift the far legs"
          : "Sitting on the overhang will flip it",
    detail: `${worst.part.part.name} overhangs the legs by ${frac(worst.over, 2)} in. With ${edgeLoad} lb on that edge, the piece's own weight resists tipping with a ${worst.fs.toFixed(1)}× margin.`,
    value: `${worst.fs.toFixed(1)}×`,
    parts: [worst.part.id],
    fix: lvl === "pass" ? undefined : `Move the legs to within ${Math.max(1, Math.floor(worst.over * Math.min(1, worst.fs) * 0.6))} in. of the edge, or shorten the overhang.`,
  });
}

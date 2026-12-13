import { MATTRESS, SPECIES_INFO } from "../plan/catalog";
import { frac, round } from "../plan/format";
import { addCarried, type Ctx, type Level } from "./context";
import type { RPart } from "./geometry";
import type { RJoint } from "./joints";

/**
 * Strength and stiffness.
 *
 * Every horizontal load-bearing surface is treated as a beam strip (Euler–
 * Bernoulli) spanning between the parts that actually hold it up. Supports
 * are found from real contact geometry, not from part names, so a shelf that
 * the designer forgot to support simply shows up as a long span.
 *
 * Loads then flow down: surfaces → rails and aprons → legs, and each link in
 * that chain is checked on the way.
 */

const SURFACE_ROLES = new Set(["top", "seat", "shelf", "bottom", "slat", "drawer_bottom"]);

interface Sup {
  part: RPart;
  min: number[];
  max: number[];
  joint: RJoint | null;
  bearing: boolean;
}

interface Run {
  start: number;
  end: number;
  parts: Map<string, { sup: Sup; cover: number }>;
}

interface DirResult {
  system: "span" | "points" | "cantilever" | "none";
  d: number;
  L: number;
  a: number;
  sagU: number;
  sagP: number;
  ratioU: number;
  ratioP: number;
  util: number;
  runs: Run[];
  spans: number;
}

const isSurface = (p: RPart) => SURFACE_ROLES.has(p.part.role) && p.ti === 2 && !p.rotated && p.part.species !== "premade";

function unionLength(ivs: [number, number][]): number {
  if (!ivs.length) return 0;
  const s = [...ivs].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [lo, hi] = s[0];
  for (let i = 1; i < s.length; i++) {
    if (s[i][0] <= hi) hi = Math.max(hi, s[i][1]);
    else {
      total += hi - lo;
      [lo, hi] = s[i];
    }
  }
  return total + (hi - lo);
}

/** Parts that hold `p` up. */
export function supportsOf(ctx: Ctx, p: RPart): Sup[] {
  const grounded = ctx.groundedWithout(p.id);
  const dp = ctx.depth.get(p.id) ?? 99;
  const sups: Sup[] = [];
  for (const n of ctx.neighbors.get(p.id) ?? []) {
    const s = n.other;
    const c = n.contact;
    if (c.kind === "none" || !grounded.has(s.id)) continue;
    const below = c.axis === 2 && s.center[2] < p.center[2];
    const side =
      c.axis !== 2 &&
      !!n.joint &&
      n.joint.touching &&
      n.joint.shear > 0 &&
      (ctx.depth.get(s.id) ?? 99) <= dp;
    if (!below && !side) continue;
    sups.push({ part: s, min: c.min, max: c.max, joint: n.joint, bearing: below });
  }
  return sups;
}

function findRuns(p: RPart, sups: Sup[], d: number, c: number, thresh: number): Run[] {
  const L = p.max[d] - p.min[d];
  const W = p.max[c] - p.min[c];
  const n = Math.min(480, Math.max(16, Math.ceil(L / 0.25)));
  const step = L / n;
  const runs: Run[] = [];
  let cur: Run | null = null;
  for (let i = 0; i <= n; i++) {
    const pos = p.min[d] + i * step;
    const ivs: [number, number][] = [];
    const hit: { sup: Sup; cover: number }[] = [];
    for (const s of sups) {
      if (pos < s.min[d] - 0.2 || pos > s.max[d] + 0.2) continue;
      let lo = Math.max(s.min[c], p.min[c]);
      let hi = Math.min(s.max[c], p.max[c]);
      if (hi - lo < 0.25) {
        const mid = (lo + hi) / 2;
        lo = Math.max(p.min[c], mid - 0.125);
        hi = Math.min(p.max[c], mid + 0.125);
      }
      if (hi > lo) {
        ivs.push([lo, hi]);
        hit.push({ sup: s, cover: hi - lo });
      }
    }
    const coverage = W > 0 ? unionLength(ivs) / W : 0;
    if (coverage >= thresh && hit.length) {
      if (!cur) cur = { start: pos, end: pos, parts: new Map() };
      cur.end = pos;
      for (const h of hit) {
        const prev = cur.parts.get(h.sup.part.id);
        if (!prev || h.cover > prev.cover) cur.parts.set(h.sup.part.id, h);
      }
    } else if (cur) {
      runs.push(cur);
      cur = null;
    }
  }
  if (cur) runs.push(cur);
  return runs;
}

interface SurfaceLoad {
  /** Sustained pressure, psi. */
  q: number;
  /** Short-term concentrated load, lb. */
  point: number;
  /** Multiplier on point-load stress for impact (sitting down). */
  dynamic: number;
  label: string;
}

function surfaceLoad(ctx: Ctx, p: RPart, slatFill: number): SurfaceLoad {
  const L = ctx.loads;
  const cat = ctx.design.category;
  const role = p.part.role;
  const seating = cat === "bench" || cat === "stool" || cat === "chair";
  const narrow = p.part.width < 6;
  if (cat === "bed" && (role === "slat" || role === "top" || role === "seat")) {
    const m = MATTRESS[ctx.design.mattress ?? "queen"] ?? MATTRESS.queen;
    const q = (m.load * 1.3) / (m.w * m.l) / Math.max(0.2, slatFill);
    // A mattress spreads a knee or an elbow across about three slats and cushions the impact.
    return { q, point: role === "slat" ? 75 : 250, dynamic: 1.25, label: `${m.load} lb sleeping load` };
  }
  if (role === "seat" || (seating && role === "top")) {
    return { q: 20 / 144, point: narrow ? L.seatPoint / 2 || 150 : L.seatPoint || 300, dynamic: 1.5, label: "a 300 lb person sitting down" };
  }
  if (role === "top") {
    return { q: L.topPsf / 144, point: L.topPoint, dynamic: 1, label: `${L.topPsf} psf plus a ${L.topPoint} lb lean` };
  }
  if (role === "slat") {
    const point = seating ? (L.seatPoint || 300) / 2 : 50;
    return { q: L.shelfPsf / 144 / Math.max(0.2, slatFill), point, dynamic: seating ? 1.5 : 1, label: `${L.shelfPsf} psf` };
  }
  if (role === "drawer_bottom") return { q: 15 / 144, point: 0, dynamic: 1, label: "15 psf of drawer contents" };
  return { q: L.shelfPsf / 144, point: cat === "bookshelf" ? 0 : 50, dynamic: 1, label: `${L.shelfPsf} psf of contents` };
}

function evalDir(ctx: Ctx, p: RPart, sups: Sup[], d: number, c: number, load: SurfaceLoad, stiffI: number): DirResult {
  const sp = SPECIES_INFO[p.part.species];
  const along = p.li === d || p.part.shape === "disc";
  const E = sp.E * (along ? 1 : sp.crossE);
  // Slats work as a set: one weak board sheds load to its neighbours (the
  // repetitive-member and flat-use allowances used for decking).
  const Fb = sp.Fb * (along ? 1 : sp.crossFb) * (p.part.role === "slat" ? 1.25 : 1);
  const b = p.max[c] - p.min[c];
  const t = p.part.thickness;
  const I = (b * t ** 3) / 12 + stiffI;
  const S = I / (t / 2);
  const area = (p.max[0] - p.min[0]) * (p.max[1] - p.min[1]);
  const q = load.q + p.weight / Math.max(1, area);
  const w = q * b;

  let runs = findRuns(p, sups, d, c, 0.5);
  let system: DirResult["system"] = "none";
  if (runs.length >= 2) system = "span";
  else if (runs.length === 1) system = "cantilever";
  else {
    runs = findRuns(p, sups, d, c, 0.02);
    if (runs.length >= 2) system = "points";
    else if (runs.length === 1) system = "cantilever";
  }
  const res: DirResult = { system, d, L: 0, a: 0, sagU: 0, sagP: 0, ratioU: Infinity, ratioP: Infinity, util: 0, runs, spans: 0 };
  if (system === "none") return res;

  let L = 0;
  for (let i = 1; i < runs.length; i++) L = Math.max(L, runs[i].start - runs[i - 1].end);
  const a = Math.max(runs[0].start - p.min[d], p.max[d] - runs[runs.length - 1].end);
  res.L = L;
  res.a = a;
  res.spans = Math.max(0, runs.length - 1);

  let sagU = 0;
  let sagP = 0;
  // Sustained stress is held against the full allowable; a person leaning or
  // sitting lasts minutes, and wood carries about 1.6× more for short loads.
  let stressU = 0;
  let stressT = 0;
  let ratioU = Infinity;
  let ratioP = Infinity;
  if (L > 0.5) {
    const continuity = res.spans >= 2 ? 0.55 : 1;
    sagU = (sp.creep * 5 * w * L ** 4 * continuity) / (384 * E * I);
    // A point load spreads sideways into the strip. Across the grain the stiff
    // long-grain direction spreads it much further.
    const bEff = Math.min(b, along ? 0.6 * L + 4 : 2 * L + 6);
    const Ieff = (bEff * t ** 3) / 12 + stiffI;
    // A board running over a middle support shares a point load with the next span.
    const contP = res.spans >= 2 ? 0.72 : 1;
    const contM = res.spans >= 2 ? 0.82 : 1;
    sagP = (contP * load.point * L ** 3) / (48 * E * Ieff);
    stressU = (w * L * L) / 8 / S;
    stressT = stressU + (contM * load.dynamic * load.point * L) / 4 / (Ieff / (t / 2));
    ratioU = sagU > 1e-6 ? L / sagU : Infinity;
    ratioP = sagP > 1e-6 ? L / sagP : Infinity;
  }
  if (a > 1) {
    const sagUc = (sp.creep * w * a ** 4) / (8 * E * I);
    const Pc = Math.min(load.point, ctx.loads.edgeLoad);
    const bEff = Math.min(b, along ? 2 * a + 4 : 4 * a + 6);
    const Ieff = (bEff * t ** 3) / 12 + stiffI;
    const sagPc = (Pc * a ** 3) / (3 * E * Ieff);
    const stressUc = (w * a * a) / 2 / S;
    const stressTc = stressUc + (load.dynamic * Pc * a) / (Ieff / (t / 2));
    if (sagUc > sagU) {
      sagU = sagUc;
    }
    if (sagPc > sagP) sagP = sagPc;
    ratioU = Math.min(ratioU, sagUc > 1e-6 ? (2 * a) / sagUc : Infinity);
    ratioP = Math.min(ratioP, sagPc > 1e-6 ? (2 * a) / sagPc : Infinity);
    stressU = Math.max(stressU, stressUc);
    stressT = Math.max(stressT, stressTc);
  }
  res.sagU = sagU;
  res.sagP = sagP;
  res.ratioU = ratioU;
  res.ratioP = ratioP;
  res.util = Math.max(stressU / Fb, stressT / (1.6 * Fb));
  return res;
}

const RANK: Record<DirResult["system"], number> = { span: 3, points: 2, cantilever: 1, none: 0 };

function grade(r: { ratioU: number; ratioP: number; util: number; sagU: number; sagP: number }): Level {
  let level: Level = "pass";
  const bump = (l: Level) => {
    if (l === "fail" || (l === "warn" && level !== "fail")) level = l;
  };
  if (r.sagU > 0.03) {
    if (r.ratioU < 180) bump("fail");
    else if (r.ratioU < 300) bump("warn");
  }
  if (r.sagP > 0.06) {
    if (r.ratioP < 70) bump("fail");
    else if (r.ratioP < 120) bump("warn");
  }
  if (r.util > 1) bump("fail");
  else if (r.util > 0.85) bump("warn");
  return level;
}

export function analyzeSurfaces(ctx: Ctx) {
  const surfaces = ctx.parts.filter(isSurface);
  if (!surfaces.length) return;

  // Share of the slatted area that is actually wood (the rest is gap).
  const slats = surfaces.filter((s) => s.part.role === "slat");
  let slatFill = 1;
  if (slats.length > 1) {
    const x0 = Math.min(...slats.map((s) => s.min[0]));
    const x1 = Math.max(...slats.map((s) => s.max[0]));
    const y0 = Math.min(...slats.map((s) => s.min[1]));
    const y1 = Math.max(...slats.map((s) => s.max[1]));
    const wood = slats.reduce((a, s) => a + (s.max[0] - s.min[0]) * (s.max[1] - s.min[1]), 0);
    slatFill = Math.min(1, wood / Math.max(1, (x1 - x0) * (y1 - y0)));
  }

  interface Row {
    sig: string;
    level: Level;
    parts: RPart[];
    r: DirResult & { sagUAll: number; sagPAll: number };
    load: SurfaceLoad;
    stiff: boolean;
  }
  const rows: Row[] = [];
  let worstSag = 0;
  let worstRatio = Infinity;
  let liveTotal = 0;
  let maxPoint = 0;

  const roleCount = new Map<string, number>();
  for (const p of surfaces) roleCount.set(p.part.role, (roleCount.get(p.part.role) ?? 0) + 1);

  for (const p of surfaces) {
    const sups = supportsOf(ctx, p);
    const load = surfaceLoad(ctx, p, p.part.role === "slat" ? slatFill : 1);
    const area = (p.max[0] - p.min[0]) * (p.max[1] - p.min[1]);
    // The concentrated load lands on one surface at a time, so each of a set
    // of like surfaces passes down only its share of it.
    const total = load.q * area + p.weight + load.point / (roleCount.get(p.part.role) ?? 1);
    liveTotal += load.q * area;
    maxPoint = Math.max(maxPoint, load.point);

    if (!sups.length) {
      ctx.add({
        id: `support-${p.id}`,
        group: "strength",
        level: "fail",
        title: `${p.part.name} has nothing holding it up`,
        detail: `No grounded part touches the underside or a jointed edge of ${p.part.name}.`,
        parts: [p.id],
        fix: "Add cleats, aprons or side joints under this part, and make sure they touch it.",
      });
      continue;
    }

    // Stiffeners: boards fixed to this surface that do not reach the floor on their own.
    const grounded = ctx.groundedWithout(p.id);
    const sp = SPECIES_INFO[p.part.species];
    const stiff = [0, 0, 0];
    for (const n of ctx.neighbors.get(p.id) ?? []) {
      const s = n.other;
      if (grounded.has(s.id) || !n.joint || !n.joint.rigid || s.li === 2 || s.rotated) continue;
      const h = s.max[2] - s.min[2];
      const cAxis = s.li === 0 ? 1 : 0;
      const bw = s.max[cAxis] - s.min[cAxis];
      stiff[s.li] += ((bw * h ** 3) / 12) * (SPECIES_INFO[s.part.species].E / sp.E);
    }

    const u = p.li === 2 ? 0 : p.li;
    const v = u === 0 ? 1 : 0;
    const A = evalDir(ctx, p, sups, u, v, load, stiff[u]);
    const B = evalDir(ctx, p, sups, v, u, load, stiff[v]);

    let best = A;
    let other = B;
    if (RANK[B.system] > RANK[A.system] || (RANK[B.system] === RANK[A.system] && B.sagU + B.sagP < A.sagU + A.sagP)) {
      best = B;
      other = A;
    }
    let sagU = best.sagU;
    let sagP = best.sagP;
    let ratioU = best.ratioU;
    let ratioP = best.ratioP;
    let util = best.util;
    if (best.system === "points" && other.system === "points") {
      // Plate on corner supports: the two strip deflections add.
      sagU += other.sagU;
      sagP += other.sagP;
      const Lm = Math.max(best.L, other.L, 1);
      ratioU = sagU > 1e-6 ? Lm / sagU : Infinity;
      ratioP = sagP > 1e-6 ? Lm / sagP : Infinity;
      util = Math.max(util, other.util);
    } else if (best.system === "span" && other.system === "cantilever" && other.runs.length === 1) {
      // A third supported edge (e.g. a back panel) stiffens the plate.
      sagU *= 0.6;
      sagP *= 0.6;
      ratioU /= 0.6;
      ratioP /= 0.6;
    }
    if (best.system === "none") {
      ctx.add({
        id: `support-${p.id}`,
        group: "strength",
        level: "fail",
        title: `${p.part.name} is not properly supported`,
        detail: "Its supports do not form a span the engine can analyse.",
        parts: [p.id],
        fix: "Support the part along at least two opposite edges or at four corners.",
      });
      continue;
    }

    const level = grade({ ratioU, ratioP, util, sagU, sagP });
    worstSag = Math.max(worstSag, sagU);
    worstRatio = Math.min(worstRatio, ratioU);
    const sig = [p.part.role, p.part.species, p.part.thickness, round(p.part.width, 1), round(best.L, 0), round(best.a, 0), level].join("|");
    const existing = rows.find((r) => r.sig === sig);
    const merged = { ...best, sagU, sagP, ratioU, ratioP, util, sagUAll: sagU, sagPAll: sagP };
    if (existing) {
      existing.parts.push(p);
      if (sagU + sagP > existing.r.sagU + existing.r.sagP) existing.r = merged;
    } else rows.push({ sig, level, parts: [p], r: merged, load, stiff: stiff[best.d] > 0 });

    // Hand the load down to the supports of the governing direction.
    const runs = best.runs;
    const trib = runs.map((r, i) => {
      const before = i === 0 ? r.start - p.min[best.d] : (r.start - runs[i - 1].end) / 2;
      const after = i === runs.length - 1 ? p.max[best.d] - r.end : (runs[i + 1].start - r.end) / 2;
      return before + after + (r.end - r.start);
    });
    const tribSum = trib.reduce((a, b) => a + b, 0) || 1;
    runs.forEach((r, i) => {
      const share = (total * trib[i]) / tribSum;
      const cover = [...r.parts.values()].reduce((a, h) => a + h.cover, 0) || 1;
      for (const h of r.parts.values()) {
        const lb = (share * h.cover) / cover;
        addCarried(ctx, h.sup.part.id, p.id, lb);
        if (!h.sup.bearing && h.sup.joint) {
          const key = `shear:${h.sup.joint.id}`;
          ctx.metrics[key] = (ctx.metrics[key] ?? 0) + lb;
        }
      }
    });
  }

  for (const row of rows) {
    const p = row.parts[0];
    const r = row.r;
    const n = row.parts.length;
    const name = n > 1 ? `${p.part.name} (and ${n - 1} more like it)` : p.part.name;
    const spanTxt = r.L > 0.5 ? `${frac(r.L, 4)} in. span` : `${frac(r.a, 4)} in. overhang`;
    const sagTxt = `${r.sagU.toFixed(3)} in. long-term sag`;
    const flexTxt = row.load.point > 0 && r.sagP > 0.001 ? `, ${r.sagP.toFixed(2)} in. flex under ${row.load.point} lb` : "";
    const ratioTxt = Number.isFinite(r.ratioU) && r.sagU > 0.003 ? ` (L/${Math.round(r.ratioU)})` : "";
    const detail = `${spanTxt} carrying ${row.load.label}: ${sagTxt}${ratioTxt}${flexTxt}. Bending stress is ${Math.round(r.util * 100)}% of the allowable for ${SPECIES_INFO[p.part.species].label.toLowerCase()}.${row.stiff ? " The attached rail underneath is counted as a stiffener." : ""}`;
    let fix: string | undefined;
    if (row.level !== "pass") {
      const t = p.part.thickness;
      const targetL = r.L * Math.pow(Math.min(1, Math.max(0.2, Math.min(r.ratioU / 320, r.ratioP / 130, 0.85 / Math.max(r.util, 0.01)))), r.util > 0.85 ? 0.5 : 0.3);
      fix =
        r.L > 0.5
          ? `Shorten the unsupported span to about ${Math.floor(targetL)} in. with a centre support or divider, glue a 1×2 stiffener on edge under the front, or use thicker stock than ${frac(t)} in.`
          : `Reduce the overhang, or move the supports outward so no more than ${Math.max(2, Math.floor(r.a * 0.6))} in. cantilevers.`;
    }
    ctx.add({
      id: `sag-${p.id}`,
      group: "strength",
      level: row.level,
      title:
        row.level === "pass"
          ? `${name}: stiff enough`
          : row.level === "warn"
            ? `${name}: will flex noticeably`
            : `${name}: will sag or may break`,
      detail,
      value: `${r.sagU.toFixed(3)} in.`,
      parts: row.parts.map((x) => x.id),
      fix,
    });
  }

  ctx.metrics.maxSag = worstSag;
  ctx.metrics.minSagRatio = worstRatio;
  ctx.metrics.liveLoad = liveTotal + maxPoint;
}

/** Rails, aprons, cleats and beams that pick up load from surfaces. */
export function analyzeBeams(ctx: Ctx) {
  const beams = ctx.parts
    .filter((p) => p.li !== 2 && !p.rotated && !isSurface(p) && p.part.species !== "premade")
    .sort((a, b) => (ctx.depth.get(b.id) ?? 0) - (ctx.depth.get(a.id) ?? 0));

  let worst: { p: RPart; ratio: number; util: number; L: number; sag: number; load: number } | null = null;
  const flagged: string[] = [];

  for (const p of beams) {
    const carried = ctx.carried.get(p.id) ?? 0;
    if (carried < 2) continue;
    const loaders = ctx.loaders.get(p.id) ?? new Set<string>();
    const sups = supportsOf(ctx, p).filter((s) => !loaders.has(s.part.id));
    if (!sups.length) continue;
    const d = p.li;
    const len = p.max[d] - p.min[d];
    const ivs: { lo: number; hi: number; sup: Sup }[] = sups
      .map((s) => ({ lo: Math.max(p.min[d], s.min[d]), hi: Math.min(p.max[d], s.max[d]), sup: s }))
      .sort((a, b) => a.lo - b.lo);

    // Merge into support zones.
    const zones: { lo: number; hi: number; sups: Sup[] }[] = [];
    for (const iv of ivs) {
      const last = zones[zones.length - 1];
      if (last && iv.lo <= last.hi + 0.5) {
        last.hi = Math.max(last.hi, iv.hi);
        last.sups.push(iv.sup);
      } else zones.push({ lo: iv.lo, hi: iv.hi, sups: [iv.sup] });
    }
    let L = 0;
    for (let i = 1; i < zones.length; i++) L = Math.max(L, zones[i].lo - zones[i - 1].hi);
    const a = Math.max(zones[0].lo - p.min[d], p.max[d] - zones[zones.length - 1].hi);
    const total = carried + p.weight;

    if (L > 1 || a > 2) {
      const sp = SPECIES_INFO[p.part.species];
      const h = p.max[2] - p.min[2];
      const cAxis = d === 0 ? 1 : 0;
      const b = p.max[cAxis] - p.min[cAxis];
      const I = (b * h ** 3) / 12;
      const S = (b * h * h) / 6;
      const w = total / len;
      const creep = (1 + sp.creep) / 2;
      let sag = 0;
      let M = 0;
      let ratio = Infinity;
      if (L > 1) {
        sag = (creep * 5 * w * L ** 4) / (384 * sp.E * I);
        M = (w * L * L) / 8;
        ratio = sag > 1e-6 ? L / sag : Infinity;
      }
      if (a > 2) {
        const sagC = (creep * w * a ** 4) / (8 * sp.E * I);
        M = Math.max(M, (w * a * a) / 2);
        if (sagC > sag) sag = sagC;
        ratio = Math.min(ratio, sagC > 1e-6 ? (2 * a) / sagC : Infinity);
      }
      const util = M / S / sp.Fb;
      let level: Level = "pass";
      if (util > 1 || (sag > 0.04 && ratio < 180)) level = "fail";
      else if (util > 0.85 || (sag > 0.04 && ratio < 300)) level = "warn";
      if (!worst || util > worst.util || ratio < worst.ratio) worst = { p, ratio, util, L: Math.max(L, a), sag, load: total };
      if (level !== "pass") {
        flagged.push(p.id);
        ctx.add({
          id: `beam-${p.id}`,
          group: "strength",
          level,
          title: `${p.part.name}: ${level === "fail" ? "undersized for its load" : "close to its limit"}`,
          detail: `Carries about ${Math.round(total)} lb across ${frac(Math.max(L, a), 4)} in.: ${sag.toFixed(3)} in. of sag, bending stress at ${Math.round(util * 100)}% of allowable.`,
          value: `${Math.round(util * 100)}%`,
          parts: [p.id],
          fix: `Use a deeper board on edge (depth matters cubed: a ${frac(h + 2)} in. rail is ${round(((h + 2) / h) ** 3, 1)}× stiffer), or add a support near mid-span.`,
        });
      }
    }

    // Pass the load on.
    const trib = zones.map((z, i) => {
      const before = i === 0 ? z.lo - p.min[d] : (z.lo - zones[i - 1].hi) / 2;
      const after = i === zones.length - 1 ? p.max[d] - z.hi : (zones[i + 1].lo - z.hi) / 2;
      return before + after + (z.hi - z.lo);
    });
    const tribSum = trib.reduce((x, y) => x + y, 0) || 1;
    zones.forEach((z, zi) => {
      const each = (total * trib[zi]) / tribSum / z.sups.length;
      for (const s of z.sups) {
        addCarried(ctx, s.part.id, p.id, each);
        if (!s.bearing && s.joint) {
          const key = `shear:${s.joint.id}`;
          ctx.metrics[key] = (ctx.metrics[key] ?? 0) + each;
        }
      }
    });
  }

  if (worst && !flagged.includes(worst.p.id)) {
    ctx.add({
      id: "beams-ok",
      group: "strength",
      level: "pass",
      title: "Rails and aprons carry their load",
      detail: `Hardest-working rail is ${worst.p.part.name}: about ${Math.round(worst.load)} lb over ${frac(worst.L, 4)} in., ${worst.sag.toFixed(3)} in. of sag, ${Math.round(worst.util * 100)}% of allowable bending stress.`,
      value: `${Math.round(worst.util * 100)}%`,
      parts: [worst.p.id],
    });
  }
}

/** Vertical shear on the joints that hold shelves, aprons and rails. */
export function analyzeJointShear(ctx: Ctx) {
  let worst: { j: RJoint; demand: number; util: number } | null = null;
  for (const j of ctx.joints) {
    const demand = ctx.metrics[`shear:${j.id}`];
    if (!demand || j.shear <= 0) continue;
    const util = demand / j.shear;
    if (!worst || util > worst.util) worst = { j, demand, util };
    if (util > 0.9) {
      ctx.add({
        id: `shear-${j.id}`,
        group: "joinery",
        level: util > 1.15 ? "fail" : "warn",
        title: `${j.a.part.name} → ${j.b.part.name}: joint is ${util > 1.15 ? "overloaded" : "near its limit"}`,
        detail: `This joint (${j.summary}) carries about ${Math.round(demand)} lb straight down but is good for roughly ${Math.round(j.shear)} lb.`,
        value: `${Math.round(util * 100)}%`,
        joints: [j.id],
        parts: [j.a.id, j.b.id],
        fix: "Add fasteners, house the part in a dado, add glue on long-grain faces, or put a cleat underneath so the load bears on wood instead of on screws.",
      });
    }
  }
  for (const k of Object.keys(ctx.metrics)) if (k.startsWith("shear:")) delete ctx.metrics[k];
  if (worst && worst.util <= 0.9) {
    ctx.add({
      id: "shear-ok",
      group: "joinery",
      level: "pass",
      title: "Load-bearing joints have reserve",
      detail: `Busiest joint is ${worst.j.a.part.name} → ${worst.j.b.part.name} (${worst.j.summary}): about ${Math.round(worst.demand)} lb against a ${Math.round(worst.j.shear)} lb working capacity.`,
      value: `${Math.round(worst.util * 100)}%`,
      joints: [worst.j.id],
    });
  }
}

/** Legs and posts in compression. */
export function analyzeLegs(ctx: Ctx) {
  const legs = ctx.ground.filter((p) => p.li === 2 && p.part.species !== "premade" && p.part.role !== "side" && p.part.role !== "back");
  if (!legs.length) return;
  const live = ctx.metrics.liveLoad ?? 0;
  const total = ctx.weight + live;
  const feet = Math.max(1, ctx.ground.length);
  let worst: { p: RPart; N: number; fs: number; stress: number; slender: number } | null = null;

  for (const p of legs) {
    const N = Math.max(ctx.carried.get(p.id) ?? 0, total / feet) * 1.25 + p.weight;
    const sp = SPECIES_INFO[p.part.species];
    const top = Math.min(p.part.width, p.part.thickness);
    const foot = p.part.shape === "tapered" && p.part.taperTo ? p.part.taperTo : top;
    const dAvg = (top + foot) / 2;
    const round = p.part.shape === "cylinder";
    const A = round ? (Math.PI * foot * foot) / 4 : foot * foot;
    const I = round ? (Math.PI * dAvg ** 4) / 64 : dAvg ** 4 / 12;
    const levels = new Set(
      (ctx.neighbors.get(p.id) ?? [])
        .filter((n) => n.joint && n.joint.touching)
        .map((n) => Math.round((n.contact.min[2] + n.contact.max[2]) / 2 / Math.max(4, p.part.length * 0.25))),
    );
    const K = levels.size >= 2 ? 1.2 : 2;
    const Pcr = (Math.PI ** 2 * sp.E * I) / (K * p.part.length) ** 2;
    const fs = Pcr / N;
    const stress = N / A / sp.Fc;
    const slender = p.part.length / dAvg;
    if (!worst || fs < worst.fs) worst = { p, N, fs, stress, slender };
  }
  if (!worst) return;
  let level: Level = "pass";
  if (worst.fs < 1.5 || worst.stress > 1 || worst.slender > 50) level = "fail";
  else if (worst.fs < 3 || worst.stress > 0.8 || worst.slender > 40) level = "warn";
  ctx.metrics.legSafety = worst.fs;
  ctx.add({
    id: "legs",
    group: "strength",
    level,
    title: level === "pass" ? "Legs have a wide margin in compression" : `${worst.p.part.name}: too slender`,
    detail: `Each leg sees roughly ${Math.round(worst.N)} lb. Buckling load is about ${Math.round(worst.fs * worst.N).toLocaleString("en-US")} lb, a ${worst.fs >= 20 ? Math.round(worst.fs) : worst.fs.toFixed(1)}× margin; crushing stress is ${Math.round(worst.stress * 100)}% of allowable.`,
    value: `${worst.fs >= 20 ? Math.round(worst.fs) : worst.fs.toFixed(1)}×`,
    parts: [worst.p.id],
    fix: level === "pass" ? undefined : "Use thicker leg stock or add a stretcher part-way up to cut the unbraced length.",
  });
}

import { AXIS_INDEX, thicknessAxis, type Axis, type Part } from "../plan/schema";
import { SPECIES_INFO } from "../plan/catalog";

export type Vec3 = [number, number, number];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Touching tolerance, in. Real boards vary by more than this. */
export const TOL = 0.04;
/** Rotated parts are checked against their bounding box, so they get more slack. */
export const ROT_TOL = 0.75;

export interface Face {
  idx: number[];
  normal: Vec3;
  /** Unit vector of the wood grain within this face, or null for end grain. */
  grain: Vec3 | null;
}

export interface Mesh {
  verts: Vec3[];
  faces: Face[];
}

export interface RPart {
  part: Part;
  id: string;
  /** Axis-aligned extents before rotation. */
  size: Vec3;
  /** Bounding box in world space (after rotation). */
  min: Vec3;
  max: Vec3;
  center: Vec3;
  /** World axis index of length / width / thickness. */
  li: 0 | 1 | 2;
  wi: 0 | 1 | 2;
  ti: 0 | 1 | 2;
  rotated: boolean;
  volume: number;
  weight: number;
  solid: boolean;
  sheet: boolean;
}

export function resolvePart(part: Part): RPart {
  const li = AXIS_INDEX[part.lengthAxis];
  const wi = AXIS_INDEX[part.widthAxis];
  const ti = AXIS_INDEX[thicknessAxis(part)];
  const size: Vec3 = [0, 0, 0];
  size[li] = part.length;
  size[wi] = part.width;
  size[ti] = part.thickness;
  const min0: Vec3 = [part.x, part.y, part.z];
  const max0: Vec3 = add(min0, size);
  const center = scale(add(min0, max0), 0.5);
  const rotated = !!part.rotate && (part.rotate.x !== 0 || part.rotate.y !== 0 || part.rotate.z !== 0);

  let min = min0;
  let max = max0;
  if (rotated) {
    const corners = boxCorners(min0, max0).map((c) => rotateAbout(c, center, part.rotate!));
    min = [Infinity, Infinity, Infinity];
    max = [-Infinity, -Infinity, -Infinity];
    for (const c of corners) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], c[k]);
        max[k] = Math.max(max[k], c[k]);
      }
    }
  }

  let volume = part.length * part.width * part.thickness;
  if (part.shape === "disc") volume *= Math.PI / 4;
  if (part.shape === "cylinder") volume *= Math.PI / 4;
  if (part.shape === "tapered" && part.taperTo) {
    const a1 = part.width * part.thickness;
    const a2 = part.taperTo * part.taperTo;
    volume = (part.length * (a1 + a2 + Math.sqrt(a1 * a2))) / 3;
  }
  const info = SPECIES_INFO[part.species];
  // Purchased metal components are far lighter than a solid block of their bounding box.
  const fill = part.species === "premade" ? 0.12 : 1;
  const weight = (volume / 1728) * info.density * fill;

  return {
    part,
    id: part.id,
    size,
    min,
    max,
    center,
    li,
    wi,
    ti,
    rotated,
    volume,
    weight,
    solid: info.kind === "softwood" || info.kind === "hardwood",
    sheet: info.kind === "sheet",
  };
}

function boxCorners(min: Vec3, max: Vec3): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < 8; i++) {
    out.push([i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
  }
  return out;
}

export function rotateAbout(p: Vec3, c: Vec3, r: { x: number; y: number; z: number }): Vec3 {
  let v = sub(p, c);
  const rx = (r.x * Math.PI) / 180;
  const ry = (r.y * Math.PI) / 180;
  const rz = (r.z * Math.PI) / 180;
  v = [v[0], v[1] * Math.cos(rx) - v[2] * Math.sin(rx), v[1] * Math.sin(rx) + v[2] * Math.cos(rx)];
  v = [v[0] * Math.cos(ry) + v[2] * Math.sin(ry), v[1], -v[0] * Math.sin(ry) + v[2] * Math.cos(ry)];
  v = [v[0] * Math.cos(rz) - v[1] * Math.sin(rz), v[0] * Math.sin(rz) + v[1] * Math.cos(rz), v[2]];
  return add(v, c);
}

export type ContactKind = "face" | "penetrate" | "none";

export interface Contact {
  kind: ContactKind;
  /** Axis index normal to the contact plane (face) or of least penetration. */
  axis: 0 | 1 | 2;
  /** Contact patch area, in². */
  area: number;
  /** Contact patch extents along each world axis (0 along the normal). */
  extent: Vec3;
  /** Patch bounds. */
  min: Vec3;
  max: Vec3;
  /** Remaining separation when not touching, in. */
  gap: number;
  /** Penetration depth when overlapping, in. */
  depth: number;
  /** +1 if b sits on the positive side of a along `axis`, else −1. */
  side: 1 | -1;
}

/** Contact between two parts, using their world bounding boxes. */
export function contact(a: RPart, b: RPart): Contact {
  const tol = a.rotated || b.rotated ? ROT_TOL : TOL;
  const ov: Vec3 = [0, 0, 0];
  const pmin: Vec3 = [0, 0, 0];
  const pmax: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    pmin[k] = Math.max(a.min[k], b.min[k]);
    pmax[k] = Math.min(a.max[k], b.max[k]);
    ov[k] = pmax[k] - pmin[k];
  }
  const positive = ov.filter((o) => o > tol).length;
  const side = (k: number): 1 | -1 => (b.center[k] >= a.center[k] ? 1 : -1);

  if (positive === 3) {
    const k = ov.indexOf(Math.min(...ov)) as 0 | 1 | 2;
    const ext: Vec3 = [ov[0], ov[1], ov[2]];
    ext[k] = 0;
    return {
      kind: a.rotated || b.rotated ? "face" : "penetrate",
      axis: k,
      area: (ov[0] * ov[1] * ov[2]) / ov[k],
      extent: ext,
      min: pmin,
      max: pmax,
      gap: 0,
      depth: ov[k],
      side: side(k),
    };
  }
  if (positive === 2) {
    const k = ov.findIndex((o) => o <= tol) as 0 | 1 | 2;
    if (Math.abs(ov[k]) <= tol) {
      const ext: Vec3 = [ov[0], ov[1], ov[2]];
      ext[k] = 0;
      const i = (k + 1) % 3;
      const j = (k + 2) % 3;
      return {
        kind: "face",
        axis: k,
        area: ov[i] * ov[j],
        extent: ext,
        min: pmin,
        max: pmax,
        gap: 0,
        depth: 0,
        side: side(k),
      };
    }
  }
  const gap = Math.max(0, ...ov.map((o) => -o));
  const k = ov.indexOf(Math.min(...ov)) as 0 | 1 | 2;
  return { kind: "none", axis: k, area: 0, extent: [0, 0, 0], min: pmin, max: pmax, gap, depth: 0, side: side(k) };
}

/** Is the contact face of this part end grain? */
export function isEndGrain(p: RPart, axis: number): boolean {
  return p.solid && p.li === axis;
}

/** Triangle-free polygon mesh for a part, used by the diagram renderer. */
export function partMesh(p: RPart, offset: Vec3 = [0, 0, 0]): Mesh {
  const part = p.part;
  const min0: Vec3 = [part.x, part.y, part.z];
  const max0: Vec3 = add(min0, p.size);
  const c0 = scale(add(min0, max0), 0.5);
  const axisVec = (k: number): Vec3 => [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0];
  const grainDir = axisVec(p.li);
  let verts: Vec3[] = [];
  let faces: Face[] = [];

  if (part.shape === "disc" || part.shape === "cylinder") {
    // Prism with a regular polygon cross-section.
    const ax = part.shape === "disc" ? p.ti : p.li;
    const u = (ax + 1) % 3;
    const v = (ax + 2) % 3;
    const ru = p.size[u] / 2;
    const rv = p.size[v] / 2;
    const n = part.shape === "disc" ? 40 : 16;
    for (let end = 0; end < 2; end++) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const pt: Vec3 = [0, 0, 0];
        pt[ax] = end === 0 ? min0[ax] : max0[ax];
        pt[u] = c0[u] + Math.cos(a) * ru;
        pt[v] = c0[v] + Math.sin(a) * rv;
        verts.push(pt);
      }
    }
    const capGrain = part.shape === "disc" ? grainDir : null;
    const nLo = scale(axisVec(ax), -1);
    const nHi = axisVec(ax);
    faces.push({ idx: Array.from({ length: n }, (_, i) => n - 1 - i), normal: nLo, grain: capGrain });
    faces.push({ idx: Array.from({ length: n }, (_, i) => n + i), normal: nHi, grain: capGrain });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const nn: Vec3 = [0, 0, 0];
      nn[u] = Math.cos(a);
      nn[v] = Math.sin(a);
      faces.push({ idx: [i, j, n + j, n + i], normal: nn, grain: part.shape === "cylinder" ? grainDir : null });
    }
  } else {
    verts = boxCorners(min0, max0);
    if (part.shape === "tapered" && part.taperTo) {
      // Narrow the low end of the length axis, centred on the leg.
      const l = p.li;
      for (let i = 0; i < 8; i++) {
        if (verts[i][l] === min0[l]) {
          for (const k of [p.wi, p.ti]) {
            const half = Math.min(part.taperTo, p.size[k]) / 2;
            verts[i][k] = c0[k] + (verts[i][k] < c0[k] ? -half : half);
          }
        }
      }
    }
    // Corner index bit layout: bit0 = +x, bit1 = +y, bit2 = +z.
    const quads: [number[], Vec3][] = [
      [[0, 2, 6, 4], [-1, 0, 0]],
      [[1, 5, 7, 3], [1, 0, 0]],
      [[0, 4, 5, 1], [0, -1, 0]],
      [[2, 3, 7, 6], [0, 1, 0]],
      [[0, 1, 3, 2], [0, 0, -1]],
      [[4, 6, 7, 5], [0, 0, 1]],
    ];
    faces = quads.map(([idx, normal]) => ({
      idx,
      normal,
      grain: Math.abs(dot(normal, grainDir)) > 0.5 ? null : grainDir,
    }));
  }

  if (p.rotated) {
    const r = part.rotate!;
    const zero: Vec3 = [0, 0, 0];
    verts = verts.map((v) => rotateAbout(v, c0, r));
    faces = faces.map((f) => ({
      idx: f.idx,
      normal: rotateAbout(f.normal, zero, r),
      grain: f.grain ? rotateAbout(f.grain, zero, r) : null,
    }));
  }
  if (offset[0] || offset[1] || offset[2]) verts = verts.map((v) => add(v, offset));
  return { verts, faces };
}

/** Convex hull of 2-D points (monotone chain), counter-clockwise. */
export function convexHull(points: [number, number][]): [number, number][] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length <= 2) return pts;
  const crossZ = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && crossZ(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && crossZ(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export const axisName = (i: number): Axis => (["x", "y", "z"] as const)[i];

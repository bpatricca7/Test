import { SPECIES_INFO } from "../plan/catalog";
import type { Part } from "../plan/schema";
import { add, cross, dot, partMesh, resolvePart, scale, sub, type RPart, type Vec3 } from "../physics/geometry";

/**
 * Isometric drawing engine.
 *
 * Turns the same part geometry the physics engine checks into flat SVG
 * primitives: an orthographic projection, back-face culling, and a painter's
 * ordering found from separating planes between parts (exact for the
 * axis-aligned boxes furniture is made of). No WebGL, so drawings render on
 * the server, print crisply, and cost nothing to ship.
 */

/** "line" is ink on paper; "blueprint" is the same drawing for dark surfaces. */
export type RenderStyle = "line" | "wood" | "blueprint";

export interface RenderOptions {
  /** Degrees. 0 looks straight at the front; positive swings the camera to the right. */
  yaw?: number;
  /** Degrees above the horizon. */
  pitch?: number;
  /** 0 = assembled, 1 = fully exploded. */
  explode?: number;
  style?: RenderStyle;
  /** Parts drawn highlighted. */
  focus?: string[];
  /** Only these parts are drawn (others omitted). */
  only?: string[];
  /** Lift focused parts off the assembly by this many inches, to show where they go. */
  lift?: number;
  /** Finished wood colour, #RRGGBB. */
  finish?: string;
  /** Letter callouts keyed by part id. */
  labels?: Record<string, string>;
  /** Which parts get a callout. */
  labelMode?: "none" | "focus" | "groups" | "all";
  /** Overall dimension lines (assembled, default quadrant only). */
  dims?: boolean;
  /** Extra margin around the drawing as a fraction of its size. */
  pad?: number;
  /** Fix the framing to this bounding box (so a sequence of steps does not jump around). */
  frame?: { min: Vec3; max: Vec3 };
  /** Width ÷ height of the box the drawing sits in. The view is padded out to match. */
  aspect?: number;
}

export interface ScenePoly {
  t: "p";
  id: string;
  d: string;
  fill: string;
  stroke: string;
  sw: number;
}
export interface SceneLine {
  t: "l";
  d: string;
  stroke: string;
  sw: number;
  op: number;
  dash?: string;
}
export interface SceneLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  focus: boolean;
}
export interface SceneDim {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  tx: number;
  ty: number;
  text: string;
  anchor: "start" | "middle" | "end";
}
export interface Scene {
  viewBox: string;
  /** Size of one "unit" for strokes and text, in viewBox units. */
  unit: number;
  items: (ScenePoly | SceneLine)[];
  labels: SceneLabel[];
  dims: SceneDim[];
  ground: string | null;
}

const INK = "#17140F";
const ACCENT = "#F0531C";

function hexToRgb(hex: string): [number, number, number] {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!h) return [200, 170, 120];
  const n = parseInt(h[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

/** Small deterministic hash → 0..1, so drawings are identical on server and client. */
function rand(seed: string, i: number): number {
  let h = 2166136261 ^ i;
  for (let k = 0; k < seed.length; k++) {
    h ^= seed.charCodeAt(k);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return ((h >>> 0) % 10000) / 10000;
}

const f1 = (n: number) => (Math.round(n * 100) / 100).toString();

export function camera(yawDeg: number, pitchDeg: number) {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const c: Vec3 = [Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const r: Vec3 = [Math.cos(yaw), Math.sin(yaw), 0];
  const u = cross(c, r);
  return { c, r, u };
}

interface Node {
  p: RPart;
  offset: Vec3;
  min: Vec3;
  max: Vec3;
  depth: number;
  box: [number, number, number, number];
}

export function renderScene(partsIn: Part[] | RPart[], opts: RenderOptions = {}): Scene {
  const yaw = opts.yaw ?? 32;
  const pitch = opts.pitch ?? 24;
  const style = opts.style ?? "line";
  const explode = opts.explode ?? 0;
  const focus = new Set(opts.focus ?? []);
  const only = opts.only ? new Set(opts.only) : null;
  const { c, r, u } = camera(yaw, pitch);
  const proj = (v: Vec3): [number, number] => [dot(v, r), -dot(v, u)];

  const allParts: RPart[] = (partsIn as (Part | RPart)[]).map((p) => ("part" in p ? (p as RPart) : resolvePart(p as Part)));
  const parts = only ? allParts.filter((p) => only.has(p.id)) : allParts;

  // Scene centre and size from every part, so offsets do not change between steps.
  const smin: Vec3 = [Infinity, Infinity, Infinity];
  const smax: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of allParts) {
    for (let k = 0; k < 3; k++) {
      smin[k] = Math.min(smin[k], p.min[k]);
      smax[k] = Math.max(smax[k], p.max[k]);
    }
  }
  if (!allParts.length) return { viewBox: "0 0 10 10", unit: 0.1, items: [], labels: [], dims: [], ground: null };
  const centre = scale(add(smin, smax), 0.5);
  const size = sub(smax, smin);
  const diag = Math.hypot(size[0], size[1], size[2]);

  // Lift direction for focused parts: away from the centre of what is already there.
  const rest = parts.filter((p) => !focus.has(p.id));
  let restCentre = centre;
  if (rest.length) {
    const a: Vec3 = [0, 0, 0];
    for (const p of rest) for (let k = 0; k < 3; k++) a[k] += p.center[k] / rest.length;
    restCentre = a;
  }

  const nodes: Node[] = parts.map((p) => {
    let offset: Vec3 = [0, 0, 0];
    if (explode > 0) {
      const d = sub(p.center, centre);
      const k = explode * 0.75;
      offset = [d[0] * k, d[1] * k, d[2] * k * 1.35 + (p.center[2] - smin[2]) * explode * 0.12];
    }
    if (opts.lift && focus.has(p.id) && rest.length) {
      const d = sub(p.center, restCentre);
      const ax = [0, 1, 2].reduce((m, k) => (Math.abs(d[k]) / (size[k] || 1) > Math.abs(d[m]) / (size[m] || 1) ? k : m), 2);
      const dir: Vec3 = [0, 0, 0];
      dir[ax] = d[ax] >= 0 ? 1 : -1;
      if (ax === 2 && dir[2] < 0) dir[2] = 1;
      offset = add(offset, scale(dir, opts.lift));
    }
    const min = add(p.min, offset);
    const max = add(p.max, offset);
    return { p, offset, min, max, depth: dot(add(p.center, offset), c), box: [0, 0, 0, 0] };
  });

  // Meshes and 2-D bounds.
  const meshes = nodes.map((n) => partMesh(n.p, n.offset));
  let bx0 = Infinity;
  let by0 = Infinity;
  let bx1 = -Infinity;
  let by1 = -Infinity;
  const pts2 = meshes.map((m, i) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const out = m.verts.map((v) => {
      const q = proj(v);
      x0 = Math.min(x0, q[0]);
      y0 = Math.min(y0, q[1]);
      x1 = Math.max(x1, q[0]);
      y1 = Math.max(y1, q[1]);
      return q;
    });
    nodes[i].box = [x0, y0, x1, y1];
    bx0 = Math.min(bx0, x0);
    by0 = Math.min(by0, y0);
    bx1 = Math.max(bx1, x1);
    by1 = Math.max(by1, y1);
    return out;
  });

  // Painter's order from separating planes.
  const n = nodes.length;
  const after: number[][] = nodes.map(() => []);
  const indeg = new Array<number>(n).fill(0);
  const EPS = 0.05;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const A = nodes[i];
      const B = nodes[j];
      if (A.box[2] < B.box[0] || B.box[2] < A.box[0] || A.box[3] < B.box[1] || B.box[3] < A.box[1]) continue;
      let aFirst = 0;
      let bFirst = 0;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(c[k]) < 1e-6) continue;
        if (A.max[k] <= B.min[k] + EPS) {
          if (c[k] > 0) aFirst++;
          else bFirst++;
        } else if (B.max[k] <= A.min[k] + EPS) {
          if (c[k] > 0) bFirst++;
          else aFirst++;
        }
      }
      if (aFirst && !bFirst) {
        after[i].push(j);
        indeg[j]++;
      } else if (bFirst && !aFirst) {
        after[j].push(i);
        indeg[i]++;
      }
    }
  }
  const order: number[] = [];
  const done = new Array<boolean>(n).fill(false);
  for (let step = 0; step < n; step++) {
    let pick = -1;
    for (let i = 0; i < n; i++) {
      if (done[i] || indeg[i] > 0) continue;
      if (pick < 0 || nodes[i].depth < nodes[pick].depth) pick = i;
    }
    if (pick < 0) {
      // Cycle (only possible with rotated parts): fall back to depth.
      for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || nodes[i].depth < nodes[pick].depth)) pick = i;
    }
    done[pick] = true;
    order.push(pick);
    for (const j of after[pick]) indeg[j]--;
  }

  // Draw.
  const light: Vec3 = (() => {
    const l = add(add(scale(r, -0.45), scale(u, 0.75)), scale(c, 0.5));
    const m = Math.hypot(l[0], l[1], l[2]);
    return [l[0] / m, l[1] / m, l[2] / m];
  })();
  const finish = opts.finish ? hexToRgb(opts.finish) : null;
  const items: Scene["items"] = [];
  const labels: SceneLabel[] = [];
  const hasFocus = focus.size > 0;
  const seenLabel = new Set<string>();
  const unit = Math.max(bx1 - bx0, by1 - by0, 1) / 100;

  for (const i of order) {
    const node = nodes[i];
    const p = node.p;
    const mesh = meshes[i];
    const q = pts2[i];
    const isFocus = focus.has(p.id);
    const ghost = hasFocus && !isFocus;
    const sp = SPECIES_INFO[p.part.species];
    const premade = p.part.species === "premade";

    let base: number[];
    if (style === "wood") {
      const raw = hexToRgb(sp.color);
      base = premade ? raw : finish ? mix(raw, finish, sp.kind === "sheet" ? 0.55 : 0.8) : raw;
      // A little board-to-board variation.
      const v = (rand(p.id, 1) - 0.5) * 0.07;
      base = base.map((x) => x * (1 + v));
      if (ghost) base = mix(base, [243, 238, 227], 0.62);
    } else if (style === "blueprint") {
      base = isFocus ? [150, 62, 30] : ghost ? [33, 29, 24] : [46, 41, 34];
    } else {
      base = isFocus ? [255, 214, 194] : ghost ? [238, 233, 222] : [252, 249, 242];
    }
    const strokeCol =
      style === "wood"
        ? toHex(mix(base, [40, 26, 14], ghost ? 0.3 : 0.62))
        : style === "blueprint"
          ? ghost
            ? "#6B6354"
            : isFocus
              ? "#FF9A6B"
              : "#E9E1CF"
          : ghost
            ? "#A8A192"
            : INK;
    const sw = style === "wood" ? (isFocus ? 1.5 : 0.9) : isFocus ? 1.7 : ghost ? 0.8 : 1.15;

    let bestFace = -1;
    let bestArea = 0;
    const visible: number[] = [];
    mesh.faces.forEach((f, fi) => {
      if (dot(f.normal, c) <= 1e-6) return;
      visible.push(fi);
    });

    for (const fi of visible) {
      const f = mesh.faces[fi];
      const lit = Math.max(0, dot(f.normal, light));
      const shade = style === "wood" ? 0.7 + 0.36 * lit : style === "blueprint" ? 0.72 + 0.5 * lit : 0.86 + 0.16 * lit;
      let col = base.map((x) => x * shade);
      if (style === "wood" && !f.grain && !premade) col = col.map((x) => x * 0.9); // end grain reads darker
      const poly = f.idx.map((vi) => q[vi]);
      const d = `M${poly.map((pt) => `${f1(pt[0])} ${f1(pt[1])}`).join("L")}Z`;
      // With many-sided prisms, hide the seams between facets.
      const round = f.idx.length === 4 && mesh.faces.length > 12;
      items.push({ t: "p", id: p.id, d, fill: toHex(col), stroke: round ? toHex(col) : strokeCol, sw: round ? 0.6 : sw });

      let area = 0;
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k];
        const b = poly[(k + 1) % poly.length];
        area += a[0] * b[1] - b[0] * a[1];
      }
      area = Math.abs(area) / 2;
      if (area > bestArea) {
        bestArea = area;
        bestFace = fi;
      }

      // Grain lines.
      if (style === "wood" && f.grain && f.idx.length === 4 && !premade && area > unit * unit * 6) {
        const v = f.idx.map((vi) => mesh.verts[vi]);
        const e01 = sub(v[1], v[0]);
        const l01 = Math.hypot(e01[0], e01[1], e01[2]) || 1;
        const par = Math.abs(dot(e01, f.grain)) / l01 > 0.7;
        const A0 = par ? v[0] : v[0];
        const A1 = par ? v[3] : v[1];
        const B0 = par ? v[1] : v[3];
        const B1 = par ? v[2] : v[2];
        const acrossV = sub(A1, A0);
        const across = Math.hypot(acrossV[0], acrossV[1], acrossV[2]);
        const count = Math.min(9, Math.max(1, Math.round(across / 1.1)));
        const gcol = toHex(mix(col, [60, 38, 20], sp.kind === "sheet" ? 0.16 : 0.26));
        for (let g = 0; g < count; g++) {
          const t = (g + 0.3 + rand(p.id, fi * 31 + g) * 0.6) / count;
          const s0 = rand(p.id, fi * 57 + g) * 0.3;
          const s1 = 1 - rand(p.id, fi * 91 + g) * 0.3;
          const a = add(A0, scale(sub(A1, A0), t));
          const b = add(B0, scale(sub(B1, B0), t));
          const pa = proj(add(a, scale(sub(b, a), s0)));
          const pb = proj(add(a, scale(sub(b, a), s1)));
          items.push({ t: "l", d: `M${f1(pa[0])} ${f1(pa[1])}L${f1(pb[0])} ${f1(pb[1])}`, stroke: gcol, sw: 0.6, op: ghost ? 0.35 : 0.75 });
        }
      }
    }

    // Callout on the largest visible face.
    const mode = opts.labelMode ?? "none";
    const text = opts.labels?.[p.id];
    if (text && bestFace >= 0 && mode !== "none") {
      const want = mode === "all" || (mode === "focus" && isFocus) || (mode === "groups" && !seenLabel.has(text));
      if (want) {
        seenLabel.add(text);
        const f = mesh.faces[bestFace];
        let x = 0;
        let y = 0;
        for (const vi of f.idx) {
          x += q[vi][0] / f.idx.length;
          y += q[vi][1] / f.idx.length;
        }
        labels.push({ id: p.id, x, y, text, focus: isFocus });
      }
    }
  }

  // Lift guides: dashed lines from a lifted part back to its seat.
  if (opts.lift && hasFocus && rest.length) {
    for (const node of nodes) {
      if (!focus.has(node.p.id)) continue;
      const o = node.offset;
      if (!o[0] && !o[1] && !o[2]) continue;
      const a = proj(add(node.p.center, o));
      const b = proj(node.p.center);
      items.push({ t: "l", d: `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`, stroke: ACCENT, sw: 1.1, op: 0.9, dash: "4 3" });
    }
  }

  // Framing.
  let fx0 = bx0;
  let fy0 = by0;
  let fx1 = bx1;
  let fy1 = by1;
  if (opts.frame) {
    fx0 = fy0 = Infinity;
    fx1 = fy1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const v: Vec3 = [k & 1 ? opts.frame.max[0] : opts.frame.min[0], k & 2 ? opts.frame.max[1] : opts.frame.min[1], k & 4 ? opts.frame.max[2] : opts.frame.min[2]];
      const pt = proj(v);
      fx0 = Math.min(fx0, pt[0]);
      fy0 = Math.min(fy0, pt[1]);
      fx1 = Math.max(fx1, pt[0]);
      fy1 = Math.max(fy1, pt[1]);
    }
    fx0 = Math.min(fx0, bx0);
    fy0 = Math.min(fy0, by0);
    fx1 = Math.max(fx1, bx1);
    fy1 = Math.max(fy1, by1);
  }

  // Overall dimensions.
  const dims: SceneDim[] = [];
  const fmt = (v: number) => {
    const whole = Math.floor(v + 1e-6);
    const sixteenths = Math.round((v - whole) * 16);
    if (sixteenths === 0) return `${whole}"`;
    if (sixteenths === 16) return `${whole + 1}"`;
    let nn = sixteenths;
    let dd = 16;
    while (nn % 2 === 0) {
      nn /= 2;
      dd /= 2;
    }
    return whole ? `${whole}-${nn}/${dd}"` : `${nn}/${dd}"`;
  };
  if (opts.dims && explode === 0 && c[0] > 0.05 && c[1] < -0.05) {
    const off = diag * 0.055;
    const mk = (a: Vec3, b: Vec3, push: Vec3, text: string, anchor: SceneDim["anchor"]) => {
      const pa = proj(add(a, push));
      const pb = proj(add(b, push));
      const pm = proj(add(scale(add(a, b), 0.5), scale(push, 1.9)));
      dims.push({ x1: pa[0], y1: pa[1], x2: pb[0], y2: pb[1], tx: pm[0], ty: pm[1], text, anchor });
      const room = unit * 4.2 * Math.max(3, text.length) * 0.62;
      for (const pt of [pa, pb]) {
        fx0 = Math.min(fx0, pt[0]);
        fy0 = Math.min(fy0, pt[1]);
        fx1 = Math.max(fx1, pt[0]);
        fy1 = Math.max(fy1, pt[1]);
      }
      fx0 = Math.min(fx0, pm[0] - (anchor === "end" ? room : anchor === "middle" ? room / 2 : 0));
      fx1 = Math.max(fx1, pm[0] + (anchor === "start" ? room : anchor === "middle" ? room / 2 : 0));
      fy0 = Math.min(fy0, pm[1] - unit * 3);
      fy1 = Math.max(fy1, pm[1] + unit * 3);
    };
    mk([smin[0], smin[1], smin[2]], [smax[0], smin[1], smin[2]], [0, -off, 0], fmt(size[0]), "middle");
    mk([smax[0], smin[1], smin[2]], [smax[0], smax[1], smin[2]], [off, 0, 0], fmt(size[1]), "start");
    mk([smin[0], smin[1], smin[2]], [smin[0], smin[1], smax[2]], [-off, 0, 0], fmt(size[2]), "end");
  }

  // Soft contact shadow on the floor.
  let ground: string | null = null;
  if (explode === 0 && style === "wood") {
    const g: Vec3[] = [
      [smin[0], smin[1], smin[2]],
      [smax[0], smin[1], smin[2]],
      [smax[0], smax[1], smin[2]],
      [smin[0], smax[1], smin[2]],
    ];
    const grow = diag * 0.04;
    const gc: Vec3 = [centre[0], centre[1], smin[2]];
    ground = `M${g
      .map((v) => {
        const d = sub(v, gc);
        const l = Math.hypot(d[0], d[1]) || 1;
        const pt = proj(add(v, [(d[0] / l) * grow, (d[1] / l) * grow, 0]));
        return `${f1(pt[0])} ${f1(pt[1])}`;
      })
      .join("L")}Z`;
  }

  const pad = (opts.pad ?? 0.06) * Math.max(fx1 - fx0, fy1 - fy0);
  const vb = [fx0 - pad, fy0 - pad, fx1 - fx0 + 2 * pad, fy1 - fy0 + 2 * pad];
  if (opts.aspect) {
    // Grow the short side so every drawing in a set shares one shape, and so
    // line weights and callouts come out the same size on screen.
    if (vb[2] / vb[3] < opts.aspect) {
      const w = vb[3] * opts.aspect;
      vb[0] -= (w - vb[2]) / 2;
      vb[2] = w;
    } else {
      const h = vb[2] / opts.aspect;
      vb[1] -= (h - vb[3]) / 2;
      vb[3] = h;
    }
  }
  return {
    viewBox: vb.map(f1).join(" "),
    unit: opts.aspect ? vb[2] / 100 : Math.max(vb[2], vb[3]) / 100,
    items,
    labels,
    dims,
    ground,
  };
}

/** Serialise a scene to a standalone SVG string (OG images, emails, tests). */
export function sceneToSvg(scene: Scene, opts: { width?: number; height?: number; background?: string } = {}): string {
  const u = scene.unit;
  const body: string[] = [];
  if (opts.background) {
    const [x, y, w, h] = scene.viewBox.split(" ");
    body.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${opts.background}"/>`);
  }
  if (scene.ground) body.push(`<path d="${scene.ground}" fill="#17140F" opacity="0.07"/>`);
  for (const it of scene.items) {
    if (it.t === "p") {
      body.push(`<path d="${it.d}" fill="${it.fill}" stroke="${it.stroke}" stroke-width="${f1(it.sw * u * 0.42)}" stroke-linejoin="round"/>`);
    } else {
      body.push(
        `<path d="${it.d}" fill="none" stroke="${it.stroke}" stroke-width="${f1(it.sw * u * 0.42)}" opacity="${it.op}" stroke-linecap="round"${it.dash ? ` stroke-dasharray="${it.dash.split(" ").map((x) => f1(Number(x) * u * 0.42)).join(" ")}"` : ""}/>`,
      );
    }
  }
  for (const d of scene.dims) {
    body.push(`<path d="M${f1(d.x1)} ${f1(d.y1)}L${f1(d.x2)} ${f1(d.y2)}" stroke="#17140F" stroke-width="${f1(u * 0.3)}" opacity="0.55"/>`);
    body.push(`<text x="${f1(d.tx)}" y="${f1(d.ty)}" font-size="${f1(u * 3.4)}" text-anchor="${d.anchor}" dominant-baseline="middle" font-family="ui-monospace, monospace" fill="#17140F">${d.text.replace(/"/g, "&quot;")}</text>`);
  }
  for (const l of scene.labels) {
    body.push(`<circle cx="${f1(l.x)}" cy="${f1(l.y)}" r="${f1(u * 2.6)}" fill="${l.focus ? "#F0531C" : "#17140F"}"/>`);
    body.push(`<text x="${f1(l.x)}" y="${f1(l.y)}" font-size="${f1(u * 2.9)}" text-anchor="middle" dominant-baseline="central" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="700" fill="#fff">${l.text}</text>`);
  }
  const size = opts.width ? ` width="${opts.width}"${opts.height ? ` height="${opts.height}"` : ""}` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${scene.viewBox}"${size} preserveAspectRatio="xMidYMid meet">${body.join("")}</svg>`;
}

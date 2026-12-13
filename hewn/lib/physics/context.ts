import type { Design } from "../plan/schema";
import { USE_LOADS, type UseLoads } from "../plan/catalog";
import { contact, type Contact, type RPart, resolvePart } from "./geometry";
import { resolveJoint, type RJoint } from "./joints";

export type Level = "pass" | "info" | "warn" | "fail";
export type CheckGroup = "geometry" | "joinery" | "strength" | "stability" | "movement" | "buildability" | "comfort";

export interface Check {
  id: string;
  group: CheckGroup;
  level: Level;
  title: string;
  detail: string;
  /** Headline number, already formatted. */
  value?: string;
  parts?: string[];
  joints?: string[];
  /** Concrete change that resolves a warn/fail. */
  fix?: string;
}

export interface Neighbor {
  other: RPart;
  contact: Contact;
  joint: RJoint | null;
}

/** Everything the individual analyses need, computed once. */
export interface Ctx {
  design: Design;
  loads: UseLoads;
  parts: RPart[];
  byId: Map<string, RPart>;
  joints: RJoint[];
  neighbors: Map<string, Neighbor[]>;
  ground: RPart[];
  bbox: { min: [number, number, number]; max: [number, number, number] };
  weight: number;
  checks: Check[];
  /** Vertical load delivered to each part by what it supports, lb. */
  carried: Map<string, number>;
  /** Parts that put load on a given part. */
  loaders: Map<string, Set<string>>;
  add(check: Check): void;
  /** Parts that still reach the floor when `excludeId` is removed. */
  groundedWithout(excludeId: string): Set<string>;
  /** Number of structural links between a part and the floor (0 = stands on the floor). */
  depth: Map<string, number>;
  /** Headline numbers collected by the analyses. */
  metrics: Record<string, number>;
}

export function buildContext(design: Design): Ctx {
  const parts = design.parts.map(resolvePart);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const joints: RJoint[] = [];
  for (const j of design.joints) {
    const a = byId.get(j.a);
    const b = byId.get(j.b);
    if (a && b && a !== b) joints.push(resolveJoint(j, a, b));
  }
  const jointOf = new Map<string, RJoint>();
  for (const j of joints) {
    jointOf.set(`${j.a.id}|${j.b.id}`, j);
    jointOf.set(`${j.b.id}|${j.a.id}`, j);
  }

  const neighbors = new Map<string, Neighbor[]>(parts.map((p) => [p.id, []]));
  for (let i = 0; i < parts.length; i++) {
    for (let k = i + 1; k < parts.length; k++) {
      const a = parts[i];
      const b = parts[k];
      const j = jointOf.get(`${a.id}|${b.id}`) ?? null;
      const c = contact(a, b);
      if (c.kind === "none" && !j) continue;
      neighbors.get(a.id)!.push({ other: b, contact: c, joint: j });
      neighbors.get(b.id)!.push({ other: a, contact: contact(b, a), joint: j });
    }
  }

  const bbox = {
    min: [Infinity, Infinity, Infinity] as [number, number, number],
    max: [-Infinity, -Infinity, -Infinity] as [number, number, number],
  };
  for (const p of parts) {
    for (let k = 0; k < 3; k++) {
      bbox.min[k] = Math.min(bbox.min[k], p.min[k]);
      bbox.max[k] = Math.max(bbox.max[k], p.max[k]);
    }
  }
  if (!parts.length) {
    bbox.min = [0, 0, 0];
    bbox.max = [0, 0, 0];
  }
  // Wall-hung pieces are "grounded" where they meet the wall (the back plane) instead of the floor.
  const wallHung = design.category === "wall_shelf";
  const ground = wallHung
    ? parts.filter((p) => p.max[1] >= bbox.max[1] - 0.06)
    : parts.filter((p) => p.min[2] <= 0.06);
  const checks: Check[] = [];

  /** Structural edge: a made joint, or one part resting on another. */
  const linked = (n: Neighbor) => (n.joint && n.joint.touching) || (n.contact.kind === "face" && n.contact.axis === 2);

  const cache = new Map<string, Set<string>>();
  const groundedWithout = (excludeId: string) => {
    const hit = cache.get(excludeId);
    if (hit) return hit;
    const seen = new Set<string>();
    const queue: RPart[] = [];
    for (const g of ground) {
      if (g.id !== excludeId) {
        seen.add(g.id);
        queue.push(g);
      }
    }
    while (queue.length) {
      const cur = queue.pop()!;
      for (const n of neighbors.get(cur.id) ?? []) {
        if (n.other.id === excludeId || seen.has(n.other.id) || !linked(n)) continue;
        seen.add(n.other.id);
        queue.push(n.other);
      }
    }
    cache.set(excludeId, seen);
    return seen;
  };

  const depth = new Map<string, number>();
  let frontier = ground.slice();
  for (const g of ground) depth.set(g.id, 0);
  while (frontier.length) {
    const next: RPart[] = [];
    for (const cur of frontier) {
      for (const n of neighbors.get(cur.id) ?? []) {
        if (depth.has(n.other.id) || !linked(n)) continue;
        depth.set(n.other.id, depth.get(cur.id)! + 1);
        next.push(n.other);
      }
    }
    frontier = next;
  }

  return {
    design,
    depth,
    metrics: {},
    loads: USE_LOADS[design.category] ?? USE_LOADS.other,
    parts,
    byId,
    joints,
    neighbors,
    ground,
    bbox,
    weight: parts.reduce((s, p) => s + p.weight, 0),
    checks,
    carried: new Map(),
    loaders: new Map(),
    add: (c) => checks.push(c),
    groundedWithout,
  };
}

export function addCarried(ctx: Ctx, supportId: string, loaderId: string, lb: number) {
  ctx.carried.set(supportId, (ctx.carried.get(supportId) ?? 0) + lb);
  if (!ctx.loaders.has(supportId)) ctx.loaders.set(supportId, new Set());
  ctx.loaders.get(supportId)!.add(loaderId);
}

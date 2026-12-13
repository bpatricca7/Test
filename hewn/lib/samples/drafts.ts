import type { Design } from "../plan/schema";

/**
 * A believable first-draft mistake for some of the library designs. The demo
 * designer submits these first so the engine has something real to catch, and
 * the landing page shows the same before and after.
 */

const SLIDING = new Set(["z_clip", "figure8", "slotted_screw"]);

function without(d: Design, ids: Set<string>): Design {
  const joints = d.joints.filter((j) => !ids.has(j.a) && !ids.has(j.b));
  const kept = new Set(joints.map((j) => j.id));
  return {
    ...d,
    parts: d.parts.filter((p) => !ids.has(p.id)),
    joints,
    steps: d.steps.map((s) => ({ ...s, parts: s.parts.filter((p) => !ids.has(p)), joints: s.joints.filter((j) => kept.has(j)) })),
  };
}

/** Solid top screwed and glued down hard instead of on sliding fasteners. */
const lockedTop = (d: Design): Design => ({
  ...d,
  joints: d.joints.map((j) => (SLIDING.has(j.method) ? { ...j, method: "wood_screw" as const, glue: true } : j)),
});

export const FIRST_DRAFT: Record<string, (d: Design) => Design> = {
  "slatted-oak-console-table": lockedTop,
  "pine-coffee-table": lockedTop,
  "birch-plywood-bookcase": (d) => ({ ...d, parts: d.parts.map((p) => (p.role === "shelf" ? { ...p, species: "mdf" as const } : p)) }),
  "queen-platform-bed": (d) => {
    const beams = new Set(d.parts.filter((p) => p.role === "beam").map((p) => p.id));
    const first = without(d, beams);
    const jointed = new Set(first.joints.flatMap((j) => [j.a, j.b]));
    return without(first, new Set(first.parts.filter((p) => !jointed.has(p.id)).map((p) => p.id)));
  },
};

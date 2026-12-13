import { buildPlan, isPlan, type Plan } from "../plan/build";
import { SAMPLES } from "./index";

/**
 * The plan library: hand-written designs run through the same engine as
 * generated ones. Built once per process; the results are plain data.
 */

let cache: Map<string, Plan> | null = null;

function all(): Map<string, Plan> {
  if (!cache) {
    cache = new Map();
    for (const [slug, make] of Object.entries(SAMPLES)) {
      const plan = buildPlan(make());
      if (isPlan(plan)) cache.set(slug, plan);
    }
  }
  return cache;
}

export const sampleSlugs = () => [...all().keys()];
export const samplePlan = (slug: string): Plan | null => all().get(slug) ?? null;
export const samplePlans = (): { slug: string; plan: Plan }[] => [...all()].map(([slug, plan]) => ({ slug, plan }));

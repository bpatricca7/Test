import { factsOf } from "@/lib/plan/facts";
import { samplePlan } from "@/lib/samples/plans";
import { ensureAccount } from "@/lib/server/accounts";
import { problem, sameOrigin } from "@/lib/server/http";
import { launch, readChange } from "@/lib/server/launch";

/**
 * Ask for a change to a plan from the free library. The library plan is the
 * starting design; the changed plan lands in the visitor's own workshop.
 */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!sameOrigin(req)) return problem(403, "Cross-site request refused.");
  const { slug } = await params;
  const plan = samplePlan(slug);
  if (!plan) return problem(404, "Plan not found.");

  const asked = await readChange(req, "standard");
  if (asked instanceof Response) return asked;
  const { change, tier } = asked;

  return launch(await ensureAccount(), `A ${tier.name} change`, tier.changeCredits, "change", {
    source: "change",
    tier: tier.id,
    rounds: tier.changeRounds,
    change,
    parentId: `lib:${slug}`,
    base: plan.design,
    before: factsOf(plan),
  });
}

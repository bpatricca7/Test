import { factsOf } from "@/lib/plan/facts";
import { currentAccount } from "@/lib/server/accounts";
import { problem, sameOrigin } from "@/lib/server/http";
import { launch, readChange } from "@/lib/server/launch";
import { getPlan, planImage } from "@/lib/server/plans";

/**
 * Ask for a change to a finished plan ("make it 12 in. longer", "use oak").
 * The designer reworks the accepted design and the engine tests it again. The
 * result is a new plan; the one it was asked of stays as it is.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return problem(403, "Cross-site request refused.");
  const { id } = await params;
  const account = await currentAccount();
  const row = account ? await getPlan(id) : null;
  if (!account || !row || row.account_id !== account.id) return problem(404, "Plan not found.");
  if (row.status !== "done" || !row.plan) return problem(409, "Only a finished plan can be changed.");

  const asked = await readChange(req, row.tier);
  if (asked instanceof Response) return asked;
  const { change, tier } = asked;

  const photo = await planImage(id);
  return launch(account, `A ${tier.name} change`, tier.changeCredits, "change", {
    source: "change",
    tier: tier.id,
    rounds: tier.changeRounds,
    notes: row.notes,
    brief: row.brief,
    image: photo?.image ?? null,
    mime: photo?.image_mime ?? null,
    change,
    parentId: row.id,
    base: row.plan.design,
    before: factsOf(row.plan),
  });
}

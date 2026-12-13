import { tick } from "@/lib/ai/pipeline";
import { currentAccount } from "@/lib/server/accounts";
import { json, planView, problem, sameOrigin } from "@/lib/server/http";
import { deletePlan, getPlan, setPublic } from "@/lib/server/plans";

type Params = { params: Promise<{ id: string }> };

/**
 * Read a plan. While it is being generated, each read by its owner also
 * advances the job one step, so the page that is watching drives it forward.
 */
export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const account = await currentAccount();
  let row = await getPlan(id);
  if (!row) return problem(404, "Plan not found.");
  const mine = !!account && account.id === row.account_id;
  if (!mine && !(row.is_public && row.status === "done")) return problem(404, "Plan not found.");
  if (mine && row.status === "running") {
    await tick(id);
    row = (await getPlan(id)) ?? row;
  }
  return json(planView(row, mine));
}

/** Turn the share link on or off. */
export async function PATCH(req: Request, { params }: Params) {
  if (!sameOrigin(req)) return problem(403, "Cross-site request refused.");
  const { id } = await params;
  const account = await currentAccount();
  const body = (await req.json().catch(() => null)) as { isPublic?: unknown } | null;
  if (!account || typeof body?.isPublic !== "boolean") return problem(400, "Nothing to change.");
  if (!(await setPublic(id, account.id, body.isPublic))) return problem(404, "Plan not found.");
  return json({ isPublic: body.isPublic });
}

export async function DELETE(req: Request, { params }: Params) {
  if (!sameOrigin(req)) return problem(403, "Cross-site request refused.");
  const { id } = await params;
  const account = await currentAccount();
  if (!account || !(await deletePlan(id, account.id))) return problem(404, "Plan not found.");
  return json({ deleted: true });
}

import { currentAccount } from "@/lib/server/accounts";
import { json, planCard } from "@/lib/server/http";
import { listPlans } from "@/lib/server/plans";

/** The signed-in workshop's plans, newest first. */
export async function GET() {
  const account = await currentAccount();
  if (!account) return json({ plans: [] });
  return json({ plans: (await listPlans(account.id)).map(planCard) });
}

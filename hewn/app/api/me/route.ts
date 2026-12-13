import { currentAccount, ensureAccount } from "@/lib/server/accounts";
import { json, meView, problem, sameOrigin } from "@/lib/server/http";

/** Who am I: credit balance and what this deployment has switched on. */
export async function GET() {
  return json(meView(await currentAccount()));
}

/** Open a workshop for this browser (grants the starter credits once). */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return problem(403, "Cross-site request refused.");
  return json(meView(await ensureAccount()));
}

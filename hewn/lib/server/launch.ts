import "server-only";
import { after } from "next/server";
import { isDemo } from "../ai/client";
import { tick } from "../ai/pipeline";
import { LIMITS, tierOf, type Tier, type TierId } from "../config";
import { debit, grant, type Account } from "./accounts";
import { json, problem } from "./http";
import { createPlan, newPlanId, runningCount } from "./plans";

type PlanInput = Omit<Parameters<typeof createPlan>[0], "id" | "accountId" | "credits" | "demo">;

/**
 * Start a generation job: take the credits, record the plan, get it moving.
 * Credits are taken in one atomic statement and come back automatically if
 * the run ends without a plan. `what` names the thing being paid for in the
 * message shown when the balance is too low ("A Standard plan").
 */
export async function launch(account: Account, what: string, cost: number, reason: "plan" | "change", input: PlanInput): Promise<Response> {
  if ((await runningCount(account.id)) >= LIMITS.concurrent) {
    return problem(429, "You already have plans in progress. Let one finish first.", "busy");
  }
  const id = newPlanId();
  if (!(await debit(account.id, cost, reason, id))) {
    return problem(402, `${what} takes ${cost} credits and you have ${account.credits}.`, "credits");
  }
  try {
    await createPlan({ ...input, id, accountId: account.id, credits: cost, demo: isDemo() });
  } catch (err) {
    await grant(account.id, cost, "refund", id);
    throw err;
  }
  // Get the run moving without making the request wait on the model.
  after(() => tick(id));
  return json({ id });
}

/** Read a change request's body: what to change, and at which tier. Returns the problem to send if it is not usable. */
export async function readChange(req: Request, fallback: TierId): Promise<{ change: string; tier: Tier } | Response> {
  const body = (await req.json().catch(() => null)) as { change?: unknown; tier?: unknown } | null;
  const change = String(body?.change ?? "").trim().slice(0, LIMITS.maxChange);
  if (change.length < LIMITS.minChange) return problem(400, "Say what to change, for example: make it 12 in. longer.");
  const tier = tierOf(body?.tier ?? fallback);
  if (!tier) return problem(400, "Unknown plan tier.");
  return { change, tier };
}

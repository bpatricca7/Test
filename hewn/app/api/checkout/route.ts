import { nanoid } from "nanoid";
import { isDemo } from "@/lib/ai/client";
import { createCheckout, packById, stripeReady } from "@/lib/billing/stripe";
import { ensureAccount, grant } from "@/lib/server/accounts";
import { json, problem, sameOrigin, siteOrigin } from "@/lib/server/http";

/** Buy a credit pack: returns the Stripe Checkout URL to send the browser to. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return problem(403, "Cross-site request refused.");
  const body = (await req.json().catch(() => null)) as { pack?: unknown } | null;
  const pack = packById(body?.pack);
  if (!pack) return problem(400, "Unknown credit pack.");
  const account = await ensureAccount();

  if (!stripeReady()) {
    // In demo mode plans are samples and cost nothing to produce, so packs are free play money.
    if (isDemo()) {
      await grant(account.id, pack.credits, "demo", nanoid());
      return json({ granted: pack.credits });
    }
    return problem(503, "Card payments aren't set up on this site yet.", "payments");
  }
  const url = await createCheckout(account.id, pack, siteOrigin(req));
  if (!url) return problem(502, "The payment page could not be opened. Please try again.");
  return json({ url });
}

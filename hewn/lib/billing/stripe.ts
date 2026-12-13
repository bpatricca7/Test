import "server-only";
import Stripe from "stripe";
import { BRAND, PACKS, type Pack } from "../config";
import { grant } from "../server/accounts";

/**
 * Credit packs are one-time Stripe Checkout payments. Credits are granted by
 * the webhook, never by the redirect back to the site, and the grant is keyed
 * on the Checkout session id so a redelivered webhook cannot grant twice.
 */

export const stripeReady = () => !!process.env.STRIPE_SECRET_KEY;

let client: Stripe | null = null;
function stripe(): Stripe {
  if (!client) client = new Stripe(process.env.STRIPE_SECRET_KEY!);
  return client;
}

export const packById = (id: unknown): Pack | undefined => PACKS.find((p) => p.id === id);

export async function createCheckout(accountId: string, pack: Pack, origin: string): Promise<string | null> {
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: pack.price,
          product_data: { name: `${BRAND.name} ${pack.name} pack`, description: `${pack.credits} plan credits. ${pack.note}.` },
        },
      },
    ],
    client_reference_id: accountId,
    metadata: { account_id: accountId, pack_id: pack.id },
    success_url: `${origin}/account?purchase=success`,
    cancel_url: `${origin}/pricing?purchase=cancelled`,
  });
  return session.url;
}

/** Verify a webhook delivery and apply it. Returns an HTTP status for Stripe. */
export async function handleWebhook(rawBody: string, signature: string | null): Promise<number> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripeReady() || !secret) return 503;
  if (!signature) return 400;
  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(rawBody, signature, secret);
  } catch {
    return 400;
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object;
    if (session.payment_status !== "paid") return 200;
    const accountId = session.metadata?.account_id;
    // The pack is looked up from our own price list; the amount paid must match it.
    const pack = packById(session.metadata?.pack_id);
    if (!accountId || !pack || session.amount_total !== pack.price) {
      console.error(`[hewn] checkout ${session.id}: unexpected contents, no credits granted`);
      return 200;
    }
    const granted = await grant(accountId, pack.credits, "purchase", session.id);
    if (granted) console.info(`[hewn] checkout ${session.id}: ${pack.credits} credits granted`);
  }
  return 200;
}

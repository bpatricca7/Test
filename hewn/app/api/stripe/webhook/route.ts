import { handleWebhook } from "@/lib/billing/stripe";

/** Stripe calls this when a payment completes. The signature is verified against the raw body. */
export async function POST(req: Request) {
  const status = await handleWebhook(await req.text(), req.headers.get("stripe-signature"));
  return new Response(null, { status });
}

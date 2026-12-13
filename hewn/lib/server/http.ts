import "server-only";
import { BRAND, FREE_CREDITS } from "../config";
import { isDemo } from "../ai/client";
import { stripeReady } from "../billing/stripe";
import type { MeView, PlanCard, PlanView } from "../types";
import { recoveryKey, type Account } from "./accounts";
import { iso, type PlanRow, type PlanSummary } from "./plans";

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export const problem = (status: number, error: string, code?: string) => json({ error, code }, status);

/**
 * State-changing requests must come from our own pages. The session cookie is
 * SameSite=Lax, which already keeps it off cross-site POSTs; this is the
 * second lock.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The public origin of this deployment, for links handed to third parties. */
export function siteOrigin(req: Request): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return BRAND.url.replace(/\/$/, "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000";
  const proto = req.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export const meView = (account: Account | null): MeView => ({
  credits: account ? account.credits : null,
  recoveryKey: account ? recoveryKey(account.id) : null,
  freeCredits: FREE_CREDITS,
  demo: isDemo(),
  payments: stripeReady(),
});

export const planCard = (row: PlanSummary | PlanRow): PlanCard => ({
  id: row.id,
  status: row.status,
  tier: row.tier,
  source: row.source ?? "photo",
  title: row.title,
  category: row.category,
  progress: row.progress,
  error: row.error,
  credits: row.credits,
  refunded: row.refunded,
  isPublic: row.is_public,
  demo: row.demo,
  createdAt: iso(row.created_at),
});

export const planView = (row: PlanRow, mine: boolean): PlanView => ({
  ...planCard(row),
  // Only the owner sees the play-by-play of a run.
  progress: mine ? row.progress : { ...row.progress, log: [], reports: [], before: null },
  plan: row.status === "done" ? row.plan : null,
  mine,
  hasImage: !!row.image_mime,
  // What the owner typed stays with the owner, even on a shared plan.
  brief: mine ? row.brief : "",
  change: mine ? row.change : "",
  parentId: mine ? row.parent_id : null,
});

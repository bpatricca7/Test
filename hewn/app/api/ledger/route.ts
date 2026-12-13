import { currentAccount, ledgerFor } from "@/lib/server/accounts";
import { json } from "@/lib/server/http";
import { iso } from "@/lib/server/plans";
import type { LedgerEntry } from "@/lib/types";

/** The signed-in workshop's credit history, newest first. */
export async function GET() {
  const account = await currentAccount();
  if (!account) return json({ entries: [] });
  const rows = await ledgerFor(account.id);
  const entries: LedgerEntry[] = rows.map((r) => ({
    delta: r.delta,
    reason: r.reason,
    // Only plan ids are useful to the browser; payment references stay on the server.
    planId: r.reason === "plan" || r.reason === "change" || r.reason === "refund" ? r.ref : null,
    at: iso(r.created_at),
  }));
  return json({ entries });
}

import { restoreAccount } from "@/lib/server/accounts";
import { json, meView, problem, sameOrigin } from "@/lib/server/http";

/** Open an existing workshop on this device with its recovery key. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return problem(403, "Cross-site request refused.");
  const body = (await req.json().catch(() => null)) as { key?: unknown } | null;
  const key = typeof body?.key === "string" ? body.key : "";
  const account = key && key.length <= 120 ? await restoreAccount(key) : null;
  if (!account) return problem(400, "That recovery key doesn't match a workshop.");
  return json({ ...meView(account), restored: true });
}

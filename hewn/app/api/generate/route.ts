import { after } from "next/server";
import { isDemo } from "@/lib/ai/client";
import { tick } from "@/lib/ai/pipeline";
import { LIMITS, TIERS, type TierId } from "@/lib/config";
import { debit, ensureAccount, grant } from "@/lib/server/accounts";
import { json, problem, sameOrigin } from "@/lib/server/http";
import { createPlan, newPlanId, runningCount } from "@/lib/server/plans";

/** Identify an image by its leading bytes; the browser's stated type is not trusted. */
function sniff(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length > 12 && tag(0) === "RIFF" && tag(8) === "WEBP") return "image/webp";
  return null;
}

/**
 * Start a plan: photo + tier (+ notes) in, plan id out.
 * Credits are taken here in one atomic statement and returned automatically
 * if the run ends without a plan.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return problem(403, "Cross-site request refused.");
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > LIMITS.maxImageBytes + 64 * 1024) return problem(413, "That photo is too large. Try one under 6 MB.");

  const form = await req.formData().catch(() => null);
  if (!form) return problem(400, "Send the photo as a form upload.");
  const file = form.get("image");
  const tier = TIERS[String(form.get("tier") ?? "standard") as TierId];
  const notes = String(form.get("notes") ?? "").slice(0, LIMITS.maxNotes);
  if (!tier) return problem(400, "Unknown plan tier.");
  if (!(file instanceof File) || file.size === 0) return problem(400, "Add a photo of the furniture.");
  if (file.size > LIMITS.maxImageBytes) return problem(413, "That photo is too large. Try one under 6 MB.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (!mime) return problem(415, "Use a JPEG, PNG or WebP photo.");

  const account = await ensureAccount();
  if ((await runningCount(account.id)) >= LIMITS.concurrent) {
    return problem(429, "You already have plans in progress. Let one finish first.", "busy");
  }

  const id = newPlanId();
  if (!(await debit(account.id, tier.credits, "plan", id))) {
    return problem(402, `A ${tier.name} plan takes ${tier.credits} credits and you have ${account.credits}.`, "credits");
  }
  try {
    await createPlan({
      id,
      accountId: account.id,
      tier: tier.id,
      rounds: tier.rounds,
      notes,
      image: Buffer.from(bytes).toString("base64"),
      mime,
      credits: tier.credits,
      demo: isDemo(),
    });
  } catch (err) {
    await grant(account.id, tier.credits, "refund", id);
    throw err;
  }
  // Get the run moving without making the upload wait on the model.
  after(() => tick(id));
  return json({ id });
}

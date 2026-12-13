import { LIMITS, tierOf } from "@/lib/config";
import { ensureAccount } from "@/lib/server/accounts";
import { problem, sameOrigin } from "@/lib/server/http";
import { launch } from "@/lib/server/launch";

/** Identify an image by its leading bytes; the browser's stated type is not trusted. */
function sniff(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length > 12 && tag(0) === "RIFF" && tag(8) === "WEBP") return "image/webp";
  return null;
}

/**
 * Start a plan from a photo (+ notes) or from a description in words.
 * Tier in, plan id out.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return problem(403, "Cross-site request refused.");
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > LIMITS.maxImageBytes + 64 * 1024) return problem(413, "That photo is too large. Try one under 6 MB.");

  const form = await req.formData().catch(() => null);
  if (!form) return problem(400, "Send the request as a form upload.");
  const tier = tierOf(form.get("tier") ?? "standard");
  if (!tier) return problem(400, "Unknown plan tier.");
  const what = `A ${tier.name} plan`;

  if (form.get("mode") === "words") {
    const brief = String(form.get("brief") ?? "").trim().slice(0, LIMITS.maxBrief);
    if (brief.length < LIMITS.minBrief) return problem(400, "Describe the piece in a sentence or two: what it is, roughly how big, and the look you want.");
    return launch(await ensureAccount(), what, tier.credits, "plan", { source: "words", tier: tier.id, rounds: tier.rounds, brief });
  }

  const file = form.get("image");
  const notes = String(form.get("notes") ?? "").slice(0, LIMITS.maxNotes);
  if (!(file instanceof File) || file.size === 0) return problem(400, "Add a photo of the furniture.");
  if (file.size > LIMITS.maxImageBytes) return problem(413, "That photo is too large. Try one under 6 MB.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (!mime) return problem(415, "Use a JPEG, PNG or WebP photo.");

  return launch(await ensureAccount(), what, tier.credits, "plan", {
    source: "photo",
    tier: tier.id,
    rounds: tier.rounds,
    notes,
    image: Buffer.from(bytes).toString("base64"),
    mime,
  });
}

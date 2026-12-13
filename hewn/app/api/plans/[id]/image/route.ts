import { currentAccount } from "@/lib/server/accounts";
import { problem } from "@/lib/server/http";
import { getPlan, planImage } from "@/lib/server/plans";

/** The photo a plan was made from. Visible to the owner, and to anyone with the link once the plan is shared. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [account, row] = await Promise.all([currentAccount(), getPlan(id)]);
  if (!row) return problem(404, "Not found.");
  const mine = !!account && account.id === row.account_id;
  if (!mine && !(row.is_public && row.status === "done")) return problem(404, "Not found.");
  const img = await planImage(id);
  if (!img?.image) return problem(404, "Not found.");
  return new Response(Buffer.from(img.image, "base64"), {
    headers: {
      "Content-Type": img.image_mime ?? "image/jpeg",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}

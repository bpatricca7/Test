import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/config";

export default function robots(): MetadataRoute.Robots {
  // A preview or demo deployment: pages carry "noindex", and no sitemap is offered.
  if (process.env.HEWN_NOINDEX === "1") return { rules: [{ userAgent: "*", allow: "/" }] };
  return {
    // Personal plans and the workshop are private; everything else is meant to be found.
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/plan/", "/account"] }],
    sitemap: `${BRAND.url}/sitemap.xml`,
    host: BRAND.url,
  };
}

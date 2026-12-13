import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/config";

export default function robots(): MetadataRoute.Robots {
  return {
    // Personal plans and the workshop are private; everything else is meant to be found.
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/plan/", "/account"] }],
    sitemap: `${BRAND.url}/sitemap.xml`,
    host: BRAND.url,
  };
}

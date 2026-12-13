import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/config";
import { sampleSlugs } from "@/lib/samples/plans";

/** Updated by hand when the public pages change, so crawlers are not told every page changed on every deploy. */
const UPDATED = "2026-12-13";

export default function sitemap(): MetadataRoute.Sitemap {
  const at = (path: string, priority: number, changeFrequency: "weekly" | "monthly" | "yearly"): MetadataRoute.Sitemap[number] => ({
    url: `${BRAND.url}${path}`,
    lastModified: UPDATED,
    changeFrequency,
    priority,
  });
  return [
    at("/", 1, "weekly"),
    at("/studio", 0.9, "monthly"),
    at("/plans", 0.9, "weekly"),
    ...sampleSlugs().map((slug) => at(`/plans/${slug}`, 0.8, "monthly")),
    at("/pricing", 0.7, "monthly"),
    at("/terms", 0.2, "yearly"),
    at("/privacy", 0.2, "yearly"),
  ];
}

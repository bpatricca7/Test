import type { NextConfig } from "next";

// Canonical links, the sitemap and social images are written at build time, so the public address
// has to be known then. Use the explicit setting, or fall back to what the host says about itself.
const hosted = process.env.RAILWAY_PUBLIC_DOMAIN ?? process.env.VERCEL_PROJECT_PRODUCTION_URL;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? (hosted ? `https://${hosted}` : undefined);

const nextConfig: NextConfig = {
  env: siteUrl ? { NEXT_PUBLIC_SITE_URL: siteUrl } : {},
  cacheComponents: true,
  // PGlite ships its Postgres build as WebAssembly files that must be loaded from node_modules.
  serverExternalPackages: ["@electric-sql/pglite"],
  poweredByHeader: false,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

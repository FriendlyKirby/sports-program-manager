import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components is off on purpose: every page in this staff-only app reads
  // the auth cookie and shows per-request data, so classic dynamic rendering is
  // simpler to reason about and needs no Suspense/"use cache" plumbing.
  cacheComponents: false,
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

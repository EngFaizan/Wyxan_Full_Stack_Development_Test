import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The browser tests build into their own folder so they never disturb a running "next dev".
  distDir: process.env.NEXT_DIST_DIR || ".next",
  transpilePackages: ["@sw/shared"],
  agentRules: false,
  experimental: { agentUpgrade: false },
  cacheComponents: true,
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

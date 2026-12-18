import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build a self-contained server (.next/standalone) with only the files it
  // needs, so the Docker image doesn't carry all of node_modules.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // The dev-only "N" badge would sit on top of our sidebar footer.
  devIndicators: { position: "bottom-right" },
  // Load these Node-only libraries with plain `require` instead of running
  // them through the Next.js bundler: less build work, fewer surprises.
  // (They CAN be bundled: the worker image bundles them with esbuild.)
  serverExternalPackages: ["bullmq", "ioredis"],
};

export default nextConfig;

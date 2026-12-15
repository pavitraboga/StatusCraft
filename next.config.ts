import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The dev-only "N" badge would sit on top of our sidebar footer.
  devIndicators: { position: "bottom-right" },
  // Load these with plain Node `require` instead of bundling them.
  // BullMQ reads its Redis Lua scripts from files next to its own code,
  // and bundling would move the code away from those files.
  serverExternalPackages: ["bullmq", "ioredis"],
};

export default nextConfig;

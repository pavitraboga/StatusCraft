import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The dev-only "N" badge would sit on top of our sidebar footer.
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;

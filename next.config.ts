import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    serverActions: {
      // Parts can be large; the upload route enforces the real per-file cap.
      bodySizeLimit: "2mb",
    },
  },
};

export default nextConfig;

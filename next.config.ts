import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Runner applications carry up to four document uploads of 10 MB each.
      bodySizeLimit: "45mb",
    },
  },
};

export default nextConfig;

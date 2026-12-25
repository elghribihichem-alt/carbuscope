import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  output: "standalone",
  outputFileTracingExcludes: {
    "/*": ["db/**/*", "stockage/**/*", "local-recovery/**/*", "local-tools/**/*", ".env*"],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;

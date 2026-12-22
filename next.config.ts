import type { NextConfig } from "next";
import { buildSecurityHeaders, securityHeadersEnv } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    const env = securityHeadersEnv(process.env.NODE_ENV);
    return [{ source: "/(.*)", headers: buildSecurityHeaders(env) }];
  },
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

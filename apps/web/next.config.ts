import type { NextConfig } from "next";

const origin = process.env.API_ORIGIN?.trim().replace(/\/+$/, "");

if (process.env.VERCEL === "1" && !origin) {
  throw new Error("Set API_ORIGIN to the deployed HTTPS API origin on Vercel.");
}

if (origin) {
  const url = new URL(origin);
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  const validProtocol = local
    ? process.env.VERCEL !== "1" && ["http:", "https:"].includes(url.protocol)
    : url.protocol === "https:";
  if (url.origin !== origin || !validProtocol) {
    throw new Error("API_ORIGIN must be an HTTPS origin without a path or credentials.");
  }
}

const nextConfig: NextConfig = {
  // The client strips trailing slashes, leaving same-origin /api/v1 requests.
  ...(origin && {
    env: { NEXT_PUBLIC_API_URL: "/" },
    async rewrites() {
      return [{ source: "/api/v1/:path*", destination: `${origin}/api/v1/:path*` }];
    },
  }),
  devIndicators: false,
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

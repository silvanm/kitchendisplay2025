import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages behind the IP allowlist (src/middleware.ts) must not be cached by
  // App Hosting's CDN: a cached copy would be served to anyone without the
  // middleware running. Same paths as the middleware matcher.
  headers: async () => [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|office|api/office-weather).*)",
      headers: [{ key: "Cache-Control", value: "private, no-store" }],
    },
  ],
};

export default nextConfig;

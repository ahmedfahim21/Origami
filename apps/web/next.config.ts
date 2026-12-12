import { join } from "node:path";
import type { NextConfig } from "next";

/**
 * Generated apps run at /sandbox (a static site built by scripts/buildSandbox.mjs), inside a frame
 * with no same-origin access. This policy is the
 * other half: the app's code can't reach the network, except map tiles and the map's worker.
 * Images come only from what the app is given (the checker bans URLs written into the code).
 */
const SANDBOX_CSP = [
  "default-src 'none'",
  // unsafe-eval: the runner turns each app's checked code into a module with new Function.
  "script-src 'self' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.cartocdn.com https://unpkg.com",
  "worker-src blob: https://unpkg.com",
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const config: NextConfig = {
  transpilePackages: ["@origami/core"],
  // Tailwind's compiler (used to style each generated app) has native parts; load it from node_modules.
  serverExternalPackages: ["@tailwindcss/node", "@tailwindcss/oxide", "lightningcss"],
  turbopack: { root: join(import.meta.dirname, "../..") },
  async headers() {
    return [
      {
        source: "/sandbox/:path*",
        headers: [
          { key: "Content-Security-Policy", value: SANDBOX_CSP },
          // The sandbox's origin is opaque, so its own font requests count as cross-origin.
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
    ];
  },
};

export default config;

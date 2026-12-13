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
  // The sandbox compiler resolves CSS imports at request time, outside the JS module graph.
  outputFileTracingRoot: join(import.meta.dirname, "../.."),
  outputFileTracingIncludes: {
    "/api/sandbox": [
      // Lightning CSS chooses its platform package dynamically at module load.
      // Trace files via the sibling package path where Node actually resolves them.
      "../../node_modules/.pnpm/lightningcss@*/node_modules/lightningcss-*/{*.node,package.json}",
      "../../node_modules/lightningcss-*/{*.node,package.json}",
      "./node_modules/lightningcss-*/{*.node,package.json}",
      "./src/app/globals.css",
      "./node_modules/@origami/core/{package.json,src/ui/ui.css,src/ui/kit/shadcn.css}",
      "./node_modules/@fontsource-variable/geist/{package.json,index.css}",
      "./node_modules/tailwindcss/{package.json,*.css}",
      "./node_modules/tw-animate-css/{package.json,dist/tw-animate.css}",
      "./node_modules/maplibre-gl/{package.json,dist/maplibre-gl.css}",
      // pnpm may preserve the workspace symlink or copy the package into node_modules.
      "../../packages/core/src/ui/{ui.css,kit/shadcn.css}",
      "../../packages/core/node_modules/tailwindcss/{package.json,*.css}",
      "../../packages/core/node_modules/tw-animate-css/{package.json,dist/tw-animate.css}",
      "../../packages/core/node_modules/maplibre-gl/{package.json,dist/maplibre-gl.css}",
    ],
  },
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

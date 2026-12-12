import { EXTENSION_PUBLIC_KEY } from "@origami/core/extension";
import { join } from "node:path";

import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

// Maps run MapLibre's worker, which must ship inside the extension (no remotely hosted code).
const mapWorker = join(import.meta.dirname, "../../packages/core/node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs");

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  imports: false,
  vite: () => ({ plugins: [tailwindcss()] }),
  hooks: {
    "build:publicAssets": (_, assets) => {
      assets.push({ absoluteSrc: mapWorker, relativeDest: "maplibre-gl-worker.mjs" });
    },
  },
  manifest: {
    name: "Origami",
    description: "Say what you want to do. Origami finds the pages and makes them into an app.",
    key: EXTENSION_PUBLIC_KEY,
    action: { default_title: "Open Origami" },
    // favicon: site icons from Chrome's own cache. tabGroups: the pages found for a goal open as one group.
    // declarativeNetRequestWithHostAccess: see public/frames.json.
    permissions: ["tabs", "tabGroups", "scripting", "storage", "unlimitedStorage", "favicon", "declarativeNetRequestWithHostAccess"],
    // Any site: pages are opened and read for a goal, and the pointer works on every page.
    host_permissions: ["http://*/*", "https://*/*"],
    // Lets a GenTab show its source pages beside it. Only frames that Origami's own pages open lose the
    // headers that forbid framing; the same pages opened anywhere else are untouched.
    declarative_net_request: { rule_resources: [{ id: "frames", enabled: true, path: "frames.json" }] },
    // Origami's site may hand the extension a signed-in session from its /connect page.
    externally_connectable: { matches: [...new Set(["http://127.0.0.1:4747/*", "http://localhost:4747/*", ...(process.env.WXT_ORIGAMI_URL ? [`${new URL(process.env.WXT_ORIGAMI_URL).origin}/*`] : [])])] },
    commands: {
      "ask-pointer": { suggested_key: { default: "Alt+J", mac: "Alt+J" }, description: "Ask about this page at the pointer" },
    },
  },
});

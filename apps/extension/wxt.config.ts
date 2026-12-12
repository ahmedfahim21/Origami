import { EXTENSION_PUBLIC_KEY } from "@burned/core/extension";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  imports: false,
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: "Burned",
    description: "Say what you want to do. Burned finds the pages and makes them into an app.",
    key: EXTENSION_PUBLIC_KEY,
    action: { default_title: "Open Burned" },
    // favicon: site icons from Chrome's own cache. tabGroups: the pages found for a goal open as one group.
    // declarativeNetRequestWithHostAccess: see public/frames.json.
    permissions: ["tabs", "tabGroups", "scripting", "storage", "unlimitedStorage", "favicon", "declarativeNetRequestWithHostAccess"],
    // Any site: pages are opened and read for a goal, and the pointer works on every page.
    host_permissions: ["http://*/*", "https://*/*"],
    // Lets a GenTab show its source pages beside it. Only frames that Burned's own pages open lose the
    // headers that forbid framing; the same pages opened anywhere else are untouched.
    declarative_net_request: { rule_resources: [{ id: "frames", enabled: true, path: "frames.json" }] },
    commands: {
      "ask-pointer": { suggested_key: { default: "Alt+J", mac: "Alt+J" }, description: "Ask about this page at the pointer" },
    },
  },
});

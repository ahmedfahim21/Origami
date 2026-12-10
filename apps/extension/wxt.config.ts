import { EXTENSION_PUBLIC_KEY } from "@burned/core/extension";
import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  imports: false,
  manifest: {
    name: "Burned",
    description: "Turn your open tabs into an app.",
    key: EXTENSION_PUBLIC_KEY,
    action: { default_title: "Open Burned" },
    permissions: ["tabs", "scripting", "storage", "unlimitedStorage"],
    // Any site, since any tab can be picked. A page is read only when the user picks its tab, or refreshes an app made from it.
    host_permissions: ["http://*/*", "https://*/*"],
  },
});

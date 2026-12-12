import { locate } from "@burned/core";
import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";

import { mark } from "../lib/mark";
import { isHidden } from "../lib/page";

/** A source page shown inside a GenTab: highlights what the GenTab asks for. Does nothing anywhere else. */
export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  allFrames: true,
  runAt: "document_idle",
  main() {
    const burned = `chrome-extension://${browser.runtime.id}`;
    if (window === window.top || location.ancestorOrigins[0] !== burned) return;
    addEventListener("message", (e: MessageEvent<{ type?: string; id?: number; quote?: string; value?: string | null }>) => {
      if (e.origin !== burned || e.data?.type !== "burned-highlight" || typeof e.data.quote !== "string") return;
      const range = locate(document, e.data.quote, e.data.value ?? null, isHidden);
      if (range) mark(range);
      window.parent.postMessage({ type: "burned-highlighted", id: e.data.id, found: Boolean(range) }, burned);
    });
    window.parent.postMessage({ type: "burned-frame-ready", url: location.href }, burned);
  },
});

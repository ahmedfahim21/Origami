import { locate, readPage, readPreview } from "@burned/core";
import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";

import { mark } from "../lib/mark";
import { isHidden } from "../lib/page";

type Ask = { type?: string; id?: number; quote?: string; value?: string | null };

/**
 * A page shown inside Burned (a workspace tab, or a GenTab's source pane): reads
 * itself and highlights lines when Burned asks. Does nothing anywhere else.
 */
export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  allFrames: true,
  // Not document_idle: ad-heavy pages can take half a minute to go idle. Reading waits for the text to settle instead.
  runAt: "document_end",
  main() {
    const burned = `chrome-extension://${browser.runtime.id}`;
    if (window === window.top || location.ancestorOrigins[0] !== burned) return;
    const tell = (msg: object) => window.parent.postMessage(msg, burned);
    addEventListener("message", (e: MessageEvent<Ask>) => {
      if (e.origin !== burned) return;
      if (e.data?.type === "burned-read") {
        tell({ type: "burned-page", id: e.data.id, doc: readPage(document, { id: "t", url: location.href }, { isHidden }), preview: readPreview(document) });
      }
      if (e.data?.type === "burned-highlight" && typeof e.data.quote === "string") {
        const range = locate(document, e.data.quote, e.data.value ?? null, isHidden);
        if (range) mark(range);
        tell({ type: "burned-highlighted", id: e.data.id, found: Boolean(range) });
      }
    });
    tell({ type: "burned-frame-ready", url: location.href });
  },
});

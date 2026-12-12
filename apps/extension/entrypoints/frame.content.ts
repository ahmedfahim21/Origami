import { locate, readPage, readPreview } from "@origami/core";
import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";

import { mark } from "../lib/mark";
import { isHidden } from "../lib/page";

type Ask = { type?: string; id?: number; quote?: string; value?: string | null };

/**
 * A page shown inside Origami (a workspace tab, or a GenTab's source pane): reads
 * itself and highlights lines when Origami asks. Does nothing anywhere else.
 */
export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  allFrames: true,
  // Not document_idle: ad-heavy pages can take half a minute to go idle. Reading waits for the text to settle instead.
  runAt: "document_end",
  main() {
    const origami = `chrome-extension://${browser.runtime.id}`;
    if (window === window.top || location.ancestorOrigins[0] !== origami) return;
    const tell = (msg: object) => window.parent.postMessage(msg, origami);
    addEventListener("message", (e: MessageEvent<Ask>) => {
      if (e.origin !== origami) return;
      if (e.data?.type === "origami-read") {
        tell({ type: "origami-page", id: e.data.id, doc: readPage(document, { id: "t", url: location.href }, { isHidden }), preview: readPreview(document) });
      }
      if (e.data?.type === "origami-highlight" && typeof e.data.quote === "string") {
        const range = locate(document, e.data.quote, e.data.value ?? null, isHidden);
        if (range) mark(range);
        tell({ type: "origami-highlighted", id: e.data.id, found: Boolean(range) });
      }
    });
    tell({ type: "origami-frame-ready", url: location.href });
  },
});

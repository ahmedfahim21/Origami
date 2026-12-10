import { locate } from "@burned/core";
import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";

import { isHidden } from "../lib/page";

/** Runs in a source tab: highlights the wanted line and scrolls to it. Returns whether it's there. */
export default defineUnlistedScript(() => {
  const wanted = globalThis.burnedWanted;
  const range = wanted && locate(document, wanted.quote, wanted.value, isHidden);
  if (!range) return false;

  if (!document.getElementById("burned-style")) {
    const style = document.createElement("style");
    style.id = "burned-style";
    style.textContent = "::highlight(burned) { background: #ffd84d; color: #000; }";
    document.head.append(style);
  }
  CSS.highlights.set("burned", new Highlight(range));
  const { startContainer: at, startOffset } = range;
  const node = at.nodeType === Node.TEXT_NODE ? at : (at.childNodes[startOffset] ?? at);
  (node instanceof Element ? node : node.parentElement)?.scrollIntoView({ block: "center", behavior: "instant" });
  return true;
});

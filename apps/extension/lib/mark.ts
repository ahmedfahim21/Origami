import { locate } from "@origami/core";

import { isHidden } from "./page";

/** Highlighting a line on the page the code is running in. */

const STYLE_ID = "origami-style";

export function mark(range: Range): void {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = "::highlight(origami) { background: #ffd84d; color: #000; }";
    document.head.append(style);
  }
  CSS.highlights.set("origami", new Highlight(range));
  const { startContainer: at, startOffset } = range;
  const node = at.nodeType === Node.TEXT_NODE ? at : (at.childNodes[startOffset] ?? at);
  (node instanceof Element ? node : node.parentElement)?.scrollIntoView({ block: "center", behavior: "smooth" });
}

/** The part of a block's text that's written on the page as it is: no heading marks, one table cell. */
export function quoteOf(blockText: string): string {
  const text = blockText.replace(/^(#{1,6}|[-*•]|\d+\.)\s+/, "");
  const cells = text.split(" | ");
  return cells.reduce((a, b) => (b.length > a.length ? b : a)).trim();
}

/** Highlight a block of this page by its text. Returns whether it was found. */
export function markBlock(blockText: string): boolean {
  const range = locate(document, quoteOf(blockText), null, isHidden);
  if (range) mark(range);
  return Boolean(range);
}

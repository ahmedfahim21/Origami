import { visibleLines } from "./blocks";

/** Find a line `readBlocks` read, so it can be highlighted: just the value if it's in one piece, else the whole line. Null when the page doesn't show it. */
export function locate(doc: Document, quote: string, value: string | null, isHidden: (el: Element) => boolean = () => false): Range | null {
  const line = visibleLines(doc, isHidden).find((l) => l.text.includes(quote));
  if (!line) return null;
  const range = doc.createRange();
  range.setStartBefore(line.start);
  range.setEndAfter(line.end);
  if (!value) return range;

  const walker = doc.createTreeWalker(range.commonAncestorContainer, 4 /* text */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = range.intersectsNode(node) ? (node.nodeValue ?? "").indexOf(value) : -1;
    if (at === -1) continue;
    range.setStart(node, at);
    range.setEnd(node, at + value.length);
    break;
  }
  return range;
}

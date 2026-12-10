import type { Block, TabDoc } from "../types";

/**
 * Turn a page into numbered blocks of text, so the model can say which block a
 * fact came from and we can check it and scroll to it. Runs in the page (the
 * extension) and in tests (linkedom), so it uses only plain DOM.
 */

const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "NAV", "FOOTER", "IFRAME", "BUTTON", "SELECT", "CANVAS", "VIDEO", "AUDIO"]);
const INLINE = new Set(
  "A ABBR B BDI BDO CITE CODE DATA DFN EM FONT I KBD LABEL MARK Q S SAMP SMALL SPAN STRONG SUB SUP TIME U VAR WBR INS DEL BIG".split(" "),
);
const MAX_BLOCK_CHARS = 500;
const ELEMENT = 1;
const TEXT = 3;

export interface ReadOptions {
  /** Stop after this much text. ~4 chars a token in English. */
  maxChars?: number;
  /** The extension passes a real visibility test; linkedom has no layout. */
  isHidden?: (el: Element) => boolean;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Break a long run at sentence ends, so a cited block is small enough to point at. */
function pieces(text: string): string[] {
  if (text.length <= MAX_BLOCK_CHARS) return [text];
  const out: string[] = [];
  let current = "";
  for (const sentence of text.split(/(?<=[.!?।])\s+/)) {
    if (current && current.length + sentence.length > MAX_BLOCK_CHARS) {
      out.push(current);
      current = sentence;
    } else current = current ? `${current} ${sentence}` : sentence;
  }
  if (current) out.push(current);
  return out;
}

/** A page's machine-readable data (schema.org), as "path: value" lines. Shops put price and rating here. */
function structuredData(doc: Document): string[] {
  const out: string[] = [];
  const visit = (value: unknown, path: string, depth: number) => {
    if (value === null || value === undefined || depth > 4) return;
    if (Array.isArray(value)) return value.slice(0, 30).forEach((v) => visit(v, path, depth + 1));
    if (typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        if (k.startsWith("@") || /^(image|logo|url|sameAs|breadcrumb|review|publisher|mainEntityOfPage|potentialAction)$/i.test(k)) continue;
        visit(v, path ? `${path}.${k}` : k, depth + 1);
      }
      return;
    }
    const text = clean(String(value));
    if (text && !/^https?:/.test(text)) out.push(`${path}: ${text.slice(0, MAX_BLOCK_CHARS)}`);
  };
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    let data: unknown;
    try {
      data = JSON.parse(script.textContent ?? "");
    } catch (err) {
      // The site's own broken markup; the visible page is still read below.
      console.warn("skipped malformed structured data:", err instanceof Error ? err.message : err);
      continue;
    }
    visit(data, "", 0);
  }
  return out.slice(0, 60);
}

/** Visible text, one string per paragraph, heading, list item or table row. */
function visibleText(root: Element, isHidden: (el: Element) => boolean): string[] {
  const out: string[] = [];
  let run = "";
  let term = "";
  const flush = () => {
    const text = clean(run);
    run = "";
    if (text) out.push(text);
  };
  const walk = (node: Node) => {
    if (node.nodeType === TEXT) {
      run += node.nodeValue ?? "";
      return;
    }
    if (node.nodeType !== ELEMENT) return;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag) || el.getAttribute("aria-hidden") === "true" || isHidden(el)) return;
    if (tag === "BR") {
      run += " ";
      return;
    }
    if (INLINE.has(tag)) {
      el.childNodes.forEach(walk);
      return;
    }
    flush();
    if (tag === "TR" && !el.querySelector("table")) {
      const cells = [...el.children].map((c) => clean(c.textContent ?? "")).filter(Boolean);
      if (cells.length) out.push(cells.join(" | "));
      return;
    }
    if (tag === "DT") {
      term = clean(el.textContent ?? "");
      return;
    }
    if (tag === "DD") {
      const text = clean(el.textContent ?? "");
      if (text) out.push(term ? `${term}: ${text}` : text);
      return;
    }
    if (/^H[1-6]$/.test(tag)) {
      const text = clean(el.textContent ?? "");
      if (text) out.push(`# ${text}`);
      return;
    }
    el.childNodes.forEach(walk);
    flush();
  };
  walk(root);
  flush();
  return out;
}

export function readBlocks(doc: Document, tabId: string, { maxChars = 48_000, isHidden = () => false }: ReadOptions = {}): Block[] {
  const blocks: Block[] = [];
  const seen = new Set<string>();
  let total = 0;
  const main = doc.querySelector("main, [role=main], article") ?? doc.body;
  // A short <main> usually means the page's content lives elsewhere.
  const root = main !== doc.body && clean(main.textContent ?? "").length < 1500 ? doc.body : main;
  for (const text of [...structuredData(doc), ...visibleText(root, isHidden)]) {
    for (const piece of pieces(text)) {
      if (piece.length < 2 || seen.has(piece)) continue;
      if (total + piece.length > maxChars) return blocks;
      seen.add(piece);
      total += piece.length;
      blocks.push({ id: `${tabId}.${blocks.length + 1}`, text: piece });
    }
  }
  return blocks;
}

export function readPage(doc: Document, tab: { id: string; url: string }, options?: ReadOptions): TabDoc {
  return { ...tab, title: clean(doc.title) || tab.url, blocks: readBlocks(doc, tab.id, options) };
}

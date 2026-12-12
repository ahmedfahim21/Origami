import type { Block, PageImage, TabDoc } from "../types";

/**
 * Turn a page into numbered blocks of text, so the model can say which block a
 * fact came from and we can check it and scroll to it. Runs on the server and in
 * tests (both linkedom), so it uses only plain DOM.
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
  /** For a real browser DOM, a visibility test; linkedom has no layout. */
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
  // Long pasted rows, logs and OCR can have no sentence separators at all.
  return out.flatMap((part) => part.match(/.{1,500}/gu) ?? []);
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

/** A line of visible text, and the first and last nodes it's made of. */
export interface Line {
  text: string;
  start: Node;
  end: Node;
}

/** Where a page's content is. */
function contentOf(doc: Document): Element {
  const main = doc.querySelector("main, [role=main], article") ?? doc.body;
  // A short <main> usually means the page's content lives elsewhere.
  return main !== doc.body && clean(main.textContent ?? "").length < 1500 ? doc.body : main;
}

/** Visible text, one line per paragraph, heading, list item or table row. */
export function visibleLines(doc: Document, isHidden: (el: Element) => boolean): Line[] {
  const out: Line[] = [];
  let run: Node[] = [];
  let term = "";
  const flush = () => {
    const text = clean(run.map((n) => n.nodeValue ?? " ").join(""));
    const said = run.filter((n) => n.nodeValue?.trim());
    run = [];
    if (text) out.push({ text, start: said[0]!, end: said.at(-1)! });
  };
  const walk = (node: Node) => {
    if (node.nodeType === TEXT) {
      run.push(node);
      return;
    }
    if (node.nodeType !== ELEMENT) return;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag) || el.getAttribute("aria-hidden") === "true" || isHidden(el)) return;
    if (tag === "BR") {
      run.push(el);
      return;
    }
    if (INLINE.has(tag)) {
      el.childNodes.forEach(walk);
      return;
    }
    flush();
    const add = (text: string) => {
      if (text) out.push({ text, start: el, end: el });
    };
    const own = () => clean(el.textContent ?? "");
    if (tag === "TR" && !el.querySelector("table")) {
      add([...el.children].map((c) => clean(c.textContent ?? "")).filter(Boolean).join(" | "));
      return;
    }
    if (tag === "DT") {
      term = own();
      return;
    }
    if (tag === "DD") {
      const text = own();
      add(text && term ? `${term}: ${text}` : text);
      return;
    }
    if (/^H[1-6]$/.test(tag)) {
      const text = own();
      add(text && `# ${text}`);
      return;
    }
    el.childNodes.forEach(walk);
    flush();
  };
  walk(contentOf(doc));
  flush();
  return out;
}

export function readBlocks(doc: Document, tabId: string, { maxChars = 48_000, isHidden = () => false }: ReadOptions = {}): Block[] {
  const blocks: Block[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const text of [...structuredData(doc), ...visibleLines(doc, isHidden).map((l) => l.text)]) {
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

/** A page from plain text, such as a window's text read through macOS accessibility: one block per line. */
export function readText(lines: string[], tab: { id: string; url: string; title: string }, { maxChars = 48_000 } = {}): TabDoc {
  const blocks: Block[] = [];
  let total = 0;
  let previous = "";
  for (const line of lines) {
    const row = clean(line);
    if (row === previous && /\p{L}/u.test(row)) continue;
    previous = row;
    for (const piece of pieces(row)) {
      if (!piece || (piece.length === 1 && !/\p{N}/u.test(piece))) continue;
      if (total + piece.length > maxChars || blocks.length === 4000) return { ...tab, blocks };
      total += piece.length;
      blocks.push({ id: `${tab.id}.${blocks.length + 1}`, text: piece });
    }
  }
  return { ...tab, blocks };
}

const MAX_IMAGES = 40;
/** Smaller than this is an icon or a thumbnail strip, not a picture of the thing. */
const MIN_PICTURE_PX = 160;

function httpUrl(raw: string | null | undefined, base: string | undefined): string | null {
  if (!raw?.trim() || !URL.canParse(raw.trim(), base)) return null;
  const url = new URL(raw.trim(), base);
  if (url.username || url.password) return null;
  return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
}

/** Prefer a medium responsive image over either a tiny preview or a multi-megabyte original. */
function pictureUrl(img: HTMLImageElement, base: string | undefined): string | null {
  const attr = (name: string) => img.getAttribute(name);
  const candidates = (attr("data-srcset") || attr("srcset") || "").split(",").flatMap((entry) => {
    const match = entry.trim().match(/^(\S+)\s+(\d+(?:\.\d+)?)(w|x)$/);
    if (!match) return [];
    const src = httpUrl(match[1], base);
    const width = Number(match[2]) * (match[3] === "x" ? 480 : 1);
    return src && width >= MIN_PICTURE_PX ? [{ src, width }] : [];
  });
  const best = candidates.sort((a, b) => Math.abs(a.width - 960) - Math.abs(b.width - 960))[0];
  if (best) return best.src;
  for (const raw of [attr("data-src"), attr("data-original"), img.currentSrc, attr("src")]) {
    const src = httpUrl(raw, base);
    if (src && !/\/(?:spacer|blank|placeholder|pixel)(?:[.-]|$)/i.test(new URL(src).pathname)) return src;
  }
  return null;
}

/** Pictures that say what they show: the share image, then images with alt text big enough to be photos. */
export function readImages(doc: Document, isHidden: (el: Element) => boolean = () => false): PageImage[] {
  const base = URL.canParse(doc.baseURI) ? doc.baseURI : undefined;
  const out: PageImage[] = [];
  const seen = new Set<string>();
  const add = (src: string | null, alt: string, share = false) => {
    if (!src || seen.has(src) || out.length >= MAX_IMAGES) return;
    seen.add(src);
    out.push({ src, alt: clean(alt).slice(0, 300), ...(share && { share }) });
  };
  const share = readPreview(doc).image;
  add(share, clean(doc.title), true);
  for (const img of doc.querySelectorAll("img")) {
    const alt = img.getAttribute("alt") ?? "";
    if (out.length >= MAX_IMAGES) break;
    if (clean(alt).length < 3 || /\b(icon|logo|avatar|placeholder|pixel)\b/i.test(alt) || isHidden(img)) continue;
    const el = img as HTMLImageElement;
    const width = el.naturalWidth || Number(img.getAttribute("width")) || 0;
    const height = el.naturalHeight || Number(img.getAttribute("height")) || 0;
    // The server DOM doesn't load files. Unknown dimensions don't imply a small picture.
    if ((width > 0 && width < MIN_PICTURE_PX) || (height > 0 && height < 80)) continue;
    add(pictureUrl(el, base), alt);
  }
  return out;
}

export function readPage(doc: Document, tab: { id: string; url: string }, options?: ReadOptions): TabDoc {
  return { ...tab, title: clean(doc.title) || tab.url, blocks: readBlocks(doc, tab.id, options), images: readImages(doc, options?.isHidden) };
}

/** What a link card shows for a page: its share image and summary, from its own meta tags. */
export interface Preview {
  image: string | null;
  description: string | null;
}

export function readPreview(doc: Document): Preview {
  const meta = (...names: string[]) => {
    for (const n of names) {
      const v = doc.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute("content")?.trim();
      if (v) return v;
    }
    return null;
  };
  // A page's own tag may be junk; a card without a picture is fine.
  const image = httpUrl(meta("og:image", "twitter:image", "og:image:url"), URL.canParse(doc.baseURI) ? doc.baseURI : undefined);
  const description = meta("og:description", "description", "twitter:description");
  return { image, description: description ? clean(description).slice(0, 300) : null };
}

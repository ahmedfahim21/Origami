import type { Preview, TabDoc } from "@origami/core";

/**
 * Talking to pages shown in Origami's own frames (see frame.content.ts): reading
 * them, and highlighting a line in them. Every reply is matched to its frame and
 * its request, so pages can't answer for one another.
 */

const READY_MS = 25_000;
const SETTLE_MS = 700;
const SETTLE_TRIES = 4;
const HIGHLIGHT_TRIES = 8;
const HIGHLIGHT_GAP_MS = 500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let nextId = 1;
const ready = new WeakSet<Window>();

addEventListener("message", (e: MessageEvent<{ type?: string }>) => {
  if (e.data?.type === "origami-frame-ready" && e.source) ready.add(e.source as Window);
});

function waitReady(frame: HTMLIFrameElement): Promise<Window> {
  return new Promise((resolve, reject) => {
    const win = frame.contentWindow;
    if (win && ready.has(win)) return resolve(win);
    const timer = setTimeout(() => {
      removeEventListener("message", on);
      reject(new Error("The page didn't load inside Origami."));
    }, READY_MS);
    const on = (e: MessageEvent<{ type?: string }>) => {
      if (e.data?.type !== "origami-frame-ready" || e.source !== frame.contentWindow) return;
      clearTimeout(timer);
      removeEventListener("message", on);
      resolve(e.source as Window);
    };
    addEventListener("message", on);
  });
}

function request<T>(win: Window, msg: object, replyType: string, ms = 5000): Promise<T> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      removeEventListener("message", on);
      reject(new Error("The page stopped answering."));
    }, ms);
    const on = (e: MessageEvent<{ type?: string; id?: number }>) => {
      if (e.source !== win || e.data?.type !== replyType || e.data.id !== id) return;
      clearTimeout(timer);
      removeEventListener("message", on);
      resolve(e.data as T);
    };
    addEventListener("message", on);
    win.postMessage({ ...msg, id }, "*");
  });
}

/** A framed page's text, read until it stops changing (prices often arrive late), with blocks under `docId`. */
export async function readFrame(frame: HTMLIFrameElement, docId: string): Promise<{ doc: TabDoc; preview: Preview }> {
  const win = await waitReady(frame);
  const once = () => request<{ doc: TabDoc; preview: Preview }>(win, { type: "origami-read" }, "origami-page");
  let got = await once();
  for (let n = 0; n < SETTLE_TRIES; n++) {
    await sleep(SETTLE_MS);
    const again = await once();
    const settled = JSON.stringify(again.doc.blocks) === JSON.stringify(got.doc.blocks);
    got = again;
    if (settled) break;
  }
  const { doc, preview } = got;
  if (doc.blocks.length === 0) throw new Error("There's no text on this page.");
  return { preview, doc: { ...doc, id: docId, title: doc.title.slice(0, 500), blocks: doc.blocks.map((b, n) => ({ id: `${docId}.${n + 1}`, text: b.text })) } };
}

/** Highlight a line in a framed page. Pages fill in late, so it asks a few times. */
export async function highlightFrame(frame: HTMLIFrameElement, quote: string, value: string | null): Promise<boolean> {
  const win = await waitReady(frame);
  for (let n = 0; n < HIGHLIGHT_TRIES; n++) {
    const { found } = await request<{ found: boolean }>(win, { type: "origami-highlight", quote, value }, "origami-highlighted");
    if (found) return true;
    await sleep(HIGHLIGHT_GAP_MS);
  }
  return false;
}

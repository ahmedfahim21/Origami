import { readText, type TabDoc, windowUrl } from "@origami/core";

/**
 * The Mac notch app and its page. The app reads what's on screen when the person asks
 * (through macOS accessibility and the browsers' own scripting) and hands it to this page,
 * which builds the app through this site's API.
 */

/** A window's text, read through accessibility. */
export interface DesktopWindow {
  app: string;
  title: string;
  lines: string[];
  /** The window the person was in when they asked. */
  front: boolean;
}

/** A browser tab, read on the server like any web page. */
export interface BrowserTab {
  app: string;
  url: string;
  title: string;
}

export interface DesktopContext {
  windows: DesktopWindow[];
  tabs: BrowserTab[];
  /** Text selected in the front app, if any. */
  selection: string | null;
  /** What couldn't be read, and why: a permission not granted, an app that didn't answer. */
  problems: string[];
}

/** One thing that will be read, shown to the person before anything is sent. */
export interface ContextSource {
  key: string;
  kind: "window" | "tab" | "selection";
  app: string;
  title: string;
}

/** Most windows read at once, and most pages an app is made from (the ideas route takes 12). */
const MAX_WINDOWS = 4;
const MAX_TABS = 8;
export const MAX_SOURCES = 12;

export function sourcesOf(ctx: DesktopContext): ContextSource[] {
  const front = ctx.windows.find((w) => w.front);
  const out: ContextSource[] = [];
  if (ctx.selection?.trim()) out.push({ key: "selection", kind: "selection", app: front?.app ?? "Selection", title: "Selected text" });
  for (const w of ctx.windows.filter((w) => w.lines.length > 0).slice(0, MAX_WINDOWS)) {
    out.push({ key: `window:${w.app}:${w.title}`, kind: "window", app: w.app, title: w.title || w.app });
  }
  for (const t of ctx.tabs.filter((t) => /^https?:/.test(t.url)).slice(0, MAX_TABS)) {
    out.push({ key: `tab:${t.url}`, kind: "tab", app: t.app, title: t.title || t.url });
  }
  return out.slice(0, MAX_SOURCES);
}

/**
 * The pages an app is made from: windows and the selection become pages here, numbered t1, t2…;
 * tabs are left for the server to read (it fetches public pages only). `skip` holds the keys of
 * sources the person turned off.
 */
export function pagesOf(ctx: DesktopContext, skip: ReadonlySet<string>): { docs: TabDoc[]; toRead: { id: string; url: string }[] } {
  const keep = sourcesOf(ctx).filter((s) => !skip.has(s.key));
  const docs: TabDoc[] = [];
  const toRead: { id: string; url: string }[] = [];
  let n = 0;
  for (const s of keep) {
    const id = `t${++n}`;
    if (s.kind === "selection") {
      docs.push(readText(ctx.selection!.split("\n"), { id, url: windowUrl(s.app, "Selected text"), title: `Selected in ${s.app}` }));
    } else if (s.kind === "window") {
      const w = ctx.windows.find((w) => `window:${w.app}:${w.title}` === s.key)!;
      docs.push(readText(w.lines, { id, url: windowUrl(w.app, w.title), title: w.title || w.app }));
    } else {
      toRead.push({ id, url: s.key.slice("tab:".length) });
    }
  }
  return { docs: docs.filter((d) => d.blocks.length > 0), toRead };
}

/** Messages to the Mac app. */
export type MacMessage =
  | { type: "ready" }
  | { type: "signin" }
  | { type: "close" }
  | { type: "open"; url: string }
  | { type: "focus"; app: string; title: string };

interface MacBridge {
  postMessage(message: MacMessage): void;
}

function bridge(): MacBridge | null {
  return (window as { webkit?: { messageHandlers?: { origami?: MacBridge } } }).webkit?.messageHandlers?.origami ?? null;
}

export const inMacApp = () => bridge() !== null;

export function toMac(message: MacMessage) {
  const mac = bridge();
  if (!mac) throw new Error("This page only works inside the Origami Mac app.");
  mac.postMessage(message);
}

/** What the Mac app calls on this page. */
export interface NotchApi {
  /** null while the app is still reading the screen. */
  capture(ctx: DesktopContext | null): void;
  session(tokens: { accessToken: string; refreshToken: string }): Promise<void>;
}

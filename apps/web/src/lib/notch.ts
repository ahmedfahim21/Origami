import { readText, type TabDoc, windowUrl } from "@origami/core";

/**
 * The Mac notch app and its page. The app reads what's on screen when the person asks
 * (accessibility, the browsers' own scripting, and boxes they drag over the screen), shows
 * it natively, and hands what they chose to this page, which makes the app through this
 * site's API and shows it.
 */

/** Something on screen the person chose to make an app from. `id` is the Mac app's, echoed back in progress. */
export type ScreenSource =
  /** A window's text, read through accessibility. */
  | { id: string; kind: "window"; app: string; title: string; lines: string[] }
  /** Text selected in an app. */
  | { id: string; kind: "selection"; app: string; text: string }
  /** A browser tab, read on the server like any web page (so public pages only). */
  | { id: string; kind: "tab"; app: string; url: string; title: string }
  /** A box dragged over the screen: its text, recognised on the Mac, and the picture, PNG as base64. */
  | { id: string; kind: "shot"; app: string; lines: string[]; png: string };

export interface MakeAsk {
  sources: ScreenSource[];
  goal: string;
}

/** Most sources an app is made from (the make route takes 12 pages and 4 pictures). */
export const MAX_PAGES = 12;
export const MAX_PICTURES = 4;
/** Below this much recognised text, a box is sent as a picture for the server to describe. */
const PICTURE_BELOW_CHARS = 60;

export interface MakeParts {
  docs: TabDoc[];
  pictures: { tabId: string; app: string; png: string }[];
  toRead: { id: string; url: string }[];
  /** Page id (t1…) to the Mac's source id, to report progress on the right chip. */
  keys: Record<string, string>;
}

/** What to send: pages made here, pictures to describe, tabs for the server to read. Numbered t1, t2… in the order given. */
export function partsOf(sources: ScreenSource[]): MakeParts {
  const out: MakeParts = { docs: [], pictures: [], toRead: [], keys: {} };
  let n = 0;
  for (const s of sources) {
    const id = `t${n + 1}`;
    let used = true;
    if (s.kind === "window") {
      const doc = readText(s.lines, { id, url: windowUrl(s.app, s.title), title: s.title || s.app });
      if (doc.blocks.length) out.docs.push(doc);
      else used = false;
    } else if (s.kind === "selection") {
      const doc = readText(s.text.split("\n"), { id, url: windowUrl(s.app, "Selected text"), title: `Selected in ${s.app}` });
      if (doc.blocks.length) out.docs.push(doc);
      else used = false;
    } else if (s.kind === "tab") {
      if (/^https?:\/\//.test(s.url)) out.toRead.push({ id, url: s.url });
      else used = false;
    } else if (s.lines.join(" ").length < PICTURE_BELOW_CHARS) {
      if (out.pictures.length < MAX_PICTURES) out.pictures.push({ tabId: id, app: s.app, png: s.png });
      else used = false;
    } else {
      out.docs.push(readText(s.lines, { id, url: windowUrl(s.app, `Selection in ${s.app}`), title: `Selection in ${s.app}` }));
    }
    if (!used) continue;
    out.keys[id] = s.id;
    if (++n >= MAX_PAGES) break;
  }
  return out;
}

/** Messages to the Mac app, which shows progress natively until the app itself starts to appear. */
export type MacMessage =
  | { type: "ready"; signedIn: boolean }
  | { type: "signedOut" }
  | { type: "stage"; text: string }
  | { type: "idea"; title: string }
  /** `key` is the Mac's source id. */
  | { type: "source"; key: string; state: "reading" | "done" | "failed"; note?: string }
  /** The app has started to appear: time to show the page. */
  | { type: "showing" }
  | { type: "built"; appId: string; title: string; suggestions: string[] }
  | { type: "changed" }
  | { type: "failed"; message: string }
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
  make(ask: MakeAsk): void;
  change(request: string): void;
  stop(): void;
  reset(): void;
  session(tokens: { accessToken: string; refreshToken: string }): Promise<void>;
}

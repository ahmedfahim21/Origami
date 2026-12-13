import { planProgress, planProgressKey } from "./planProgress";
import { type AppData, type FoundItem, addTab, nextTabId, readText, tabOfFact, type TabDoc, windowOf, windowUrl } from "@origami/core";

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
  question?: string;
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
/** Append a selection to an existing app. A single PATCH after all reads keeps failures atomic. */
export async function appendScreen(data: AppData, sources: ScreenSource[], progress: (stage: string) => void) {
  const { json } = await import("./client/api");
  const { addSource } = await import("./client/build");
  if (!sources.length || sources.length + data.tabs.length > MAX_PAGES)
    throw new Error("Select between one and " + (MAX_PAGES - data.tabs.length) + " sources.");
  let next = data;
  for (const [index, source] of sources.entries()) {
    progress("Reading " + source.app + " · " + (index + 1) + " of " + sources.length);
    if (source.kind === "tab") {
      next = (await addSource(next, source.url)).data;
      continue;
    }
    const id = nextTabId(next);
    const parts = partsOf([source]);
    const picture = parts.pictures[0];
    const doc = parts.docs[0];
    if (!doc && !picture) throw new Error("No readable content from " + source.app);
    const title = picture ? "Picture from " + source.app : doc.title;
    const ref = { id, title, url: picture ? windowUrl(source.app, title) : doc.url };
    const input = picture
      ? { picture: { ...picture, tabId: id } }
      : {
          tab: { ...ref, blocks: doc.blocks.map((b, i) => ({ id: id + "." + (i + 1), text: b.text })) },
        };
    const { items } = await json<{ items: FoundItem[] }>("extract", { body: { ...input, idea: data.idea } });
    if (!items.length) throw new Error("No matching items in " + source.app + ". Try a different selection.");
    if (next.items.length + items.length > 96) throw new Error("This app can hold 96 items.");
    next = addTab(next, ref, items).data;
  }
  return next;
}

/** A desktop card is a snapshot. Only send verified display values, never the program or source text. */
export function desktopCard(title: string, data: AppData) {
  return {
    title,
    kind: data.idea.kind,
    rows: data.items.map((item) => {
      const sources = new Set<string>();
      const details = data.idea.fields.flatMap(({ key, label, unit }) => {
        const fact = item.facts[key];
        if (!fact?.confirmed || !fact.text.trim()) return [];
        // A merged offer may have different sources for its price and storage.
        const tab = data.tabs.find(t => t.id === tabOfFact(fact));
        const win = tab && windowOf(tab.url);
        if (fact.alternatives?.length) return [{ label, value: [fact.text, ...fact.alternatives.map(a => a.text)].join(" / ") }];
        if (data.idea.kind !== "decide" || win?.app !== "Imported file") return [{ label, value: fact.text }];
        const filename = win.title.split(/[\\/]/).at(-1);
        const location = fact.quote?.match(/^(Page|Row) [1-9]\d* · /)?.[0].slice(0, -3);
        if (filename) sources.add(location ? filename + " · " + location : filename);
        const bareNumber = fact.num != null && /^[+-]?[\d,.]+$/.test(fact.text.trim());
        return [{ label: bareNumber && unit && !label.includes(unit) ? label + " (" + unit + ")" : label, value: fact.text }];
      });
      if (sources.size) {
        let label = "Source";
        while (details.some(d => d.label === label)) label = "File " + label;
        details.push({ label, value: [...sources].join(" · ") });
      }
      return { name: item.name, details };
    }),
  };
}

export function linkedCard(appId: string, title: string, data: AppData, request?: WidgetRequest, state?: Record<string, unknown>) {
  const card = request ? widgetCard(request, data) : desktopCard(title, data);
  if (request?.tasks) return card;
  const itemIds = data.items.filter(i => !request?.items || request.items.includes(i.id)).map(i => i.id);
  const sources = data.tabs.flatMap(tab => {
    const win = windowOf(tab.url);
    if (win && (!win.title || win.title === win.app || win.app === "Imported file" ||
      /^(Selected text$|Selection in |Picture from )/.test(win.title))) return [];
    return [{ id: tab.id, title: win?.title ?? tab.title, app: win?.app ?? "", url: tab.url }];
  });
  const progress = data.idea.kind === "plan" && itemIds.length === data.items.length && planProgress(state?.[planProgressKey]);
  return { ...card, live: { appId, itemIds, sources, ...(progress ? { progress } : {}) } };
}

export type SyncRequest = {
  since?: string;
  id: string;
  owner: string;
  sources: { id: string; url: string; lines?: string[] }[];
};

export type MacDestination = "widget" | "review" | "checklist" | "floating";
export type WidgetRequest = { destination?: MacDestination; appId: string; title: string } & (
  | { items: string[]; tasks?: never }
  | { tasks: string[]; items?: never }
);

export function widgetCard(request: WidgetRequest, data: AppData) {
  if (request.tasks) {
    return { title: request.title, kind: "plan" as const, rows: request.tasks.map(name => ({ name, details: [] })) };
  }
  const selected = new Set(request.items);
  const items = data.items.filter(item => selected.has(item.id));
  if (!items.length || items.length !== selected.size) throw new Error("The source items changed. Refresh the app and choose them again.");
  return desktopCard(request.title, { ...data, items });
}

export type MacMessage =
  | { type: "widget"; destination: MacDestination; ticket: string; card: ReturnType<typeof desktopCard> }
  | { type: "widgetFailed"; ticket: string; message: string }
  | { type: "card"; appId: string; card: ReturnType<typeof desktopCard> }
  | { type: "clarify"; question: string; choices: string[] }
  | { type: "preview"; rows: string[] }
  | { type: "recent"; apps: { id: string; title: string }[] }
  | { type: "updated"; count: number; canUndo: boolean }
  | { type: "undone" }
  | { type: "ready"; signedIn: true; userId: string }
  | { type: "ready"; signedIn: false }
  | { type: "signedOut" }
  | { type: "stage"; text: string }
  | { type: "idea"; title: string }
  /** `key` is the Mac's source id. */
  | { type: "source"; key: string; state: "reading" | "done" | "failed"; note?: string }
  /** The app has started to appear: time to show the page. */
  | { type: "showing" }
  | { type: "built"; appId: string; title: string; suggestions: string[] }
  | { type: "changed"; added?: string }
  | { type: "failed"; message: string }
  /** What was said while holding ⌃⌥, as text, or why it couldn't be heard. */
  | { type: "heard"; text: string }
  | { type: "heardFailed"; message: string }
  | { type: "open"; url: string }
  /** Bring a window forward and point at the value in it (its quote is the fallback to look for). */
  | { type: "focus"; app: string; title: string; value: string | null; quote: string | null };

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
  sync(request: SyncRequest): Promise<unknown>;
  widget(ticket: string): void;
  widgetResult(ticket: string, added: boolean): Promise<void>;
  append(sources: ScreenSource[]): void;
  recent(): void;
  resume(id: string): void;
  undo(): void;
  change(request: string): void;
  stop(): void;
  reset(): void;
  session(tokens: { accessToken: string; refreshToken: string }): Promise<void>;
  /** A recording of what was said, 16 kHz mono WAV as base64: answered with "heard" or "heardFailed". */
  transcribe(wav: string): void;
}

/** The Mac's recording as the form /api/transcribe takes. */
export function clipForm(wavBase64: string): FormData {
  const bytes = Uint8Array.from(atob(wavBase64), (c) => c.charCodeAt(0));
  const form = new FormData();
  form.set("audio", new Blob([bytes], { type: "audio/wav" }), "ask.wav");
  return form;
}

/**
 * What clicking a value's source asks of the Mac: a value read from a window on this Mac
 * brings that window forward and points at the value; anything from the web opens the page.
 */
export function sourceMessage(source: { url: string; quote: string | null; value: string | null }, link: (s: typeof source) => string): MacMessage {
  const win = windowOf(source.url);
  if (win) return { type: "focus", app: win.app, title: win.title, value: source.value, quote: source.quote };
  return { type: "open", url: link(source) };
}

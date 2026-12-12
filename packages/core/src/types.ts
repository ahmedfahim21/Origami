/** The shapes every step of the pipeline passes to the next. */

/** One numbered piece of a page's text. `id` is "<tabId>.<n>", e.g. "t2.14". */
export interface Block {
  id: string;
  text: string;
}

/** A browser tab, read. */
export interface TabDoc {
  id: string;
  url: string;
  title: string;
  blocks: Block[];
  /** Pictures on the page that say what they show, the page's share image first. */
  images?: PageImage[];
}

export interface PageImage {
  share?: boolean;
  src: string;
  alt: string;
}

export type TabRef = Pick<TabDoc, "id" | "url" | "title">;

/** One thing to collect about every item, e.g. price. */
export interface Field {
  key: string;
  label: string;
  kind: "text" | "number";
  /** What `Fact.num` is measured in, e.g. "₹" or "hours"; null for text. */
  unit: string | null;
  /** Which end of a number is preferable; null when neither is. */
  better: "higher" | "lower" | null;
}

export type IdeaKind = "decide" | "plan" | "learn";

/** An app the user could make from their tabs. */
export interface Idea {
  kind: IdeaKind;
  title: string;
  pitch: string;
  /** What one item is, e.g. "laptop". */
  item: string;
  fields: Field[];
  /** A few changes the user might want to make to it, as short commands. */
  suggestions?: string[];
  /** Compact OpenUI Lang view selected alongside the extraction fields. */
  surface?: string;
}

/** One value about one item, as the page words it. */
export interface Fact {
  text: string;
  /** `text` as a number in the field's unit; null when it isn't one or couldn't be checked. */
  num: number | null;
  blockIds: string[];
  /** The line of the page it came from: shown as proof, and found again to highlight it. Null when unconfirmed. */
  quote: string | null;
  /** Whether the page really says this; see facts/verify. */
  confirmed: boolean;
  /** What it said before the last refresh, when that changed it. */
  was?: string;
  /** Competing, independently confirmed readings. Never averaged into the cited value. */
  alternatives?: { tabId: string; text: string; quote: string | null }[];
}

export interface Item {
  id: string;
  tabId: string;
  name: string;
  /** By field key. A missing key means the page doesn't say. */
  facts: Record<string, Fact>;
  /** A picture of it from its own page, if there is one. */
  image?: string | null;
}

/** Everything a generated app may refer to. */
export interface AppData {
  idea: Idea;
  tabs: TabRef[];
  items: Item[];
}

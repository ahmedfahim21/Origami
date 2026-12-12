import type { AskEvent, Turn } from "@origami/core";

/** What the pointer, the side panel, app pages and the background say to each other. */

/** Over a port named "ask": one question in, AskEvents out. */
export interface AskMessage {
  page: import("@origami/core").TabDoc;
  selection?: string;
  question: string;
  history: Turn[];
}
export type { AskEvent };

export type Message =
  /** Pointer → background: search the web for this and open what's found next to the page. */
  | { type: "find-more"; query: string }
  /** Pointer → background: carry this conversation on in the side panel. */
  | { type: "continue-in-panel"; url: string; title: string; history: Turn[] }
  /** Pointer → background: put the sender's page into a GenTab. */
  | { type: "add-to-gentab"; appId: string }
  /** Background → pointer: open at the mouse (the keyboard shortcut). */
  | { type: "open-pointer" };

export type FindMoreReply = { ok: true; opened: number } | { ok: false; error: string };
export type Reply = { ok: true } | { ok: false; error: string };

/** A conversation the side panel picks up, keyed by tab. */
export const chatKey = (tabId: number) => `chat:${tabId}`;
export interface HandedChat {
  url: string;
  title: string;
  history: Turn[];
}

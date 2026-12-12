/** Safe anywhere: no keys, no React. */
export { EXTENSION_ID, EXTENSION_PUBLIC_KEY, API_URL } from "./extension";
export { addTab, buildAppData, nextTabId, refreshTab, siteOf, type FoundItem, windowOf, windowUrl, withPictures } from "./pipeline/appData";
export type { ComposeEvent } from "./pipeline/pipeline";
export type { MakeEvent } from "./pipeline/make";
export { type Answer, type AskEvent, readAnswer, type Turn } from "./pipeline/answer";
export type { FoundPage, FoundPages } from "./claude/findPages";
export { type Preview, readImages, readPage, readPreview, readText } from "./read/blocks";
export { locate } from "./read/locate";
export type * from "./types";

/** Safe anywhere: no keys, no React. */
export { comparisonScale } from "./facts/comparison";
export { taskProfile, sourceIssues } from "./pipeline/context";
export { parseSurface } from "./pipeline/schemas";
export { addTab, buildAppData, nextTabId, refreshTab, tabOfFact, siteOf, type FoundItem, windowOf, windowUrl, withPictures } from "./pipeline/appData";
export type { WriteEvent, WriteEvent as ComposeEvent } from "./react/write";
export type { MakeEvent } from "./pipeline/make";
export type { FoundPage, FoundPages } from "./claude/findPages";
export { type Preview, readImages, readPage, readPreview, readText } from "./read/blocks";
export { locate } from "./read/locate";
export type * from "./types";

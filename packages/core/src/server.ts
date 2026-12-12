/** What the server uses. Reads SARVAM_API_KEY, so it must never reach the extension. */
export { explain } from "./explain";
export { checkApp } from "./openui/check";
export { findPages } from "./claude/findPages";
export { askPage } from "./pipeline/ask";
export { makeApp, type MakeEvent, pickIdea } from "./pipeline/make";
export { describePicture } from "./pipeline/picture";
export { composeApp, extractItems, refineApp, suggestIdeas } from "./pipeline/pipeline";
export { appDataSchema, askRequest, composeRequest, extractRequest, findRequest, makeRequest, ideaSchema, ideasRequest, refineRequest, tabDocSchema } from "./pipeline/requests";

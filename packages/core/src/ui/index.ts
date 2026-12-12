export * from "./kit";
export { PromptComposer, type PromptComposerProps } from "./kit/prompt-composer";
export { setMapWorkerUrl } from "./kit/map";

/** Where a value in an app came from: its page, and the passage and value to highlight there. */
export interface Source {
  url: string;
  quote: string | null;
  value: string | null;
}

/**
 * Which Sarvam Token Factory model does which job. No model that has to reason
 * runs while the user waits: on the same stack Learnify measured 6 s without
 * reasoning against 133-178 s with it.
 */
export interface ModelSpec {
  id: string;
  /** Sent as reasoning_effort; left out when the model doesn't reason by default. */
  reasoningEffort?: "none" | "low";
  /** Can't turn reasoning off, so its output budget must cover reasoning too. */
  alwaysReasons?: true;
  contextTokens: number;
}

export const MODELS = {
  conversations: { id: "sarvam-105b-conversations", contextTokens: 32_000 },
  deepseekFlash: { id: "deepseekv4.1-flash-1017", reasoningEffort: "none", contextTokens: 1_000_000 },
  gemma: { id: "gemma4", contextTokens: 262_144 },
  glmFlash: { id: "glm5.3-flash", reasoningEffort: "low", alwaysReasons: true, contextTokens: 1_000_000 },
} as const satisfies Record<string, ModelSpec>;

export type ModelName = keyof typeof MODELS;

export const ROLES = {
  ideas: "conversations",
  extract: "conversations",
  /** Pages too long for `extract`'s context. */
  extractLong: "deepseekFlash",
  /** Provisional until scripts/spike.ts has compared them. */
  compose: "conversations",
} as const satisfies Record<string, ModelName>;

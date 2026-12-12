/**
 * Which Sarvam Token Factory model does which job, chosen by scripts/spike.ts.
 * Long reasoning never runs while the user waits: Learnify measured 133-178 s
 * for sarvam-105b's. glm5.3-flash always reasons, but on "low" answers in about a second.
 */
export interface ModelSpec {
  id: string;
  /** Sent as reasoning_effort; left out when the model doesn't reason by default. */
  reasoningEffort?: "none" | "low";
  /** Can't turn reasoning off, so its output budget must cover reasoning too. */
  alwaysReasons?: true;
}

export const MODELS = {
  conversations: { id: "sarvam-105b-conversations" },
  deepseekFlash: { id: "deepseekv4.1-flash-1017", reasoningEffort: "none" },
  glmFlash: { id: "glm5.3-flash", reasoningEffort: "low", alwaysReasons: true },
} as const satisfies Record<string, ModelSpec>;

export type ModelName = keyof typeof MODELS;

export const ROLES = {
  // sarvam-105b-conversations called "core idea" a number and looped until it ran out of tokens on lists.
  // Choosing what to build is Claude's: see claude/client.ts.
  extract: "glmFlash",
  compose: "glmFlash",
} as const satisfies Record<string, ModelName>;

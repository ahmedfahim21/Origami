import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

/**
 * Claude, for the steps where judgement matters more than speed: searching the
 * web and choosing what to build. Reads ANTHROPIC_API_KEY, so server only.
 */

export const CLAUDE_MODEL = "claude-opus-5-5";
/** If Claude declines on safety grounds, the API retries on a model it picks, inside the same call. */
export const fallback = () => ({ betas: ["server-side-fallback-2026-07-01"] as Anthropic.Beta.AnthropicBeta[], fallbacks: "default" as const });

export type ClaudeMessages = Pick<Anthropic["beta"]["messages"], "create" | "parse">;

let shared: ClaudeMessages | null = null;
export function claude(): ClaudeMessages {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) throw new Error("ANTHROPIC_API_KEY is not set. Add it to apps/web/.env.");
  shared ??= new Anthropic({ maxRetries: 2 }).beta.messages;
  return shared;
}

export function logUsage(tag: string, message: Anthropic.Beta.BetaMessage, startedAt: number): void {
  const { input_tokens, output_tokens, server_tool_use } = message.usage;
  console.info("claude", JSON.stringify({ tag, model: message.model, ms: Date.now() - startedAt, in: input_tokens, out: output_tokens, searches: server_tool_use?.web_search_requests ?? 0, stop: message.stop_reason }));
}

export interface ClaudeJsonRequest<T extends z.ZodType> {
  system: string;
  user: string;
  schema: T;
  maxTokens: number;
  effort: "low" | "medium" | "high";
  tag: string;
  /** Defaults to CLAUDE_MODEL. Haiku answers fastest, for steps the person waits on. */
  model?: string;
}

export const FAST_MODEL = "claude-haiku-5-5";

/** One answer in a fixed shape. */
export async function claudeJson<T extends z.ZodType>(req: ClaudeJsonRequest<T>, messages: ClaudeMessages = claude()): Promise<z.infer<T>> {
  const startedAt = Date.now();
  const model = req.model ?? CLAUDE_MODEL;
  const response = await messages.parse({
    // Haiku has no server-side fallback: it refuses the parameter.
    ...(model === FAST_MODEL ? {} : fallback()),
    model,
    max_tokens: req.maxTokens,
    system: req.system,
    messages: [{ role: "user", content: req.user }],
    output_config: { effort: req.effort, format: betaZodOutputFormat(req.schema) },
  });
  logUsage(req.tag, response, startedAt);
  if (response.stop_reason === "refusal") throw new Error("Claude declined to answer this.");
  if (response.stop_reason === "max_tokens") throw new Error("Claude's answer was cut off.");
  if (response.parsed_output == null) throw new Error("Claude's answer had the wrong shape.");
  return response.parsed_output as z.infer<T>;
}


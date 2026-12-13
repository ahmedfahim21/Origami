import { requestedDays, studyDays, type StudyDay } from "./study";
import Anthropic from "@anthropic-ai/sdk";
import { CLAUDE_MODEL, FAST_MODEL } from "../claude/client";
import { taskProfile } from "../pipeline/context";
import { comparisonScale } from "../facts/comparison";
import { explain } from "../explain";
import type { AppData } from "../types";
import { type Allowed, checkAppCode, cleanCode } from "./check";
import { changeUser, repairUser, writeSystem, writeUser } from "./prompt";

/**
 * Writes an app as React code, streamed, then checks it and has one go at fixing what fails.
 * Emits the same events as the old OpenUI composer, so callers only see a different `program`.
 */

export type WriteEvent =
  | { type: "study"; total: number | null; day?: StudyDay }
  | { type: "delta"; text: string }
  | { type: "repairing"; problems: string[] }
  | { type: "done"; program: string; repaired: boolean }
  | { type: "error"; message: string };

export interface Turn {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
}

/** Streams the model's answer as text. Swappable so tests run without the network. */
export type StreamText = (turn: Turn, signal?: AbortSignal) => AsyncIterable<string>;

export const WRITE_MODEL = CLAUDE_MODEL;

// Study schedules can use the existing WeekStrip and pace controls directly.
// Edits and repairs keep the full writer's context and output budget.
export function draftProfile(data: AppData, revising: boolean, goal = "") {
  const { idea, items } = data;
  if (!revising && taskProfile(data, goal).name === "Study schedule" && items.length &&
      items.every(row => Object.values(row.facts).some(f => f.confirmed)))
    return { model: FAST_MODEL, effort: "low", maxTokens: 16000 } as const;
  const comparable = idea.fields.some(f =>
    f.kind === "number" && /^(price|cost|amount|offerPrice|listedPrice)$/i.test(f.key) &&
    comparisonScale(items, f.key)?.values.size === items.length);
  if (!revising && idea.kind === "decide" && items.length >= 2 && items.length <= 4 && idea.fields.length <= 5 && comparable)
    return { model: FAST_MODEL, effort: "low", maxTokens: 16000 } as const;
  return { model: WRITE_MODEL, effort: "medium", maxTokens: 32000 } as const;
}

function claudeWriter(data: AppData, editing: boolean, goal?: string): StreamText {
  return async function* (turn, signal) {
    const profile = draftProfile(data, editing || turn.messages.length > 1, goal);
    if (!process.env.ANTHROPIC_API_KEY?.trim()) throw new Error("ANTHROPIC_API_KEY is not set. Add it to apps/web/.env.");
    const startedAt = Date.now();
    const stream = new Anthropic({ maxRetries: 2 }).messages.stream(
      {
        model: profile.model,
        max_tokens: profile.maxTokens,
        system: turn.system,
        messages: turn.messages,
        output_config: { effort: profile.effort },
      },
      { signal },
    );
    let first = 0;
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        first ||= Date.now();
        yield event.delta.text;
      }
    }
    const message = await stream.finalMessage();
    console.info("claude", JSON.stringify({ tag: "write app", model: message.model, firstTextMs: first ? first - startedAt : null, ms: Date.now() - startedAt, in: message.usage.input_tokens, out: message.usage.output_tokens, stop: message.stop_reason }));
    if (message.stop_reason === "refusal") throw new Error("Claude declined to write this app.");
    if (message.stop_reason === "max_tokens") throw new Error("The app was too long to finish writing.");
  };
}

export interface WriteOptions {
  allowed: Allowed;
  catalog: string;
  resume?: { days: StudyDay[]; total: number };
  about?: string;
  goal?: string;
  /** To change an existing app instead of writing a new one. */
  change?: { code: string; request: string };
  signal?: AbortSignal;
  stream?: StreamText;
}

// Compare literal storage keys, never private saved values. Computed keys
// cannot be checked statically and are still covered by the edit instructions.
function savedKeys(code: string) {
  const keys = new Set<string>();
  for (const match of cleanCode(code).matchAll(/\buseSaved\s*(?:<[^;()]*?>\s*)?\(\s*(["'`])([^"'`\r\n]+)\1\s*,/g)) {
    if (!match[2]!.includes("${")) keys.add(match[2]!);
  }
  return keys;
}

/** Catch a mistyped field before the user gets a beautifully empty view.
 * Keep old saved code loadable. Only new and revised output enters repair. */
function checkDraft(code: string, allowed: Allowed, data: AppData, previous?: string) {
  const checked = checkAppCode(code, allowed, data);
  if (!checked.ok) return checked;
  if (previous) {
    const next = savedKeys(code);
    const missing = [...savedKeys(previous)].filter(key => !next.has(key));
    if (missing.length) return { ok: false, errors: ["Restore the previous useSaved controls and keys: " + missing.join(", ")] };
  }
  const keys = new Set(data.idea.fields.map(f => f.key));
  const unknown = new Set<string>();
  for (const match of code.matchAll(/<(?:Fact|CompareBars)\b[^<>]*?\sfield\s*=\s*\{?\s*["']([\w-]+)["']/g)) {
    if (!keys.has(match[1]!)) unknown.add(match[1]!);
  }
  if (data.idea.kind === "plan" && /\b(?:study|interview|schedule|revision|prep)\b/i.test(data.idea.title) &&
      /\b(?:LiquidGauge|LiquidSlider|liquid-gauge|liquid-slider)\b/.test(code)) {
    return { ok: false, errors: ["Pace is time, not volume. Use a horizontal Slider with hours and use WeekStrip for complete weeks."] };
  }
  if (!unknown.size) return checked;
  return { ok: false, errors: ['Unknown Fact fields ' + [...unknown].join(", ") + '. Available keys are ' + [...keys].join(", ") + '.'] };
}

export async function* writeApp(data: AppData, opts: WriteOptions): AsyncGenerator<WriteEvent> {
  const stream = opts.stream ?? claudeWriter(data, !!opts.change, opts.goal);
  try {
    const duration = requestedDays(opts.goal || "") ?? requestedDays(data.idea.title);
    const names = opts.allowed.origami?.names;
    if (!opts.change && data.idea.kind === "plan" && names instanceof Set && names.has("StudyPlan") &&
        taskProfile(data, opts.goal).name === "Study schedule" && (duration === undefined || duration > 0 && duration <= 90) &&
        data.items.some(row => Object.values(row.facts).some(f => f.confirmed))) {
      const result = yield* studyDays(data, opts, stream, duration);
      const checked = checkDraft(result.program, opts.allowed, data);
      if (!checked.ok) throw new Error(checked.errors.join(" "));
      return yield { type: "done", ...result };
    }
    if (opts.resume) throw new Error("Cannot resume these days in a different tool.");
    const system = writeSystem(opts.catalog);
    const first = opts.change ? changeUser(data, opts.change.code, opts.change.request, opts.about) : writeUser(data, opts.about, opts.goal);
    let code = "";
    for await (const text of stream({ system, messages: [{ role: "user", content: first }] }, opts.signal)) {
      code += text;
      yield { type: "delta", text };
    }
    let checked = checkDraft(code, opts.allowed, data, opts.change?.code);
    if (checked.ok) return yield { type: "done", program: cleanCode(code), repaired: false };

    console.warn("write app: repairing", JSON.stringify(checked.errors));
    yield { type: "repairing", problems: checked.errors };
    const firstTry = cleanCode(code);
    code = "";
    const messages = [
      { role: "user" as const, content: first },
      { role: "assistant" as const, content: firstTry },
      { role: "user" as const, content: repairUser(firstTry, checked.errors) },
    ];
    for await (const text of stream({ system, messages }, opts.signal)) {
      code += text;
      yield { type: "delta", text };
    }
    checked = checkDraft(code, opts.allowed, data, opts.change?.code);
    if (checked.ok) return yield { type: "done", program: cleanCode(code), repaired: true };
    console.error("write app: still failing after repair", JSON.stringify(checked.errors));
    yield { type: "error", message: `Origami couldn't write a working app: ${checked.errors[0]}` };
  } catch (err) {
    if (opts.signal?.aborted) return;
    console.error("write app failed", err);
    yield { type: "error", message: explain(err).message };
  }
}

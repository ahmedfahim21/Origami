import { mergeStatements } from "@openuidev/lang-core";

import { claudeJson } from "../claude/client";
import { explain } from "../explain";
import { verifyClaim } from "../facts/verify";
import { checkApp } from "../openui/check";
import { chatJson, type ChatMessage, chatStream, type RequestOptions } from "../sarvam/client";
import { MODELS, type ModelSpec, ROLES } from "../sarvam/models";
import type { FoundItem } from "./appData";
import type { AppData, Fact, Idea, TabDoc } from "../types";
import { composeMessages, extractMessages, ideasMessages, refineMessages, repairMessages } from "./prompts";
import { extractionSchema, ideasSchema, parseIdeas, toJsonSchema } from "./schemas";

/** The model calls, swappable in tests. */
export interface Deps {
  chatJson: typeof chatJson;
  chatStream: typeof chatStream;
}
const live: Deps = { chatJson, chatStream };

const IDEAS_TOKENS = 6000;
const EXTRACT_TOKENS = 4096;
const COMPOSE_TOKENS = 4096;
/** Room for reasoning on models that can't turn it off. */
const REASONING_TOKENS = 8192;

const roomFor = (model: ModelSpec, tokens: number) => (model.alwaysReasons ? tokens + REASONING_TOKENS : tokens);

/** Claude chooses what to build: GLM and Sarvam's own model usually offered one idea, and odd ones for trips. */
export async function suggestIdeas(tabs: TabDoc[], opts: { ask?: typeof claudeJson; goal?: string; about?: string; model?: string } = {}): Promise<Idea[]> {
  const { ask = claudeJson, goal, about, model } = opts;
  const [system, user] = ideasMessages(tabs, goal, about);
  return parseIdeas(await ask({ system: system!.content, user: user!.content, schema: ideasSchema, maxTokens: IDEAS_TOKENS, effort: "low", tag: "ideas", model }));
}

export async function extractItems(tab: TabDoc, idea: Idea, opts: { deps?: Deps; model?: ModelSpec } & RequestOptions = {}): Promise<FoundItem[]> {
  const { deps = live, model = MODELS[ROLES.extract], ...request } = opts;
  const schema = extractionSchema(idea.fields);
  const { value } = await deps.chatJson(
    { model, messages: extractMessages(tab, idea), maxTokens: roomFor(model, EXTRACT_TOKENS), temperature: 0, jsonSchema: { name: "items", schema: toJsonSchema(schema) } },
    (raw) => schema.parse(raw),
    { tag: `extract ${tab.id}`, ...request },
  );
  return value.items.slice(0, 8).map(({ name, facts }) => {
    const byField: Record<string, Fact> = {};
    for (const f of facts) {
      if (byField[f.field] || !f.text.trim()) continue;
      byField[f.field] = verifyClaim({ text: f.text.trim(), num: f.num, blocks: f.blocks }, tab.blocks);
    }
    return { tabId: tab.id, name: name.trim(), facts: byField };
  });
}

/** Models sometimes fence code despite being told not to. */
export function stripFences(text: string): string {
  const fenced = text.trim().match(/^```[\w-]*\n([\s\S]*?)\n?```$/);
  return (fenced ? fenced[1]! : text).trim();
}

export type ComposeEvent =
  /** More of the program, as it's written. */
  | { type: "delta"; text: string }
  /** The first try had problems and is being rewritten. */
  | { type: "repairing"; problems: string[] }
  /** Finished and checked. */
  | { type: "done"; program: string; repaired: boolean }
  | { type: "error"; message: string };

interface ComposeOptions extends RequestOptions {
  deps?: Deps;
  model?: ModelSpec;
  /** What the person has said about themselves; see aboutThem. */
  about?: string;
}

/**
 * Stream a program, check it, and give the model one chance to fix it.
 * `finish` turns what the model wrote into the whole program.
 */
async function* writeApp(
  data: AppData,
  messages: ChatMessage[],
  finish: (written: string) => string,
  { deps = live, model = MODELS[ROLES.compose], about, ...request }: ComposeOptions,
): AsyncGenerator<ComposeEvent> {
  const call = (m: ChatMessage[], tag: string) => deps.chatStream({ model, messages: m, maxTokens: roomFor(model, COMPOSE_TOKENS) }, { tag, ...request });
  try {
    let text = "";
    for await (const delta of call(messages, "compose")) {
      text += delta;
      yield { type: "delta", text: delta };
    }
    let program = finish(stripFences(text));
    const problems = checkApp(program, data);
    if (problems.length === 0) return yield { type: "done", program, repaired: false };

    yield { type: "repairing", problems };
    let again = "";
    for await (const delta of call(repairMessages(data, program, problems, about), "repair")) again += delta;
    program = stripFences(again);
    const left = checkApp(program, data);
    if (left.length > 0) return yield { type: "error", message: `The app came back broken: ${left.slice(0, 3).join(" ")}` };
    yield { type: "done", program, repaired: true };
  } catch (err) {
    // Nobody is waiting for it any more: nothing to report.
    if (request.signal?.aborted) return;
    console.error("compose failed:", err);
    yield { type: "error", message: explain(err).message };
  }
}

export function composeApp(data: AppData, opts: ComposeOptions = {}): AsyncGenerator<ComposeEvent> {
  return writeApp(data, composeMessages(data, opts.about), (written) => written, opts);
}

/** Change an existing app. Only the statements the model rewrites change; the rest stay as they were. */
export function refineApp(data: AppData, program: string, request: string, opts: ComposeOptions = {}): AsyncGenerator<ComposeEvent> {
  return writeApp(data, refineMessages(data, program, request, opts.about), (patch) => mergeStatements(program, patch), opts);
}

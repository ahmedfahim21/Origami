import { mergeStatements } from "@openuidev/lang-core";

import { verifyClaim } from "../facts/verify";
import { checkApp } from "../openui/check";
import { chatJson, type ChatMessage, chatStream, type RequestOptions } from "../sarvam/client";
import { MODELS, type ModelSpec, ROLES } from "../sarvam/models";
import type { AppData, Fact, Idea, Item, TabDoc } from "../types";
import { composeMessages, extractMessages, ideasMessages, refineMessages, repairMessages } from "./prompts";
import { extractionSchema, ideasSchema, parseIdeas, toJsonSchema } from "./schemas";

/** The model calls, swappable in tests. */
export interface Deps {
  chatJson: typeof chatJson;
  chatStream: typeof chatStream;
}
const live: Deps = { chatJson, chatStream };

const IDEAS_TOKENS = 2000;
const EXTRACT_TOKENS = 4096;
const COMPOSE_TOKENS = 4096;
/** Room for reasoning on models that can't turn it off. */
const REASONING_TOKENS = 8192;

const roomFor = (model: ModelSpec, tokens: number) => (model.alwaysReasons ? tokens + REASONING_TOKENS : tokens);

/** A cautious guess: English runs about 4 characters a token, Indian scripts far fewer. */
export function estimateTokens(messages: ChatMessage[]): number {
  let total = 0;
  for (const { content } of messages) {
    const latin = content.match(/[\x00-\x7f]/g)?.length ?? 0;
    total += latin / 3.5 + (content.length - latin);
  }
  return Math.ceil(total);
}

export async function suggestIdeas(tabs: TabDoc[], opts: { deps?: Deps; model?: ModelSpec } & RequestOptions = {}): Promise<Idea[]> {
  const { deps = live, model = MODELS[ROLES.ideas], ...request } = opts;
  const { value } = await deps.chatJson(
    { model, messages: ideasMessages(tabs), maxTokens: roomFor(model, IDEAS_TOKENS), jsonSchema: { name: "ideas", schema: toJsonSchema(ideasSchema) } },
    parseIdeas,
    { tag: "ideas", ...request },
  );
  return value;
}

/** An item before it has an id: ids are given once every tab is in. */
export type FoundItem = Omit<Item, "id">;

export async function extractItems(tab: TabDoc, idea: Idea, opts: { deps?: Deps; model?: ModelSpec } & RequestOptions = {}): Promise<FoundItem[]> {
  const { deps = live, model: chosen, ...request } = opts;
  const messages = extractMessages(tab, idea);
  const usual = MODELS[ROLES.extract];
  const fits = estimateTokens(messages) + EXTRACT_TOKENS < usual.contextTokens;
  const model = chosen ?? (fits ? usual : MODELS[ROLES.extractLong]);
  const schema = extractionSchema(idea.fields);
  const { value } = await deps.chatJson(
    { model, messages, maxTokens: roomFor(model, EXTRACT_TOKENS), temperature: 0, jsonSchema: { name: "items", schema: toJsonSchema(schema) } },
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

export function buildAppData(idea: Idea, tabs: TabDoc[], found: FoundItem[]): AppData {
  return {
    idea,
    tabs: tabs.map(({ id, url, title }) => ({ id, url, title })),
    items: found.map((item, n) => ({ id: `i${n + 1}`, ...item })),
  };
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
}

/**
 * Stream a program, check it, and give the model one chance to fix it.
 * `finish` turns what the model wrote into the whole program.
 */
async function* writeApp(
  data: AppData,
  messages: ChatMessage[],
  finish: (written: string) => string,
  { deps = live, model = MODELS[ROLES.compose], ...request }: ComposeOptions,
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
    for await (const delta of call(repairMessages(data, program, problems), "repair")) again += delta;
    program = stripFences(again);
    const left = checkApp(program, data);
    if (left.length > 0) return yield { type: "error", message: `The app came back broken: ${left.slice(0, 3).join(" ")}` };
    yield { type: "done", program, repaired: true };
  } catch (err) {
    console.error("compose failed:", err);
    yield { type: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

export function composeApp(data: AppData, opts: ComposeOptions = {}): AsyncGenerator<ComposeEvent> {
  return writeApp(data, composeMessages(data), (written) => written, opts);
}

/** Change an existing app. Only the statements the model rewrites change; the rest stay as they were. */
export function refineApp(data: AppData, program: string, request: string, opts: ComposeOptions = {}): AsyncGenerator<ComposeEvent> {
  return writeApp(data, refineMessages(data, program, request), (patch) => mergeStatements(program, patch), opts);
}

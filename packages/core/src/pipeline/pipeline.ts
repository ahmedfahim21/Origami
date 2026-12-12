
import { claudeJson } from "../claude/client";
import { explain } from "../explain";
import { verifyClaim } from "../facts/verify";
import { chatJson, type ChatMessage, chatStream, type RequestOptions } from "../sarvam/client";
import { MODELS, type ModelSpec, ROLES } from "../sarvam/models";
import type { FoundItem } from "./appData";
import type { AppData, Fact, Idea, TabDoc } from "../types";
import { extractMessages } from "./prompts";
import { extractionSchema, toJsonSchema } from "./schemas";

/** The model calls, swappable in tests. */
export interface Deps {
  chatJson: typeof chatJson;
  chatStream: typeof chatStream;
}
const live: Deps = { chatJson, chatStream };

const EXTRACT_TOKENS = 4096;
const COMPOSE_TOKENS = 4096;
/** Room for reasoning on models that can't turn it off. */
const REASONING_TOKENS = 8192;

const roomFor = (model: ModelSpec, tokens: number) => (model.alwaysReasons ? tokens + REASONING_TOKENS : tokens);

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


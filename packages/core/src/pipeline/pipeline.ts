import { verifyClaim } from "../facts/verify";
import { chatJson, type ChatMessage, chatStream, type RequestOptions } from "../sarvam/client";
import { MODELS, type ModelSpec, ROLES } from "../sarvam/models";
import type { FoundItem } from "./appData";
import type { Fact, Idea, TabDoc } from "../types";
import { extractMessages } from "./prompts";
import { extractionSchema, toJsonSchema } from "./schemas";

/** The model calls, swappable in tests. */
export interface Deps {
  chatJson: typeof chatJson;
  chatStream: typeof chatStream;
}
const live: Deps = { chatJson, chatStream };

const EXTRACT_TOKENS = 4096;
/** Room for reasoning on models that can't turn it off. */
const REASONING_TOKENS = 8192;

const roomFor = (model: ModelSpec, tokens: number) => (model.alwaysReasons ? tokens + REASONING_TOKENS : tokens);

export async function extractItems(tab: TabDoc, idea: Idea, opts: { deps?: Deps; model?: ModelSpec } & RequestOptions = {}): Promise<FoundItem[]> {
  const { deps = live, model = MODELS[ROLES.extract], ...request } = opts;
  const schema = extractionSchema(idea.fields);
  const { value } = await deps.chatJson(
    {
      model,
      messages: extractMessages(tab, idea),
      maxTokens: roomFor(model, EXTRACT_TOKENS),
      temperature: 0,
      jsonSchema: { name: "items", schema: toJsonSchema(schema) },
    },
    (raw) => schema.parse(raw),
    { tag: `extract ${tab.id}`, ...request },
  );
  return value.items
    .filter((item) => item.name.trim())
    .slice(0, 8)
    .map(({ name, facts }) => {
      const byField: Record<string, Fact> = {};
      for (const f of facts) {
        if (!f.text.trim()) continue;
        const field = idea.fields.find((entry) => entry.key === f.field)!;
        const candidate = verifyClaim({ text: f.text.trim(), num: field.kind === "number" ? f.num : null, blocks: f.blocks }, tab.blocks, field.unit);
        const previous = byField[f.field];
        if (!previous || (candidate.confirmed && (!previous.confirmed || (previous.num === null && candidate.num !== null)))) {
          byField[f.field] = candidate;
        }
      }
      if (idea.kind === "plan") {
        for (const [key, fact] of Object.entries(byField)) if (!fact.confirmed) delete byField[key];
      }
      return { tabId: tab.id, name: name.trim(), facts: byField };
    })
    .filter((item) => Object.keys(item.facts).length > 0);
}

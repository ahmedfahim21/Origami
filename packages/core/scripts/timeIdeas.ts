/** Times one-idea variants of choosing what to make. Spends a little credit. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

import { claude, FAST_MODEL } from "../src/claude/client";
import { ideasMessages } from "../src/pipeline/prompts";
import { ideasSchema, parseIdeas, toJsonSchema } from "../src/pipeline/schemas";
import { chatJson } from "../src/sarvam/client";
import { MODELS } from "../src/sarvam/models";
import type { TabDoc } from "../src/types";

const one = (text: string) => text.replace("suggest 2 or 3 small apps that would help, best first, each a different kind if the tabs allow", "suggest the 1 small app that would help most");

for (const name of ["phones", "dinner", "evs", "colleges"]) {
  const docs = JSON.parse(readFileSync(join(import.meta.dirname, "../../../fixtures/pages", `${name}.json`), "utf8")) as TabDoc[];
  const [system, user] = ideasMessages(docs);
  let t = Date.now();
  const h = await claude().parse({
    model: FAST_MODEL,
    max_tokens: 2000,
    thinking: { type: "disabled" },
    system: one(system!.content),
    messages: [{ role: "user", content: user!.content }],
    output_config: { effort: "low", format: betaZodOutputFormat(ideasSchema) },
  });
  const haikuMs = Date.now() - t;
  t = Date.now();
  const g = await chatJson(
    { model: MODELS.glmFlash, messages: [{ role: "system", content: one(system!.content) }, user!], maxTokens: 4000, temperature: 0, jsonSchema: { name: "ideas", schema: toJsonSchema(ideasSchema) } },
    (raw) => parseIdeas(raw),
    { tag: "ideas glm" },
  );
  const glmMs = Date.now() - t;
  console.log(`${name}: haiku no-thinking ${(haikuMs / 1000).toFixed(1)}s out=${h.usage.output_tokens} "${parseIdeas(h.parsed_output)[0]?.title}" · glm ${(glmMs / 1000).toFixed(1)}s "${g.value[0]?.title}" (${g.value[0]?.fields.length} fields)`);
}

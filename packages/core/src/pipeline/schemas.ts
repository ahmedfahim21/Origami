import { z } from "zod";

import type { Field, Idea } from "../types";

const fieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(["text", "number"]),
  unit: z.string().nullable(),
  better: z.enum(["higher", "lower"]).nullable(),
});

const ideaSchema = z.object({
  kind: z.enum(["decide", "plan", "learn"]),
  title: z.string(),
  pitch: z.string(),
  item: z.string(),
  fields: z.array(fieldSchema),
  suggestions: z.array(z.string()),
  // Required in structured output, defaulted only when reading an older response.
  surface: z.string().default(""),
});

export const ideasSchema = z.object({ ideas: z.array(ideaSchema) });

/** JSON Schema as structured output wants it. */
export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

export function parseSurface(surface: string | undefined, fields: Field[]) {
  // Some models return just the expression. Rebuild a single root from the
  // allowlisted tokens, never pass the original model string to the renderer.
  const match = surface?.trim().match(/^(?:root\s*=\s*)?Workspace\(\s*"(compare|list|recall)"\s*,\s*"([a-zA-Z0-9]*)"\s*\)$/);
  if (!match || (match[2] && !fields.some(f => f.key === match[2]))) return;
  const mode = match[1]!, field = match[2]!;
  return { program: 'root = Workspace("' + mode + '", "' + field + '")', mode, field };
}

const KEY = /^[a-z][a-zA-Z0-9]*$/;

/** "Price (INR)" → "priceInr": keys are written by the model, so they're normalised before anything depends on them. */
export function toKey(raw: string): string {
  const words = raw.match(/[a-zA-Z0-9]+/g) ?? [];
  const key = words.map((w, i) => (i === 0 ? w[0]!.toLowerCase() + w.slice(1) : w[0]!.toUpperCase() + w.slice(1))).join("");
  return KEY.test(key) ? key : `f${key}`;
}

/** At most 3 usable ideas; one with no fields has nothing to collect, so it's left out. */
export function parseIdeas(value: unknown): Idea[] {
  return ideasSchema
    .parse(value)
    .ideas.map((idea) => {
      const fields = new Map<string, Field>();
      for (const f of idea.fields) {
        const key = toKey(f.key);
        if (!fields.has(key)) fields.set(key, { ...f, key, better: f.kind === "number" ? f.better : null, unit: f.kind === "number" ? f.unit : null });
      }
      const suggestions = [...new Set(idea.suggestions.map(x => x.trim()).filter(x => x.length >= 3 && x.length <= 80))];
      const { surface, ...rest } = idea;
      const kept = [...fields.values()].slice(0, 8);
      const usable = parseSurface(surface, kept);
      return { ...rest, ...(usable ? { surface: usable.program } : {}),
        fields: kept, suggestions: suggestions.slice(0, 4) };
    })
    .filter((idea) => idea.fields.length > 0)
    .slice(0, 3);
}

/** What one tab's extraction must look like, for one idea's fields. */
export function extractionSchema(fields: Field[]) {
  const keys = fields.map((f) => f.key) as [string, ...string[]];
  return z.object({
    items: z.array(
      z.object({
        name: z.string(),
        facts: z.array(z.object({ field: z.enum(keys), text: z.string(), num: z.number().nullable(), blocks: z.array(z.string()) })),
      }),
    ),
  });
}

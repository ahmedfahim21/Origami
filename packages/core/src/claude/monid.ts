import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export const monidTool: Anthropic.Beta.BetaTool = {
  name: "monid_search",
  description: "Find public web pages. Call once with up to three concise searches in parallel. Use public keywords only. Exclude personal details, secrets and private context.",
  strict: true,
  input_schema: {
    type: "object",
    properties: { queries: { type: "array", items: { type: "string" } } },
    required: ["queries"],
    additionalProperties: false,
  },
};

const request = z.object({ queries: z.array(z.string().trim().min(1).max(500)).min(1) });
const run = z.object({
  status: z.literal("COMPLETED"),
  output: z.object({ results: z.array(z.unknown()) }),
});
const page = z.object({
  url: z.url({ protocol: /^https?$/ }),
  title: z.string().trim().min(1),
});

async function search(keyword: string, key: string, signal: AbortSignal) {
  const response = await fetch("https://api.monid.ai/v1/run", {
    method: "POST",
    redirect: "error",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: "exa", endpoint: "/search",
      input: { body: { query: keyword, type: "fast", numResults: 6 } },
    }),
    signal,
  });
  if (!response.ok) throw new Error(`Monid HTTP ${response.status}`);
  const result = run.safeParse(await response.json());
  if (!result.success) throw new Error("Unexpected Monid search response");
  return result.data.output.results.flatMap(item => {
    const hit = page.safeParse(item);
    if (!hit.success) return [];
    const { url, title } = hit.data;
    const parsed = new URL(url);
    if (parsed.username || parsed.password || url.length > 2048) return [];
    return [{ url, title: title.slice(0, 200) }];
  }).slice(0, 6);
}

export async function searchMonid(input: unknown, key: string, signal: AbortSignal) {
  const { queries } = request.parse(input);
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(25_000)]);
  const searches = [...new Set(queries)].slice(0, 3).map(query => search(query, key, timeout));
  const results = await Promise.allSettled(searches);
  signal.throwIfAborted();
  const pages = results.flatMap(result => {
    if (result.status === "fulfilled") return result.value;
    // Never log credentials, request text or raw provider responses.
    console.error("Monid search failed", /^Monid HTTP \d+$/.test(result.reason?.message) ? result.reason.message : result.reason?.name);
    return [];
  });
  if (!pages.length) throw new Error("Monid couldn’t find usable pages. Try a more specific search or paste public links.");
  return [...new Map(pages.map(page => [page.url, page])).values()];
}

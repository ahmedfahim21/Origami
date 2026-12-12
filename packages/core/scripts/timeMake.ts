/**
 * Times the steps of making an app on saved pages: choosing the idea with Opus and with Haiku,
 * then reading facts and writing the app. Spends a little Anthropic and Sarvam credit.
 *   pnpm --filter @origami/core time-make
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { FAST_MODEL } from "../src/claude/client";
import { buildAppData } from "../src/pipeline/appData";
import { composeApp, extractItems, suggestIdeas } from "../src/pipeline/pipeline";
import type { TabDoc } from "../src/types";

const SETS = ["phones", "dinner", "evs", "colleges"];
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

for (const name of SETS) {
  const docs = JSON.parse(readFileSync(join(import.meta.dirname, "../../../fixtures/pages", `${name}.json`), "utf8")) as TabDoc[];
  let t = Date.now();
  const opus = await suggestIdeas(docs);
  const opusMs = Date.now() - t;
  t = Date.now();
  const haiku = await suggestIdeas(docs, { model: FAST_MODEL });
  const haikuMs = Date.now() - t;
  const idea = haiku[0]!;
  t = Date.now();
  const found = await Promise.all(docs.map((d) => extractItems(d, idea)));
  const extractMs = Date.now() - t;
  const data = buildAppData(idea, docs, found.flat());
  t = Date.now();
  let firstMs: number | null = null;
  let ok = false;
  let repaired = false;
  for await (const e of composeApp(data)) {
    if (e.type === "delta") firstMs ??= Date.now() - t;
    if (e.type === "repairing") repaired = true;
    if (e.type === "done") ok = true;
    if (e.type === "error") console.log(`  compose error: ${e.message}`);
  }
  const composeMs = Date.now() - t;
  console.log(
    `${name}: ideas opus ${secs(opusMs)} ("${opus[0]?.title}") · haiku ${secs(haikuMs)} ("${idea.title}") · extract ${secs(extractMs)} (${data.items.length} items) · first text ${firstMs === null ? "none" : secs(firstMs)} · compose ${secs(composeMs)}${repaired ? " repaired" : ""}${ok ? "" : " FAILED"} · fast total ${secs(haikuMs + extractMs + composeMs)}`,
  );
}

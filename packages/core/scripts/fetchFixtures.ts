/**
 * Read the pages in fixtures/tabSets.json into fixtures/pages/<set>.json.
 * Pages are kept out of git: they're other people's writing.
 *
 *   pnpm --filter @origami/core fixtures
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { parseHTML } from "linkedom";

import { readPage } from "../src/read/blocks";
import type { TabDoc } from "../src/types";

const ROOT = join(import.meta.dirname, "../../../fixtures");

export interface TabSet {
  name: string;
  /** Which kind of app to build; null when no idea should be offered. */
  pick: "decide" | "plan" | "learn" | null;
  urls: string[];
}

const sets = JSON.parse(readFileSync(join(ROOT, "tabSets.json"), "utf8")) as TabSet[];
mkdirSync(join(ROOT, "pages"), { recursive: true });

let failed = 0;
for (const set of sets) {
  const tabs: TabDoc[] = [];
  for (const [n, url] of set.urls.entries()) {
    const res = await fetch(url, { headers: { accept: "text/html" }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) {
      console.error(`${set.name}: ${url} → HTTP ${res.status}`);
      failed++;
      continue;
    }
    const { document } = parseHTML(await res.text());
    const tab = readPage(document as unknown as Document, { id: `t${n + 1}`, url });
    const chars = tab.blocks.reduce((sum, b) => sum + b.text.length, 0);
    console.log(`${set.name}: ${tab.title.slice(0, 50)} — ${tab.blocks.length} blocks, ${chars} chars`);
    tabs.push(tab);
  }
  writeFileSync(join(ROOT, "pages", `${set.name}.json`), JSON.stringify(tabs, null, 1));
}
if (failed > 0) {
  console.error(`${failed} pages failed`);
  process.exit(1);
}

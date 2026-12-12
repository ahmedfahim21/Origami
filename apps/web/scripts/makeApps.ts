/**
 * Makes real apps from saved page sets, the whole way through (idea, reading, writing), and
 * saves each to .dev-apps/ to look at in the browser at /dev/apps. Spends model credit.
 *   cd apps/web && npx tsx --env-file=.env scripts/makeApps.ts phones hampi
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { AppData, TabDoc } from "@origami/core";
import { makeApp } from "@origami/core/server";

import { writer } from "../src/lib/writer";

const sets = process.argv.slice(2);
if (sets.length === 0) throw new Error("Name at least one page set from fixtures/pages, e.g. phones.");
const out = join(import.meta.dirname, "../.dev-apps");
mkdirSync(out, { recursive: true });
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

await Promise.all(
  sets.map(async (name) => {
    const docs = JSON.parse(readFileSync(join(import.meta.dirname, "../../../fixtures/pages", `${name}.json`), "utf8")) as TabDoc[];
    const t = Date.now();
    let data: AppData | null = null;
    let firstCode: number | null = null;
    let repaired = false;
    for await (const e of makeApp(docs, { ...writer })) {
      if (e.type === "idea") console.log(`${name}: idea "${e.idea.title}" at ${secs(Date.now() - t)}`);
      if (e.type === "data") data = e.data;
      if (e.type === "delta") firstCode ??= Date.now() - t;
      if (e.type === "repairing") {
        repaired = true;
        console.log(`${name}: repairing: ${e.problems.join(" | ")}`);
      }
      if (e.type === "error") console.log(`${name}: ERROR ${e.message}`);
      if (e.type === "done" && data) {
        writeFileSync(join(out, `${name}.json`), JSON.stringify({ name, data, code: e.program, ms: Date.now() - t }, null, 2));
        console.log(`${name}: done in ${secs(Date.now() - t)} (first code at ${secs(firstCode ?? 0)}${repaired ? ", repaired once" : ""}), ${e.program.length} chars, ${data.items.length} items`);
      }
    }
  }),
);

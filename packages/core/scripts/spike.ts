/**
 * Which Sarvam model should write the apps, and is any of them good enough?
 * Runs every saved tab set through the real pipeline: ideas and extraction
 * once, then composing on each candidate model.
 *
 *   pnpm --filter @origami/core fixtures   # once, to save the pages
 *   pnpm --filter @origami/core spike
 *
 * Writes spike-output/report.md (the pass marks, and facts to check by hand)
 * and spike-output/<set>.json (the facts and every program).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { buildAppData } from "../src/pipeline/appData";
import { composeApp, extractItems, suggestIdeas } from "../src/pipeline/pipeline";
import { MODELS, type ModelName } from "../src/sarvam/models";
import type { AppData, Idea, TabDoc } from "../src/types";
import type { TabSet } from "./fetchFixtures";

const ROOT = join(import.meta.dirname, "../../..");
const OUT = join(ROOT, "spike-output");
const CANDIDATES: ModelName[] = ["glmFlash", "deepseekFlash", "conversations"];
const PASS = { valid: 0.95, medianMs: 10_000 };
/** Facts listed per set for grading by hand. */
const SAMPLE = 8;

interface Attempt {
  model: ModelName;
  ok: boolean;
  repaired: boolean;
  firstMs: number | null;
  ms: number;
  program: string | null;
  error: string | null;
  problems: string[];
}

interface SetResult {
  name: string;
  ideas: Idea[];
  ideasMs: number;
  extractMs: number;
  data: AppData;
  attempts: Attempt[];
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const pct = (n: number, of: number) => (of === 0 ? "n/a" : `${Math.round((100 * n) / of)}%`);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? NaN : s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

async function attempt(data: AppData, model: ModelName): Promise<Attempt> {
  const started = Date.now();
  const out: Attempt = { model, ok: false, repaired: false, firstMs: null, ms: 0, program: null, error: null, problems: [] };
  for await (const e of composeApp(data, { model: MODELS[model], timeoutMs: 120_000 })) {
    if (e.type === "delta") out.firstMs ??= Date.now() - started;
    else if (e.type === "repairing") out.problems = e.problems;
    else if (e.type === "done") Object.assign(out, { ok: true, program: e.program, repaired: e.repaired });
    else out.error = e.message;
  }
  out.ms = Date.now() - started;
  return out;
}

async function runSet(set: TabSet): Promise<SetResult> {
  const tabs = JSON.parse(readFileSync(join(ROOT, "fixtures/pages", `${set.name}.json`), "utf8")) as TabDoc[];
  let t = Date.now();
  const ideas = await suggestIdeas(tabs);
  const ideasMs = Date.now() - t;
  const idea = ideas.find((i) => i.kind === set.pick) ?? ideas[0];
  if (!idea || set.pick === null) {
    return { name: set.name, ideas, ideasMs, extractMs: 0, data: buildAppData(idea ?? { kind: "learn", title: "", pitch: "", item: "", fields: [] }, tabs, []), attempts: [] };
  }
  t = Date.now();
  const found = (await Promise.all(tabs.map((tab) => extractItems(tab, idea)))).flat();
  const extractMs = Date.now() - t;
  const data = buildAppData(idea, tabs, found);
  const attempts: Attempt[] = [];
  // One model at a time, so they don't slow each other down.
  for (const model of CANDIDATES) attempts.push(await attempt(data, model));
  return { name: set.name, ideas, ideasMs, extractMs, data, attempts };
}

const sets = JSON.parse(readFileSync(join(ROOT, "fixtures/tabSets.json"), "utf8")) as TabSet[];
mkdirSync(OUT, { recursive: true });

const results: SetResult[] = [];
const failures: string[] = [];
for (const set of sets) {
  try {
    const r = await runSet(set);
    results.push(r);
    writeFileSync(join(OUT, `${set.name}.json`), JSON.stringify(r, null, 2));
    console.log(`\n${set.name}: "${r.data.idea.title}", ${r.data.items.length} items, ${r.attempts.map((a) => `${a.model} ${a.ok ? secs(a.ms) : "FAILED"}`).join(", ")}\n`);
  } catch (err) {
    console.error(`${set.name} failed:`, err);
    failures.push(`${set.name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const built = results.filter((r) => r.attempts.length > 0);
/** Sets that should have made an app. One that crashed earlier counts against every model. */
const expected = sets.filter((s) => s.pick !== null).length;
const facts = built.flatMap((r) => r.data.items.flatMap((i) => Object.values(i.facts)));
const report = [
  "# Which model writes the apps",
  "",
  `Run ${new Date().toISOString()}. ${results.length} of ${sets.length} tab sets ran.`,
  ...failures.map((f) => `- **failed** ${f}`),
  "",
  "## Models",
  "",
  "| model | valid | valid first time | median first text | median compose | median pages to app | passes speed and validity |",
  "|---|---|---|---|---|---|---|",
  ...CANDIDATES.map((model) => {
    const rows = built.map((r) => ({ r, a: r.attempts.find((a) => a.model === model)! }));
    const ok = rows.filter((x) => x.a.ok);
    const total = median(ok.map((x) => x.r.extractMs + x.a.ms));
    const passes = ok.length / expected >= PASS.valid && total <= PASS.medianMs;
    return `| ${MODELS[model].id} | ${pct(ok.length, expected)} | ${pct(ok.filter((x) => !x.a.repaired).length, expected)} | ${secs(median(ok.map((x) => x.a.firstMs ?? NaN)))} | ${secs(median(ok.map((x) => x.a.ms)))} | ${secs(total)} | ${passes ? "yes" : "no"} |`;
  }),
  "",
  `Facts the code confirmed on the page: ${pct(facts.filter((f) => f.confirmed).length, facts.length)} of ${facts.length}.`,
  "",
  "## Tab sets",
  "",
  ...results.flatMap((r) => {
    const rows: string[] = [`### ${r.name}`, "", `Ideas (${secs(r.ideasMs)}): ${r.ideas.map((i) => `${i.title} [${i.kind}]`).join("; ") || "none offered"}`];
    if (r.attempts.length === 0) return [...rows, ""];
    rows.push(`Built: ${r.data.idea.title}. ${r.data.items.length} items, read in ${secs(r.extractMs)}.`, "");
    for (const a of r.attempts) {
      rows.push(`- ${MODELS[a.model].id}: ${a.ok ? `${secs(a.ms)}${a.repaired ? ", after a repair" : ""}` : `**failed**: ${a.error}`}${a.problems.length ? ` (first try: ${a.problems.slice(0, 3).join(" ")})` : ""}`);
    }
    const urls = new Map(r.data.tabs.map((t) => [t.id, t.url]));
    const all = r.data.items.flatMap((i) => Object.entries(i.facts).map(([key, f]) => ({ i, key, f })));
    const step = Math.max(1, Math.floor(all.length / SAMPLE));
    rows.push("", "Check by hand:", "");
    for (const { i, key, f } of all.filter((_, n) => n % step === Math.floor(n / step) % step).slice(0, SAMPLE)) {
      rows.push(`- [ ] ${i.name}, ${key}: ${f.text}${f.num === null ? "" : ` (= ${f.num})`}${f.confirmed ? "" : " **not confirmed**"} (${urls.get(i.tabId)})`);
    }
    return [...rows, ""];
  }),
];
writeFileSync(join(OUT, "report.md"), report.join("\n"));
console.log(`\n${report.slice(0, 14).join("\n")}\n\nFull report: spike-output/report.md`);
if (failures.length > 0) process.exit(1);

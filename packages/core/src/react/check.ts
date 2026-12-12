import { transform } from "sucrase";
import type { AppData } from "../types";

/**
 * Checks a generated React app before anyone sees it. The sandbox already stops it reaching the
 * network or the page around it; these checks catch what would break or mislead: code that
 * doesn't parse, imports from outside the catalog, and facts typed in instead of read from the data.
 */

export type Allowed = Record<string, { names: Set<string> | "any"; defaultName?: string }>;

export interface Checked {
  ok: boolean;
  /** Plain sentences, given back to the model when it rewrites. */
  errors: string[];
  /** The code as the sandbox runs it: CommonJS, JSX turned into React.createElement. */
  js: string | null;
}

/** The model sometimes wraps the file in a fence despite being asked not to. */
export function cleanCode(raw: string): string {
  const fenced = raw.match(/```(?:tsx|jsx|typescript|ts|javascript|js)?\s*\n([\s\S]*?)\n```/);
  return (fenced ? fenced[1]! : raw).trim();
}

const BANNED: [RegExp, string][] = [
  [/\bfetch\s*\(/, "fetch"],
  [/\bXMLHttpRequest\b/, "XMLHttpRequest"],
  [/\bWebSocket\b/, "WebSocket"],
  [/\bEventSource\b/, "EventSource"],
  [/\beval\s*\(/, "eval"],
  [/\bnew\s+Function\b/, "new Function"],
  [/\b(window\.)?(parent|top|opener)\.(postMessage|location|document)/, "the page around the app"],
  [/\bdocument\.cookie\b/, "cookies"],
  [/\b(localStorage|sessionStorage|indexedDB)\b/, "browser storage (use useSaved)"],
  [/\bimport\s*\(/, "dynamic import"],
  [/\brequire\s*\(/, "require"],
  [/dangerouslySetInnerHTML/, "dangerouslySetInnerHTML"],
  [/\bnavigator\.sendBeacon\b/, "sendBeacon"],
  [/\bwindow\.open\s*\(/, "window.open (use openSource)"],
  [/["'`]https?:\/\//, "a web address written into the code (images and links come from the data)"],
  [/\bnew\s+Image\s*\(/, "new Image"],
];

/** React's types: fine to import, since compiling erases them (they don't exist at run time). */
const REACT_TYPES = new Set(["ReactNode", "ReactElement", "CSSProperties", "ComponentProps", "PropsWithChildren", "FC", "Dispatch", "SetStateAction", "KeyboardEvent", "MouseEvent", "ChangeEvent", "PointerEvent"]);

const IMPORT = /^\s*import\s+([\s\S]*?)\s+from\s+["']([^"']+)["'];?/gm;
const BARE_IMPORT = /^\s*import\s+["']([^"']+)["'];?/gm;

interface Imported {
  path: string;
  defaultName: string | null;
  namespace: boolean;
  names: string[];
}

function readImports(code: string): Imported[] {
  const out: Imported[] = [];
  for (const m of code.matchAll(IMPORT)) {
    // Type-only imports are erased when the code is compiled: nothing to check.
    if (/^type\s/.test(m[1]!.trim())) continue;
    let clause = m[1]!.trim();
    const path = m[2]!;
    const named = clause.match(/\{([\s\S]*)\}/);
    const names = named
      ? named[1]!
          .split(",")
          .map((n) => n.trim())
          .filter((n) => n && !/^type\s/.test(n))
          .map((n) => n.split(/\s+as\s+/)[0]!.trim())
      : [];
    clause = clause.replace(/\{[\s\S]*\}/, "").replace(/,\s*$/, "").trim();
    const namespace = /\*\s+as\s+\w+/.test(clause);
    const defaultName = !namespace && clause && !clause.startsWith(",") ? clause.split(",")[0]!.trim() || null : null;
    out.push({ path, defaultName, namespace, names });
  }
  return out;
}

/** "129999" also as "1,29,999" and "129,999", the ways a page might format it. */
function spellings(n: number): string[] {
  const plain = String(n);
  const western = n.toLocaleString("en-US", { maximumFractionDigits: 20 });
  const indian = n.toLocaleString("en-IN", { maximumFractionDigits: 20 });
  return [...new Set([plain, western, indian])];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Numbers from the data that appear typed into the code. Years and small numbers are left alone. */
/** Units and scales, not facts: dividing by 1000 or capping a slider at 100 is fine. */
const ROUND = new Set([100, 1000, 1024, 10_000, 100_000, 1_000_000, 10_000_000]);

/** A number compared against or computed with (a threshold, a conversion) rather than shown. */
function usedInMath(code: string, at: number, length: number): boolean {
  const before = code.slice(Math.max(0, at - 4), at);
  const after = code.slice(at + length, at + length + 3);
  // ">" straight before a number is JSX text (<p>129999), not a comparison, which has a space.
  return /(?:[<>]=\s*|[<>]\s+|[=!]==?\s*|[*/%+-]\s*)$/.test(before) || /^\s*(?:[<>]=?\s|[*/%]|[+-](?!\d))/.test(after);
}

function retypedFacts(code: string, data: AppData): string[] {
  const found = new Set<string>();
  // Strip imports so a path can't match.
  const body = code.replace(IMPORT, "");
  for (const item of data.items) {
    for (const [key, fact] of Object.entries(item.facts)) {
      const n = fact.num;
      if (n == null || Math.abs(n) < 100 || (Number.isInteger(n) && n >= 1900 && n <= 2100) || ROUND.has(Math.abs(n))) continue;
      for (const s of spellings(n)) {
        const shown = [...body.matchAll(new RegExp(`(?<![\\w.,])${escape(s)}(?![\\w.]|,\\d)`, "g"))].some((m) => !usedInMath(body, m.index, s.length));
        if (shown) {
          found.add(`${item.name}'s ${key} (${fact.text})`);
          break;
        }
      }
    }
  }
  return [...found];
}

export function checkAppCode(raw: string, allowed: Allowed, data: AppData): Checked {
  const code = cleanCode(raw);
  const errors: string[] = [];

  let js: string | null = null;
  try {
    js = transform(code, {
      transforms: ["typescript", "jsx", "imports"],
      jsxPragma: "React.createElement",
      jsxFragmentPragma: "React.Fragment",
      production: true,
    }).code;
  } catch (err) {
    errors.push(`The code doesn't parse: ${err instanceof Error ? err.message : String(err)}`);
  }

  for (const m of code.matchAll(BARE_IMPORT)) errors.push(`Don't import "${m[1]}" for its side effects; only the catalog's modules are available.`);
  const imports = readImports(code);
  for (const imp of imports) {
    const rule = allowed[imp.path];
    if (!rule) {
      errors.push(`"${imp.path}" isn't available. Use only the catalog's modules.`);
      continue;
    }
    if (imp.defaultName && rule.defaultName == null) errors.push(`"${imp.path}" has no default export; import its named exports.`);
    if (imp.namespace && rule.names !== "any") errors.push(`Import named exports from "${imp.path}" rather than the whole module.`);
    if (rule.names !== "any") {
      for (const name of imp.names) {
        if (imp.path === "react" && REACT_TYPES.has(name)) continue;
        if (!rule.names.has(name)) errors.push(`"${imp.path}" has no export named ${name}.`);
      }
    }
  }
  if (!imports.some((i) => i.path === "origami")) errors.push(`The app must read its data from "origami" (useApp, Fact, num).`);
  if (!/export\s+default\b/.test(code)) errors.push("The file must `export default` the app's component.");

  for (const [pattern, what] of BANNED) if (pattern.test(code)) errors.push(`The app may not use ${what}.`);

  if (/["'`>][^"'`<]*[₹$€£]\s?\d/.test(code.replace(IMPORT, ""))) {
    errors.push("A price is typed into the code. Show prices with <Fact> and compute with num().");
  }
  const retyped = retypedFacts(code, data);
  if (retyped.length) {
    errors.push(`These values are typed into the code instead of read from the data: ${retyped.slice(0, 5).join("; ")}. Use <Fact item field> to show them and num() to compute with them.`);
  }

  return { ok: errors.length === 0, errors, js: errors.length === 0 ? js : null };
}

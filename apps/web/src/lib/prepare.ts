import { createHash } from "node:crypto";
import { join } from "node:path";

import type { AppData } from "@origami/core";
import { checkAppCode } from "@origami/core/server";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";

import { writer } from "./writer";

/**
 * Server side of the sandbox: checks an app's code again (a saved or shared app could have been
 * edited), turns it into what the sandbox runs, and compiles the CSS for its Tailwind classes.
 * The site's own stylesheet only has the classes the site uses; this uses the same theme (~30 ms).
 */

const ENTRY = `@import "tailwindcss/theme.css" layer(theme) theme(reference);
@reference "./globals.css";
@import "tailwindcss/utilities.css" layer(utilities);`;

// Tailwind's build accumulates classes. Never carry another program's candidates into a response.
const tailwind = () => compile(ENTRY, { base: join(process.cwd(), "src/app"), onDependency() {} });

export async function cssFor(code: string): Promise<string> {
  const candidates = new Scanner({}).scanFiles([{ content: code, extension: "tsx" }]);
  return (await tailwind()).build(candidates);
}

export type Prepared = { ok: true; js: string; css: string } | { ok: false; errors: string[] };

const recent = new Map<string, { until: number; pending: Promise<Prepared> }>();

// Exact input only. The checker also verifies facts, so a code-only key would bypass validation.
export async function prepareApp(code: string, data: AppData): Promise<Prepared> {
  const key = createHash("sha256").update(JSON.stringify([code, data])).digest("hex");
  const now = Date.now();
  const hit = recent.get(key);
  if (hit && hit.until > now) {
    recent.delete(key);
    recent.set(key, hit);
    return hit.pending;
  }
  const pending = compileApp(code, data);
  recent.set(key, { until: now + 600_000, pending });
  while (recent.size > 24) recent.delete(recent.keys().next().value!);
  let reusable = false;
  try {
    const result = await pending;
    reusable = result.ok && result.js.length + result.css.length <= 256_000;
    return result;
  } finally {
    if (!reusable && recent.get(key)?.pending === pending) recent.delete(key);
  }
}

async function compileApp(code: string, data: AppData): Promise<Prepared> {
  const checked = checkAppCode(code, writer.allowed, data);
  if (!checked.ok || !checked.js) return { ok: false, errors: checked.errors };
  return { ok: true, js: checked.js, css: await cssFor(code) };
}

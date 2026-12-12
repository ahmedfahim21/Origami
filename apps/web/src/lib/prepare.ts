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

let compiler: ReturnType<typeof compile> | null = null;
const tailwind = () => (compiler ??= compile(ENTRY, { base: join(process.cwd(), "src/app"), onDependency() {} }));

export async function cssFor(code: string): Promise<string> {
  const candidates = new Scanner({}).scanFiles([{ content: code, extension: "tsx" }]);
  return (await tailwind()).build(candidates);
}

export type Prepared = { ok: true; js: string; css: string } | { ok: false; errors: string[] };

export async function prepareApp(code: string, data: AppData): Promise<Prepared> {
  const checked = checkAppCode(code, writer.allowed, data);
  if (!checked.ok || !checked.js) return { ok: false, errors: checked.errors };
  return { ok: true, js: checked.js, css: await cssFor(code) };
}

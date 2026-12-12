// Exercise Tailwind with only the CSS and manifests shipped to the sandbox function.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { compile } from "@tailwindcss/node";

const root = resolve(import.meta.dirname, "../../..");
const trace = join(root, "apps/web/.next/server/app/api/sandbox/route.js.nft.json");
const { files } = JSON.parse(readFileSync(trace, "utf8"));
const isolated = mkdtempSync(join(tmpdir(), "origami-trace-"));
try {
  for (const file of files) {
    if (!file.endsWith(".css") && !file.endsWith("/package.json")) continue;
    const src = resolve(dirname(trace), file);
    const path = relative(root, src);
    assert(!path.startsWith(".."), path);
    const dest = join(isolated, path);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
  }
  const compiler = await compile(
    '@import "tailwindcss/theme.css" layer(theme) theme(reference); @reference "./globals.css"; @import "tailwindcss/utilities.css" layer(utilities);',
    { base: join(isolated, "apps/web/src/app"), onDependency() {} },
  );
  const css = compiler.build(["bg-mint", "p-6", "text-mint-ink"]);
  for (const name of ["bg-mint", "p-6", "text-mint-ink"]) assert(css.includes("." + name), name);
  console.log("Sandbox CSS compiled from the production trace.");
} finally {
  rmSync(isolated, { recursive: true, force: true });
}

// Exercise Tailwind using only the files shipped to the sandbox function.
import assert from "node:assert/strict";
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "../../..");
const trace = join(root, "apps/web/.next/server/app/api/sandbox/route.js.nft.json");
const { files } = JSON.parse(readFileSync(trace, "utf8"));
const isolated = mkdtempSync(join(tmpdir(), "origami-trace-"));
try {
  for (const file of files) {
    const src = resolve(dirname(trace), file);
    const path = relative(root, src);
    assert(!path.startsWith(".."), path);
    const dest = join(isolated, path);
    mkdirSync(dirname(dest), { recursive: true });
    if (lstatSync(src).isSymbolicLink()) {
      const target = resolve(dirname(src), readlinkSync(src));
      const link = relative(root, target);
      assert(!link.startsWith(".."), link);
      symlinkSync(relative(dirname(dest), join(isolated, link)), dest);
    } else {
      copyFileSync(src, dest);
    }
  }
  const probe = join(isolated, "apps/web/probe.mjs");
  writeFileSync(probe, 'export { compile } from "@tailwindcss/node"; export { Scanner } from "@tailwindcss/oxide";');
  const { compile, Scanner } = await import(pathToFileURL(probe).href);
  const compiler = await compile(
    '@import "tailwindcss/theme.css" layer(theme) theme(reference); @reference "./globals.css"; @import "tailwindcss/utilities.css" layer(utilities);',
    { base: join(isolated, "apps/web/src/app"), onDependency() {} },
  );
  const css = compiler.build(new Scanner({}).scanFiles([
    { content: '<div className="bg-mint p-6 text-mint-ink" />', extension: "tsx" },
  ]));
  for (const name of ["bg-mint", "p-6", "text-mint-ink"]) assert(css.includes("." + name), name);
  console.log("Sandbox CSS compiled from the production trace.");
} finally {
  rmSync(isolated, { recursive: true, force: true });
}

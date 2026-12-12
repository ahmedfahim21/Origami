// Builds the sandbox that runs generated apps (public/sandbox): the runner, React and the whole
// component catalog in one script, plus the theme's CSS. It's a static site of its own so it
// runs the same in development and production, at an opaque origin, without Next's runtime.
//   node scripts/buildSandbox.mjs           one build (minified)
//   node scripts/buildSandbox.mjs --watch   rebuild on change (used by pnpm dev)
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import * as esbuild from "esbuild";

const root = join(import.meta.dirname, "..");
const src = join(root, "src/sandbox");
const out = join(root, "public/sandbox");
const watch = process.argv.includes("--watch");
const generatedCss = join(src, ".generated.css");

/** The theme and every Tailwind class the components use, with font URLs rewritten to resolve from src/sandbox. */
async function buildCss() {
  const input = readFileSync(join(src, "sandbox.css"), "utf8");
  const compiler = await compile(input, { base: src, shouldRewriteUrls: true, onDependency() {} });
  const scanner = new Scanner({ sources: compiler.sources.map((s) => ({ ...s, base: s.base ?? src })) });
  writeFileSync(generatedCss, compiler.build(scanner.scan()));
}

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>App</title>
<link rel="stylesheet" href="./styles.css">
<link rel="stylesheet" href="./main.css">
</head>
<body class="bg-background font-sans text-foreground antialiased">
<div id="root"></div>
<script src="./main.js"></script>
</body>
</html>
`;

const cssStep = {
  name: "tailwind",
  setup(build) {
    build.onStart(async () => {
      const t = Date.now();
      await buildCss();
      if (watch) console.log(`sandbox: styles built in ${Date.now() - t} ms`);
    });
    // Rebuild when the stylesheet itself changes, not only the scripts.
    build.onLoad({ filter: /\.generated\.css$/ }, async (args) => ({
      contents: readFileSync(args.path, "utf8"),
      loader: "css",
      watchFiles: [join(src, "sandbox.css"), join(src, "../../../../packages/core/src/ui/ui.css")],
    }));
  },
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "index.html"), html);

const options = {
  entryPoints: { main: join(src, "main.tsx"), styles: generatedCss },
  outdir: out,
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["chrome120", "safari17"],
  jsx: "automatic",
  minify: !watch,
  sourcemap: watch ? "inline" : false,
  alias: { "@": join(root, "src") },
  loader: { ".woff2": "file", ".woff": "file", ".png": "file", ".svg": "file" },
  define: { "process.env.NODE_ENV": JSON.stringify(watch ? "development" : "production") },
  logOverride: { "unsupported-directive": "silent" },
  logLevel: watch ? "info" : "warning",
  plugins: [cssStep],
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log("sandbox: watching for changes");
} else {
  const t = Date.now();
  await esbuild.build(options);
  rmSync(generatedCss, { force: true });
  console.log(`sandbox: built in ${Date.now() - t} ms`);
}

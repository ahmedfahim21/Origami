// pnpm dev: the sandbox's watcher (scripts/buildSandbox.mjs) and Next's dev server together.
// Stopping either stops both.
import { spawn } from "node:child_process";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const children = [
  spawn(process.execPath, [join(root, "scripts/buildSandbox.mjs"), "--watch"], { cwd: root, stdio: "inherit" }),
  spawn(join(root, "node_modules/.bin/next"), ["dev", "-H", "127.0.0.1", "-p", "4747"], { cwd: root, stdio: "inherit" }),
];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
  process.exitCode = code;
}
for (const child of children) child.on("exit", (code) => stop(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));

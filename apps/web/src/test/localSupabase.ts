import { execFileSync } from "node:child_process";
import { join } from "node:path";

import type { TestProject } from "vitest/node";

/** The local Supabase's address and keys, from the CLI (they're the fixed local development keys). Fails loudly if it isn't running. */
export default function setup(project: TestProject) {
  let out: string;
  try {
    out = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], { cwd: join(import.meta.dirname, "../../../.."), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    throw new Error(`Local Supabase isn't running. Start it with \`pnpm exec supabase start\` from the repo root.\n${String(err)}`);
  }
  const s = JSON.parse(out) as { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };
  project.provide("supabase", { url: s.API_URL, publishable: s.PUBLISHABLE_KEY, secret: s.SECRET_KEY });
}

declare module "vitest" {
  export interface ProvidedContext {
    supabase: { url: string; publishable: string; secret: string };
  }
}

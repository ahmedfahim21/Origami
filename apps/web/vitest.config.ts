import { join } from "node:path";
import { defineConfig } from "vitest/config";

/** `pnpm test` runs everything that needs nothing running; `pnpm test:db` runs the tests against local Supabase (`supabase start`). */
const db = process.env.ORIGAMI_DB_TESTS === "1";

export default defineConfig({
  resolve: { alias: { "@": join(import.meta.dirname, "src") } },
  test: db ? { include: ["src/**/*.db.test.ts"], globalSetup: ["src/test/localSupabase.ts"], fileParallelism: false } : { exclude: ["**/node_modules/**", "src/**/*.db.test.ts"] },
});

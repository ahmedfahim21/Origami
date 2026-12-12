import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { AppData } from "@origami/core";
import { notFound } from "next/navigation";

import { DevApps } from "./dev-apps";

export const dynamic = "force-dynamic";

/** Local only: the apps scripts/makeApps.ts saved, to look at without signing in. */
export default async function Page({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const dir = join(process.cwd(), ".dev-apps");
  const apps = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as { name: string; data: AppData; code: string; ms: number })
    : [];
  return <DevApps apps={apps} initial={(await searchParams).app} />;
}

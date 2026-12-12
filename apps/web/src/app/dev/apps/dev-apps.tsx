"use client";

import type { AppData } from "@origami/core";
import { useState } from "react";

import { type SourceClick, SandboxApp } from "@/components/origami/sandbox-app";
import { cn } from "@/lib/utils";

interface DevApp {
  name: string;
  data: AppData;
  code: string;
  ms: number;
}

export function DevApps({ apps, initial }: { apps: DevApp[]; initial?: string }) {
  const [shown, setShown] = useState(initial ?? apps[0]?.name ?? null);
  const [source, setSource] = useState<SourceClick | null>(null);
  const [saved, setSaved] = useState<Record<string, Record<string, unknown>>>({});
  const app = apps.find((a) => a.name === shown);
  if (!app) return <p className="p-10 text-muted-foreground">No apps yet. Run scripts/makeApps.ts.</p>;
  return (
    <div className="min-h-dvh">
      <nav className="sticky top-0 z-10 flex gap-1 border-b border-border bg-background/90 px-6 py-3 backdrop-blur">
        {apps.map((a) => (
          <button
            key={a.name}
            type="button"
            onClick={() => setShown(a.name)}
            className={cn("rounded-md px-3 py-1.5 text-sm", a.name === shown ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {a.name}
          </button>
        ))}
        <span className="ml-auto self-center text-xs text-muted-foreground">
          {(app.ms / 1000).toFixed(0)}s · {app.code.length.toLocaleString()} chars
        </span>
      </nav>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <SandboxApp
          key={app.name}
          code={app.code}
          data={app.data}
          saved={saved[app.name] ?? {}}
          save={(k, v) => setSaved((s) => ({ ...s, [app.name]: { ...s[app.name], [k]: v } }))}
          openSource={setSource}
        />
      </main>
      {source && (
        <aside className="fixed right-4 bottom-4 max-w-sm rounded-lg border border-border bg-popover p-4 text-sm shadow-lg">
          <p className="truncate text-muted-foreground">{source.url}</p>
          {source.value && <p className="mt-2 text-foreground">{source.value}</p>}
          {source.quote && <p className="mt-1 text-muted-foreground">“{source.quote}”</p>}
          <button type="button" onClick={() => setSource(null)} className="mt-3 text-xs text-muted-foreground hover:text-foreground">
            Close
          </button>
        </aside>
      )}
    </div>
  );
}

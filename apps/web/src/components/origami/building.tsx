"use client";

import { flavorOf, Ori } from "@origami/core/kit";
import { Check, Square, X } from "lucide-react";

import { Button } from "@/components/ui/button";

export interface BuildingSource {
  id: string;
  label: string;
  state: "reading" | "done" | "failed";
  note?: string;
}

/**
 * While an app is being made: Ori folds it in the app's flavour, each source ticks off as it's
 * read, and the writing shows real progress (lines written), never a fake bar.
 */
export function Building({ title, stage, sources, lines, onStop }: { title: string; stage: string; sources: BuildingSource[]; lines?: number; onStop?: () => void }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 py-16" aria-live="polite">
      <div className="flex items-center gap-4">
        <Ori flavor={flavorOf(title)} mood="folding" className="size-14" />
        <div className="min-w-0">
          <h2 className="truncate text-2xl tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">
            {stage}
            {lines ? <span className="tabular-nums"> · {lines} lines</span> : null}
          </p>
        </div>
      </div>
      {sources.length > 0 && (
        <ul className="space-y-2 text-sm">
          {sources.map((s) => (
            <li key={s.id} className="flex items-center gap-2.5">
              <span className="flex size-4 items-center justify-center">
                {s.state === "done" ? <Check className="size-3.5 text-good" /> : s.state === "failed" ? <X className="size-3.5 text-strawberry-ink" /> : <span className="size-1.5 rounded-full bg-muted-foreground/40" />}
              </span>
              <span className="truncate">{s.label}</span>
              {s.note && <span className="truncate text-xs text-muted-foreground">{s.note}</span>}
            </li>
          ))}
        </ul>
      )}
      {onStop && (
        <div>
          <Button variant="outline" size="sm" onClick={onStop}>
            <Square className="fill-current" /> Stop
          </Button>
        </div>
      )}
    </div>
  );
}

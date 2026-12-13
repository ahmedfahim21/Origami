"use client";

import type { AppData } from "@origami/core";
import { flavorOf, Ori } from "@origami/core/kit";
import { memo, useEffect, useState } from "react";
import { Check, LoaderCircle, Square, X } from "lucide-react";

import { artFor } from "@/lib/art";
import { LiveWorkspace } from "./workspace";
import { Button } from "@/components/ui/button";

export interface BuildingSource {
  id: string;
  label: string;
  state: "reading" | "done" | "failed";
  note?: string;
  names?: string[];
}

const Results = memo(LiveWorkspace);

function WritingStatus({ lines = 0, repairing }: { lines?: number; repairing: boolean }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="inline-flex flex-wrap items-center gap-2 tabular-nums">
    <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden />
    {repairing ? "Checking controls" : lines ? "Building controls" : "Preparing the layout"}
    {lines > 0 && !repairing && <span>· {lines} {lines === 1 ? "line" : "lines"} written</span>}
    <span aria-hidden>· {seconds}s</span>
  </span>;
}

export function Building({
  title,
  stage,
  sources,
  preview,
  partial,
  lines,
  onStop,
}: {
  title: string;
  stage: string;
  sources: BuildingSource[];
  preview?: AppData;
  partial?: AppData;
  lines?: number;
  onStop?: () => void;
}) {
  const data = preview ?? partial;
  const art = data ? artFor(data.idea) : null;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 py-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-200">
      <div className="flex items-center gap-4">
        {art ? <img src={art} alt="" className="h-20 w-28 shrink-0 rounded-2xl object-cover motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200" />
          : <Ori flavor={flavorOf(title)} mood="folding" className="h-20 w-28 shrink-0 p-3" />}
        <div className="min-w-0">
          <h2 className="line-clamp-2 wrap-anywhere text-2xl tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">
            {preview && stage !== "Saving"
              ? <WritingStatus lines={lines} repairing={stage.includes("fixing")} />
              : <span role="status">{stage}</span>}
          </p>
        </div>
      </div>
      <ol aria-label="Build progress" className="grid grid-cols-3 gap-2 text-xs">
        {["Read sources", "Build controls", "Save"].map((label, index) => {
          const step = stage === "Saving" ? 2 : preview ? 1 : 0;
          return <li key={label} aria-current={step === index ? "step" : undefined}
            className={index > step ? "text-muted-foreground" : ""}>
            <div className={"mb-2 h-1 rounded-full transition-colors " + (index < step ? "bg-good" : index === step ? "bg-primary" : "bg-muted")} />
            {label}
          </li>;
        })}
      </ol>
      {sources.length > 0 && (
        <details key={preview ? "complete" : "reading"} open={!preview} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{sources.filter(s => s.state === "done").length} of {sources.length} sources used
            {sources.some(s => s.state === "failed") && " · Check skipped sources"}
          </summary>
          <ul className="mt-3 space-y-2">
          {sources.map((s) => (
            <li key={s.id} className="flex items-center gap-2.5">
              <span className="sr-only">{s.state} </span>
              <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
                {s.state === "done" ? (
                  <Check className="size-3.5 text-good" />
                ) : s.state === "failed" ? (
                  <X className="size-3.5 text-strawberry-ink" />
                ) : (
                  <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate">{s.label}</p>
                {!preview && s.names && <p className="truncate text-xs text-muted-foreground motion-safe:animate-in motion-safe:fade-in">{s.names.join(" · ")}</p>}
              </div>
              {s.note && <span className="truncate text-xs text-muted-foreground">{s.note}</span>}
            </li>
          ))}
          </ul>
        </details>
      )}
      {preview && stage !== "Saving" && <p className="text-sm text-muted-foreground">Select rows to copy or check a source while the app builds.</p>}
      {data && <Results data={data} />}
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

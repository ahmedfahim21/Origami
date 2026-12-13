"use client";

import { siteOf, type AppData } from "@origami/core";
import { flavorOf, Ori } from "@origami/core/kit";
import { memo, useEffect, useMemo, useState } from "react";
import { Check, LoaderCircle, Square, X } from "lucide-react";

import type { StudyDraft } from "@/lib/client/study";
import { StudyView, toRuntimeItems } from "@/sandbox/origami";
import { EvidenceDialog, resolveEvidence, type Evidence } from "./evidence";
import { openWebSource } from "./sources-sheet";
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

function WritingStatus({ lines = 0, repairing, study }: { lines?: number; repairing: boolean; study?: StudyDraft }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  const ready = study?.days.length;
  const message = !study ? (repairing ? "Checking controls" : lines ? "Building controls" : "Preparing the layout")
    : repairing ? "Resuming at day " + (study.days.length + 1)
    : !ready ? "Planning your first session"
    : ready === study.total ? "Checking your schedule"
    : ready + " of " + study.total + " days ready";
  return <span className="inline-flex flex-wrap items-center gap-2 tabular-nums">
    <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden />
    <span>{message}</span>
    {study && <span role="status" className="sr-only">{ready ? "Day 1 is ready. Start whenever you like." : "Preparing Day 1"}</span>}
    <span aria-hidden className="hidden sm:inline">· {seconds}s</span>
  </span>;
}

export function Building({
  title,
  stage,
  sources,
  preview,
  partial,
  lines,
  study,
  onStop,
}: {
  title: string;
  stage: string;
  sources: BuildingSource[];
  preview?: AppData;
  partial?: AppData;
  lines?: number;
  study?: StudyDraft;
  onStop?: () => void;
}) {
  const data = preview ?? partial;
  const paused = stage === "Paused";
  const frozen = paused || stage === "Saving" || stage === "Resuming";
  const art = data ? artFor(data.idea) : null;
  const [evidence, setEvidence] = useState<Evidence>();
  const plan = study && preview;
  const items = useMemo(() => plan ? toRuntimeItems(plan, siteOf) : null, [plan]);
  const stopButton = onStop && <Button variant="outline" size="sm" onClick={onStop}>
    <Square className="fill-current" /> Stop
  </Button>;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 py-4">
      <div className="flex items-center gap-4">
        {art ? <img src={art} alt="" className="h-12 w-14 shrink-0 rounded-xl sm:h-20 sm:w-28 sm:rounded-2xl object-cover" />
          : <Ori flavor={flavorOf(title)} mood="folding" className="h-20 w-28 shrink-0 p-3" />}
        <div className="min-w-0">
          <h2 className="line-clamp-2 wrap-anywhere text-lg sm:text-2xl tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">
            {preview && !frozen
              ? <WritingStatus study={study} lines={lines} repairing={stage.includes("fixing")} />
              : <span role="status">{paused ? study?.days.length + " days ready · Not saved" : stage}</span>}
          </p>
        </div>
        {study && <div className="ml-auto">{stopButton}</div>}
      </div>
      {study && preview && items ? <>
        <div className="h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Days ready"
          aria-valuemin={0} aria-valuenow={study.total ? study.days.length : undefined} aria-valuemax={study.total ?? undefined}>
          <div className="h-full origin-left bg-good" style={{ transform: "scaleX(" + (study.total ? study.days.length / study.total : 0) + ")" }} />
        </div>
        <EvidenceDialog evidence={evidence} close={() => setEvidence(undefined)} open={openWebSource} />
        <StudyView {...study} disabled={frozen} items={items} idea={preview.idea}
          open={source => setEvidence(resolveEvidence(preview, source))} />
      </> : <ol aria-label="Build progress" className="grid grid-cols-3 gap-2 text-xs">
        {["Read sources", "Build controls", "Save"].map((label, index) => {
          const step = stage === "Saving" ? 2 : preview ? 1 : 0;
          return <li key={label} aria-current={step === index ? "step" : undefined}
            className={index > step ? "text-muted-foreground" : ""}>
            <div className={"mb-2 h-1 rounded-full transition-colors " + (index < step ? "bg-good" : index === step ? "bg-primary" : "bg-muted")} />
            {label}
          </li>;
        })}
      </ol>}
      {sources.length > 0 && (
        <details key={preview ? "complete" : "reading"} open={!preview} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{sources.filter(s => s.state === "done").length} of {sources.length} sources used
            {sources.some(s => s.state === "failed") && " · Check skipped sources"}
          </summary>
          {!!lines && !study && <p className="mt-2 text-xs tabular-nums text-muted-foreground">{lines} {lines === 1 ? "line" : "lines"} written</p>}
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
      {preview && !study && stage !== "Saving" && <p className="text-sm text-muted-foreground">
        {preview.idea.kind === "decide" ? "Compare the results or check a source while the controls load."
          : preview.idea.kind === "learn" ? "Start practising now. Reveal an answer to check it against the source."
          : "Select rows to copy or check a source while the app builds."}
      </p>}
      {data && (study ? <details>
        <summary className="cursor-pointer text-sm text-muted-foreground">Review planning inputs</summary>
        <div className="mt-3"><Results data={data} /></div>
      </details> : <Results data={data} />)}
      {!study && stopButton && <div>{stopButton}</div>}
    </div>
  );
}

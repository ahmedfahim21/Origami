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

export type { StartSource as BuildingSource } from "@/lib/client/start";
import type { StartSource as BuildingSource } from "@/lib/client/start";

const Results = memo(LiveWorkspace);

type BuildStatus = {
  stage: string;
  sources: BuildingSource[];
  preview?: AppData;
  study?: StudyDraft;
  lines?: number;
  onStop?: () => void;
};

function activity({ stage, sources, preview, study, lines }: BuildStatus) {
  if (stage === "Saving") return "Saving to your library";
  if (stage === "Paused") return "Build paused";
  if (stage === "Resuming") return "Resuming your schedule";
  if (study) {
    if (study.days.length === study.total) return "Checking your schedule";
    return (stage.includes("fixing") ? "Resuming at day " : "Planning day ") + (study.days.length + 1);
  }
  if (!preview) {
    const pending = sources.filter(s => s.state === "reading");
    return pending.length === 1 && stage.startsWith("Reading") ? "Reading " + pending[0].label : stage;
  }
  if (stage.includes("fixing")) return "Checking and repairing controls";
  if (preview.idea.kind === "learn") return "Building practice cards";
  if (preview.idea.kind === "decide") return "Building your comparison";
  return lines ? "Building your plan" : "Preparing your plan";
}

function BuildActivity(props: BuildStatus) {
  const { study, stage, onStop, preview, sources } = props;
  const [seconds, setSeconds] = useState(0);
  const paused = stage === "Paused";
  useEffect(() => {
    if (paused) return;
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [paused]);
  const ready = study?.days.length ?? 0;
  const message = activity(props);
  const measured = !!study?.total && ready > 0 && ready < study.total && stage !== "Resuming";
  const seen = sources.filter(s => s.state !== "reading").length;
  const detail = paused ? "Not saved" : stage === "Saving" ? "Opening your app next"
    : study && ready ? ready + " of " + study.total + " days ready"
    : study ? "You can start with day 1 as soon as it appears"
    : preview ? "Preview available while Origami works"
    : sources.length ? seen + " of " + sources.length + " sources checked" : "Getting started";
  return <section aria-label="Build progress" className="sticky top-0 z-10 bg-background py-2">
    <div className="flex items-center gap-3 rounded-2xl border bg-card px-3 py-3 sm:px-4">
      {!paused && <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lavender text-lavender-ink">
        <LoaderCircle className="size-5 motion-safe:animate-spin" aria-hidden />
      </span>}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate tracking-tight" title={message}>{message}</span>
          {!paused && <span aria-hidden className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{seconds}s</span>}
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">{detail}</p>
        <span role="status" className="sr-only">{study && measured ? "Day 1 is ready. Building the remaining days." : message}</span>
        {!paused && <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={measured ? "Days ready" : message}
          aria-valuemin={0} aria-valuenow={measured ? ready : undefined} aria-valuemax={measured ? study?.total ?? undefined : undefined}>
          {measured ? <div className="h-full origin-left rounded-full bg-lavender-ink dark:bg-lavender"
            style={{ transform: "scaleX(" + ready / study!.total! + ")" }} />
            : <div className="build-sweep h-full w-1/3 rounded-full bg-lavender-ink dark:bg-lavender" />}
        </div>}
      </div>
      {!paused && stage !== "Saving" && onStop && <Button variant="ghost" size="sm" onClick={onStop} aria-label="Stop building">
        <Square className="fill-current" /><span className="hidden sm:inline">Stop</span>
      </Button>}
    </div>
  </section>;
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
}: BuildStatus & { title: string; partial?: AppData }) {
  const data = preview ?? partial;
  const paused = stage === "Paused";
  const frozen = paused || stage === "Saving" || stage === "Resuming";
  const art = data ? artFor(data.idea) : null;
  const [evidence, setEvidence] = useState<Evidence>();
  const plan = study && preview;
  const items = useMemo(() => plan ? toRuntimeItems(plan, siteOf) : null, [plan]);
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 py-4">
      <div className="flex items-center gap-4">
        {art ? <img src={art} alt="" className="h-12 w-14 shrink-0 rounded-xl sm:h-20 sm:w-28 sm:rounded-2xl object-cover" />
          : <Ori flavor={flavorOf(title)} mood="folding" className="h-20 w-28 shrink-0 p-3" />}
        <div className="min-w-0">
          <h2 className="line-clamp-2 wrap-anywhere text-lg sm:text-2xl tracking-tight">{title}</h2>
        </div>
      </div>
      <BuildActivity stage={stage} preview={preview} study={study} sources={sources} lines={lines} onStop={onStop} />
      {study && preview && items && <>
        <EvidenceDialog evidence={evidence} close={() => setEvidence(undefined)} open={openWebSource} />
        <StudyView {...study} disabled={frozen} items={items} idea={preview.idea}
          open={source => setEvidence(resolveEvidence(preview, source))} />
      </>}
      {sources.length > 0 && (
        <details key={preview ? "complete" : "reading"} open={!preview} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{sources.filter(s => s.state === "done").length} of {sources.length} sources used
            {sources[0]?.discovery && " · Found with " + sources[0].discovery.provider}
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
                {s.discovery && <p className="truncate text-xs text-muted-foreground">
                  {[s.discovery.site !== s.label && s.discovery.site, s.discovery.why].filter(Boolean).join(" · ")}
                </p>}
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
    </div>
  );
}

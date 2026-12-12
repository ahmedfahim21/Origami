"use client";

import type { AppData } from "@origami/core";
import { flavorOf, Ori } from "@origami/core/kit";
import { Check, Square, X } from "lucide-react";

import { Button } from "@/components/ui/button";

export interface BuildingSource {
  id: string;
  label: string;
  state: "reading" | "done" | "failed";
  note?: string;
  names?: string[];
}

/**
 * While an app is being made: Ori folds it in the app's flavour, each source ticks off as it's
 * read, and the writing shows real progress (lines written), never a fake bar.
 */
export function Building({
  title,
  stage,
  sources,
  preview,
  lines,
  onStop,
}: {
  title: string;
  stage: string;
  sources: BuildingSource[];
  preview?: AppData;
  lines?: number;
  onStop?: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-10 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-200">
      <div className="flex items-center gap-4" role="status">
        <Ori flavor={flavorOf(title)} mood="folding" className="size-14" />
        <div className="min-w-0">
          <h2 className="line-clamp-2 text-2xl tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">
            {stage}
          </p>
        </div>
      </div>
      <ol aria-label="Build progress" className="grid grid-cols-3 gap-2 text-xs">
        {["Read sources", "Build controls", "Save"].map((label, index) => {
          const step = stage === "Saving" ? 2 : preview ? 1 : 0;
          return <li key={label} aria-current={step === index ? "step" : undefined}
            className={index > step ? "text-muted-foreground" : ""}>
            <div className={"mb-2 h-1 rounded-full transition-colors " + (index < step ? "bg-good" : index === step ? "bg-primary motion-safe:animate-pulse" : "bg-muted")} />
            {label}
          </li>;
        })}
      </ol>
      {sources.length > 0 && (
        <ul className="space-y-2 text-sm">
          {sources.map((s) => (
            <li key={s.id} className="flex items-center gap-2.5">
              <span className="flex size-4 items-center justify-center">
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
      )}
      {preview && preview.items.length > 0 && (
        <section className="min-w-0 overflow-hidden rounded-2xl border bg-card motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2">
          <h3 className="px-4 py-3 text-sm">From your sources · {preview.items.length} items</h3>
          <div className="max-h-72 overflow-auto" tabIndex={0} role="region" aria-label="Extracted values">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-muted text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-normal capitalize">{preview.idea.item}</th>
                  {preview.idea.fields.map((f) => (
                    <th className="px-4 py-2 font-normal" key={f.key}>
                      {f.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.items.map((item) => (
                  <tr className="border-t" key={item.id}>
                    <td className="min-w-36 px-4 py-3">{item.name}</td>
                    {preview.idea.fields.map(({ key }) => (
                      <td className="min-w-28 px-4 py-3 tabular-nums" key={key}>
                        <span className="line-clamp-3" title={item.facts[key]?.quote ?? undefined}>
                          {item.facts[key]?.confirmed ? item.facts[key].text : "—"}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {preview && !!lines && stage !== "Saving" && <p className="text-xs text-muted-foreground tabular-nums">{preview.idea.kind === "plan" ? "Laying out your plan" : preview.idea.kind === "learn" ? "Putting your study tools together" : "Building your comparison"} <span className="sr-only">{lines} lines written</span></p>}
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

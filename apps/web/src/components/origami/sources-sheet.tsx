"use client";

import { sourceIssues, type AppData, siteOf, tabOfFact, windowOf } from "@origami/core";
import { SiteIcon } from "@origami/core/kit";
import { ArrowUpRight, Library } from "lucide-react";

import { toast } from "sonner";
import { workspace } from "@/lib/client/workspace";
import { sourceLink } from "@/lib/sourceLink";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

import type { SourceClick } from "./sandbox-app";

export function openWebSource(source: SourceClick) {
  const win = windowOf(source.url);
  if (win) {
    const host = workspace();
    if (host && win.app !== "Imported file") {
      host.postMessage({ type: "focus", app: win.app, title: win.title, quote: source.quote, value: source.value })
        .catch(error => toast.error(error instanceof Error ? error.message : String(error)));
      return;
    }
    toast(win.app + " · " + win.title, {
      description: source.quote || source.value || "Open the original window on your Mac.",
      duration: 10000,
      closeButton: true,
    });
  } else if (/^https?:\/\//i.test(source.url)) {
    window.open(sourceLink(source), "_blank", "noopener");
  }
}

/** How many values in the app came from each source, and how many of those were found word for word. */
export function sourceCounts(data: AppData) {
  return data.tabs.map((tab) => {
    const facts = data.items.flatMap((i) => Object.values(i.facts).filter((f) => (tabOfFact(f) ?? i.tabId) === tab.id));
    return { tab, values: facts.length, confirmed: facts.filter((f) => f.confirmed).length };
  });
}

/** Every page and window the app was made from, with what came from each. */
export function SourcesSheet({ data, openSource, readAt }: { data: AppData; readAt?: string | null; openSource: (s: SourceClick) => void }) {
  const rows = sourceCounts(data);
  const issues = sourceIssues(data, readAt);
  const conflicts = data.items.flatMap(item => Object.values(item.facts).flatMap(f =>
    (f.alternatives ?? []).flatMap(a => {
      const tab = data.tabs.find(t => t.id === a.tabId);
      return tab ? [{ url: tab.url, quote: a.quote, value: a.text, title: tab.title }] : [];
    })));
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" aria-label="Sources" data-workspace-action="sources">
          <Library /> <span className="hidden sm:inline">Sources</span>
          {!!issues.length && <span title="Checks to review" className="rounded-md bg-amber-500/15 px-1.5 text-xs tabular-nums">{issues.length}</span>}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Sources</SheetTitle>
          <SheetDescription>Open a value to check its evidence. Proposed steps and estimates can differ from source facts.</SheetDescription>
        </SheetHeader>
        <ul className="divide-y overflow-y-auto px-4 pb-4">
          {!!issues.length && <li className="space-y-2 pb-4 text-sm">
            <h3>Check before deciding</h3>
            {issues.map((issue, i) => <p className="wrap-anywhere text-muted-foreground" key={i}>{issue}</p>)}
            {conflicts.map((reading, index) => <button type="button" key={index} className="block max-w-full truncate text-left underline underline-offset-4"
              onClick={() => openSource(reading)}>{reading.title} · {reading.value}</button>)}
          </li>}
          {rows.map(({ tab, values, confirmed }) => {
            const win = windowOf(tab.url);
            return (
              <li key={tab.id} className="flex items-center gap-3 py-3">
                <SiteIcon url={tab.url} className="size-5" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{tab.title || siteOf(tab.url)}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {win ? `${win.app} window` : siteOf(tab.url)} · {values} value{values === 1 ? "" : "s"}
                    {values > confirmed ? `, ${values - confirmed} not confirmed` : ""}
                  </p>
                </div>
                {(!win || (workspace() && win.app !== "Imported file")) && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Open ${win ? win.app + " · " + win.title : siteOf(tab.url)}`}
                    onClick={() => openSource({ url: tab.url, quote: null, value: null })}
                  >
                    <ArrowUpRight />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

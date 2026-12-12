"use client";

import { type AppData, siteOf, tabOfFact, windowOf } from "@origami/core";
import { SiteIcon } from "@origami/core/kit";
import { ArrowUpRight, Library } from "lucide-react";

import { toast } from "sonner";
import { sourceLink } from "@/lib/sourceLink";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

import type { SourceClick } from "./sandbox-app";

export function openWebSource(source: SourceClick) {
  const win = windowOf(source.url);
  if (win) {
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
export function SourcesSheet({ data, openSource }: { data: AppData; openSource: (s: SourceClick) => void }) {
  const rows = sourceCounts(data);
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" aria-label="Sources">
          <Library /> <span className="hidden sm:inline">Sources</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Sources</SheetTitle>
          <SheetDescription>Every value in this app was read from one of these. Click a value in the app to see the exact line.</SheetDescription>
        </SheetHeader>
        <ul className="divide-y overflow-y-auto px-4 pb-4">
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
                {!win && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Open ${siteOf(tab.url)}`}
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

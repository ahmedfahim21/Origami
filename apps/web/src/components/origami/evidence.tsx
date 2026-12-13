"use client";

import { siteOf, tabOfFact, windowOf, type AppData, type Item } from "@origami/core";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { workspace } from "@/lib/client/workspace";
import type { SourceClick } from "./sandbox-app";

export function evidenceFor(data: AppData, row: Item, key: string) {
  const fact = row.facts[key];
  if (!fact) return;
  const tab = data.tabs.find(t => t.id === (tabOfFact(fact) ?? row.tabId));
  if (!tab) return;
  return { url: tab.url, title: tab.title, quote: fact.confirmed ? fact.quote : null, value: fact.text, confirmed: fact.confirmed };
}

export type Evidence = NonNullable<ReturnType<typeof evidenceFor>>;

// The iframe can request a citation but cannot supply its own excerpt or destination.
export function resolveEvidence(data: AppData, source: SourceClick) {
  for (const row of data.items) {
    for (const [key, fact] of Object.entries(row.facts)) {
      if (fact.text !== source.value) continue;
      const match = evidenceFor(data, row, key);
      if (match && match.url === source.url && match.quote === source.quote) return match;
    }
  }
}

export function EvidenceDialog({ evidence, close, open }: {
  evidence?: Evidence; close: () => void; open: (source: SourceClick) => void;
}) {
  if (!evidence) return null;
  const win = windowOf(evidence.url);
  const canOpen = win ? workspace() && win.app !== "Imported file" : /^https?:\/\//i.test(evidence.url);
  return <Dialog open onOpenChange={visible => { if (!visible) close(); }}>
    <DialogContent className="max-h-[80dvh] overflow-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-6 text-xl font-normal wrap-anywhere">{evidence.value}</DialogTitle>
        <DialogDescription className="wrap-anywhere">{win?.app ?? siteOf(evidence.url)} · {evidence.title}</DialogDescription>
      </DialogHeader>
      {evidence.quote
        ? <blockquote className="border-l-2 border-chart-1 pl-4 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{evidence.quote}</blockquote>
        : <p className="text-sm text-muted-foreground">{evidence.confirmed ? "No excerpt was saved for this value." : "This value could not be verified in the source."}</p>}
      {canOpen && <Button className="justify-self-end" variant="outline" onClick={() => { close(); open(evidence); }}>
        {win ? "Show in " + win.app : "Open original"} <ArrowUpRight />
      </Button>}
    </DialogContent>
  </Dialog>;
}

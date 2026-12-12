"use client";

import { Gauge } from "lucide-react";
import { useCallback } from "react";

import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi, useOnChange } from "@/lib/client/useApi";

export interface Usage {
  kind: string;
  limit: number;
  used: number;
}

const NAMES: Record<string, string> = { search: "Searches", ideas: "Idea lists", read: "Page reads", build: "App builds", change: "Changes", ask: "Questions" };
const ORDER = ["build", "search", "read", "change", "ideas", "ask"];

/** Today's allowance: app builds up front, every kind on hover. Refreshes whenever something is spent. */
export function UsageMeter() {
  const { data, error, reload } = useApi<{ usage: Usage[] }>("usage");
  useOnChange(useCallback(reload, [reload]));
  if (error) return <p className="px-2 text-xs text-destructive">Couldn't load your allowance: {error.message}</p>;
  if (!data) return <Skeleton className="h-10 w-full" />;
  const usage = [...data.usage].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const builds = usage.find((u) => u.kind === "build");
  return (
    <HoverCard openDelay={150}>
      <HoverCardTrigger asChild>
        <button type="button" className="w-full space-y-1.5 rounded-md px-2 py-1.5 text-left hover:bg-sidebar-accent">
          <span className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Gauge className="size-3.5" /> Today
            </span>
            {builds && (
              <span className="tabular-nums">
                {builds.limit - builds.used} of {builds.limit} builds left
              </span>
            )}
          </span>
          {builds && <Progress value={(builds.used / builds.limit) * 100} className="h-1" aria-label="App builds used today" />}
        </button>
      </HoverCardTrigger>
      <HoverCardContent side="right" align="end" className="w-72 space-y-3">
        <p className="text-sm">Your allowance for the last 24 hours</p>
        {usage.map((u) => (
          <div key={u.kind} className="space-y-1" data-kind={u.kind}>
            <div className="flex justify-between text-xs">
              <span>{NAMES[u.kind] ?? u.kind}</span>
              <span className="tabular-nums text-muted-foreground">
                {u.used} / {u.limit}
              </span>
            </div>
            <Progress value={(u.used / u.limit) * 100} className="h-1" />
          </div>
        ))}
        <p className="text-xs text-muted-foreground">Each allowance frees up 24 hours after you use it.</p>
      </HoverCardContent>
    </HoverCard>
  );
}

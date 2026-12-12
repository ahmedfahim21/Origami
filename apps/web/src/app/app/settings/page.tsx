"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Usage } from "@/components/origami/usage-meter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { json } from "@/lib/client/api";
import { useApi } from "@/lib/client/useApi";

const MAX = 500;
const NAMES: Record<string, [string, string]> = {
  build: ["App builds", "Each new app"],
  search: ["Searches", "Each question Origami searches the web for"],
  read: ["Page reads", "Each page read for an app or a refresh"],
  change: ["Changes", "Each change you ask of an app"],
  ideas: ["Idea lists", "Each set of suggested apps"],
  ask: ["Questions", "Each question about a page, from the extension"],
};

export default function Settings() {
  const me = useApi<{ email: string | null; plan: string; about: string }>("me");
  const usage = useApi<{ usage: Usage[] }>("usage");
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (me.data && draft === null) setDraft(me.data.about);
  }, [me.data, draft]);

  async function save() {
    setSaving(true);
    try {
      const next = await json<{ about: string }>("me", { method: "PATCH", body: { about: (draft ?? "").trim() } });
      me.setData({ ...me.data!, about: next.about });
      toast.success("Saved");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-12 items-center gap-2 border-b px-3">
        <SidebarTrigger />
        <h1 className="text-sm">Settings</h1>
      </header>
      <main className="mx-auto w-full max-w-2xl space-y-6 px-6 py-8">
        <Card>
          <CardHeader>
            <CardTitle>About you</CardTitle>
            <CardDescription>Anything Origami should keep in mind when it suggests and builds apps. It shapes layouts and what's ranked first; it's never shown as a fact.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {draft === null ? (
              <Skeleton className="h-24" />
            ) : (
              <Textarea rows={4} maxLength={MAX} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Vegetarian. Based in Bengaluru, no car. I care more about battery life than price." aria-label="About you" />
            )}
            <div className="flex items-center justify-between">
              <span className="text-xs tabular-nums text-muted-foreground">
                {(draft ?? "").length} / {MAX}
              </span>
              <Button onClick={save} disabled={saving || draft === null || draft.trim() === me.data?.about}>
                Save
              </Button>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Allowance {me.data && <Badge variant="secondary" className="capitalize">{me.data.plan} plan</Badge>}
            </CardTitle>
            <CardDescription>What you can do in any 24 hours. Each use frees up a day after you make it.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {usage.error && <p className="text-sm text-destructive">{usage.error.message}</p>}
            {!usage.data && !usage.error && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-9" />)}
            {usage.data?.usage.map((u) => (
              <div key={u.kind} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <span>
                    {NAMES[u.kind]?.[0] ?? u.kind} <span className="text-xs text-muted-foreground">{NAMES[u.kind]?.[1]}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {u.used} of {u.limit}
                  </span>
                </div>
                <Progress value={(u.used / u.limit) * 100} className="h-1.5" />
              </div>
            ))}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

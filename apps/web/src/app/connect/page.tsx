"use client";

import { EXTENSION_ID } from "@origami/core";
import { OrigamiMark } from "@origami/core/kit";
import { Check, CircleAlert, LoaderCircle, MousePointerClick, PanelRight, Puzzle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { browserClient } from "@/lib/supabase/browser";

type State = { kind: "idle" } | { kind: "busy" } | { kind: "done" } | { kind: "failed"; why: string };

interface ChromeRuntime {
  sendMessage: (id: string, message: unknown, reply: (answer: unknown) => void) => void;
  lastError?: { message?: string };
}

/** Sends this browser's Origami session to the extension, which only Origami's own pages are allowed to do (externally_connectable). */
async function connect(): Promise<void> {
  const runtime = (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;
  if (!runtime?.sendMessage) throw new Error("The Origami extension isn't installed in this browser (or this isn't Chrome).");
  const { data, error } = await browserClient().auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("You're signed out. Sign in again, then connect.");
  const answer = await new Promise<unknown>((resolve, reject) =>
    runtime.sendMessage(EXTENSION_ID, { type: "origami:session", accessToken: data.session!.access_token, refreshToken: data.session!.refresh_token }, (reply) => {
      if (runtime.lastError) reject(new Error(runtime.lastError.message?.includes("Could not establish") ? "The Origami extension isn't installed in this browser." : (runtime.lastError.message ?? "The extension didn't answer.")));
      else resolve(reply);
    }),
  );
  if (!(answer as { ok?: boolean } | null)?.ok) throw new Error((answer as { error?: string } | null)?.error ?? "The extension couldn't use that session.");
}

const STEPS = [
  { icon: PanelRight, title: "Build from tabs you already have open", text: "Tick tabs in the side panel; Origami reads them where they are, logged-in pages included." },
  { icon: MousePointerClick, title: "Ask about any page", text: "Select text on a page and ask; the answer cites the passage it came from." },
  { icon: Puzzle, title: "Apps open beside their sources", text: "Click a value and its page opens next to the app, highlighted." },
];

export default function Connect() {
  const [state, setState] = useState<State>({ kind: "idle" });
  async function run() {
    setState({ kind: "busy" });
    try {
      await connect();
      setState({ kind: "done" });
    } catch (err) {
      setState({ kind: "failed", why: (err as Error).message });
    }
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-6 py-12">
      <Link href="/app" className="flex items-center gap-2 text-sm">
        <OrigamiMark className="size-6" /> Origami
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl tracking-tight">Connect the Chrome extension</CardTitle>
          <CardDescription>The extension uses your Origami account and its allowance, and saves nothing to it you don't build.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <ul className="space-y-4">
            {STEPS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <Icon className="mt-0.5 size-4 shrink-0 text-brand" />
                <span className="space-y-0.5">
                  <span className="block text-sm">{title}</span>
                  <span className="block text-sm text-muted-foreground">{text}</span>
                </span>
              </li>
            ))}
          </ul>
          {state.kind === "done" ? (
            <p className="flex items-center gap-2 text-sm text-good">
              <Check className="size-4" /> Connected. Open the extension's side panel to start.
            </p>
          ) : (
            <Button onClick={run} disabled={state.kind === "busy"} className="w-full">
              {state.kind === "busy" ? <LoaderCircle className="animate-spin" /> : <Puzzle />} Connect this browser's extension
            </Button>
          )}
          {state.kind === "failed" && (
            <p className="flex items-start gap-2 text-sm text-destructive">
              <CircleAlert className="mt-0.5 size-4 shrink-0" /> {state.why}
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

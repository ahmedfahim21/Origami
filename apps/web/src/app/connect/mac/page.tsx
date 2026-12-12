"use client";

import { OrigamiMark } from "@origami/core/kit";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { browserClient } from "@/lib/supabase/browser";
import { macCallback } from "@/lib/macConnect";

/**
 * The end of the Mac app's sign-in. The app opens this page in a browser sign-in sheet
 * (ASWebAuthenticationSession) with a one-time `state`; once signed in, the session goes back
 * to the app on its origami:// address, which only that sheet catches.
 */
export default function ConnectMac() {
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      const state = new URLSearchParams(location.search).get("state");
      const { data, error } = await browserClient().auth.getSession();
      if (error) throw error;
      if (!data.session) throw new Error("You're signed out. Close this and sign in again from the Mac app.");
      location.replace(macCallback(state, data.session));
    })().catch((err: unknown) => {
      console.error("Connecting the Mac app failed:", err);
      setProblem(err instanceof Error ? err.message : String(err));
    });
  }, []);
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        <OrigamiMark className="size-8" />
        {problem ? (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" /> {problem}
          </p>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> Returning to the Origami Mac app…
          </p>
        )}
      </div>
    </main>
  );
}

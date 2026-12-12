"use client";

import { SiGoogle } from "@icons-pack/react-simple-icons";
import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { browserClient } from "@/lib/supabase/browser";

/** The only way in: a Google account. The first sign-in makes the Origami account. */
export function AuthForm({ next, initialError }: { next: string; initialError: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  async function google() {
    setBusy(true);
    setError(null);
    const { error } = await browserClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    // On success the browser is already leaving for Google; only a failure comes back here.
    if (error) {
      console.error("Google sign-in didn't start:", error);
      setError(error.message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl tracking-tight">Sign in to Origami</h1>
        <p className="text-sm text-muted-foreground">Use your Google account. The first time makes your Origami account, where your apps and preferences are saved.</p>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={() => void google()}>
        {busy ? <Spinner /> : <SiGoogle />}
        Continue with Google
      </Button>
    </div>
  );
}

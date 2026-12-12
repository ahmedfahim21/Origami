"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { browserClient } from "@/lib/supabase/browser";

type Mode = "signin" | "signup";

/** Sign in, or make an account. Everything past the landing page needs one. */
export function AuthForm({ next, initialError, initialMode }: { next: string; initialError: string | null; initialMode: Mode }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const db = browserClient();
    const result =
      mode === "signin"
        ? await db.auth.signInWithPassword({ email, password })
        : await db.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
    setBusy(false);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    // With email confirmation on, sign-up returns no session until the link is followed.
    if (!result.data.session) {
      setSent(email);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  if (sent) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl tracking-tight">Check your email</h1>
        <p className="text-sm text-muted-foreground">
          We sent a link to {sent}. Open it on this device to finish making your account.
        </p>
        <Button variant="ghost" className="-ml-3" onClick={() => setSent(null)}>
          Use another email
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl tracking-tight">{mode === "signin" ? "Welcome back" : "Make your account"}</h1>
        <p className="text-sm text-muted-foreground">{mode === "signin" ? "Sign in to your tasks and apps." : "It takes an email and a password. Your apps are saved to it."}</p>
      </div>
      <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
        <TabsList className="w-full">
          <TabsTrigger value="signin">Sign in</TabsTrigger>
          <TabsTrigger value="signup">Create account</TabsTrigger>
        </TabsList>
      </Tabs>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input
            id="password"
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {mode === "signup" && <FieldDescription>At least 8 characters.</FieldDescription>}
        </Field>
      </FieldGroup>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy && <Spinner />}
        {mode === "signin" ? "Sign in" : "Create account"}
      </Button>
    </form>
  );
}

import { Button } from "@origami/core/ui";
import { CircleUserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";

import { CONNECT_URL, currentSession, SESSION_KEY } from "./session";

/** Whether the extension is signed in to Origami: null while checking. Follows sign-in from any extension page. */
export function useSignedIn(): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () =>
      void currentSession().then(
        (s) => setSignedIn(s !== null),
        (err: unknown) => {
          console.error("Couldn't read the Origami session:", err);
          setSignedIn(false);
        },
      );
    check();
    const changed = (changes: Record<string, unknown>) => {
      if (SESSION_KEY in changes) check();
    };
    browser.storage.local.onChanged.addListener(changed);
    return () => browser.storage.local.onChanged.removeListener(changed);
  }, []);
  return signedIn;
}

/** Shown while the extension isn't connected to an Origami account: every model request needs one. */
export function ConnectBanner({ className }: { className?: string }) {
  const signedIn = useSignedIn();
  if (signedIn !== false) return null;
  return (
    <div role="status" className={`flex items-center gap-3 rounded-xl border border-brand/30 bg-brand/5 p-3 text-sm ${className ?? ""}`}>
      <CircleUserRound className="size-4 shrink-0 text-brand" />
      <span className="min-w-0 flex-1">Connect your Origami account to search, build and ask. It uses your account&apos;s daily allowance.</span>
      <Button size="sm" onClick={() => void browser.tabs.create({ url: CONNECT_URL })}>
        Connect
      </Button>
    </div>
  );
}

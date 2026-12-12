"use client";

import { Ori } from "@origami/core/kit";
import { ArrowUp, Globe2, Link2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { inputProblem, linksIn } from "@/lib/client/start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const draftKey = "origami:pending";
export function Maker({
  onBuild,
  signedIn,
  initial = "",
  onEdit,
}: {
  onBuild?: (text: string) => void;
  signedIn?: boolean;
  initial?: string;
  onEdit?: () => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const { urls, goal } = linksIn(draft);
  const issue = inputProblem(draft);

  useEffect(() => {
    if (!onBuild) return;
    try {
      const stored = sessionStorage.getItem(draftKey);
      if (stored) {
        sessionStorage.removeItem(draftKey);
        if (!initial) setDraft(stored);
      }
    } catch (error) {
      console.error("Reading the draft failed", error);
      toast.error("Your browser blocked the saved draft.");
    }
  }, []);
  useEffect(() => {
    if (initial) box.current?.focus({ preventScroll: true });
  }, [initial]);

  function update(value: string) {
    onEdit?.();
    setDraft(value);
  }
  function submit() {
    if (issue || adding) return;
    if (onBuild) return onBuild(draft.trim());
    try {
      sessionStorage.setItem(draftKey, draft.trim());
    } catch (error) {
      console.error("Saving the draft failed", error);
      toast.error("Your browser blocked draft storage. Sign in first.");
      return;
    }
    router.push(signedIn ? "/app" : "/login");
  }
  function attach() {
    const parsed = linksIn(link);
    if (!parsed.urls.length || parsed.goal) return;
    update([draft.trim(), ...parsed.urls].join("\n"));
    setAdding(false);
    setLink("");
    box.current?.focus();
  }

  return (
    <div id="maker" className="mx-auto w-full max-w-[720px] scroll-mt-24">
      <div className="rounded-[24px] border bg-card p-3 shadow-[0_3px_4px_#00000004,0_9px_28px_#00000009] transition-shadow focus-within:ring-2 focus-within:ring-foreground/15 sm:p-4">
        <textarea
          ref={box}
          rows={2}
          aria-label="Describe your app or paste links"
          placeholder="What do you want to do? Describe it or paste links…"
          className="block field-sizing-content max-h-40 min-h-16 w-full resize-none px-2 pt-1 text-[16px] leading-relaxed outline-none placeholder:text-muted-foreground sm:text-lg"
          value={draft}
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        {urls.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1 pb-3">
            {urls.map((url, i) => (
              <button
                type="button"
                key={url}
                title={url}
                aria-label={"Remove " + url}
                onClick={() => update([goal, ...urls.filter((u) => u !== url)].join("\n").trim())}
                className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1.5 text-xs hover:bg-secondary"
              >
                <span className="truncate">
                  {i + 1} · {new URL(url).hostname}
                </span>
                <X className="size-3 shrink-0" />
              </button>
            ))}
          </div>
        )}
        {adding && (
          <form
            className="mb-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              attach();
            }}
          >
            <Input
              autoFocus
              placeholder="Paste one or more public links"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              aria-label="Public links"
              onKeyDown={(e) => {
                if (e.key === "Escape") setAdding(false);
              }}
            />
            <Button type="submit" disabled={!linksIn(link).urls.length || !!linksIn(link).goal}>
              <Plus />
              Add
            </Button>
          </form>
        )}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={adding}
            onClick={() => setAdding(!adding)}
            className="flex items-center gap-2 rounded-full px-2.5 py-2 text-sm hover:bg-muted"
          >
            {adding ? <X className="size-4" /> : <Link2 className="size-4" />}
            {adding ? "Cancel" : "Add links"}
          </button>
          <span className="mr-auto hidden items-center gap-1.5 border-l pl-4 text-xs text-muted-foreground sm:flex">
            <Globe2 className="size-3.5" />
            {urls.length ? "Using your links only" : "Search the web"}
          </span>
          <button
            type="button"
            onClick={submit}
            disabled={!!issue || adding}
            data-press
            className="flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm text-primary-foreground disabled:opacity-50"
          >
            {onBuild ? "Make app" : "Get started"}
            <ArrowUp className="size-4" />
          </button>
        </div>
      </div>
      {issue && draft.trim().length >= 3 && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {issue}
        </p>
      )}
    </div>
  );
}

export function PaperStack() {
  return (
    <span aria-hidden className="group relative inline-flex h-14 w-[110px] items-end justify-center">
      <Ori flavor="blueberry" mood="still" className="absolute left-0 size-12 -rotate-[19deg] motion-safe:transition-transform group-hover:-translate-x-1" />
      <Ori flavor="strawberry" mood="still" className="absolute right-0 size-12 rotate-[19deg] motion-safe:transition-transform group-hover:translate-x-1" />
      <Ori flavor="lemon" mood="idle" className="relative mb-1 size-14 motion-safe:transition-transform group-hover:-translate-y-1" />
    </span>
  );
}

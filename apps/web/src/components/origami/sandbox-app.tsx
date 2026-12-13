"use client";

import type { AppData } from "@origami/core";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";

import { EvidenceDialog, resolveEvidence, type Evidence } from "./evidence";
import { decisionKey } from "@/lib/client/decision";
import { json } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import type { FromSandbox, ToSandbox } from "@/sandbox/runner";

export interface SourceClick {
  url: string;
  quote: string | null;
  value: string | null;
}

interface Props {
  /** The app's code: a React file written by the model. */
  code: string;
  data: AppData;
  example?: "colleges";
  /** External saves only. A local slider change already lives inside the frame. */
  controlRevision?: number;
  saved: Record<string, unknown>;
  save: (key: string, value: unknown) => void;
  openSource: (source: SourceClick) => void;
  /** A problem while preparing or running the app, for the page to repair or report. */
  onError?: (message: string) => void;
  /** Force a theme (the notch is always dark). */
  theme?: "light" | "dark";
  className?: string;
}

type Prepared = { js: string; css: string };
type Render = Prepared & { code: string; data: AppData };

/**
 * Shows one generated app. The code is checked and compiled on the server, then run in a
 * sandboxed frame at an opaque origin: it can't read cookies, storage or this page, and its
 * policy blocks the network. Everything it does comes back here as a message.
 */
export function SandboxApp({ code, data, example, controlRevision, saved, save, openSource, onError, theme, className }: Props) {
  const { resolvedTheme } = useTheme();
  const shownTheme = theme ?? (resolvedTheme === "dark" ? "dark" : "light");
  const frame = useRef<HTMLIFrameElement>(null);
  const [prepared, setPrepared] = useState<Render | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [height, setHeight] = useState(480);

  // Keep the latest callbacks without re-running effects when the page re-renders.
  const [evidence, setEvidence] = useState<Evidence>();
  const handlers = useRef({ save, openSource, onError });
  handlers.current = { save, openSource, onError };
  // Saved state is sent once per render of the app; later saves come from the app itself.
  const latestSaved = useRef(saved);
  latestSaved.current = saved;

  useEffect(() => {
    const controller = new AbortController();
    setProblem(null);
    const request = example
      ? json<Prepared>("sandbox/" + example, { signal: controller.signal })
      : json<Prepared>("sandbox", { body: { code, data }, signal: controller.signal });
    request
      .then(result => {
        if (!controller.signal.aborted) setPrepared({ ...result, code, data });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        console.error("sandbox: couldn't prepare the app", err);
        setReady(false);
        setRendered(false);
        setPrepared(null);
        setProblem(message);
        handlers.current.onError?.(message);
      });
    return () => controller.abort();
  }, [code, data, example]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = e.data as FromSandbox;
      switch (m?.type) {
        case "ready":
          setReady(true);
          break;
        case "rendered":
          setRendered(true);
          break;
        case "height":
          if (m.px > 0) setHeight(Math.max(120, m.px));
          break;
        case "save":
          if (typeof m.key === "string" && m.key !== decisionKey) handlers.current.save(m.key, m.value);
          break;
        case "source":
          if (m.value != null || m.quote != null) {
            setEvidence(resolveEvidence(data, m));
          } else if (data.tabs.some(tab => tab.url === m.url)) {
            handlers.current.openSource({ url: m.url, quote: null, value: null });
          }
          break;
        case "error":
          console.error("sandbox: the app reported a problem:", m.message);
          handlers.current.onError?.(m.message);
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [data]);

  useEffect(() => {
    if (!ready || !prepared || prepared.data !== data || prepared.code !== code || !frame.current?.contentWindow) return;
    const saved = { ...latestSaved.current };
    delete saved[decisionKey];
    const message: ToSandbox = { type: "render", js: prepared.js, css: prepared.css, data, saved, theme: shownTheme };
    // The frame's origin is opaque, so there is no origin to name; the frame is ours and holds nothing.
    frame.current.contentWindow.postMessage(message, "*");
  }, [ready, prepared, data, code, shownTheme, controlRevision]);

  if (problem) {
    return (
      <div className={cn("rounded-lg border border-border p-6 text-sm text-muted-foreground", className)}>
        <p className="text-foreground">This app couldn't be shown.</p>
        <p className="mt-1">{problem}</p>
      </div>
    );
  }

  return (
    <div className={cn("relative", className)}>
      {!rendered && <div role="status" className="absolute inset-0 overflow-hidden">
        <span className="sr-only">Loading app</span><AppSkeleton />
      </div>}
      {rendered && (prepared?.code !== code || prepared.data !== data) &&
        <div role="status" className="absolute right-3 top-2 z-10 rounded-full border bg-background px-3 py-1 text-xs shadow-sm">Updating…</div>}
      <EvidenceDialog evidence={evidence} close={() => setEvidence(undefined)} open={openSource} />
      <iframe
        ref={frame}
        inert={!rendered}
        title={data.idea.title}
        src="/sandbox/index.html"
        sandbox="allow-scripts"
        className={cn("block w-full border-0 bg-transparent transition-opacity duration-200", rendered ? "opacity-100" : "pointer-events-none opacity-0")}
        style={{ height }}
      />
    </div>
  );
}

/** Shaped like an app: a verdict line, controls, then rows. */
export function AppSkeleton() {
  return (
    <div aria-hidden className="space-y-6 py-2">
      <div className="space-y-3">
        <div className="h-3 w-24 motion-safe:animate-pulse rounded bg-muted" />
        <div className="h-8 w-2/3 motion-safe:animate-pulse rounded bg-muted" />
      </div>
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-8 w-28 motion-safe:animate-pulse rounded-md bg-muted" />
        ))}
      </div>
      <div className="space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-14 motion-safe:animate-pulse rounded-lg bg-muted/70" />
        ))}
      </div>
    </div>
  );
}

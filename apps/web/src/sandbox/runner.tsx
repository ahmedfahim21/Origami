"use client";

import type { AppData } from "@origami/core";
import { siteOf } from "@origami/core";
import { MotionConfig } from "motion/react";
import * as React from "react";
import { Component, type ErrorInfo, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { TooltipProvider } from "@/components/ui/tooltip";

import { AppVisual, type Runtime, RuntimeContext, setRuntime, toRuntimeItems } from "./origami";
import { displayedProgress, planProgress, planProgressKey } from "../lib/planProgress";
import { REGISTRY } from "./registry";

/**
 * Runs one generated app inside the sandboxed frame. Talks to the page around it only by
 * messages, and only with that page: it renders what it's sent and reports sizes, saves,
 * sources clicked and errors.
 */

export type ToSandbox = {
  type: "render";
  js: string;
  css: string;
  data: AppData;
  saved: Record<string, unknown>;
  theme: "light" | "dark";
};

export type FromSandbox =
  | { type: "ready" }
  | { type: "rendered" }
  | { type: "height"; px: number }
  | { type: "save"; key: string; value: unknown }
  | { type: "source"; url: string; quote: string | null; value: string | null }
  | { type: "error"; message: string };

const post = (message: FromSandbox) => window.parent.postMessage(message, "*");

/** Evaluates the app's module. Imports resolve only to the registry. */
function load(js: string): React.ComponentType {
  const module = { exports: {} as Record<string, unknown> };
  const require = (path: string) => {
    if (!(path in REGISTRY)) throw new Error(`The app imports "${path}", which isn't available.`);
    return REGISTRY[path];
  };
  new Function("React", "require", "module", "exports", js)(React, require, module, module.exports);
  const App = module.exports.default;
  if (typeof App !== "function" && typeof App !== "object") throw new Error("The app doesn't export a component.");
  return App as React.ComponentType;
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    post({ type: "error", message: `${error.message}${info.componentStack ? `\n${info.componentStack.split("\n").slice(0, 4).join("\n")}` : ""}` });
  }
  render() {
    if (this.state.error) {
      return (
        <div className="p-8 text-sm text-muted-foreground">
          <p className="text-base text-foreground">This app hit a problem while running.</p>
          <p className="mt-2 font-mono text-xs">{this.state.error.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

export function Runner() {
  const [job, setJob] = useState<ToSandbox | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent) return;
      const m = e.data as ToSandbox;
      if (m?.type === "render") setJob(m);
    };
    const onError = (e: ErrorEvent) => post({ type: "error", message: e.message });
    window.addEventListener("message", onMessage);
    window.addEventListener("error", onError);
    post({ type: "ready" });
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("error", onError);
    };
  }, []);

  // Theme: the page around decides; core's tokens follow the class on <html>.
  useEffect(() => {
    if (!job) return;
    const html = document.documentElement;
    html.classList.remove("light", "dark");
    html.classList.add(job.theme);
    html.style.colorScheme = job.theme;
  }, [job]);

  const loaded = useMemo((): { App: React.ComponentType } | { error: string } | null => {
    if (!job) return null;
    try {
      return { App: load(job.js) };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      post({ type: "error", message });
      return { error: message };
    }
  }, [job]);
  const App = loaded && "App" in loaded ? loaded.App : null;

  const runtime = useMemo<Runtime | null>(() => {
    if (!job) return null;
    const value: Runtime = {
      idea: job.data.idea,
      fields: job.data.idea.fields,
      items: toRuntimeItems(job.data, siteOf),
      saved: job.saved,
      save: (key, v) => post({ type: "save", key, value: v }),
      open: (source) => post({ type: "source", ...source }),
    };
    setRuntime(value);
    return value;
  }, [job]);

  // Use the same saved-state channel as the controls. A plan may create
  // many tasks per source, and only its rendered summary knows that total.
  useEffect(() => {
    const el = root.current;
    if (!el || !App || !job || job.data.idea.kind !== "plan") return;
    let last = planProgress(job.saved[planProgressKey]);
    function publish() {
      timer = undefined;
      const next = displayedProgress(el!);
      if (JSON.stringify(last) === JSON.stringify(next)) return;
      last = next;
      post({ type: "save", key: planProgressKey, value: next });
    }
    let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(publish, 0);
    const observer = new MutationObserver(() => {
      // Throttle instead of debouncing so frequently changing displays cannot starve updates.
      timer ??= setTimeout(publish, 32);
    });
    observer.observe(el, { childList: true, characterData: true, attributes: true, subtree: true,
      attributeFilter: ["data-plan-completed", "data-plan-total"] });
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [App, job]);

  // Chromium defers ResizeObserver in offscreen frames. Send the initial size
  // before revealing the app, then follow edits, loaded fonts and window resizes.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !job) return;
    let last = 0;
    const measure = () => {
      const px = Math.ceil(el.getBoundingClientRect().height);
      if (px > 0 && px !== last) post({ type: "height", px });
      last = px;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    document.fonts.addEventListener("loadingdone", measure);
    if (App) post({ type: "rendered" });
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [App, job]);

  return (
    <div ref={root} className="flow-root bg-background text-foreground">
      {job && <style>{job.css}</style>}
      {loaded && "error" in loaded && (
        <div className="p-8 text-sm text-muted-foreground">
          <p className="text-base text-foreground">This app couldn't start.</p>
          <p className="mt-2 font-mono text-xs">{loaded.error}</p>
        </div>
      )}
      {App && runtime && (
        <RuntimeContext.Provider value={runtime}>
          <TooltipProvider delayDuration={200}>
            <Boundary key={job?.js}>
              {/* Older programs can predate the visual component or already lay out their own images. */}
              {job && !/\bAppVisual\b|\.image\b|["']img["']/.test(job.js) && <AppVisual className="mx-3 mt-3 sm:mx-6" />}
              <MotionConfig reducedMotion="user"><App /></MotionConfig>
            </Boundary>
          </TooltipProvider>
        </RuntimeContext.Provider>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";

import { json } from "./api";

/** GET a path from this site's API, with loading and error state, and a way to fetch it again. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setError(null);
    json<T>(path).then(
      (d) => live && setData(d),
      (e: Error) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading: data === null && error === null, reload, setData };
}

/** Lets one part of the page tell others their data changed (a new app, a renamed task, usage spent). */
export const CHANGED = "origami:changed";
export const announce = () => window.dispatchEvent(new Event(CHANGED));
export function useOnChange(run: () => void) {
  useEffect(() => {
    window.addEventListener(CHANGED, run);
    return () => window.removeEventListener(CHANGED, run);
  }, [run]);
}

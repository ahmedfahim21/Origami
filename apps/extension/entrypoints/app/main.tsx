import "@burned/core/ui.css";
import "../../lib/shell.css";

import { siteOf } from "@burned/core";
import { AppView, type Source } from "@burned/core/ui";
import { Check, LoaderCircle, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { buildApp, type BuildProgress, refreshApp } from "../../lib/build";
import { getApp, saveApp, type SavedApp } from "../../lib/store";
import { showSource } from "../../lib/tabs";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Placeholder lines, shaped roughly like an app, until there's one to show. */
function Skeleton() {
  return (
    <div className="b-app s-skeleton" aria-hidden>
      <span style={{ width: "55%", height: 36 }} />
      <span style={{ width: "80%" }} />
      <span style={{ width: "100%", height: 180 }} />
    </div>
  );
}

function Building({ app, progress }: { app: SavedApp; progress: BuildProgress | null }) {
  return (
    <ul className="s-progress" aria-label="Pages being read">
      {app.docs.map((doc) => {
        const tab = progress?.tabs[doc.id];
        return (
          <li key={doc.id}>
            {tab?.status === "done" ? <Check size={16} className="s-good" /> : tab?.status === "failed" ? <X size={16} className="s-error" /> : <LoaderCircle size={16} className="s-spin" />}
            <span>{doc.title}</span>
            <span className={tab?.status === "failed" ? "s-error" : "b-muted"}>{tab?.note || siteOf(doc.url)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Page({ first }: { first: SavedApp }) {
  const [app, setApp] = useState(first);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const latest = useRef(first);

  const update = useCallback((patch: Partial<SavedApp>) => {
    latest.current = { ...latest.current, ...patch };
    setApp(latest.current);
    saveApp(latest.current).catch((err: unknown) => setNotice(`Couldn't save: ${message(err)}`));
  }, []);

  const build = useCallback(async () => {
    setError(null);
    let last: BuildProgress | null = null;
    try {
      const { idea, docs } = latest.current;
      const built = await buildApp(idea, docs, (p) => {
        last = p;
        setProgress(p);
      });
      const failed = Object.entries(last!.tabs).filter(([, t]) => t.status === "failed");
      if (failed.length) setNotice(`Left out: ${failed.map(([id, t]) => `${siteOf(docs.find((d) => d.id === id)!.url)} (${t.note})`).join(", ")}`);
      update({ built: { ...built, readAt: Date.now() }, docs: [] });
    } catch (err) {
      console.error("Couldn't build the app:", err);
      setError(message(err));
    }
  }, [update]);

  const started = useRef(false);
  useEffect(() => {
    document.title = first.idea.title;
    if (started.current || first.built) return;
    started.current = true;
    void build();
  }, [first, build]);

  async function refresh() {
    const { built } = latest.current;
    if (!built) return;
    setNotice(null);
    setRefreshing(0);
    try {
      const { data, changed, problems } = await refreshApp(built.data, setRefreshing);
      update({ built: { ...built, data, readAt: Date.now() } });
      setNotice([changed === 0 ? "Nothing changed" : `${changed} value${changed === 1 ? "" : "s"} changed`, ...problems].join(". "));
    } catch (err) {
      setNotice(message(err));
    } finally {
      setRefreshing(null);
    }
  }

  async function openSource(source: Source) {
    setNotice(null);
    try {
      if (!(await showSource(source))) setNotice(`Couldn't highlight “${source.value ?? ""}” on ${siteOf(source.url)}. The page may have changed, or only says it behind the scenes.`);
    } catch (err) {
      setNotice(message(err));
    }
  }

  const { built } = app;
  const program = built?.program ?? progress?.program ?? null;
  const sites = built && [...new Set(built.data.tabs.map((t) => siteOf(t.url)))];
  return (
    <>
      {built && (
        <header className="s-bar">
          <span className="b-muted">
            From {sites!.join(", ")}, read {new Date(built.readAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
          </span>
          <button type="button" className="b-button" disabled={refreshing !== null} onClick={() => void refresh()}>
            <RefreshCw size={14} className={refreshing !== null ? "s-spin" : undefined} />
            {refreshing === null ? "Refresh" : `Reading ${refreshing} of ${built.data.tabs.length}`}
          </button>
        </header>
      )}
      {notice && (
        <p className="s-notice" role="status">
          {notice}
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}>
            <X size={16} />
          </button>
        </p>
      )}
      {!built && !program && (
        <div className="s-building">
          <h1>{app.idea.title}</h1>
          <Building app={app} progress={progress} />
        </div>
      )}
      {error ? (
        <div className="s-building" role="alert">
          <p className="s-error">{error}</p>
          <button type="button" className="b-button" onClick={() => void build()}>
            Try again
          </button>
        </div>
      ) : program && (built || progress?.data) ? (
        <AppView
          program={program}
          streaming={!built}
          host={{
            data: (built?.data ?? progress?.data)!,
            saved: app.state,
            save: (key, value) => update({ state: { ...latest.current.state, [key]: value } }),
            openSource: (s) => void openSource(s),
          }}
        />
      ) : (
        <Skeleton />
      )}
    </>
  );
}

const root = createRoot(document.getElementById("root")!);
const id = new URLSearchParams(location.search).get("id");
const app = id && (await getApp(id));
root.render(app ? <Page first={app} /> : <p className="s-building">This app doesn't exist any more.</p>);

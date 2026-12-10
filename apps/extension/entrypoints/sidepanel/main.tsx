import "@burned/core/ui.css";
import "../../lib/shell.css";

import { type Idea, siteOf, type TabDoc } from "@burned/core";
import { LoaderCircle, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";

import { fetchIdeas } from "../../lib/api";
import { createApp, deleteApp, listApps, type SavedApp } from "../../lib/store";
import { listTabs, type OpenTab, readTab } from "../../lib/tabs";

const MAX_TABS = 12;
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const openApp = (id: string) => browser.tabs.create({ url: `/app.html?id=${id}` });

type Step =
  | { at: "picking"; error?: string }
  | { at: "reading" }
  | { at: "thinking" }
  | { at: "ideas"; ideas: Idea[]; docs: TabDoc[] };

/** The window's tabs, kept current. */
function useTabs(): OpenTab[] | null {
  const [tabs, setTabs] = useState<OpenTab[] | null>(null);
  useEffect(() => {
    const update = () => void listTabs().then(setTabs);
    update();
    const events = [browser.tabs.onCreated, browser.tabs.onRemoved, browser.tabs.onUpdated, browser.tabs.onMoved, browser.tabs.onAttached, browser.tabs.onDetached];
    for (const e of events) e.addListener(update);
    return () => {
      for (const e of events) e.removeListener(update);
    };
  }, []);
  return tabs;
}

function useApps(): SavedApp[] {
  const [apps, setApps] = useState<SavedApp[]>([]);
  useEffect(() => {
    const update = () => void listApps().then(setApps);
    update();
    browser.storage.local.onChanged.addListener(update);
    return () => browser.storage.local.onChanged.removeListener(update);
  }, []);
  return apps;
}

function Panel() {
  const tabs = useTabs();
  const apps = useApps();
  const [picked, setPicked] = useState<number[]>([]);
  const [goal, setGoal] = useState("");
  const [step, setStep] = useState<Step>({ at: "picking" });
  const [failed, setFailed] = useState<Record<number, string>>({});

  const chosen = (tabs ?? []).filter((t) => picked.includes(t.id));
  const busy = step.at === "reading" || step.at === "thinking";
  const full = chosen.length >= MAX_TABS;
  const allPicked = tabs !== null && chosen.length === Math.min(tabs.length, MAX_TABS);

  /** Ideas belong to the tabs and goal they came from. */
  const change = () => {
    setStep({ at: "picking" });
    setFailed({});
  };

  async function think() {
    setFailed({});
    setStep({ at: "reading" });
    try {
      const failures: Record<number, string> = {};
      const docs: TabDoc[] = [];
      const read = await Promise.all(
        chosen.map(async (t, n) => {
          try {
            return await readTab(t.id, `t${n + 1}`);
          } catch (err) {
            failures[t.id] = message(err);
            return null;
          }
        }),
      );
      for (const doc of read) if (doc) docs.push(doc);
      setFailed(failures);
      if (docs.length === 0) return setStep({ at: "picking", error: "None of these tabs could be read." });
      setStep({ at: "thinking" });
      setStep({ at: "ideas", ideas: await fetchIdeas(docs, goal.trim() || undefined), docs });
    } catch (err) {
      setStep({ at: "picking", error: message(err) });
    }
  }

  async function make(idea: Idea, docs: TabDoc[]) {
    const app = await createApp(idea, docs);
    await openApp(app.id);
    setStep({ at: "picking" });
    setPicked([]);
    setGoal("");
  }

  return (
    <main className="s-panel">
      <h1>Make something from your tabs</h1>

      <section>
        <div className="b-row">
          <p className="b-label">
            {chosen.length} of {tabs?.length ?? 0} tabs{full && `, the most allowed`}
          </p>
          {tabs !== null && tabs.length > 0 && (
            <button
              type="button"
              className="s-link"
              disabled={busy}
              onClick={() => {
                setPicked(allPicked ? [] : tabs.slice(0, MAX_TABS).map((t) => t.id));
                change();
              }}
            >
              {allPicked ? "Clear" : "Select all"}
            </button>
          )}
        </div>
        {tabs?.length === 0 && <p className="b-muted">Open a few websites, then come back here.</p>}
        <ul className="s-tabs">
          {tabs?.map((t) => {
            const on = picked.includes(t.id);
            return (
              <li key={t.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={busy || (!on && full)}
                    onChange={() => {
                      setPicked(on ? picked.filter((id) => id !== t.id) : [...picked, t.id]);
                      change();
                    }}
                  />
                  {t.icon ? <img src={t.icon} alt="" width={16} height={16} /> : <span className="s-noicon" />}
                  <span className="s-text">
                    <span>{t.title}</span>
                    <span className={failed[t.id] ? "s-error" : "b-muted"}>{failed[t.id] ?? siteOf(t.url)}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      <form
        className="s-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (chosen.length > 0 && !busy) void think();
        }}
      >
        <input
          className="s-goal"
          value={goal}
          maxLength={500}
          disabled={busy}
          placeholder="What do you want to do? (optional)"
          aria-label="What do you want to do? Optional"
          onChange={(e) => {
            setGoal(e.target.value);
            change();
          }}
        />
        <button type="submit" className="b-button b-primary" disabled={chosen.length === 0 || busy}>
          {busy && <LoaderCircle size={16} className="s-spin" />}
          {step.at === "reading" ? "Reading your tabs" : step.at === "thinking" ? "Finding ideas" : "What can I make?"}
        </button>
        <p className="b-label">The text of ticked tabs is sent to Sarvam.</p>
      </form>

      {step.at === "picking" && step.error && (
        <p className="s-error" role="alert">
          {step.error}
        </p>
      )}

      {step.at === "ideas" && (
        <section>
          {step.ideas.length === 0 ? (
            <p>These tabs don't seem to share a task. Pick different ones, or say what you want to do.</p>
          ) : (
            <>
              <p className="b-label">Pick one</p>
              <ul className="s-ideas">
                {step.ideas.map((idea) => (
                  <li key={idea.title}>
                    <button type="button" onClick={() => void make(idea, step.docs)}>
                      <span>{idea.title}</span>
                      <span className="b-muted">{idea.pitch}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {apps.length > 0 && (
        <section>
          <p className="b-label">Your apps</p>
          <ul className="s-apps">
            {apps.map((app) => (
              <li key={app.id}>
                <button type="button" className="s-text" onClick={() => void openApp(app.id)}>
                  <span>{app.idea.title}</span>
                  <span className="b-muted">{new Date(app.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</span>
                </button>
                <button
                  type="button"
                  className="s-icon"
                  aria-label={`Delete ${app.idea.title}`}
                  onClick={() => {
                    if (confirm(`Delete "${app.idea.title}"? This can't be undone.`)) void deleteApp(app.id);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Panel />);

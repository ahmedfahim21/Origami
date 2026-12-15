"use client";

import { flavorOf, Ori } from "@origami/core/kit";
import { ArrowUpRight, BookOpen, Globe2, ChartNoAxesColumn, CookingPot, MapPinned, Search, Share2 } from "lucide-react";
import Image from "next/image";
import { artFor } from "@/lib/art";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LiveWorkspace } from "@/components/origami/workspace";
import { Building } from "@/components/origami/building";
import { Maker, PaperStack } from "@/components/origami/maker";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ApiError, json } from "@/lib/client/api";
import { Clarification } from "@/lib/client/build";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildFromSources, type StartProgress, startApp } from "@/lib/client/start";
import { announce, useApi, useOnChange } from "@/lib/client/useApi";
import type { ApiAppSummary } from "@/lib/rows";
import { workspace, notifyWorkspace } from "@/lib/client/workspace";
import { fieldFragment, searchLibrary } from "@/lib/client/library";
import { ago } from "@/lib/time";

const examples = [
  { Icon: Globe2, label: "Compare colleges", text: "Compare IIT Madras, NIT Trichy and BITS Pilani for undergraduate engineering. Find official admissions pages and compare the entrance exams, eligibility and application steps." },
  {
    Icon: ChartNoAxesColumn,
    label: "Find a flat",
    text: "Compare 2BHK flats in HSR Layout, Bellandur and Koramangala by rent, deposit and commute to EcoWorld in Bengaluru. Let me set my budget and shortlist favourites.",
  },
  { Icon: MapPinned, label: "Plan a trip", text: "Plan three days in Hampi with a map, an adjustable budget and places I can check off." },
  {
    Icon: CookingPot,
    label: "Schedule dinner",
    text: "Plan a South Indian vegetarian dinner for six with a shopping list. Work backwards from a serving time I can change.",
  },
  { Icon: BookOpen, label: "Quiz me", text: "Teach me conversational Kannada with flashcards and a quiz. Keep score and let me retry missed questions." },
];

function AppThumbnail({ app }: { app: ApiAppSummary }) {
  const src = artFor(app.idea);
  return src
    ? <Image src={src} alt="" width={88} height={88} className="size-16 shrink-0 rounded-xl object-cover sm:size-20" />
    : <Ori flavor={flavorOf(app.title)} mood="still" className="size-10 shrink-0" />;
}

function Library() {
  const router = useRouter();
  const apps = useApi<{ apps: ApiAppSummary[] }>("apps");
  useOnChange(apps.reload);
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey) && search.current) {
        e.preventDefault();
        search.current.focus();
        search.current.select();
      }
    };
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  if (apps.error)
    return (
      <p role="alert" className="text-sm text-destructive">
        Couldn't load your apps. {apps.error.message}{" "}
        <button className="underline" onClick={apps.reload}>
          Retry
        </button>
      </p>
    );
  if (!apps.data) return <Skeleton className="h-32 rounded-2xl" />;
  const built = apps.data.apps.filter((a) => a.built);
  if (!built.length) return <p className="text-center text-sm text-muted-foreground">Your saved apps will appear here.</p>;
  const matching = searchLibrary(apps.data.apps, query);
  const first = matching[0];
  const appPath = (app: ApiAppSummary) => "/app/apps/" + app.id;
  return (
    <section aria-label="Your apps">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl tracking-tight">
          Your apps <span role="status" className="text-sm whitespace-nowrap text-muted-foreground">{query.trim() ? matching.length + " of " : ""}{built.length}</span>
        </h2>
        <label className="flex w-full min-w-0 items-center sm:w-72 gap-2 rounded-full border bg-card px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring/60">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            data-workspace-action="search"
            ref={search}
            type="search"
            autoFocus={!!workspace()}
            aria-keyshortcuts="Meta+k Control+k"
            onKeyDown={event => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing || !query.trim() || !first) return;
              const key = first.rank > 1 && first.matches.length === 1 ? first.matches[0]!.key : undefined;
              router.push(appPath(first.app) + (key ? fieldFragment(key) : ""));
            }}
            className="min-w-0 flex-1 outline-none"
            placeholder="Find an app or field"
            aria-label="Find an app or field"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setAll(false); }}
          />
          <kbd aria-hidden className="hidden text-xs text-muted-foreground sm:inline">⌘K</kbd>
        </label>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {matching.slice(0, all ? matching.length : 8).map(({ app: a, matches }) => (
          <li key={a.id} className="flex min-w-0 flex-col rounded-2xl border border-transparent bg-card transition-colors hover:border-border">
            <Link
              href={appPath(a)} prefetch={false}
              data-press
              className="flex flex-1 gap-3 rounded-2xl p-4 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <AppThumbnail app={a} />
              <div className="min-w-0 flex-1">
                <p className="truncate tracking-tight">{a.title}</p>
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{a.idea.pitch}</p>
                <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                  Updated {ago(a.updatedAt)}
                  {a.shareId && <Share2 className="size-3" aria-label="Shared" />}
                </p>
              </div>
            </Link>
            {!!matches.length && <div className="flex flex-wrap gap-1 border-t px-3 py-2">
              {matches.map(field => (
                <Link key={field.key} href={appPath(a) + fieldFragment(field.key)} prefetch={false}
                  aria-label={field.label + " in " + a.title}
                  className="max-w-full truncate rounded-lg bg-muted px-2.5 py-1.5 text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
                  {field.label} <ArrowUpRight aria-hidden className="inline size-3" />
                </Link>
              ))}
            </div>}
          </li>
        ))}
      </ul>
      {!matching.length && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No matching apps or fields.{" "}
          <button onClick={() => setQuery("")} className="underline">
            Clear search
          </button>
        </p>
      )}
      {matching.length > 8 && (
        <button className="mt-4 text-sm underline" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : "Show all " + matching.length}
        </button>
      )}
    </section>
  );
}

export default function Home() {
  const [research, setResearch] = useState(false);
  const [desktop, setDesktop] = useState(false);
  useEffect(() => setDesktop(!!workspace()), []);
  const router = useRouter();
  const [recovered, setRecovered] = useState<StartProgress["preview"]>();
  const [progress, setProgress] = useState<StartProgress | null>(null);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState<Clarification | null>(null);
  const [answer, setAnswer] = useState("");
  const [draft, setDraft] = useState({ text: "", key: 0 });
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  function fill(text: string) {
    setDraft((prev) => ({ text, key: prev.key + 1 }));
    setError("");
  }
  const remaining = question ? 500 - question.goal.length - Number(!!question.goal) : 500;
  async function start(text: string, reply?: string) {
    stop.current?.abort();
    const ctl = new AbortController();
    stop.current = ctl;
    fill(text);
    setRecovered(undefined);
    setQuestion(null);
    setAnswer("");
    setProgress({ stage: "Starting", sources: [], title: null, lines: 0 });
    const report = (p: StartProgress) => {
      if (ctl.signal.aborted) return;
      setProgress(p);
      setRecovered(p.preview ?? p.partial);
    };
    try {
      const me = await json<{ about: string | null }>("me", { signal: ctl.signal });
      const app = question && reply
        ? await buildFromSources({
            docs: question.docs, pictures: [], toRead: [], goal: [question.goal, reply.trim()].filter(Boolean).join("\n"), question: question.question,
          }, me.about ?? "", report, ctl.signal)
        : await startApp(
        text,
        me.about ?? "",
        report,
        ctl.signal,
      );
      ctl.signal.throwIfAborted();
      announce();
      router.push(`/app/apps/${app.id}`);
    } catch (err) {
      if (ctl.signal.aborted) return;
      if (err instanceof Clarification) {
        setProgress(null);
        setQuestion(err);
        announce();
        return;
      }
      console.error("Making the app failed:", err);
      setError(
        (err instanceof Error ? err.message : String(err)) + (err instanceof ApiError && err.status === 429 ? " See your allowance in the sidebar." : ""),
      );
      setProgress(null);
      announce();
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-12 items-center px-3">
        <SidebarTrigger />
      </header>
      <main className="mx-auto w-full max-w-[820px] px-4 pt-[6vh] pb-24 sm:px-8">
        {desktop && !research && !progress && !question ? (
          <>
            <div className="mb-10 flex flex-wrap items-center justify-between gap-5">
              <div>
                <h1 className="text-3xl tracking-tight">Your library</h1>
                <p className="mt-2 text-sm text-muted-foreground">Select text or open a document, then press ⌃⌥Space.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setResearch(true)}><Globe2 />Search the web</Button>
                <Button onClick={() => notifyWorkspace({ type: "capture" })}>Choose sources</Button>
              </div>
            </div>
            <Library />
          </>
        ) : progress ? (
          <Building
            {...progress}
            title={progress.title ?? "Your app"}
            onStop={progress.stage === "Saving" ? undefined : () => {
              stop.current?.abort();
              setProgress(null);
              announce();
            }}
          />
        ) : question ? (
          <section className="mx-auto max-w-xl space-y-4 motion-safe:animate-in motion-safe:fade-in">
            <p className="text-sm text-muted-foreground">{question.docs.length} sources ready</p>
            <h1 className="text-2xl tracking-tight">{question.question}</h1>
            <div className="flex flex-wrap gap-2">{question.choices.map(choice =>
              <Button variant="outline" key={choice} disabled={choice.length > remaining} onClick={() => start(draft.text, choice)}>{choice}</Button>
            )}</div>
            {remaining > 0 && <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (answer.trim()) void start(draft.text, answer); }}>
              <Input aria-label="Your answer" placeholder="Add a detail" maxLength={remaining} value={answer} onChange={e => setAnswer(e.target.value)} />
              <Button disabled={!answer.trim()}>Continue</Button>
            </form>}
            <Button variant="ghost" onClick={() => setQuestion(null)}>Edit request or links</Button>
          </section>
        ) : (
          <>
            {desktop && <Button variant="ghost" onClick={() => setResearch(false)}>Back to library</Button>}
            <div className="mb-7 flex flex-col items-center gap-4 text-center">
              <PaperStack />
              <h1 className="text-4xl tracking-[-.045em] sm:text-5xl">What should Origami make?</h1>
              <p className="max-w-md text-sm text-muted-foreground">Search public pages or add links to use only those pages. Keep private details out of web searches.</p>
            </div>
            <Maker key={draft.key} initial={draft.text} onBuild={start} onEdit={() => setError("")} />
            {error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {error}
              </p>
            )}
            {error && recovered && <div className="mt-4 text-left"><LiveWorkspace data={recovered} /></div>}
            <div className="mt-4 mb-16 flex flex-wrap justify-center gap-2">
              {examples.map(({ Icon, label, text }) => (
                <button
                  key={label}
                  data-press
                  onClick={() => fill(text)}
                  className="flex items-center gap-2 rounded-full border px-3 py-2 text-[13px] text-muted-foreground hover:bg-card hover:text-foreground"
                >
                  <Icon className="size-4" />
                  {label}
                </button>
              ))}
            </div>
            {!desktop && <Library />}
          </>
        )}
      </main>
    </div>
  );
}

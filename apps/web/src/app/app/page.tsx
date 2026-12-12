"use client";

import { flavorOf, Ori } from "@origami/core/kit";
import { BookOpen, ChartNoAxesColumn, CookingPot, MapPinned, Search, Share2 } from "lucide-react";
import Image from "next/image";
import { artFor } from "@/lib/art";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Building } from "@/components/origami/building";
import { Maker, PaperStack } from "@/components/origami/maker";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ApiError, json } from "@/lib/client/api";
import { type StartProgress, startApp } from "@/lib/client/start";
import { announce, useApi, useOnChange } from "@/lib/client/useApi";
import type { ApiAppSummary } from "@/lib/rows";
import { ago } from "@/lib/time";

const examples = [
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
  const apps = useApi<{ apps: ApiAppSummary[] }>("apps");
  useOnChange(apps.reload);
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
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
  const matching = built.filter((a) => [a.title, a.idea.pitch, a.idea.item, a.idea.kind].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section aria-label="Your apps">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-xl tracking-tight">
          Your apps <span className="text-sm text-muted-foreground">{built.length}</span>
        </h2>
        <label className="flex max-w-[55%] items-center gap-2 rounded-full border bg-card px-3 py-2 text-sm">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            className="min-w-0 outline-none"
            placeholder="Search apps"
            aria-label="Search apps"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {matching.slice(0, all ? matching.length : 8).map((a) => (
          <li key={a.id}>
            <Link
              href={`/app/apps/${a.id}`}
              data-press
              className="flex h-full gap-3 rounded-2xl border border-transparent bg-card p-4 transition-colors hover:border-border"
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
          </li>
        ))}
      </ul>
      {!matching.length && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No matching apps.{" "}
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
  const router = useRouter();
  const [progress, setProgress] = useState<StartProgress | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({ text: "", key: 0 });
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  function fill(text: string) {
    setDraft((prev) => ({ text, key: prev.key + 1 }));
    setError("");
  }
  async function start(text: string) {
    stop.current?.abort();
    const ctl = new AbortController();
    stop.current = ctl;
    fill(text);
    setProgress({ stage: "Starting", sources: [], title: null, lines: 0 });
    try {
      const me = await json<{ about: string | null }>("me", { signal: ctl.signal });
      const app = await startApp(
        text,
        me.about ?? "",
        (p) => {
          if (!ctl.signal.aborted) setProgress(p);
        },
        ctl.signal,
      );
      ctl.signal.throwIfAborted();
      announce();
      router.push(`/app/apps/${app.id}`);
    } catch (err) {
      if (ctl.signal.aborted) return;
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
        {progress ? (
          <Building
            {...progress}
            title={progress.title ?? "Your app"}
            onStop={() => {
              stop.current?.abort();
              setProgress(null);
              announce();
            }}
          />
        ) : (
          <>
            <div className="mb-7 flex flex-col items-center gap-4 text-center">
              <PaperStack />
              <h1 className="text-4xl tracking-[-.045em] sm:text-5xl">What should Origami make?</h1>
            </div>
            <Maker key={draft.key} initial={draft.text} onBuild={start} onEdit={() => setError("")} />
            {error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {error}
              </p>
            )}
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
            <Library />
          </>
        )}
      </main>
    </div>
  );
}

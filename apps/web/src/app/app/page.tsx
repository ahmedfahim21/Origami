"use client";

import { flavorOf, Ori } from "@origami/core/kit";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Building } from "@/components/origami/building";
import { Composer } from "@/components/origami/composer";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ApiError, json } from "@/lib/client/api";
import { type StartProgress, startApp } from "@/lib/client/start";
import { announce, useApi, useOnChange } from "@/lib/client/useApi";
import type { ApiAppSummary } from "@/lib/rows";
import { ago } from "@/lib/time";

const EXAMPLES = ["Which laptop under ₹1 lakh for coding", "Plan 3 days in Hampi", "A week of high-protein vegetarian dinners", "How mRNA vaccines work, as flashcards"];
const EASE = [0.23, 1, 0.32, 1] as const;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Your apps, newest first: each one in its own flavour. */
function Library() {
  const apps = useApi<{ apps: ApiAppSummary[] }>("apps");
  useOnChange(apps.reload);
  const reduce = useReducedMotion();
  if (apps.error) return <p className="text-sm text-strawberry-ink">Couldn't load your apps: {apps.error.message}</p>;
  const list = apps.data?.apps.filter((a) => a.built) ?? null;
  if (list?.length === 0) return null;
  return (
    <section className="space-y-3" aria-label="Your apps">
      <h2 className="text-sm text-muted-foreground">Your apps</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {list === null
          ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 rounded-2xl" />)
          : list.slice(0, 12).map((a, i) => (
              <motion.li
                key={a.id}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: EASE, delay: Math.min(i, 8) * 0.035 }}
              >
                <Link
                  href={`/app/apps/${a.id}`}
                  data-press
                  className="flex items-center gap-3 rounded-2xl bg-card p-3 transition-colors duration-150 [@media(hover:hover)]:hover:bg-muted/60"
                >
                  <Ori flavor={flavorOf(a.title)} mood="still" className="size-9 shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate">{a.title}</span>
                    <span className="block text-xs text-muted-foreground">{ago(a.updatedAt)}</span>
                  </span>
                </Link>
              </motion.li>
            ))}
      </ul>
    </section>
  );
}

/** The web's one box: say what you want, or paste links, and Origami makes the app. */
export default function Home() {
  const router = useRouter();
  const [progress, setProgress] = useState<StartProgress | null>(null);
  const [failed, setFailed] = useState<{ text: string; why: string } | null>(null);
  const stop = useRef<AbortController | null>(null);

  async function start(text: string) {
    stop.current?.abort();
    const ctl = new AbortController();
    stop.current = ctl;
    setFailed(null);
    try {
      const me = await json<{ about: string | null }>("me", { signal: ctl.signal });
      const app = await startApp(text, me.about ?? "", setProgress, ctl.signal);
      announce();
      router.push(`/app/apps/${app.id}`);
    } catch (err) {
      if (ctl.signal.aborted) return;
      console.error("Making the app failed:", err);
      if (err instanceof ApiError && err.status === 429) toast.error(err.message, { description: "See your allowance in the sidebar." });
      setFailed({ text, why: message(err) });
      setProgress(null);
      announce();
    }
  }

  if (progress) {
    return (
      <div className="flex min-h-dvh flex-col">
        <header className="flex h-12 items-center px-3">
          <SidebarTrigger />
        </header>
        <main className="flex flex-1 items-center px-6 pb-24">
          <Building
            title={progress.title ?? "Your app"}
            stage={progress.stage}
            sources={progress.sources}
            lines={progress.lines || undefined}
            onStop={() => {
              stop.current?.abort();
              setProgress(null);
            }}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-12 items-center px-3">
        <SidebarTrigger />
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-10 px-6 pt-[14vh] pb-24">
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <Ori mood={failed ? "stuck" : "idle"} className="size-10" />
            <h1 className="text-3xl tracking-tight sm:text-4xl">What should Origami make?</h1>
          </div>
          <Composer
            key={failed?.text ?? "new"}
            initial={failed?.text}
            placeholder="Say what you want to do, or paste links…"
            busy={null}
            onSend={start}
            autoFocus
            rows={2}
          />
          {failed && (
            <p role="alert" className="text-sm text-strawberry-ink">
              {failed.why}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((text) => (
              <button
                key={text}
                type="button"
                data-press
                onClick={() => start(text)}
                className="rounded-full bg-card px-3 py-1.5 text-sm text-muted-foreground transition-colors duration-150 [@media(hover:hover)]:hover:text-foreground"
              >
                {text}
              </button>
            ))}
          </div>
        </div>
        <Library />
      </main>
    </div>
  );
}

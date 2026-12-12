"use client";

import { BookOpen, ListChecks, Puzzle, Scale } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Composer } from "@/components/origami/composer";
import { TextEffect } from "@/components/ui/motion-primitives/text-effect";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { json } from "@/lib/client/api";
import { pendingKey } from "@/lib/client/pending";
import { announce } from "@/lib/client/useApi";
import type { ApiTask } from "@/lib/rows";

const EXAMPLES = [
  { text: "Compare the Pixel 10 Pro and iPhone 17 Pro", icon: Scale },
  { text: "Plan 3 days in Hampi", icon: ListChecks },
  { text: "A week of high-protein vegetarian dinners", icon: ListChecks },
  { text: "Learn how mRNA vaccines work", icon: BookOpen },
];

export default function Home() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  async function start(text: string) {
    setBusy("Starting");
    try {
      const task = await json<ApiTask>("tasks", { body: { title: text.slice(0, 200) } });
      sessionStorage.setItem(pendingKey(task.id), text);
      announce();
      router.push(`/app/tasks/${task.id}`);
    } catch (err) {
      setBusy(null);
      toast.error((err as Error).message);
    }
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-12 items-center px-3">
        <SidebarTrigger />
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-8 px-6 pb-24">
        <div className="space-y-2 text-center">
          <TextEffect as="h1" preset="fade-in-blur" per="word" className="text-3xl tracking-tight sm:text-4xl">
            What do you want to do?
          </TextEffect>
          <p className="text-muted-foreground">Origami finds the pages, reads them and folds them into an app you can use.</p>
        </div>
        <Composer placeholder="Compare, plan or learn something…" busy={busy} onSend={start} autoFocus rows={2} />
        <div className="flex flex-wrap justify-center gap-2">
          {EXAMPLES.map(({ text, icon: Icon }) => (
            <button
              key={text}
              type="button"
              disabled={busy !== null}
              onClick={() => start(text)}
              className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <Icon className="size-3.5" /> {text}
            </button>
          ))}
        </div>
        <Link href="/connect" className="mx-auto flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <Puzzle className="size-3.5" /> Already have the tabs open? Build from them with the Chrome extension
        </Link>
      </main>
    </div>
  );
}

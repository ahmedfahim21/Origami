import { OrigamiMark } from "@origami/core/kit";
import type { Metadata } from "next";
import Link from "next/link";

import BackgroundPaths from "@/components/kokonutui/background-paths";
import TypewriterTitle from "@/components/kokonutui/type-writer";
import { AuthForm } from "@/components/origami/auth-form";
import { ThemeButton } from "@/components/origami/theme";

export const metadata: Metadata = { title: "Sign in" };

const EXAMPLES = [
  { text: "Compare IIT Madras, NIT Trichy and BITS Pilani", deleteAfter: true },
  { text: "Plan 3 days in Hampi", deleteAfter: true },
  { text: "Plan a week of high-protein Indian dinners", deleteAfter: true },
  { text: "Practise Kannada for a trip to Bengaluru", deleteAfter: true },
];

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="flex flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-sm" aria-label="Origami home">
            <OrigamiMark className="size-6" /> Origami
          </Link>
          <ThemeButton />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <AuthForm next={next ?? "/app"} initialError={error ?? null} />
        </div>
        <p className="text-center text-xs text-muted-foreground">Free accounts get a daily allowance of searches and app builds.</p>
      </section>
      <aside className="relative hidden overflow-clip bg-muted lg:block">
        <BackgroundPaths className="absolute inset-0" count={36} speed={0.6}>
          <div className="flex h-full flex-col justify-end gap-3 p-12">
            <p className="text-sm text-muted-foreground">Say what you want to do</p>
            <TypewriterTitle sequences={EXAMPLES} className="text-3xl tracking-tight text-foreground" />
            <p className="max-w-md text-sm text-muted-foreground">Origami finds the pages, reads them and folds them into an app. Every value links back to where it was read.</p>
          </div>
        </BackgroundPaths>
      </aside>
    </main>
  );
}

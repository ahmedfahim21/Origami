import { OrigamiMark } from "@origami/core/kit";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeButton } from "@/components/origami/theme";

export default function HelpLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-5 pb-20 sm:px-10">
      <header className="flex min-h-18 flex-wrap items-center gap-3 border-b text-sm sm:gap-6">
        <Link href="/" className="mr-auto flex items-center gap-2 text-lg tracking-tight">
          <OrigamiMark className="size-7" /> Origami
        </Link>
        <Link className="py-3 hover:underline" href="/docs">Guide</Link>
        <Link className="py-3 hover:underline" href="/privacy">Privacy</Link>
        <ThemeButton />
      </header>
      <main className="pt-10 leading-relaxed text-pretty sm:pt-16 [&_h1]:text-5xl [&_h1]:tracking-[-.05em] [&_h2]:text-2xl [&_h2]:tracking-tight [&_p]:text-muted-foreground [&_a]:underline [&_a]:underline-offset-4">
        {children}
      </main>
    </div>
  );
}

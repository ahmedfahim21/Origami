import { OrigamiMark } from "@origami/core/kit";
import type { Metadata } from "next";
import Link from "next/link";

import Image from "next/image";
import { AuthForm } from "@/components/origami/auth-form";
import { ThemeButton } from "@/components/origami/theme";

export const metadata: Metadata = { title: "Sign in" };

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
        <nav className="mt-2 flex justify-center gap-6 text-sm">
          <Link href="/docs" className="py-3 hover:underline">Mac guide</Link>
          <Link href="/privacy" className="py-3 hover:underline">Privacy policy</Link>
        </nav>
      </section>
      <aside className="hidden items-center bg-muted p-16 lg:flex">
        <figure className="mx-auto max-w-xl">
          <Image unoptimized width={762} height={506} src="/art/housing.webp" alt="" className="w-full rounded-3xl" />
          <figcaption className="mt-7">
            <p className="text-sm text-muted-foreground">Try this with a few rental listings open</p>
            <p className="mt-2 text-3xl tracking-tight text-balance">“Which Bengaluru flat has the shortest commute within my budget?”</p>
          </figcaption>
        </figure>
      </aside>
    </main>
  );
}

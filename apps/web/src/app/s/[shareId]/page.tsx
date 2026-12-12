import { OrigamiMark } from "@origami/core/kit";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SharedView } from "@/components/origami/shared-view";
import { Button } from "@/components/ui/button";
import { sharedApp } from "@/lib/shared";

type Props = { params: Promise<{ shareId: string }> };

async function load(shareId: string) {
  if (!/^[\w-]{10,40}$/.test(shareId)) notFound();
  const app = await sharedApp(shareId);
  if (!app) notFound();
  return app;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const app = await load((await params).shareId);
  return { title: app.title, description: app.idea.pitch };
}

/** A shared app, for anyone with the link. */
export default async function Shared({ params }: Props) {
  const app = await load((await params).shareId);
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur">
        <Link href="/" className="flex items-center gap-2 text-sm">
          <OrigamiMark className="size-5" /> Origami
        </Link>
        <span className="truncate text-sm text-muted-foreground">{app.title}</span>
        <Button asChild size="sm" className="ml-auto">
          <Link href="/login?mode=signup">Make your own</Link>
        </Button>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {app.readAt && <p className="mb-4 text-xs text-muted-foreground">Values as read on {new Date(app.readAt).toLocaleDateString(undefined, { dateStyle: "medium" })}. Click any value to see its source.</p>}
        <SharedView app={app} />
      </main>
    </div>
  );
}

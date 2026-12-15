import { macRequirements } from "@/lib/mac-release";
import { MacDownload } from "@/components/origami/mac-download";
import { MacFilm } from "@/components/origami/landing/mac-film";
import { publicMetadata } from "@/lib/public-metadata";
import { OrigamiMark } from "@origami/core/kit";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import { PaperScene } from "@/components/origami/landing/paper-scene";
import styles from "@/components/origami/landing/paper.module.css";
import Link from "next/link";
import { Playground } from "@/components/origami/landing/demo-app";
import { ThemeButton } from "@/components/origami/theme";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { serverClient } from "@/lib/supabase/server";

export const metadata = publicMetadata("/");

const questions = [
  [
    "How do I open Origami?",
    "With Origami running, press ⌃⌥Space to choose windows, selected text or tabs. Press ⌃⌥X to capture a region. Review the sources before building your app. Press ⌃⌥C to collect prices, dates and links from visible windows, even offline.",
  ],
  [
    "What can I make?",
    "Compare iPhone and Galaxy offers, rank Bengaluru flats by commute, plan dinner or quiz yourself on Kannada. Describe the controls you want, then adjust them instantly.",
  ],
  [
    "How do I get back to an app?",
    "Open the clock in the notch or choose Open Workspace from the menu bar. Press ⌘K in the workspace to find a saved app or jump to a field like “monthly rent”.",
  ],
  [
    "How do I make a widget?",
    "Choose Desktop widget in your Mac workspace or press ⌃⌥W with text selected. Preview a layout and publish to a slot. Right-click the desktop → Edit Widgets → Origami and add that slot once. Linked widgets follow saved results. Snapshots stay fixed. The pin keeps a window on top.",
  ],
  [
    "How does Origami choose sources?",
    "Enable Suggest from Open Titles in the menu bar for local suggestions. When you open the notch, Origami looks for connections between your selection and the titles of open items. A +1 means one related source is available. You can review or deselect it before sending anything. Choose up to 12 sources.",
  ],
  ["Can I change an app later?", "Your apps are saved in your library. Ask for a new layout, add a page or refresh the original sources to check for changes."],
  [
    "What’s free?",
    "Explore the examples here without signing in. A free account includes 15 app builds, 20 searches, 200 page reads and 40 changes per rolling 24 hours. Interacting with an existing app doesn't spend your allowance.",
  ],
  [
    "Who can see my apps?",
    "Apps are private until you create a link. Anyone with the link can see the app, its values, source details and quoted passages. Your personal interactions stay private. Stop sharing to revoke the link.",
  ],
];

export default async function Landing({ searchParams }: PageProps<"/">) {
  const { example } = await searchParams;
  const { data } = await (await serverClient()).auth.getClaims();
  const signedIn = Boolean(data?.claims);
  return (
    <div id="top" className={styles.page + " min-h-dvh"}>
      <header className="mx-auto flex h-[72px] max-w-6xl items-center gap-2 px-3 sm:gap-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2 text-[21px] tracking-[-.04em]">
          <OrigamiMark className="size-8" />
          Origami
        </Link>
        <nav className="ml-auto flex items-center gap-1 text-sm sm:gap-6">
          <a href="#examples" className="hidden text-muted-foreground hover:text-foreground sm:block">
            Examples
          </a>
          <a href="#questions" className="hidden text-muted-foreground hover:text-foreground sm:block">
            Questions
          </a>
          <Link href="/docs" className="hidden px-2 py-3 hover:underline min-[380px]:block sm:px-0">Guide</Link>
          <a href="https://github.com/ahmedfahim21/Origami" className="hidden items-center gap-1 hover:underline md:flex">GitHub <ArrowUpRight size={14}/></a>
          <ThemeButton />
          <Button asChild className="rounded-full px-3 sm:px-5">
            <Link href={signedIn ? "/app" : "/login"}>{signedIn ? "Open Origami" : "Sign in"}</Link>
          </Button>
        </nav>
      </header>
      <main className="px-4 sm:px-8">
        <section className={styles.hero} aria-label="Origami for Mac">
          <h1>Turn what’s open<br/>into <em>a little app</em>.</h1>
          <p>Choose a few tabs, notes or PDFs in your Mac’s notch. Origami turns them into a trip planner, a price comparison or a study tracker you can keep as a widget.</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <MacDownload />
            <Button asChild size="lg" variant="outline" className="h-12 rounded-full bg-card sm:px-6 sm:text-base">
              <a href="#tour">See how it works <ArrowDown /></a>
            </Button>
          </div>
          <div className="relative z-2 mt-4 text-xs leading-6 text-muted-foreground">
            {macRequirements} · <Link className="underline underline-offset-3" href="/docs#install">Install help</Link>
          </div>
          <PaperScene />
        </section>
        <MacFilm />
        <h2 className={styles.heading + " mt-20 mb-6 text-center"}>What could <em>you make</em>?</h2>
        <Playground example={typeof example === "string" ? example : undefined} />
        <section className="mx-auto max-w-[1060px] pt-24 pb-8">
          <h2 className={styles.heading + " text-center"}>From the notch <em>to your desktop</em>.</h2>
          <div className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2">
            {[
              { shot: "suggest", title: "Start with a selection", text: "Highlight interview topics in Notes and press ⌃⌥Space. Origami can spot a related PDF in Preview. You choose which sources to send.", alt: "The notch suggests a study plan and one related source", art: "study" },
              { shot: "workspace", title: "Change your mind", text: "Move the budget slider to rerank colleges. Ask for a hostel cost column and check each figure against its original excerpt.", alt: "Three college options ranked by branch, budget and location in the workspace", art: "campus" },
              { shot: "review", title: "Take your shortlist with you", text: "Compare rent with the walk to the metro. Pick your favourite flats and send just those rows to Numbers or share a PDF.", alt: "Rent and walking time charts for Bengaluru flats", art: "housing" },
              { shot: "snapshot", title: "Keep the useful part in sight", text: "Nine days of prep done, five to go. Link your progress to the desktop and start a 25-minute focus session for the next topic.", alt: "Desktop widgets for Bengaluru rents, interview prep, a Jaipur countdown and a focus timer", art: "bengaluru" },
            ].map(({ shot, title, text, alt, art }) => (
              <article key={shot}>
                <div className="relative grid aspect-[1.52] place-items-center overflow-hidden rounded-3xl bg-muted">
                  <Image fill sizes="(max-width:640px) 100vw, (max-width:1124px) 50vw, 518px"
                    src={"/art/" + art + ".webp"} alt="" className="object-cover" />
                  <Image width={900} height={620} unoptimized src={"/guide/" + shot + ".webp"} alt={alt}
                    className={"relative h-auto max-h-full object-contain drop-shadow-xl " + (shot === "suggest" ? "w-[76%] self-start" : "w-[89%] rounded-xl")} />
                </div>
                <h3 className="mt-5 text-2xl tracking-tight">{title}</h3>
                <p className="mt-2 max-w-md leading-relaxed text-[var(--pencil)]">{text}</p>
              </article>
            ))}
          </div>
          {/* Official wordmark from thesysdev/openui, docs/public/openui-logo-wordmark.svg */}
          <a href="https://www.openui.com/" className="mx-auto mt-12 flex w-fit items-center gap-2 rounded-full px-5 py-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
            Built with <Image src="/openui-logo-wordmark.svg" width={87} height={24} alt="OpenUI" unoptimized className="dark:invert"/> <ArrowUpRight size={14}/>
          </a>
        </section>
        <section id="questions" className="mx-auto max-w-[720px] py-20">
          <h2 className={styles.heading + " mb-8"}>Questions</h2>
          <Accordion type="single" collapsible>
            {questions.map(([q, a]) => (
              <AccordionItem key={q} value={q}>
                <AccordionTrigger className="py-5 text-base">{q}</AccordionTrigger>
                <AccordionContent className="text-base leading-relaxed text-muted-foreground">{a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </main>
      <footer className="mx-auto flex max-w-[960px] flex-wrap items-center gap-4 border-t px-4 py-7 text-sm text-muted-foreground">
        <OrigamiMark className="size-5" />
        Origami
        <Link href="/docs" className="py-3 hover:underline">Guide</Link>
        <Link href="/privacy" className="py-3 hover:underline">Privacy</Link>
        <a className="ml-auto hover:text-foreground" href="#top">
          Back to top ↑
        </a>
      </footer>
    </div>
  );
}

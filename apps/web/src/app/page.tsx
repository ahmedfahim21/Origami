import { OrigamiMark } from "@origami/core/kit";
import { ArrowRight, BookOpen, Check, ListChecks, MapPinned, MousePointerClick, PanelRight, Quote, Scale, Search, ShieldCheck, Sparkles, SquareMousePointer } from "lucide-react";
import Link from "next/link";

import BackgroundPaths from "@/components/kokonutui/background-paths";
import { DemoApp } from "@/components/origami/landing/demo-app";
import { ThemeButton } from "@/components/origami/theme";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GradientHeading } from "@/components/ui/gradient-heading";
import { BrowserWindow } from "@/components/ui/mock-browser-window";
import { AnimatedGroup } from "@/components/ui/motion-primitives/animated-group";
import { InfiniteSlider } from "@/components/ui/motion-primitives/infinite-slider";
import { ProgressiveBlur } from "@/components/ui/motion-primitives/progressive-blur";
import { TextEffect } from "@/components/ui/motion-primitives/text-effect";
import { TextureCard, TextureCardContent, TextureCardHeader, TextureCardTitle } from "@/components/ui/texture-card";
import { serverClient } from "@/lib/supabase/server";

const ASKS = [
  "Compare the Pixel 10 Pro and iPhone 17 Pro",
  "Plan 3 days in Hampi",
  "A week of high-protein vegetarian dinners",
  "Learn how mRNA vaccines work",
  "Best running shoes under ₹8,000",
  "Which mutual fund platforms charge least",
  "A weekend trek near Bengaluru",
  "Study plan for the GRE quant section",
];

const STEPS = [
  { icon: Search, title: "Say what you want to do", text: "Origami searches the web and picks the pages worth reading, then says why it chose each." },
  { icon: Sparkles, title: "Pick an app", text: "From the pages it suggests three apps that fit: a ranker, a trip plan, a quiz. Or ask for your own." },
  { icon: SquareMousePointer, title: "Use it, change it, share it", text: "Drag weights, tick things off, ask for a new column. Refresh it later and see what changed." },
];

const KINDS = [
  { icon: Scale, word: "Decide", parts: ["Ranker with your weights", "Compare table", "Filters and finder", "Scatter of trade-offs", "Pros and cons"] },
  { icon: ListChecks, word: "Plan", parts: ["Day-by-day itinerary", "Map of every stop", "Checklist that saves", "Budget that adds up", "Board to sort into"] },
  { icon: BookOpen, word: "Learn", parts: ["Quiz with answers checked", "Flashcards", "Timeline", "Graph of how ideas link", "Key numbers"] },
];

const FAQ = [
  ["Where do the values come from?", "Only from the pages Origami read. The model points at facts by id and never types a value, so a number can't be made up. Each value links to the passage it was read from."],
  ["Why do I need an account?", "Every search and app costs real model time. An account keeps your tasks and apps, and gives you a fair daily allowance."],
  ["What does the Chrome extension add?", "It works on tabs you already have open, including pages you're logged in to, and lets you ask about any page you're reading. It uses the same account."],
  ["Can I share an app?", "Yes. A share link shows the app and where its values came from. The pages it was read from and what you did in it stay private."],
  ["What if a page changes?", "Press Refresh: Origami reads the pages again and marks every value that changed."],
];

const PLANS = [
  { name: "Free", price: "₹0", note: "For trying it properly", perks: ["15 app builds a day", "20 searches a day", "200 page reads a day", "Share links"] },
  { name: "Pro", price: "Soon", note: "For people who build daily", perks: ["150 app builds a day", "200 searches a day", "2,000 page reads a day", "Everything in Free"] },
];

export default async function Landing() {
  const { data } = await (await serverClient()).auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const start = signedIn ? "/app" : "/login";
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-transparent bg-background/70 backdrop-blur supports-[backdrop-filter]:bg-background/50">
        <nav className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
          <Link href="/" className="flex items-center gap-2">
            <OrigamiMark className="size-6" /> <span className="tracking-tight">Origami</span>
          </Link>
          <div className="hidden gap-5 text-sm text-muted-foreground md:flex">
            <a href="#how" className="hover:text-foreground">How it works</a>
            <a href="#extension" className="hover:text-foreground">Extension</a>
            <a href="#pricing" className="hover:text-foreground">Pricing</a>
            <a href="#faq" className="hover:text-foreground">Questions</a>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ThemeButton />
            {signedIn ? (
              <Button asChild size="sm">
                <Link href="/app">Open Origami</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/login">Get started</Link>
                </Button>
              </>
            )}
          </div>
        </nav>
      </header>

      <main>
        <section className="relative overflow-clip">
          <BackgroundPaths className="absolute inset-0 -z-10 opacity-60" count={42} speed={0.5}>
            {null}
          </BackgroundPaths>
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-8 px-6 pt-20 pb-12 text-center sm:pt-28">
            <Badge variant="outline" className="gap-1.5 rounded-full px-3 py-1 text-xs">
              <Sparkles className="size-3 text-brand" /> Generative apps from real pages
            </Badge>
            <TextEffect as="h1" preset="fade-in-blur" per="word" speedSegment={0.3} className="max-w-4xl text-5xl tracking-tight text-balance sm:text-6xl lg:text-7xl">
              Fold the web into apps you can use
            </TextEffect>
            <TextEffect as="p" preset="fade" per="line" delay={0.4} className="max-w-2xl text-lg text-balance text-muted-foreground">
              Say what you want to do. Origami finds the pages, reads them and builds a ranker, a trip plan or a quiz, with every value linked to where it was read.
            </TextEffect>
            <AnimatedGroup preset="blur-slide" className="flex flex-wrap justify-center gap-3">
              <Button asChild size="lg">
                <Link href={start}>
                  Start building <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#extension">
                  <PanelRight /> Use your open tabs
                </a>
              </Button>
            </AnimatedGroup>
          </div>
          <div className="relative mx-auto max-w-6xl px-6 pb-20">
            <BrowserWindow size="xl" variant="chrome" headerStyle="full" url="origami.app/app/apps/which-laptop" className="mx-auto h-[38rem] overflow-hidden shadow-2xl shadow-brand/10">
              <div className="h-full overflow-y-auto p-6 text-left">
                <DemoApp />
              </div>
            </BrowserWindow>
            <p className="mt-3 text-center text-xs text-muted-foreground">A real Origami app with sample values. Drag the weights: it re-ranks without asking the model.</p>
          </div>
        </section>

        <section aria-label="Things people ask" className="relative border-y py-6">
          <InfiniteSlider gap={40} speed={30} speedOnHover={12}>
            {ASKS.map((a) => (
              <span key={a} className="flex items-center gap-2 text-sm whitespace-nowrap text-muted-foreground">
                <Quote className="size-3.5 text-brand" /> {a}
              </span>
            ))}
          </InfiniteSlider>
          <ProgressiveBlur className="pointer-events-none absolute inset-y-0 left-0 w-24" direction="left" blurIntensity={1} />
          <ProgressiveBlur className="pointer-events-none absolute inset-y-0 right-0 w-24" direction="right" blurIntensity={1} />
        </section>

        <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-24">
          <GradientHeading size="lg" weight="base" className="tracking-tight">
            From a question to a working tool
          </GradientHeading>
          <p className="mt-3 max-w-2xl text-muted-foreground">Not a summary to read: an app to use. The model chooses and arranges the parts; tested code does the maths, the ranking and the saving.</p>
          <AnimatedGroup preset="blur-slide" className="mt-10 grid gap-4 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <TextureCard key={title}>
                <TextureCardHeader className="pb-2">
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">0{i + 1}</span> <Icon className="size-4 text-brand" />
                  </span>
                  <TextureCardTitle className="pt-2 text-lg tracking-tight">{title}</TextureCardTitle>
                </TextureCardHeader>
                <TextureCardContent className="text-sm text-muted-foreground">{text}</TextureCardContent>
              </TextureCard>
            ))}
          </AnimatedGroup>
        </section>

        <section className="border-y bg-muted/30">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-24 lg:grid-cols-[1fr_2fr]">
            <div>
              <GradientHeading size="md" weight="base" className="tracking-tight">
                Thirty parts, three kinds of app
              </GradientHeading>
              <p className="mt-3 text-muted-foreground">Origami picks what fits the task: maps for trips, sliders for budgets, a finder when you know your limits.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {KINDS.map(({ icon: Icon, word, parts }) => (
                <div key={word} className="rounded-2xl border bg-card p-5">
                  <span className="flex items-center gap-2">
                    <Icon className="size-4 text-brand" /> {word}
                  </span>
                  <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                    {parts.map((p) => (
                      <li key={p} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-good" /> {p}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-24 lg:grid-cols-2">
          <div>
            <GradientHeading size="md" weight="base" className="tracking-tight">
              Every value has a source
            </GradientHeading>
            <p className="mt-3 text-muted-foreground">The model never types a fact; it points at one. Click any number and its page opens at the sentence it came from, highlighted. Values that couldn't be checked are marked and left out of rankings.</p>
            <ul className="mt-6 space-y-3 text-sm">
              <li className="flex gap-2">
                <ShieldCheck className="size-4 shrink-0 text-good" /> Each value checked against the passage it names
              </li>
              <li className="flex gap-2">
                <MapPinned className="size-4 shrink-0 text-brand" /> Places looked up on a real map, not guessed
              </li>
              <li className="flex gap-2">
                <MousePointerClick className="size-4 shrink-0 text-brand" /> Text on a page can't run anything: apps are built from a fixed set of parts
              </li>
            </ul>
          </div>
          <figure className="rounded-2xl border bg-card p-6 shadow-sm">
            <p className="text-sm text-muted-foreground">Zen 13 · Battery</p>
            <p className="mt-1 text-4xl tracking-tight tabular-nums">18 h</p>
            <blockquote className="mt-5 border-l-2 border-brand pl-4 text-sm">
              “…rated for <mark className="rounded bg-brand/15 px-0.5 text-foreground">18 h battery life</mark> in our video test…”
            </blockquote>
            <figcaption className="mt-3 text-xs text-muted-foreground">example.com/zen-13 · read today</figcaption>
          </figure>
        </section>

        <section id="extension" className="scroll-mt-20 border-y bg-muted/30">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-24 lg:grid-cols-2">
            <BrowserWindow size="lg" variant="chrome" url="your open tabs" showSidebar sidebarPosition="right" sidebarItems={[{ label: "Aero 14 review", active: true }, { label: "Zen 13 specs" }, { label: "Forge 16 deal", badge: "new" }, { label: "Build an app", badge: "3" }]} className="order-2 lg:order-1">
              <div className="space-y-3 p-6 text-left text-sm">
                <p className="text-muted-foreground">From the tabs you have open</p>
                <div className="rounded-xl border bg-card p-3">Compare these 3 laptops</div>
                <div className="rounded-xl border bg-card p-3">Ask about this page</div>
              </div>
            </BrowserWindow>
            <div className="order-1 lg:order-2">
              <Badge variant="secondary">Chrome extension</Badge>
              <GradientHeading size="md" weight="base" className="mt-3 tracking-tight">
                Already have the tabs open?
              </GradientHeading>
              <p className="mt-3 text-muted-foreground">The extension builds apps from the tabs you&apos;ve already found, including pages behind a login, and answers questions about the page you&apos;re reading. It signs in with your Origami account.</p>
              <Button asChild className="mt-6" variant="outline">
                <Link href="/connect">
                  <PanelRight /> Connect the extension
                </Link>
              </Button>
            </div>
          </div>
        </section>

        <section id="pricing" className="mx-auto max-w-4xl scroll-mt-20 px-6 py-24">
          <GradientHeading size="md" weight="base" className="text-center tracking-tight">
            Start free
          </GradientHeading>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {PLANS.map((p, i) => (
              <div key={p.name} className={i === 0 ? "rounded-2xl border border-brand/40 bg-card p-6 ring-1 ring-brand/20" : "rounded-2xl border bg-card p-6"}>
                <p className="text-sm text-muted-foreground">{p.name}</p>
                <p className="mt-1 text-3xl tracking-tight">{p.price}</p>
                <p className="text-sm text-muted-foreground">{p.note}</p>
                <ul className="mt-5 space-y-2 text-sm">
                  {p.perks.map((perk) => (
                    <li key={perk} className="flex gap-2">
                      <Check className="size-4 text-good" /> {perk}
                    </li>
                  ))}
                </ul>
                {i === 0 && (
                  <Button asChild className="mt-6 w-full">
                    <Link href={start}>Get started</Link>
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-6 pb-24">
          <GradientHeading size="sm" weight="base" className="tracking-tight">
            Questions
          </GradientHeading>
          <Accordion type="single" collapsible className="mt-6">
            {FAQ.map(([q, a]) => (
              <AccordionItem key={q} value={q}>
                <AccordionTrigger>{q}</AccordionTrigger>
                <AccordionContent className="text-muted-foreground">{a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-6 py-8 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <OrigamiMark className="size-5" /> Origami
          </span>
          <span className="ml-auto">Built on OpenUI, Sarvam and Claude.</span>
        </div>
      </footer>
    </div>
  );
}

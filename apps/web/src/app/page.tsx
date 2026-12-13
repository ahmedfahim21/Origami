import { OrigamiMark } from "@origami/core/kit";
import Link from "next/link";
import { Playground } from "@/components/origami/landing/demo-app";
import { ThemeButton } from "@/components/origami/theme";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { serverClient } from "@/lib/supabase/server";

const questions = [
  [
    "How do I use the Mac notch?",
    "With Origami running, press ⌃⌥Space to choose windows, selected text or tabs. Press ⌃⌥X to capture a region. Review the sources before making an app. Press ⌃⌥F to find text in visible windows locally, even offline.",
  ],
  [
    "What can I make?",
    "Compare iPhone and Galaxy offers, rank Bengaluru flats by commute, plan dinner or quiz yourself on Kannada. Describe the controls you want, then adjust them instantly.",
  ],
  [
    "Where does my app go?",
    "Select a suggestion in the notch. Your tool opens in a resizable Mac workspace as it builds. Return through the clock in the notch or Open Workspace in the menu bar. Share a link to let others use the tool on the web.",
  ],
  [
    "How do I make a widget?",
    "Right-click your Mac desktop, choose Edit Widgets and search for Origami. Add Focus, Checklist or a numbered slot. To fill a slot, choose Widget → Use on Mac → Widget. Preview a chart, progress ring, list, countdown or featured result. Publish to one of six slots and choose its size in Edit Widgets. Spotlight and Compare can follow saved results. For your own tasks, select text and press ⌃⌥W or choose Widget in a saved app. Use Copy for Widget, then click Import list on the checklist. Floating cards open separately.",
  ],
  [
    "How does Origami choose sources?",
    "Enable Suggest from Open Titles in the menu bar for local suggestions. When you open the notch, Origami looks for connections between your selection and the titles of open items. A +1 means one related source is available. You can review or deselect it before sending anything. Choose up to 12 sources.",
  ],
  ["Can I change an app later?", "Your apps are saved in your library. Ask for a new layout, add a page or refresh the original sources to check for changes."],
  [
    "What’s free?",
    "Try the examples here without signing in. A free account includes 15 app builds, 20 searches, 200 page reads and 40 changes per rolling 24 hours. Interacting with an existing app doesn't spend your allowance.",
  ],
  [
    "Who can see my apps?",
    "Apps are private until you create a link. Anyone with the link can see the app, its values, source details and quoted passages. Your personal interactions stay private. Stop sharing to revoke the link.",
  ],
];

export default async function Landing() {
  const { data } = await (await serverClient()).auth.getClaims();
  const signedIn = Boolean(data?.claims);
  return (
    <div id="top" className="min-h-dvh">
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
          <ThemeButton />
          <Button asChild className="rounded-full px-3 sm:px-5">
            <Link href={signedIn ? "/app" : "/login"}>{signedIn ? "Open Origami" : "Sign in"}</Link>
          </Button>
        </nav>
      </header>
      <main className="px-4 sm:px-8">
        <Playground />
        <section id="questions" className="mx-auto max-w-[720px] py-20">
          <h2 className="mb-6 text-3xl tracking-tight">Questions</h2>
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

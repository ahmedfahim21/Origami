"use client";

import { ArrowUpRight, Check, ChevronRight, Clock3, GraduationCap, Laptop, MapPin, Minus, Plus, RotateCcw } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { DEMO_CODE, DEMO_DATA } from "@/lib/demo";
import { Maker, PaperStack } from "../maker";
import { SandboxApp, type SourceClick } from "../sandbox-app";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const samples = [
  {
    name: "Trip planner",
    icon: MapPin,
    request: "Plan three days in Kyoto with temples, walks and food stops. Let me change the start time and check off stops.",
  },
  { name: "Laptop finder", icon: Laptop, request: "Compare laptops under ₹1 lakh for college. Let me rank them by battery, weight and price." },
  {
    name: "Study quiz",
    icon: GraduationCap,
    request: "Teach me useful Japanese phrases for a trip with a multiple-choice quiz. Explain mistakes and keep score.",
  },
];

const days = [
  ["Higashiyama", "Kiyomizu-dera temple", "Wander Sannenzaka", "Lunch in Gion", "Walk along the Kamo River"],
  ["Arashiyama", "Bamboo grove", "Tenryu-ji gardens", "Soba by the river", "Cross Togetsukyo Bridge"],
  ["Central Kyoto", "Nijo Castle", "Browse Nishiki Market", "Try Kyoto street food", "Teramachi shopping arcade"],
];
const times = [0, 90, 180, 270];
function Trip() {
  const [day, setDay] = useState(0);
  const [starts, setStarts] = useState([540, 480, 570]);
  const [done, setDone] = useState<string[]>([]);
  const shift = (by: number) => setStarts(starts.map((n, i) => (i === day ? n + by : n)));
  return (
    <div className="grid sm:grid-cols-[43%_1fr]">
      <div className="relative min-h-44 overflow-hidden rounded-2xl sm:min-h-80">
        <Image
          priority
          fill
          sizes="(max-width:640px) 94vw, 430px"
          src="/kyoto.webp"
          alt="A folded-paper Kyoto street lined with cherry trees"
          className="object-cover"
        />
      </div>
      <div className="min-w-0 px-2 pt-5 pb-2 sm:px-7 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[26px] tracking-tight">3 days in Kyoto</h3>
          <span className="text-xs text-muted-foreground tabular-nums">{done.length} / 12 visited</span>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-1">
          {days.map(([name], i) => (
            <button
              key={name}
              aria-pressed={day === i}
              onClick={() => setDay(i)}
              className="rounded-full px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted aria-pressed:bg-peach aria-pressed:text-peach-ink"
            >
              Day {i + 1}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-1 text-sm">
            <Button variant="ghost" size="icon-sm" aria-label="Start 30 minutes earlier" disabled={starts[day] <= 360} onClick={() => shift(-30)}>
              <Minus />
            </Button>
            <Clock3 className="size-4" aria-label="Start time" />
            <Button variant="ghost" size="icon-sm" aria-label="Start 30 minutes later" disabled={starts[day] >= 840} onClick={() => shift(30)}>
              <Plus />
            </Button>
          </div>
        </div>
        <ol className="mt-4 divide-y border-t" aria-label={days[day][0]} aria-live="polite">
          {days[day].slice(1).map((stop, i) => {
            const minutes = starts[day] + times[i];
            const visited = done.includes(stop);
            return (
              <li key={stop}>
                <button
                  className="flex min-h-12 w-full items-center gap-3 py-2 text-left text-[15px] hover:text-muted-foreground"
                  aria-pressed={visited}
                  onClick={() => setDone(visited ? done.filter((s) => s !== stop) : [...done, stop])}
                >
                  <span className="w-12 shrink-0 text-sm text-muted-foreground tabular-nums">
                    {String(Math.floor(minutes / 60)).padStart(2, "0")}:{String(minutes % 60).padStart(2, "0")}
                  </span>
                  <span className={visited ? "text-muted-foreground line-through" : ""}>{stop}</span>
                  <span
                    className="ml-auto grid size-5 shrink-0 place-items-center rounded-full border border-muted-foreground/50 aria-checked:border-transparent aria-checked:bg-mint aria-checked:text-mint-ink"
                    aria-checked={visited}
                    role="checkbox"
                    aria-label="Visited"
                  >
                    {visited && <Check className="size-3.5" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

const quiz = [
  { word: "ありがとう", sound: "Arigatō", choices: ["Hello", "Thank you", "Good night"], answer: 1 },
  { word: "すみません", sound: "Sumimasen", choices: ["Excuse me", "Good morning", "See you"], answer: 0 },
  { word: "いくらですか", sound: "Ikura desu ka?", choices: ["What time is it?", "Where is it?", "How much is it?"], answer: 2 },
];
function Quiz() {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const q = quiz[index];
  return (
    <div className="grid sm:grid-cols-[43%_1fr]">
      <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl bg-lavender p-5 text-lavender-ink sm:min-h-80">
        <span lang="ja" className="text-4xl">
          {q ? q.word : score + " / " + quiz.length}
        </span>
        <span className="text-lg">{q ? q.sound : "Correct answers"}</span>
      </div>
      <div className="flex flex-col justify-center gap-3 p-5 sm:p-8">
        {q ? (
          <>
            <span className="text-sm text-muted-foreground">
              Question {index + 1} of {quiz.length} · {score} correct
            </span>
            <h3 className="text-2xl tracking-tight">What does this mean?</h3>
            {q.choices.map((choice, i) => (
              <button
                key={choice}
                disabled={picked !== null}
                onClick={() => {
                  setPicked(i);
                  if (i === q.answer) setScore(score + 1);
                }}
                className={
                  "flex items-center justify-between rounded-xl border px-4 py-2.5 text-left enabled:hover:bg-muted " +
                  (picked === null ? "" : i === q.answer ? "bg-mint text-mint-ink" : i === picked ? "bg-strawberry text-strawberry-ink" : "")
                }
              >
                {choice}
                {picked !== null && i === q.answer && <Check className="size-4" />}
              </button>
            ))}
            {picked !== null && (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span role="status">{picked === q.answer ? "Correct!" : "Answer — " + q.choices[q.answer]}</span>
                <Button
                  size="sm"
                  onClick={() => {
                    setIndex(index + 1);
                    setPicked(null);
                  }}
                >
                  {index === quiz.length - 1 ? "Finish" : "Next"}
                  <ChevronRight />
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <h3 className="text-2xl">Quiz complete</h3>
            <Button
              onClick={() => {
                setIndex(0);
                setScore(0);
              }}
            >
              <RotateCcw />
              Try again
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function Ranker() {
  const [saved, setSaved] = useState<Record<string, unknown>>({});
  const [source, setSource] = useState<SourceClick | null>(null);
  return (
    <>
      <SandboxApp code={DEMO_CODE} data={DEMO_DATA} saved={saved} save={(k, v) => setSaved((s) => ({ ...s, [k]: v }))} openSource={setSource} />
      <Dialog
        open={!!source}
        onOpenChange={(open) => {
          if (!open) setSource(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sample source · {source?.value}</DialogTitle>
            <DialogDescription>{DEMO_DATA.tabs.find((t) => t.url === source?.url)?.title} · Illustrative specs</DialogDescription>
          </DialogHeader>
          <blockquote className="border-l-2 pl-4">“{source?.quote}”</blockquote>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Playground({ signedIn }: { signedIn: boolean }) {
  const [active, setActive] = useState(0);
  const [seed, setSeed] = useState({ text: "", key: 0 });
  return (
    <>
      <div className="mx-auto flex max-w-4xl flex-col items-center gap-4 pt-8 text-center sm:pt-12">
        <PaperStack />
        <h1 className="text-[clamp(2.6rem,5vw,4.1rem)] leading-[1.04] tracking-[-.057em] text-balance">Turn your screen into tools.</h1>
        <p className="max-w-xl text-base text-balance text-muted-foreground sm:text-lg">
          Use the Mac notch to turn a selection, window or screenshot into an interactive app. On the web, start with a goal or links.
        </p>
      </div>
      <div className="mt-7">
        <Maker key={seed.key} initial={seed.text} signedIn={signedIn} />
      </div>
      <section id="examples" aria-label="Interactive examples" className="mx-auto mt-12 max-w-[960px] scroll-mt-8 sm:mt-16">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg tracking-tight sm:text-xl">Try an example</h2>
          <div className="flex max-w-full flex-wrap items-center gap-1">
            {samples.map(({ name, icon: Icon }, i) => (
              <button
                key={name}
                onClick={() => setActive(i)}
                aria-pressed={active === i}
                className="flex items-center gap-1.5 rounded-full px-2.5 py-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground sm:px-4 sm:text-sm"
              >
                <Icon className="hidden size-4 min-[400px]:block" />
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-[26px] border bg-card p-2 shadow-[0_5px_24px_#00000006] sm:p-3">
          <div hidden={active !== 0}>
            <Trip />
          </div>
          {active === 1 && <Ranker />}
          <div hidden={active !== 2}>
            <Quiz />
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 px-2 text-sm">
          <span className="text-muted-foreground">Sample data</span>
          <Button
            variant="ghost"
            onClick={() => {
              setSeed({ text: samples[active].request, key: seed.key + 1 });
              document.getElementById("maker")?.scrollIntoView({ block: "center" });
            }}
          >
            Use this prompt <ArrowUpRight />
          </Button>
        </div>
      </section>
    </>
  );
}

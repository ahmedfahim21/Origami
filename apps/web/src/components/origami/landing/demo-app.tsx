"use client";

import { ArrowUpRight, PanelsTopLeft, Check, ChevronRight, Clock3, GraduationCap, Languages, Smartphone, MapPin, Minus, Plus, RotateCcw } from "lucide-react";
import { Completion, topics } from "./mac-film";
import film from "./mac-film.module.css";
import styles from "./paper.module.css";
import Image from "next/image";
import { useState } from "react";
import { DEMO_CODE, DEMO_DATA, offerInPaise } from "@/lib/demo";
import { LiveWorkspace } from "../workspace";
import { SandboxApp } from "../sandbox-app";
import { addColumn, readDecision, removeColumn } from "@/lib/client/decision";
import { ComparisonColumns, ResultPin } from "../decision";
import { openWebSource } from "../sources-sheet";
import { Button } from "@/components/ui/button";

const samples = [
  { name: "Jaipur", tint: "bg-strawberry", icon: MapPin, shot: "trip", title: "Plan three days in Jaipur", context: "Your train tickets and travel guides become an itinerary. Shift a day’s start time or tick off a stop.", sources: "Jaipur tourism pages, an Amer Fort guide and train tickets", action: "Plan each day", App: Trip },
  { name: "Phones", tint: "bg-blueberry", icon: Smartphone, shot: "phones", title: "Which phone is the better deal?", context: "Compare Apple and Samsung specs. Enter two Amazon.in offers after discounts to see how much you’d save.", sources: "Apple India, Samsung India and two Amazon.in offers", action: "Compare phones", App: Phones },
  { name: "Colleges", tint: "bg-mint", icon: GraduationCap, shot: "colleges", title: "Find the right college for you", context: "Weigh branch, budget and location for IIT Madras, NIT Trichy and BITS Pilani. The ratings are examples you can change.", sources: "IIT Madras, NIT Trichy, BITS Pilani and JoSAA", action: "Compare colleges", App: Ranker },
  { name: "Kannada", tint: "bg-lemon", icon: Languages, shot: "kannada", title: "Practise Kannada at the market", context: "Turn a phrasebook and a Bengaluru shopping guide into a three-question quiz. Pick the English meaning.", sources: "Two Kannada vocabulary guides and a Bengaluru market guide", action: "Quiz me", App: Quiz },
  { name: "Widget", tint: "bg-lavender", icon: PanelsTopLeft, shot: "compose", title: "Keep a list or follow a plan", context: "Turn a selection in Notes into a checklist with ⌃⌥W. Or link a widget to a study plan and watch it change as you work.", sources: "The Jaipur packing list from Notes", action: null, App: WidgetExample },
];

const days = [
  ["Pink City", "Hawa Mahal", "Explore City Palace", "Lunch near Tripolia Gate", "Walk through Johari Bazaar"],
  ["Amer", "Explore Amer Fort", "Visit Panna Meena ka Kund", "Lunch in Amer", "Jal Mahal lakeside walk"],
  ["Arts and crafts", "Albert Hall Museum", "Block prints at Bapu Bazaar", "Try a pyaaz kachori", "Browse MI Road"],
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
          unoptimized
          fill
          sizes="(max-width:640px) 94vw, 430px"
          src="/art/jaipur.webp"
          alt="A paper auto-rickshaw outside Hawa Mahal in Jaipur"
          className="object-cover"
        />
      </div>
      <div className="min-w-0 px-2 pt-5 pb-2 sm:px-7 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[26px] tracking-tight">{days[day][0]}</h3>
          <span className="text-xs text-muted-foreground tabular-nums">{done.length} / 12 visited</span>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-1">
          {days.map(([name], i) => (
            <button
              key={name}
              aria-pressed={day === i}
              onClick={() => setDay(i)}
              className="rounded-full px-3 py-2 text-sm text-muted-foreground hover:bg-muted aria-pressed:bg-lavender aria-pressed:text-lavender-ink"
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
  { word: "ಧನ್ಯವಾದಗಳು", sound: "Dhanyavādagalu", choices: ["Hello", "Thank you", "Good night"], answer: 1 },
  { word: "ನೀರು ಬೇಕು", sound: "Nīru bēku", choices: ["I need water", "Good morning", "See you"], answer: 0 },
  { word: "ಇದು ಎಷ್ಟು?", sound: "Idu eshtu?", choices: ["What time is it?", "Where is it?", "How much is this?"], answer: 2 },
];
function Quiz() {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const q = quiz[index];
  return (
    <div className="grid sm:grid-cols-[43%_1fr]">
      <div className="flex flex-col items-center gap-3 overflow-hidden rounded-2xl bg-lavender pb-6 text-lavender-ink">
        <div className="relative mb-3 h-40 w-full sm:min-h-48 sm:flex-1">
          <Image src="/art/market.webp" alt="A shopper at a vegetable market" fill sizes="420px" className="object-cover" />
        </div>
        <span lang={q ? "kn" : "en"} className="text-3xl">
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
            <div className="flex min-h-11 items-center justify-between gap-2 text-sm">
                <span role="status">{picked === null ? "" : picked === q.answer ? "Correct!" : "Answer — " + q.choices[q.answer]}</span>
                {picked !== null && (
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
                )}
              </div>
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
  const [decision, setDecision] = useState(() => readDecision({}));
  const label = "commute time";
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ResultPin decision={decision} update={setDecision} data={DEMO_DATA} />
        {decision.columns.length ?
          <div className="flex items-center gap-2 text-sm" role="status">
            <span className="text-muted-foreground">Added: {label}</span>
            <Button size="sm" variant="ghost" onClick={() => setDecision(removeColumn(decision, label))}><RotateCcw /> Undo</Button>
          </div> :
          <Button size="sm" variant="secondary" onClick={() => setDecision(addColumn(decision, label))}><Plus /> Add commute time</Button>}
      </div>
      <ComparisonColumns demo decision={decision} update={setDecision} data={DEMO_DATA} />
      <SandboxApp example="colleges" code={DEMO_CODE} data={DEMO_DATA} saved={saved} save={(k, v) => setSaved((s) => ({ ...s, [k]: v }))} openSource={openWebSource} />
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer py-3 text-muted-foreground">Sort and copy the original ratings</summary>
        <LiveWorkspace data={DEMO_DATA} />
      </details>
    </>
  );
}

const phones = [
  { name: "iPhone 16", width: 71.6, weight: 170, specs: "https://www.apple.com/in/iphone-16/specs/" },
  { name: "Galaxy S25", width: 70.5, weight: 162, specs: "https://www.samsung.com/in/business/smartphones/galaxy-s/galaxy-s25-sm-s931bzsqins/" },
];

function Phones() {
  const [metric, setMetric] = useState<"weight" | "width" | "price">("weight");
  const [offers, setOffers] = useState(["", ""]);
  const prices = offers.map(offerInPaise);
  const valid = prices.every(p => p !== null);
  const axis = metric === "price" && !valid ? "weight" : metric;
  const amounts = phones.map((phone, i) => axis === "price" ? Number(prices[i]) / 100 : phone[axis]);
  const maximum = Math.max(...amounts);
  const delta = valid ? Math.abs(prices[0] - prices[1]) / 100 : 0;
  return (
    <div className="grid gap-4 p-2 sm:grid-cols-2 sm:p-4">
      <section className="grid items-stretch overflow-hidden rounded-2xl border sm:col-span-2 sm:grid-cols-[32%_1fr]" aria-label="Phone comparison">
        <div className="relative min-h-28">
          <Image fill sizes="320px" alt="" src="/art/technology.webp" className="object-cover" />
        </div>
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xl tracking-tight">Side by side</h3>
            <div className="flex rounded-xl bg-muted p-1 text-xs">
              {(["weight", "width", "price"] as const).map(key =>
                <button key={key} onClick={() => setMetric(key)} aria-pressed={key === axis}
                  disabled={key === "price" && !valid} title={key === "price" && !valid ? "Enter both offers below" : undefined}
                  className="rounded-lg px-3 py-2 capitalize aria-pressed:bg-card aria-pressed:shadow-sm disabled:opacity-45">{key}</button>)}
            </div>
          </div>
          {phones.map((phone, i) => {
            const value = amounts[i];
            const label = axis === "price" ? "₹" + value.toLocaleString("en-IN") : value + (axis === "weight" ? " g" : " mm");
            return <div key={phone.name}>
              <div className="mb-2 flex justify-between text-sm"><span>{phone.name}</span><span className="tabular-nums">{label}</span></div>
              <div role="meter" aria-label={phone.name + " " + axis} aria-valuenow={value} aria-valuetext={label} aria-valuemin={0} aria-valuemax={maximum}
                className="h-3 overflow-hidden rounded-full bg-muted">
                <div className={"h-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-200 " + (i ? "bg-chart-2" : "bg-chart-1")}
                  style={{ transform: "scaleX(" + value / maximum + ")" }} />
              </div>
            </div>;
          })}
        </div>
      </section>
      {phones.map((phone, i) => (
        <section key={phone.name} className="rounded-2xl bg-muted/60 p-5 sm:p-6">
          <p className="text-sm text-muted-foreground">{i === 0 ? "Apple" : "Samsung"}</p>
          <h3 className="mt-1 text-2xl tracking-tight">{phone.name}</h3>
          <p className="mt-2 text-sm tabular-nums">{phone.weight} g · {phone.width} mm wide</p>
          <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs">
            <a href={phone.specs} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4">Official specs <ArrowUpRight className="size-3" /></a>
            <a href={"https://www.amazon.in/s?k=" + encodeURIComponent(phone.name + " 256GB")} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4">Amazon.in offers <ArrowUpRight className="size-3" /></a>
          </div>
          <label className="mt-6 block text-sm">
            Your final price for 256 GB
            <span className="mt-2 flex items-center gap-2 rounded-xl border bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
              ₹ <input className="h-11 w-full min-w-0 bg-transparent tabular-nums outline-none" inputMode="decimal" aria-label={phone.name + " offer in rupees"} placeholder="Enter offer" maxLength={16}
                value={offers[i]} onChange={e => {
                  const next = offers.map((v, index) => index === i ? e.target.value : v);
                  setOffers(next);
                  if (!valid && next.every(value => offerInPaise(value) !== null)) setMetric("price");
                }} />
            </span>
            {offers[i] && prices[i] === null && <span className="mt-1 block text-xs text-destructive">Enter a price like ₹64,999.</span>}
          </label>
        </section>
      ))}
      <p aria-live="polite" className="rounded-xl bg-blueberry px-5 py-4 text-blueberry-ink sm:col-span-2">
        {valid ? delta ? phones[prices[0] < prices[1] ? 0 : 1].name + " saves you ₹" + delta.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(delta) ? 0 : 2, maximumFractionDigits: 2 }) + "." : "Both offers cost the same." :
          "Enter both offers after exchange and card discounts to see the difference."}
      </p>
    </div>
  );
}

const packing = ["Download train tickets", "Charge the power bank", "Pack walking shoes", "Check in at the hotel"];
function WidgetExample() {
  const [checked, setChecked] = useState([0]);
  const [study, setStudy] = useState(false);
  const [completed, setCompleted] = useState([0]);
  return <>
    <div className="mb-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Widget example">
      <Button size="sm" variant={study ? "ghost" : "secondary"} aria-pressed={!study} onClick={() => setStudy(false)}>Checklist</Button>
      <Button size="sm" variant={study ? "secondary" : "ghost"} aria-pressed={study} onClick={() => setStudy(true)}>Linked progress</Button>
    </div>
    {study ? <div className="grid min-h-96 place-content-center items-center gap-6 rounded-2xl bg-[#e9e6fa] p-4 md:grid-cols-[minmax(0,360px)_minmax(0,338px)] md:gap-10 md:p-8">
      <section className="rounded-3xl bg-white p-5 text-neutral-900 shadow-sm">
        <h3 className="mb-2 text-lg tracking-tight">Three days of interview prep</h3>
        {topics.map(([topic, task], index) => <label key={topic} className="flex cursor-pointer items-center gap-3 border-t border-black/10 py-3 text-sm">
          <input type="checkbox" className="size-5 shrink-0 accent-indigo-700" checked={completed.includes(index)}
            onChange={event => setCompleted(event.target.checked ? [...completed, index] : completed.filter(day => day !== index))}/>
          <span>{topic}<small className="block text-neutral-600">{task}</small></span>
        </label>)}
      </section>
      <figure className={film.preview}>
        <div role="status" aria-atomic="true"><Completion count={completed.length}/></div>
        <figcaption className="mt-4 text-center text-sm text-indigo-950">Tick a day to preview the change. On your Mac, the widget follows saved progress when macOS refreshes.</figcaption>
      </figure>
    </div> : <div className="relative grid min-h-96 place-items-center overflow-hidden rounded-2xl p-4">
    <Image fill src="/art/jaipur.webp" sizes="(max-width: 1100px) 98vw, 1030px" alt="" className="object-cover" />
    <section className="relative w-full max-w-[356px] rounded-[20px] bg-neutral-900 p-5 text-white shadow-xl">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg tracking-tight">Jaipur weekend</h3>
        <span role="status" className="text-sm text-neutral-300 tabular-nums">{checked.length} of {packing.length}</span>
      </div>
      <div className="mt-4 mb-2 h-1.5 overflow-hidden rounded-full bg-white/15">
        <div style={{ transform: 'scaleX(' + checked.length / packing.length + ')' }} className="h-full origin-left rounded-full bg-blue-400 motion-safe:transition-transform motion-safe:duration-200" />
      </div>
      <div className="divide-y divide-white/10">
        {packing.map((item, i) => <label key={item} className="flex cursor-pointer items-center gap-3 py-3 text-sm">
          <input type="checkbox" className="size-4 accent-blue-400" checked={checked.includes(i)}
            onChange={e => setChecked(e.target.checked ? [...checked, i] : checked.filter(j => i !== j))} />
          <span className={checked.includes(i) ? "text-neutral-400 line-through" : ""}>{item}</span>
        </label>)}
      </div>
      <button className="mt-2 text-sm text-blue-300 hover:underline disabled:text-neutral-500" disabled={!checked.length} onClick={() => setChecked([])}>Reset checklist</button>
    </section>
  </div>}
  </>;
}

export function Playground({ example }: { example?: string }) {
  const initial = Math.max(0, samples.findIndex(sample => sample.name.toLowerCase() === example));
  const [active, setActive] = useState(initial);
  const [visited, setVisited] = useState(() => new Set([initial]));
  const sample = samples[active];
  return (
    <section id="examples" aria-label="Interactive examples" className="mx-auto max-w-[1060px] scroll-mt-6 pt-4">
      <div role="group" aria-label="Choose an example" className={styles.dock}>
        {samples.map(({ name, icon: Icon, tint }, i) => (
          <button key={name} data-press onClick={() => { setActive(i); setVisited(previous => new Set(previous).add(i)); }}
            aria-pressed={active === i} aria-controls="sample-app">
            <Icon className={tint}/>{name}
          </button>
        ))}
      </div>
      <div id="sample-app" className="rounded-[30px] border border-black/10 bg-card p-2 text-card-foreground shadow-[0_12px_40px_-12px_#1520391a,0_2px_4px_#15203908] sm:p-3 dark:border-white/15">
        <div key={sample.shot} className="flex flex-wrap items-center justify-between gap-3 px-3 py-4 sm:px-5 sm:py-5">
          <div aria-live="polite" className="max-w-[680px]">
            <h2 className="text-2xl tracking-tight">{sample.title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{sample.context}</p>
          </div>
          <details className="group w-full sm:w-auto sm:open:w-full">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full border px-3 py-2 text-sm hover:bg-muted [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">{!sample.action ? "See the original list" : "What was open?"}</span><span className="hidden group-open:inline">Hide preview</span>
              <ChevronRight size={15} className="group-open:rotate-90"/>
            </summary>
            <figure className="mt-3 rounded-2xl bg-muted text-center">
              <Image unoptimized width={1120} height={810} src={"/guide/" + sample.shot + ".webp"} alt={sample.sources}
                className="mx-auto h-auto max-w-[min(100%,480px)] drop-shadow-lg" />
              <figcaption className="p-4 text-sm">{!sample.action
                ? "With the packing list selected in Notes, ⌃⌥W opened this checklist on the Mac."
                : sample.sources + " were open. Origami suggested “" + sample.action + "” in the notch."}</figcaption>
            </figure>
          </details>
        </div>
        {samples.map(({ App, name }, i) => visited.has(i) &&
          <div key={name} hidden={active !== i} className={visited.size > 1 ? styles.result : undefined}><App /></div>)}
      </div>
    </section>
  );
}

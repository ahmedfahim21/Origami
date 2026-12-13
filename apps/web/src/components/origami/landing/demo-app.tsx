"use client";

import { ArrowUpRight, PanelsTopLeft, Check, ChevronRight, Clock3, GraduationCap, Languages, Smartphone, MapPin, Minus, Plus, RotateCcw } from "lucide-react";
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
  { name: "Widget", icon: PanelsTopLeft, shot: "compose", title: "A checklist from Notes", context: "Select a packing list in Notes and press ⌃⌥W. Edit the list, preview the layout and publish to a slot. Add that slot in Edit Widgets → Origami.", action: "Desktop widget…" },
  { name: "Phones", icon: Smartphone, shot: "phones", title: "Which phone fits my budget?", context: "Apple India and Samsung India specs, plus two Amazon.in offers.", action: "Compare phones" },
  { name: "Colleges", icon: GraduationCap, shot: "colleges", title: "Which branch would I choose?", context: "IIT Madras, NIT Trichy, BITS Pilani and JoSAA tabs.", action: "Compare colleges" },
  { name: "Jaipur", icon: MapPin, shot: "trip", title: "Three days in Jaipur", context: "Tourism pages, a bazaar guide and train tickets.", action: "Plan each day" },
  { name: "Kannada", icon: Languages, shot: "kannada", title: "Kannada at the market", context: "A phrasebook and a Bengaluru shopping guide.", action: "Quiz me" },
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
          priority
          fill
          sizes="(max-width:640px) 94vw, 430px"
          src="/art/jaipur.webp"
          alt="A paper auto-rickshaw outside Hawa Mahal in Jaipur"
          className="object-cover"
        />
      </div>
      <div className="min-w-0 px-2 pt-5 pb-2 sm:px-7 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[26px] tracking-tight">3 days in Jaipur</h3>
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
              Day {i + 1}{day === i && " · " + name}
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
      <div className="flex flex-col items-center gap-3 overflow-hidden rounded-2xl bg-peach pb-6 text-peach-ink">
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
  const [gallery, setGallery] = useState(false);
  return <>
    <div className="mb-3 flex justify-center gap-2" role="group" aria-label="Widget example">
      <Button size="sm" variant={gallery ? "ghost" : "secondary"} aria-pressed={!gallery} onClick={() => setGallery(false)}>Try checklist</Button>
      <Button size="sm" variant={gallery ? "secondary" : "ghost"} aria-pressed={gallery} onClick={() => setGallery(true)}>Desktop layouts</Button>
    </div>
    {gallery ? <figure className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
      <Image src="/guide/snapshot.webp" width={1492} height={772} unoptimized className="mx-auto w-full max-w-[840px] rounded-2xl"
        alt="Native previews showing a Bengaluru rent comparison, rent and metro values, interview progress and a trip countdown" />
      <figcaption className="mx-auto max-w-xl px-3 py-4 text-center text-sm text-muted-foreground">
        Six slots, each available in four sizes. Link prices to saved results or keep a snapshot. Sample data shown.
      </figcaption>
    </figure> : <div className="relative grid min-h-96 place-items-center overflow-hidden rounded-2xl p-4">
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

export function Playground() {
  const [active, setActive] = useState(1);
  const [visited, setVisited] = useState(() => new Set([active]));
  const sample = samples[active];
  return (
    <>
      <section className="mx-auto grid max-w-[1100px] items-center gap-8 pt-8 pb-12 sm:pt-14 lg:grid-cols-[.88fr_1.12fr] lg:gap-12 lg:pb-20">
        <div className="max-w-xl">
          <h1 className="text-[clamp(2.8rem,5.1vw,4.6rem)] leading-[1.01] tracking-[-.065em] text-balance">Make a tool from what’s open.</h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-pretty text-muted-foreground">
            Select text in Notes, a PDF in Preview or a few tabs. Your Mac’s notch suggests what to make. Build and edit in a Mac workspace, then keep a widget on your desktop.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button asChild size="lg" className="rounded-full"><a href="/docs">Set up on Mac <ArrowUpRight /></a></Button>
            <Button asChild size="lg" variant="outline" className="rounded-full"><a href="#examples">Try the examples</a></Button>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">Already running? Press <kbd className="rounded-md border bg-card px-2 py-1 font-sans text-foreground">⌃ ⌥ Space</kbd></p>
        </div>
        <div className="relative mx-auto aspect-[1.28] w-full max-w-[640px] overflow-hidden rounded-[28px] bg-muted">
          <Image src="/art/study.webp" priority fill alt="" className="object-cover" sizes="(max-width: 800px) 95vw, 600px" />
          <Image src="/guide/suggest.webp" priority unoptimized width={1120} height={810} alt="The Mac notch suggests a study plan from selected text in Notes and a related interview guide in Preview"
            className="absolute top-0 left-1/2 h-auto w-[85%] -translate-x-1/2 drop-shadow-xl" />
        </div>
      </section>

      <section id="examples" aria-label="Interactive examples" className="mx-auto max-w-[1060px] scroll-mt-6 border-t pt-9">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-3xl tracking-tight">Try a workflow</h2>
          <div className="flex flex-wrap gap-1 rounded-2xl bg-muted p-1">
            {samples.map(({ name, icon: Icon }, i) => (
              <button key={name} data-press onClick={() => { setActive(i); setVisited(previous => new Set(previous).add(i)); }} aria-pressed={active === i}
                className="flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-xs text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm sm:px-4 sm:text-sm">
                <Icon className="hidden size-4 sm:block" />{name}
              </button>
            ))}
          </div>
        </div>
        <div key={sample.shot} className="mb-4 grid items-center gap-5 rounded-3xl bg-muted/60 px-5 pb-5 sm:grid-cols-[1fr_46%] sm:gap-9 sm:px-8">
          <div className="order-last sm:order-first sm:pt-5">
            <p className="text-xs text-muted-foreground">Example Mac setup</p>
            <h3 className="mt-2 text-2xl tracking-tight">{sample.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{sample.context}</p>
            <p className="mt-4 text-sm">Choose “{sample.action}” in the notch.</p>
          </div>
          <div className="relative aspect-[1.52]">
            <Image unoptimized fill src={"/guide/" + sample.shot + ".webp"} alt={sample.context} className="object-contain object-top motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150" />
          </div>
        </div>
        <div className="rounded-[26px] border bg-card p-2 shadow-sm sm:p-3">
          {visited.has(0) && <div hidden={active !== 0}><WidgetExample /></div>}
          {visited.has(1) && <div hidden={active !== 1}><Phones /></div>}
          {visited.has(2) && <div hidden={active !== 2}><Ranker /></div>}
          {visited.has(3) && <div hidden={active !== 3}><Trip /></div>}
          {visited.has(4) && <div hidden={active !== 4}><Quiz /></div>}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-[1060px] border-t pt-10">
        <h2 className="text-3xl tracking-tight">Back on your Mac</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          {[
            { shot: "plan", title: "Reopen from the notch", text: "Select interview notes and a PDF, then choose Make a study plan. Edit the schedule in a Mac workspace. For a quick look, choose Preview in notch from the clock menu." },
            { shot: "review", title: "Compare two things at once", text: "See rent and walking time together. Pick other columns, change the order or open Table to edit your shortlist before exporting." },
            { shot: "snapshot", title: "Give each decision its own widget", text: "Choose Desktop widget in the toolbar. Link a rent comparison, keep your progress or count down to a trip. Add the matching slot in Edit Widgets → Origami." },
            { shot: "focus", title: "Start a focus session", text: "Add Origami Focus from Edit Widgets. Set a subject and duration, then start or stop your timer on the desktop." },
          ].map(({ shot, title, text }) => (
            <article key={shot}>
              <div className="relative aspect-[1.5] overflow-hidden rounded-3xl bg-lavender">
                <Image fill sizes="500px" src={shot === "plan" || shot === "focus" ? "/art/study.webp" : "/art/bengaluru.webp"} alt="" className="object-cover" />
                <Image width={780} height={620} unoptimized src={"/guide/" + shot + ".webp"} alt={title}
                  className={"absolute left-1/2 h-auto -translate-x-1/2 drop-shadow-lg " + (shot === "plan" ? "top-0 w-[78%]" : shot === "focus" ? "top-1/2 w-[68%] -translate-y-1/2" : "top-1/2 w-[93%] -translate-y-1/2 rounded-xl")} />
              </div>
              <h3 className="mt-4 text-xl tracking-tight">{title}</h3>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{text}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

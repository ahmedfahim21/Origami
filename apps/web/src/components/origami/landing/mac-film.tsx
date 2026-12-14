"use client";

import { SiApple } from "@icons-pack/react-simple-icons";
import { ArrowUp, BatteryFull, Check, CircleCheck, Link2, LoaderCircle, MousePointer2, PanelsTopLeft, Pin, Search, Sparkles, Wifi, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { OrigamiMark } from "@origami/core/kit";
import { frame } from "./film";
import s from "./mac-film.module.css";

const scenes = [
  ["Start with what’s open.", "Scroll to follow a selection in Notes and an interview guide in Preview."],
  ["The notch suggests a study plan.", "⌃⌥Space brings up the suggestion. Both sources are visible before you send them."],
  ["Origami checks the sources.", "The Mac workspace reads your topics and looks for matching practice questions in the PDF."],
  ["Day one comes first.", "Start with arrays and sorting while Origami builds the next two days."],
  ["Your plan is ready.", "Each day has a topic and a practice question. The plan is saved in your library."],
  ["Publish your progress.", "Choose Progress, publish the linked widget, then add its slot once in Edit Widgets."],
  ["One checkmark, two views.", "The first day is complete. The linked widget follows the saved plan when macOS refreshes."],
  ["Completion and Focus.", "One day down. Start a 25-minute session for hash maps with the separate Focus widget."],
];
export const topics = [
  ["Arrays and sorting", "Merge two sorted arrays"],
  ["Hash maps", "Find the first repeated value"],
  ["Graphs", "Trace a breadth-first search"],
];
const sources = [
  { app: "Notes", title: "Notes selection", result: "3 topics" },
  { app: "Preview", title: "Interview guide.pdf", result: "3 questions" },
] as const;
const dock = ["Finder", "Safari", "Notes", "Preview", "Photos", "Music"] as const;

function AppIcon({ app }: { app: typeof dock[number] }) {
  // Native 128px macOS icon resources identify the apps shown in this walkthrough.
  return <Image unoptimized width={128} height={128} src={"/guide/macos/" + app + ".png"} alt=""/>;
}

function Notch() {
  return <div className={s.panel}>
    <div className={s.panelBar}><OrigamiMark/> Origami <Pin/><X/></div>
    <div className={s.request}><Sparkles/> What would you like to create? <ArrowUp/></div>
    <div className={s.suggestion}>Make a study plan <MousePointer2/></div>
    <div className={s.selected}>
      {sources.map(({ app, title }) => <div key={app}>
        <AppIcon app={app}/>{title}<Check/>
      </div>)}
    </div>
  </div>;
}

function TitleBar({ title }: { title: string }) {
  return <div className={s.titlebar}><i/>{title}</div>;
}

export function Completion({ count }: { count: number }) {
  return <div className={s.face}>
    <div>Slot 1 <Link2/> Linked</div>
    <div>
      <div>Interview prep<span>{Math.round(100 * count / topics.length)}%</span><small>{count} of {topics.length} complete</small></div>
      <div className={s.marks} aria-hidden="true">{topics.map(([name], i) =>
        <i key={name} data-filled={i < count}/>)}</div>
    </div>
  </div>;
}

// The same window stays on screen as its data arrives. No capture or AI requests.
function Workspace({ checked, days, saved, done }: { checked: number; days: number; saved: boolean; done: boolean }) {
  const status = !days ? ["Reading Notes", "Reading Interview guide.pdf", "Preparing your plan"][checked]
    : days === 3 ? "Saving to your library" : "Planning day " + (days + 1);
  return <div className={s.workspace}>
    <div className={s.bar}>
      <TitleBar title="Interview prep"/>
      {saved && <span><PanelsTopLeft/> Desktop widget</span>}
    </div>
    <div className={s.body}>
      <div className={s.sidebar}>
        <div><OrigamiMark/> Origami</div>
        <small>Sources</small>
        {sources.map(({ app }) => <div key={app}><AppIcon app={app}/>{app}</div>)}
      </div>
      <div className={s.content}>
        <div className={s.activity}>
          <Image src="/art/study.webp" width={320} height={200} alt="" unoptimized/>
          <div>
            <h3>{saved ? "Study plan" : status}</h3>
            <small>{saved ? (done ? "1" : "0") + " of 3 complete" : days ? days + " of 3 days ready" : checked + " of 2 sources checked"}</small>
            <div className={s.progress}><i style={{ transform: "scaleX(" + (saved ? Number(done) / 3 : days ? days / 3 : checked / 2) + ")" }}/></div>
          </div>
        </div>
        {days === 0 ? <div className={s.sources}>
          {sources.map(({ title, result }, i) =>
            <div key={title}>
              {i < checked ? <CircleCheck/> : i === checked ? <LoaderCircle className="motion-safe:animate-spin"/> : <i/>}
              {title}<small>{i < checked ? result : i === checked ? "Reading…" : "Waiting"}</small>
            </div>)}
        </div> : <div className={s.list}>
          {topics.map(([topic, task], i) => <div key={topic} className={i >= days ? s.pending : undefined}>
            <i>{!i && done && <Check/>}</i>
            <div>{i < days ? topic : "Day " + (i + 1)}<small>{i < days ? task : " "}</small></div>
            {i < days && <span>Day {i + 1}</span>}
          </div>)}
        </div>}
      </div>
    </div>
  </div>;
}

export function MacFilm() {
  const track = useRef<HTMLElement>(null);
  const laptop = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState(() => frame(0, false));
  useEffect(() => {
    const container = track.current!;
    const pinned = laptop.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let last = -1;
    let previous = "";
    function paint() {
      const bounds = container.getBoundingClientRect();
      const screen = pinned.getBoundingClientRect();
      const distance = Math.max(1, bounds.height - screen.height);
      const time = Math.max(0, Math.min(1, (screen.top - bounds.top) / distance));
      if (last === time) return;
      last = time;
      const next = frame(time, motion.matches);
      const { stage, checked, days, ...values } = next;
      // Only refresh the text at milestones. Continuous scroll updates stay in CSS.
      const milestone = [stage, checked, days, next.complete >= .5, next.sync >= .5].join("/");
      if (previous !== milestone) setScene(next);
      previous = milestone;
      for (const [prop, value] of Object.entries(values)) pinned.style.setProperty("--" + prop, String(value));
    }
    function resetMotion() { last = -1; paint(); }
    const observer = new ResizeObserver(paint);
    observer.observe(container);
    observer.observe(pinned);
    motion.addEventListener("change", resetMotion);
    window.addEventListener("scroll", paint, { passive: true });
    paint();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", paint);
      motion.removeEventListener("change", resetMotion);
    };
  }, []);

  const { stage, checked, days } = scene;
  const [title, text] = scenes[stage];
  return <section id="tour" aria-label="How Origami works on Mac" className={s.track} ref={track}>
    <ol className="sr-only">{scenes.map(([title, text]) => <li key={title}>{title} {text}</li>)}</ol>
    <div className={s.pinned} ref={laptop} data-stage={stage}>
      <div aria-hidden="true" className={s.machine}>
        <div className={s.lid}>
          <div className={s.display}>
            <Image fill unoptimized src="/art/travel.webp" alt="" className="object-cover"/>
            <div className={s.menubar}>
              <SiApple/> {stage < 2 ? "Notes" : stage === 7 ? "Finder" : "Origami"} <span>File</span><span>Edit</span><span>View</span>
              <Wifi className="ml-auto"/><BatteryFull/><Search/> 9:41 AM
            </div>
            <div className={s.desktop}>
              <div className={s.pdf}>
                <TitleBar title="Interview guide.pdf"/>
                <div className={s.page}>
                  <Image unoptimized width={450} height={180} src="/art/study.webp" alt=""/>
                  <div>Interview guide</div>
                  <span>Practice questions</span>
                  <ol>{topics.map(([, task]) => <li key={task}>{task}</li>)}</ol>
                </div>
              </div>
              <div className={s.notes}>
                <TitleBar title="Notes"/>
                <div className={s.sheet}>
                  <h3>Interview prep</h3>
                  {topics.map(([topic]) => <span key={topic}>{topic}</span>)}
                </div>
              </div>
            </div>
            <div className={s.notch}/>
            <Notch/>
            <Workspace checked={checked} days={days} saved={stage >= 4} done={scene.complete >= .5}/>
            <div className={s.editor}>
              <div>Desktop widget <small>Medium</small></div>
              <div>Progress</div>
              <Completion count={0}/>
              <div>Linked <span>Publish to Slot 1</span></div>
            </div>
            <div className={s.widget}><Completion count={Number(scene.sync >= .5)}/></div>
            <Image className={s.focus} unoptimized src="/guide/focus.webp" width={192} height={192} alt=""/>
            <div className={s.apps}>
              {dock.map(app => <AppIcon key={app} app={app}/>)}<OrigamiMark/>
            </div>
          </div>
        </div>
        <div className={s.base}/>
      </div>
      <div className={s.captions} aria-hidden="true"><div key={title}><h3>{title}</h3><p>{text}</p></div></div>
      <div className={s.steps} aria-hidden="true">{scenes.map(([name], i) => <i key={name} data-current={stage === i}/>)}</div>
      <a className={s.skip} href="#examples">{stage === scenes.length - 1 ? "Explore examples" : "Skip to examples"} ↓</a>
    </div>
  </section>;
}

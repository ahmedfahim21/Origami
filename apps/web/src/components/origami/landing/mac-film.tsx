"use client";

import Image from "next/image";
import { BatteryFull, CalendarDays, Check, Compass, FileText, Folder, ImageIcon, Music, NotebookText, Sparkles, Wifi } from "lucide-react";
import { OrigamiMark } from "@origami/core/kit";
import { useEffect, useRef } from "react";
import { frame } from "./film";
import s from "./mac-film.module.css";

const scenes = [
  ["Start with what’s open.", "Scroll to turn notes and an interview guide into a study plan."],
  ["Origami spots the connection.", "Press ⌃⌥Space. Review both sources and choose “Make a study plan”."],
  ["Your plan opens in a workspace.", "Check off arrays and sorting. Your plan saves the change."],
  ["Keep progress on your desktop.", "Publish a linked widget and add its slot once in Edit Widgets. It follows your saved plan."],
];

const topics = ["Arrays and sorting", "Hash maps", "Graphs"];

function TitleBar({ title }: { title: string }) {
  return <div className={s.titlebar}><i/>{title}</div>;
}

// A scroll-controlled illustration. No access to local windows, account or generation APIs.
export function MacFilm() {
  const track = useRef<HTMLElement>(null);
  const laptop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = track.current!;
    const pinned = laptop.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let last = -1;
    function paint() {
      const bounds = container.getBoundingClientRect();
      const screen = pinned.getBoundingClientRect();
      const distance = Math.max(1, bounds.height - screen.height);
      const time = Math.max(0, Math.min(1, (screen.top - bounds.top) / distance));
      if (last === time) return;
      last = time;
      const { stage, ...values } = frame(time, motion.matches);
      pinned.dataset.stage = String(stage);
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

  return <section id="tour" aria-label="How Origami works on Mac" className={s.track} ref={track}>
    <ol className="sr-only">{scenes.map(([title, text]) => <li key={title}>{title} {text}</li>)}</ol>
    <div className={s.pinned} ref={laptop} data-stage="0">
      <div aria-hidden="true" className={s.machine}>
        <div className={s.lid}>
          <div className={s.display}>
            <Image fill unoptimized src="/art/travel.webp" alt="" className="object-cover"/>
            <div className={s.menubar}>
              <OrigamiMark className="size-[2.4cqw]"/> Origami <span>File</span><span>Edit</span><span>View</span>
              <Wifi className="ml-auto"/><BatteryFull/> 9:41 AM
            </div>
            <div className={s.desktop}>
              <div className={s.pdf}>
                <TitleBar title="Interview guide.pdf"/>
                <div className={s.page}>
                  <Image unoptimized width={450} height={180} src="/art/study.webp" alt=""/>
                  <div>Interview guide</div>
                  <span>Practice questions</span>
                  <i/><i/><i/>
                </div>
              </div>
              <div className={s.notes}>
                <TitleBar title="Notes"/>
                <div className={s.sheet}>
                  <h3>Interview prep</h3>
                  {topics.map(topic => <span key={topic}>{topic}</span>)}
                </div>
              </div>
            </div>
            <div className={s.notch}/>
            <div className={s.panel}>
              <div className={s.brand}><OrigamiMark/>Origami</div>
              <div className={s.prompt}><Sparkles/> Make a study plan <span>↵</span></div>
              <div className={s.source}><NotebookText/> Notes selection <Check/></div>
              <div className={s.source}><FileText/> Interview guide.pdf <Check/></div>
            </div>
            <div className={s.workspace}>
              <TitleBar title="Interview prep"/>
              <div className={s.plan}>
                <div className={s.cover}>
                  <Image src="/art/study.webp" width={320} height={200} alt="" unoptimized/>
                  <h3>Study plan</h3>
                  <div className={s.progress}><i/></div>
                  <div className={s.count}><span>0 of 3 complete</span><span>1 of 3 complete</span></div>
                </div>
                <div className={s.list}>
                  {topics.map((topic, i) => <div key={topic}>
                    <small>Day {i + 1}</small>
                    <div><i>{!i && <Check/>}</i>{topic}</div>
                  </div>)}
                </div>
              </div>
            </div>
            <div className={s.widget}>
              <div className={s.ring}>33%</div>
              <div>Interview prep<small>1 of 3 complete</small></div>
            </div>
            <div className={s.apps}>
              <Folder/><Compass/><NotebookText/><ImageIcon/><CalendarDays/><Music/><OrigamiMark/>
            </div>
          </div>
        </div>
        <div className={s.base}/>
      </div>
      <div className={s.captions} aria-hidden="true">
        {scenes.map(([title, text]) => <div key={title}><h3>{title}</h3><p>{text}</p></div>)}
      </div>
      <div className={s.steps} aria-hidden="true"><i/><i/><i/><i/></div>
      <a className={s.skip} href="#examples"><span>Skip to examples ↓</span><span>Try the examples ↓</span></a>
    </div>
  </section>;
}

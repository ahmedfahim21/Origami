"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Butterfly, Crane, Fox, Star } from "./paper-art";
import { constrain, type Point } from "./paper-position";
import styles from "./paper.module.css";

const pieces = { fox: Fox, crane: Crane, star: Star, butterfly: Butterfly };
const step: Record<string, Point> = {
  ArrowRight: { x: 16, y: 0 }, ArrowLeft: { x: -16, y: 0 },
  ArrowUp: { x: 0, y: -16 }, ArrowDown: { x: 0, y: 16 },
};
const home = { x: 0, y: 0 };

function Piece({ name, onMove }: { name: keyof typeof pieces; onMove: () => void }) {
  const Art = pieces[name];
  const button = useRef<HTMLButtonElement>(null);
  const position = useRef(home);
  const dragged = useRef(false);
  const gesture = useRef<{ id: number; origin: Point; start: Point } | null>(null);

  function move(target: Point) {
    const el = button.current;
    if (!el?.parentElement) return;
    const point = constrain(target, el, el.parentElement);
    position.current = point;
    el.style.transform = 'translate(' + point.x + 'px,' + point.y + 'px)';
  }

  useEffect(() => {
    const observer = new ResizeObserver(() => move(position.current));
    observer.observe(button.current!.parentElement!);
    return () => observer.disconnect();
  }, []);

  return <button type="button" className={styles.piece + " " + styles[name]} ref={button}
    aria-label={"Paper " + name} aria-describedby="paper-help"
    onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary) return;
      dragged.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      gesture.current = { id: event.pointerId, origin: position.current, start: { x: event.clientX, y: event.clientY } };
    }}
    onPointerMove={event => {
      const drag = gesture.current;
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.start.x;
      const dy = event.clientY - drag.start.y;
      if (!dragged.current && Math.hypot(dx, dy) < 4) return;
      if (!dragged.current) onMove();
      dragged.current = true;
      move({ x: drag.origin.x + dx, y: drag.origin.y + dy });
    }}
    onLostPointerCapture={() => { gesture.current = null; }}
    onPointerCancel={() => { if (gesture.current) move(gesture.current.origin); gesture.current = null; }}
    onKeyDown={event => {
      const delta = step[event.key];
      if (!delta) return;
      event.preventDefault();
      move({ x: position.current.x + delta.x, y: position.current.y + delta.y });
      onMove();
    }}
    onClick={event => {
      if (event.detail && dragged.current) return;
      if (position.current.x || position.current.y) {
        move(home);
      } else {
        move({ x: name === "fox" || name === "star" ? 20 : -20, y: name === "fox" || name === "butterfly" ? -18 : 18 });
        onMove();
      }
    }}
  >
    <span><Art /></span>
  </button>;
}

export function PaperScene() {
  const [paused, setPaused] = useState(false);
  const [moved, setMoved] = useState(false);
  const [round, setRound] = useState(0);
  return <>
    <div className={styles.stage} data-paused={paused}>
      <svg className={styles.trail} viewBox="0 0 1200 440" preserveAspectRatio="none" aria-hidden="true">
        <path d="M-10 195C115 225 84 77 156 143S249 105 194 70"/>
        <path d="M1250 65Q1180 89 1164 131M1098 342C1059 372 961 327 999 302S1043 377 911 398"/>
      </svg>
      {!moved && <span aria-hidden="true" className={styles.hint}>↖ Drag me</span>}
      {(Object.keys(pieces) as (keyof typeof pieces)[]).map(name =>
        <Piece key={name + round} name={name} onMove={() => setMoved(true)} />)}
    </div>
    <div className={styles.controls}>
      <span id="paper-help" className="sr-only">Drag or use arrow keys to move. Press Enter to nudge a piece or return it to the start.</span>
      {moved && <button aria-label="Reset paper pieces" title="Reset paper pieces" onClick={() => {
        setRound(round + 1);
        setMoved(false);
      }}><RotateCcw size={15}/></button>}
      <button className="motion-reduce:hidden" aria-label={paused ? "Play animations" : "Pause animations"}
        title={paused ? "Play animations" : "Pause animations"} onClick={() => setPaused(!paused)}>
        {paused ? <Play size={15}/> : <Pause size={15}/>}
      </button>
    </div>
  </>;
}

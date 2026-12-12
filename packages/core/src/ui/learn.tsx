"use client";

import { defineComponent } from "@openuidev/react-lang";
import { cn } from "cn";
import { ArrowLeft, ArrowRight, Check, RotateCcw, X } from "lucide-react";
import { useState } from "react";

import { FlashcardsSpec, QuizSpec, TimelineSpec } from "../openui/specs";
import { idOf, ItemName, Part, RichText, useApp, useSaved } from "./context";
import { Button } from "./kit/button";

export const Quiz = defineComponent({
  ...QuizSpec,
  component: function QuizView({ props, statementId }) {
    const { item } = useApp();
    const [picks, setPicks] = useSaved<Record<string, number>>(`Quiz.${statementId}`, {});
    const questions = (props.questions ?? []).map((q, n) => ({ key: idOf(q) ?? String(n), ...q.props }));
    const answered = questions.filter((q) => picks[q.key] !== undefined);
    const right = answered.filter((q) => picks[q.key] === q.answerIndex).length;
    return (
      <Part title="Quiz" aside={<span role="status">{answered.length > 0 && `${right} right of ${answered.length} answered`}</span>}>
        <div className="space-y-6">
          {questions.map((q, n) => {
            const pick = picks[q.key];
            const it = item(q.item);
            return (
              <div key={q.key} className="space-y-2.5">
                <p className="leading-snug">
                  <span className="mr-1 text-muted-foreground tabular-nums">{n + 1}.</span>
                  <RichText text={q.question} />
                </p>
                <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
                  {(q.options ?? []).map((option, o) => {
                    const state = pick === undefined ? null : o === q.answerIndex ? "right" : o === pick ? "wrong" : "faded";
                    return (
                      <Button
                        key={o}
                        variant="outline"
                        className={cn(
                          "h-auto min-h-9 justify-between py-2 text-left font-normal whitespace-normal disabled:opacity-100",
                          state === "right" && "border-good bg-good/10 text-foreground",
                          state === "wrong" && "border-destructive bg-destructive/10",
                          state === "faded" && "opacity-50 disabled:opacity-50",
                        )}
                        disabled={pick !== undefined}
                        onClick={() => setPicks({ ...picks, [q.key]: o })}
                      >
                        <span>
                          <RichText text={option} />
                        </span>
                        {state === "right" && <Check className="text-good" aria-label="Right answer" />}
                        {state === "wrong" && <X className="text-destructive" aria-label="Your answer, wrong" />}
                      </Button>
                    );
                  })}
                </div>
                {pick !== undefined && (
                  <p className="animate-in text-sm text-muted-foreground fade-in slide-in-from-top-1">
                    <RichText text={q.explanation} /> {it && <ItemName item={it} />}
                  </p>
                )}
              </div>
            );
          })}
          {answered.length > 0 && (
            <Button variant="secondary" size="sm" onClick={() => setPicks({})}>
              <RotateCcw /> Start again
            </Button>
          )}
        </div>
      </Part>
    );
  },
});

export const Flashcards = defineComponent({
  ...FlashcardsSpec,
  component: function FlashcardsView({ props }) {
    const { item } = useApp();
    const [at, setAt] = useState(0);
    const [flipped, setFlipped] = useState(false);
    const cards = (props.cards ?? []).map((c) => c.props);
    const n = Math.min(at, cards.length - 1);
    const card = cards[n];
    if (!card) return null;
    const it = item(card.item);
    const go = (to: number) => {
      setAt(to);
      setFlipped(false);
    };
    return (
      <Part title="Flashcards" aside={`${n + 1} of ${cards.length}`}>
        <button
          type="button"
          onClick={() => setFlipped(!flipped)}
          className={cn("flex min-h-40 w-full flex-col items-center justify-center gap-3 rounded-xl border p-6 text-center transition-colors", flipped ? "border-brand/40 bg-brand/[0.05]" : "bg-muted/40 hover:bg-muted/70")}
        >
          <span className="text-xs tracking-wide text-muted-foreground uppercase">{flipped ? "Answer" : "Question"}</span>
          <span key={`${n}${flipped}`} className="animate-in text-lg leading-snug fade-in zoom-in-95">
            <RichText text={flipped ? card.back : card.front} />
          </span>
        </button>
        {flipped && it && (
          <p className="mt-2 text-center text-sm text-muted-foreground">
            From <ItemName item={it} />
          </p>
        )}
        <div className="mt-3 flex items-center justify-between gap-2">
          <Button variant="outline" size="icon-sm" aria-label="Previous card" disabled={n === 0} onClick={() => go(n - 1)}>
            <ArrowLeft />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setFlipped(!flipped)}>
            {flipped ? "Show question" : "Show answer"}
          </Button>
          <Button variant="outline" size="icon-sm" aria-label="Next card" disabled={n === cards.length - 1} onClick={() => go(n + 1)}>
            <ArrowRight />
          </Button>
        </div>
      </Part>
    );
  },
});

export const Timeline = defineComponent({
  ...TimelineSpec,
  component: function TimelineView({ props }) {
    const { item } = useApp();
    return (
      <Part title={props.title}>
        <ol className="relative ml-1.5 space-y-5 border-l pl-6">
          {(props.moments ?? []).map((m, n) => {
            const it = item(m.props.item);
            return (
              <li key={n} className="relative">
                <span className="absolute top-1.5 -left-[1.95rem] size-2.5 rounded-full border-2 border-background bg-brand ring-1 ring-brand/40" aria-hidden />
                <p className="text-xs tracking-wide text-muted-foreground uppercase">
                  <RichText text={m.props.when} />
                </p>
                <p className="leading-snug">
                  <RichText text={m.props.what} />{" "}
                  {it && (
                    <span className="text-sm text-muted-foreground">
                      <ItemName item={it} />
                    </span>
                  )}
                </p>
              </li>
            );
          })}
        </ol>
      </Part>
    );
  },
});

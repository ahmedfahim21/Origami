import { defineComponent } from "@openuidev/react-lang";
import { ArrowLeft, ArrowRight, Check, RotateCcw, X } from "lucide-react";
import { useState } from "react";

import { FlashcardsSpec, QuizSpec, TimelineSpec } from "../openui/specs";
import { idOf, ItemName, RichText, useApp, useSaved } from "./context";

export const Quiz = defineComponent({
  ...QuizSpec,
  component: function QuizView({ props, statementId }) {
    const { item } = useApp();
    const [picks, setPicks] = useSaved<Record<string, number>>(`Quiz.${statementId}`, {});
    const questions = (props.questions ?? []).map((q, n) => ({ key: idOf(q) ?? String(n), ...q.props }));
    const answered = questions.filter((q) => picks[q.key] !== undefined);
    const right = answered.filter((q) => picks[q.key] === q.answerIndex).length;
    return (
      <section>
        <div className="b-row">
          <h3>Quiz</h3>
          <span className="b-muted" role="status">
            {answered.length > 0 && `${right} right of ${answered.length} answered`}
          </span>
        </div>
        {questions.map((q, n) => {
          const pick = picks[q.key];
          const it = item(q.item);
          return (
            <div key={q.key} className="b-question">
              <p>
                <span className="b-muted">{n + 1}. </span>
                <RichText text={q.question} />
              </p>
              <div className="b-options">
                {(q.options ?? []).map((option, o) => {
                  const state = pick === undefined ? "" : o === q.answerIndex ? "b-right" : o === pick ? "b-wrong" : "b-faded";
                  return (
                    <button key={o} type="button" className={state} disabled={pick !== undefined} onClick={() => setPicks({ ...picks, [q.key]: o })}>
                      <span>
                        <RichText text={option} />
                      </span>
                      {state === "b-right" && <Check size={16} aria-label="Right answer" />}
                      {state === "b-wrong" && <X size={16} aria-label="Your answer, wrong" />}
                    </button>
                  );
                })}
              </div>
              {pick !== undefined && (
                <p className="b-muted">
                  <RichText text={q.explanation} /> {it && <ItemName item={it} />}
                </p>
              )}
            </div>
          );
        })}
        {answered.length > 0 && (
          <button type="button" className="b-button" onClick={() => setPicks({})}>
            <RotateCcw size={14} /> Start again
          </button>
        )}
      </section>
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
      <section>
        <h3>Flashcards</h3>
        <div className="b-card">
          <p className="b-label">{flipped ? "Answer" : "Question"}</p>
          <p className="b-face">
            <RichText text={flipped ? card.back : card.front} />
          </p>
          {flipped && it && <ItemName item={it} />}
        </div>
        <div className="b-row">
          <button type="button" className="b-button" aria-label="Previous card" disabled={n === 0} onClick={() => go(n - 1)}>
            <ArrowLeft size={14} />
          </button>
          <span className="b-muted">
            {n + 1} of {cards.length}
          </span>
          <button type="button" className="b-button" onClick={() => setFlipped(!flipped)}>
            {flipped ? "Show question" : "Show answer"}
          </button>
          <button type="button" className="b-button" aria-label="Next card" disabled={n === cards.length - 1} onClick={() => go(n + 1)}>
            <ArrowRight size={14} />
          </button>
        </div>
      </section>
    );
  },
});

export const Timeline = defineComponent({
  ...TimelineSpec,
  component: function TimelineView({ props }) {
    const { item } = useApp();
    return (
      <section>
        <h3>{props.title}</h3>
        <ol className="b-timeline">
          {(props.moments ?? []).map((m, n) => {
            const it = item(m.props.item);
            return (
              <li key={n}>
                <span className="b-when">
                  <RichText text={m.props.when} />
                </span>
                <span>
                  <RichText text={m.props.what} /> {it && <span className="b-muted"><ItemName item={it} /></span>}
                </span>
              </li>
            );
          })}
        </ol>
      </section>
    );
  },
});

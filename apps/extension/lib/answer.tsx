import { readAnswer, type Turn } from "@origami/core";
import { cn } from "@origami/core/kit";
import { LoaderCircle } from "lucide-react";
import { Fragment, useEffect, useRef } from "react";

/** An answer with its citations as small buttons that jump to the line on the page. */
export function AnswerText({ text, onCite }: { text: string; onCite: (line: number) => void }) {
  const parts = readAnswer(text).text.split(/(\[\d+(?:\s*[,–-]\s*\d+)*\])/);
  return (
    <>
      {parts.map((part, n) =>
        /^\[\d/.test(part) ? (
          <Fragment key={n}>
            {part.match(/\d+/g)!.map((line) => (
              <button
                key={line}
                type="button"
                title={`Show line ${line} on the page`}
                onClick={() => onCite(Number(line))}
                className="mx-0.5 inline-flex h-4 min-w-4 -translate-y-px items-center justify-center rounded-[4px] bg-brand/15 px-1 align-middle text-[10px] leading-none text-brand tabular-nums transition-colors hover:bg-brand hover:text-brand-foreground"
              >
                {line}
              </button>
            ))}
          </Fragment>
        ) : (
          <Fragment key={n}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/** A conversation about a page, newest at the bottom. */
export function Thread({ turns, streaming, onCite, className }: { turns: Turn[]; streaming: string | null; onCite: (line: number) => void; className?: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces matter: Chrome's scrollIntoView now returns a promise, which React would take for a cleanup.
    void end.current?.scrollIntoView({ block: "end" });
  }, [turns.length, streaming]);
  const all: Turn[] = streaming === null ? turns : [...turns, { role: "assistant", content: streaming }];
  return (
    <div className={cn("space-y-3 text-sm leading-relaxed", className)}>
      {all.map((turn, n) =>
        turn.role === "user" ? (
          <p key={n} className="ml-8 w-fit max-w-full self-end rounded-lg bg-muted px-3 py-2 text-foreground">
            {turn.content}
          </p>
        ) : (
          <div key={n} className="text-foreground">
            {turn.content ? <AnswerText text={turn.content} onCite={onCite} /> : <LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-label="Thinking" />}
          </div>
        ),
      )}
      <div ref={end} />
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { LiveWorkspace } from "@/components/origami/workspace";
import { Building } from "@/components/origami/building";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { json } from "@/lib/client/api";
import { Clarification } from "@/lib/client/build";
import { buildFromSources, type MacBuild, type StartProgress, type BuildRetry } from "@/lib/client/start";
import { notifyWorkspace, workspaceInput } from "@/lib/client/workspace";
import { announce } from "@/lib/client/useApi";

export default function WorkspaceBuild() {
  const router = useRouter();
  const input = useRef<MacBuild | null>(null);
  const retry = useRef<BuildRetry>({});
  const owner = useRef<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<StartProgress | null>(null);
  const [problem, setProblem] = useState("");
  const [question, setQuestion] = useState<Clarification | null>(null);
  const [answer, setAnswer] = useState("");

  const run = useCallback(async (reply = "", prompt = "") => {
    stop.current?.abort();
    const ctl = new AbortController();
    stop.current = ctl;
    const { signal } = ctl;
    setProblem("");
    setProgress(null);
    setQuestion(null);
    setAnswer("");
    try {
      const me = await json<{ id: string; about: string | null }>("me", { signal });
      signal.throwIfAborted();
      if (owner.current && owner.current !== me.id) {
        retry.current = {};
        input.current = null;
        throw new Error("Account changed. Choose your sources again on your Mac.");
      }
      owner.current = me.id;
      if (!input.current) {
        input.current = await workspaceInput(me.id);
      }
      signal.throwIfAborted();
      const request = input.current;
      if (reply) {
        request.goal = [request.goal, reply.trim()].filter(Boolean).join("\n");
        request.question = prompt;
      }
      const app = await buildFromSources(request, me.about ?? "", p => { if (!signal.aborted) setProgress(p); }, signal, undefined, retry.current);
      signal.throwIfAborted();
      announce();
      notifyWorkspace({ type: "saved", id: app.id });
      router.replace("/app/apps/" + app.id);
    } catch (err) {
      if (signal.aborted) return;
      if (err instanceof Clarification) {
        input.current = { goal: err.goal, docs: err.docs, pictures: [], toRead: [] };
        return setQuestion(err);
      }
      console.error("Mac build failed", err);
      setProblem(err instanceof Error ? err.message : String(err));
    }
  }, [router]);

  useEffect(() => {
    // Only redeem after mounting, including React's development remount.
    const timer = setTimeout(() => void run(), 0);
    return () => { clearTimeout(timer); stop.current?.abort(); };
  }, [run]);

  useEffect(() => {
    notifyWorkspace({ type: "state", title: question ? "One more detail" : problem ? "Build paused" : progress?.title || "Making your app",
      busy: !question && !problem, built: false });
  }, [progress?.title, question, problem]);

  const remaining = 500 - (input.current?.goal.length || 0) - (input.current?.goal ? 1 : 0);
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-4">
      {problem || question ? (
        <section className="space-y-5">
          <h1 className="text-2xl tracking-tight">{question?.question || problem}</h1>
          {question && (
            <>
              <div className="flex flex-wrap gap-2">
                {question.choices.map(choice => <Button key={choice} variant="outline" disabled={choice.length > remaining} onClick={() => run(choice, question.question)}>{choice}</Button>)}
              </div>
              {remaining > 0 ? <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (answer.trim()) void run(answer, question.question); }}>
                <Input aria-label="Your answer" placeholder="Add a detail or tell Origami what to make" maxLength={remaining} value={answer} onChange={e => setAnswer(e.target.value)} />
                <Button disabled={!answer.trim()}>Continue</Button>
              </form> : <p>Reopen the notch and shorten your request to add more detail.</p>}
            </>
          )}
          {problem && <Button onClick={() => run()}>{retry.current.pendingSave ? "Retry saving" :
            progress?.study?.days.length ? "Continue schedule" : retry.current.ready ? "Retry with these results" : "Try again"}</Button>}
          {problem && (progress?.study?.days.length ?
            <Building {...progress} title={progress.title || "Study plan"} stage="Paused" /> :
            (progress?.preview || progress?.partial) && <LiveWorkspace data={(progress.preview ?? progress.partial)!} />)}
          <p className="text-sm text-muted-foreground">Press ⌃⌥Space to choose different sources on your Mac.</p>
        </section>
      ) : <Building study={progress?.study} sources={progress?.sources ?? []} lines={progress?.lines} preview={progress?.preview} partial={progress?.partial}
        title={progress?.title || "From your Mac"} stage={progress?.stage || "Opening your selection"}
        onStop={progress?.stage === "Saving" ? undefined : () => { stop.current?.abort(); setProblem("Build stopped."); }} />}
    </main>
  );
}

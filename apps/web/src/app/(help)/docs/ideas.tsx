"use client";

import Image from "next/image";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

const ideas = [
  ["housing", "Choose a flat", "Compare these Bengaluru flats by rent and commute. Show me which ones fit my monthly budget."],
  ["cricket", "Plan match days", "Turn this IPL schedule into a calendar. Highlight matches in Chennai and let me pick which ones to watch."],
  ["astronomy", "Study the sky", "Quiz me on the planets from these notes. Show the passage after each answer and repeat the ones I miss."],
];

function Prompt({ art, title, prompt }: { art: string; title: string; prompt: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus("Copied");
    } catch {
      setStatus("Select the text above to copy it.");
    }
  }
  return (
    <article className="group flex flex-col items-start">
      <div className="aspect-3/2 w-full overflow-hidden rounded-2xl">
        <Image unoptimized alt="" src={"/art/" + art + ".webp"} width={762} height={506}
          className="size-full object-cover motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out motion-safe:group-hover:scale-105" />
      </div>
      <h3 className="mt-4 text-xl tracking-tight">{title}</h3>
      <p className="mt-1 mb-4 text-sm leading-relaxed select-text">{prompt}</p>
      <Button variant="outline" className="mt-auto min-h-11 rounded-full" onClick={copy} onBlur={() => setStatus("")} aria-label={"Copy prompt for " + title}>
        {status === "Copied" ? <Check /> : <Copy />} Copy prompt
      </Button>
      <span role="status" className="min-h-6 text-sm">{status}</span>
    </article>
  );
}

export function Ideas() {
  return <div className="mt-6 grid gap-6 sm:grid-cols-3">
    {ideas.map(([art, title, prompt]) => <Prompt key={art} art={art} title={title} prompt={prompt} />)}
  </div>;
}

import type { Idea } from "@origami/core";
import { Badge, cn } from "@origami/core/kit";
import { ArrowRight, CalendarDays, GraduationCap, Scale } from "lucide-react";

const KIND = {
  decide: { label: "Decide", Icon: Scale },
  plan: { label: "Plan", Icon: CalendarDays },
  learn: { label: "Learn", Icon: GraduationCap },
} as const;

/** The apps that could be made, best first. */
export function IdeaCards({ ideas, onPick, disabled }: { ideas: Idea[]; onPick: (idea: Idea) => void; disabled?: boolean }) {
  return (
    <ul className="space-y-2">
      {ideas.map((idea, n) => {
        const { label, Icon } = KIND[idea.kind];
        return (
          <li key={idea.title} className="animate-in fade-in slide-in-from-bottom-1" style={{ animationDelay: `${n * 60}ms`, animationFillMode: "backwards" }}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(idea)}
              className={cn(
                "group w-full rounded-xl border bg-card p-3.5 text-left transition-[border-color,box-shadow] hover:border-brand/50 hover:shadow-sm focus-visible:outline-2 disabled:opacity-50",
                n === 0 && "border-brand/40 bg-brand/[0.04]",
              )}
            >
              <span className="mb-1.5 flex items-center gap-1.5">
                <Badge variant="secondary" className="gap-1">
                  <Icon aria-hidden />
                  {label}
                </Badge>
                {n === 0 && <Badge className="bg-brand text-brand-foreground">Recommended</Badge>}
              </span>
              <span className="flex items-start justify-between gap-2">
                <span className="text-[0.95rem] leading-snug">{idea.title}</span>
                <ArrowRight className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
              </span>
              <span className="mt-1 block text-sm leading-snug text-muted-foreground">{idea.pitch}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

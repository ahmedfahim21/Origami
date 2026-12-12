"use client";

import { createLibrary, defineComponent, Renderer } from "@openuidev/react-lang";
import type { z } from "zod";

import { isElementNode } from "@openuidev/lang-core";
import { cn } from "cn";
import { useState } from "react";

import { APP_GROUPS, APP_SPECS, AppSpec, SectionSpec, TabsSpec } from "../openui/specs";
import { siteOf } from "../pipeline/appData";
import { AppContext, type AppHost, useApp, useSaved } from "./context";
import { SiteIcon } from "./kit/site-icon";
import { BarChart, Gallery, List, MapPart, ProsCons, Stats, Tips } from "./show";
import { TooltipProvider } from "./kit/tooltip";
import { CompareTable, Ranker, Take } from "./decide";
import { Flashcards, Quiz, Timeline } from "./learn";
import { Budget, Checklist, Itinerary } from "./plan";
import { Board, Calculator, Filters, Finder, Graph, Scatter } from "./explore";

/** Parts that read fine at half width sit two to a row on wide screens; the rest take the full width. */
const COMPACT = new Set(["Stats", "BarChart", "ProsCons", "List", "Tips", "Checklist", "Budget", "Flashcards", "Quiz", "Finder"]);

function Parts({ parts, renderNode }: { parts: unknown[]; renderNode: (node: unknown) => React.ReactNode }) {
  return (
    <div className="grid grid-flow-dense grid-cols-1 gap-5 @4xl:grid-cols-2">
      {parts.map((part, n) => (
        <div
          key={n}
          className={cn("min-w-0 animate-in fade-in slide-in-from-bottom-2 duration-500 ease-out", !(isElementNode(part) && COMPACT.has(part.typeName)) && "@4xl:col-span-2")}
          style={{ animationDelay: `${Math.min(n, 6) * 40}ms`, animationFillMode: "backwards" }}
        >
          {renderNode(part)}
        </div>
      ))}
    </div>
  );
}

/** Where the app came from, as a row of site icons: the first thing that says these are real pages. */
function Provenance() {
  const { data, openSource } = useApp();
  return (
    <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
      <span className="flex -space-x-1.5">
        {data.tabs.slice(0, 6).map((t) => (
          <button key={t.id} type="button" title={siteOf(t.url)} onClick={() => openSource({ url: t.url, quote: null, value: null })} className="grid size-6 place-items-center rounded-full bg-card ring-2 ring-background transition-transform duration-150 ease-out hover:z-10 hover:-translate-y-0.5">
            <SiteIcon url={t.url} className="size-3.5" />
          </button>
        ))}
      </span>
      Made from {data.tabs.length} {data.tabs.length === 1 ? "page" : "pages"} · every value links to its source
    </div>
  );
}

const App = defineComponent({
  ...AppSpec,
  component: ({ props, renderNode }) => (
    <article className="@container space-y-8" /* parts lay out by the width the app gets, not the window's */>
      <header className="space-y-3">
        <Provenance />
        <h1 className="max-w-3xl text-4xl text-balance">{props.title}</h1>
      </header>
      <Parts parts={props.parts ?? []} renderNode={renderNode} />
    </article>
  ),
});

const Section = defineComponent({
  ...SectionSpec,
  component: ({ props, renderNode }) => (
    <section className="space-y-4 pt-4">
      <h2 className="text-2xl">{props.heading}</h2>
      <Parts parts={props.parts ?? []} renderNode={renderNode} />
    </section>
  ),
});

const Tabs = defineComponent({
  ...TabsSpec,
  component: function TabsView({ props, renderNode, statementId }) {
    const tabs = props.tabs ?? [];
    const [saved, setSaved] = useSaved<number>(`Tabs.${statementId}`, 0);
    const [hovered, setHovered] = useState<number | null>(null);
    const open = Math.min(saved, Math.max(0, tabs.length - 1));
    const tab = tabs[open];
    return (
      <div data-part="tabs" className="grid grid-cols-1 gap-5 @3xl:grid-cols-[13rem_minmax(0,1fr)]">
        <div role="tablist" aria-orientation="vertical" className="flex gap-1 overflow-x-auto @3xl:flex-col @3xl:overflow-visible">
          {tabs.map((t, n) => (
            <button
              key={n}
              type="button"
              role="tab"
              data-press=""
              aria-selected={n === open}
              onClick={() => setSaved(n)}
              onMouseEnter={() => setHovered(n)}
              onMouseLeave={() => setHovered(null)}
              className={cn(
                "shrink-0 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors",
                n === open ? "bg-foreground text-background" : hovered === n ? "bg-muted" : "text-muted-foreground",
              )}
            >
              {t.props.label}
            </button>
          ))}
        </div>
        <div role="tabpanel" key={open} className="min-w-0 animate-in fade-in slide-in-from-right-1 duration-300 ease-out">
          {tab && <Parts parts={tab.props.parts ?? []} renderNode={renderNode} />}
        </div>
      </div>
    );
  },
});

const views = [App, Section, Tabs, Take, Ranker, CompareTable, Itinerary, Checklist, Budget, Quiz, Flashcards, Timeline, Gallery, MapPart, Tips, Stats, BarChart, ProsCons, List, Filters, Finder, Scatter, Graph, Board, Calculator];
/** Parts their parent draws, such as a Ranker's criteria. */
const drawnByParent = APP_SPECS.filter((spec) => !views.some((v) => v.name === spec.name)).map((spec) => defineComponent({ ...spec, props: spec.props as z.ZodObject, component: () => null }));

export const appLibrary = createLibrary({ root: "App", components: [...views, ...drawnByParent], componentGroups: APP_GROUPS });

/** A generated app. */
export function AppView({ program, streaming, host }: { program: string; streaming: boolean; host: AppHost }) {
  return (
    <AppContext value={host}>
      <TooltipProvider delayDuration={250}>
        <Renderer
        response={program}
        library={appLibrary}
        isStreaming={streaming}
        onError={(errors) => {
          if (!streaming && errors.length) console.error("The app has problems:", errors);
        }}
        />
      </TooltipProvider>
    </AppContext>
  );
}

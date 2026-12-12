import { createLibrary, defineComponent, Renderer } from "@openuidev/react-lang";
import type { z } from "zod";

import { APP_GROUPS, APP_SPECS, AppSpec, SectionSpec } from "../openui/specs";
import { AppContext, type AppHost } from "./context";
import { TooltipProvider } from "./kit/tooltip";
import { CompareTable, Ranker, Take } from "./decide";
import { Flashcards, Quiz, Timeline } from "./learn";
import { Budget, Checklist, Itinerary } from "./plan";

const App = defineComponent({
  ...AppSpec,
  component: ({ props, renderNode }) => (
    <article className="space-y-5">
      <h1 className="text-3xl tracking-tight text-balance">{props.title}</h1>
      {(props.parts ?? []).map((part, n) => (
        <div key={n} className="animate-in fade-in slide-in-from-bottom-1 duration-300">
          {renderNode(part)}
        </div>
      ))}
    </article>
  ),
});

const Section = defineComponent({
  ...SectionSpec,
  component: ({ props, renderNode }) => (
    <section className="space-y-4 pt-2">
      <h2 className="text-xl tracking-tight">{props.heading}</h2>
      {(props.parts ?? []).map((part, n) => (
        <div key={n}>{renderNode(part)}</div>
      ))}
    </section>
  ),
});

const views = [App, Section, Take, Ranker, CompareTable, Itinerary, Checklist, Budget, Quiz, Flashcards, Timeline];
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

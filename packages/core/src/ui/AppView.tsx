import { createLibrary, defineComponent, Renderer } from "@openuidev/react-lang";
import type { z } from "zod";

import { APP_GROUPS, APP_SPECS, AppSpec, SectionSpec } from "../openui/specs";
import { AppContext, type AppHost } from "./context";
import { CompareTable, Ranker, Take } from "./decide";
import { Flashcards, Quiz, Timeline } from "./learn";
import { Budget, Checklist, Itinerary } from "./plan";

const App = defineComponent({
  ...AppSpec,
  component: ({ props, renderNode }) => (
    <article className="b-app">
      <h1>{props.title}</h1>
      {(props.parts ?? []).map((part, n) => (
        <div key={n} className="b-part">
          {renderNode(part)}
        </div>
      ))}
    </article>
  ),
});

const Section = defineComponent({
  ...SectionSpec,
  component: ({ props, renderNode }) => (
    <section className="b-section">
      <h2>{props.heading}</h2>
      {(props.parts ?? []).map((part, n) => (
        <div key={n} className="b-part">
          {renderNode(part)}
        </div>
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
      <Renderer
        response={program}
        library={appLibrary}
        isStreaming={streaming}
        onError={(errors) => {
          if (!streaming && errors.length) console.error("The app has problems:", errors);
        }}
      />
    </AppContext>
  );
}

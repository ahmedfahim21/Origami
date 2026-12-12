import "../../lib/app.css";
import "../../lib/maps";

import { siteOf } from "@origami/core";
import { type Source, TooltipProvider } from "@origami/core/ui";
import { useState } from "react";
import { createRoot } from "react-dom/client";

import { GenTab } from "../../lib/gentab";
import { SourcePane } from "../../lib/pane";
import { getApp, type SavedApp } from "../../lib/store";
import { showSource } from "../../lib/tabs";

/** A GenTab on its own page, its sources in a pane beside it. */
function Page({ app }: { app: SavedApp }) {
  const [pane, setPane] = useState<Source | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  document.title = app.idea.title;
  return (
    <TooltipProvider delayDuration={200}>
      <div className={pane ? "lg:pr-[min(46vw,760px)]" : undefined}>
        {missing && (
          <p role="alert" className="mx-auto max-w-5xl px-6 pt-3 text-sm text-destructive">
            {missing}
          </p>
        )}
        <GenTab
          first={app}
          openSource={(s) => {
            setMissing(null);
            setPane(s);
          }}
        />
      </div>
      {pane && (
        <div className="fixed top-0 right-0 bottom-0 z-20 w-full sm:w-[min(46vw,760px)] sm:shadow-xl lg:shadow-none">
          <SourcePane
            source={pane}
            onClose={() => setPane(null)}
            onOpenInTab={() => void showSource(pane).catch((err: unknown) => setMissing(String(err)))}
            onMissing={() => setMissing(`Couldn't find “${pane.value ?? pane.quote ?? ""}” on ${siteOf(pane.url)}. The page may have changed; open it in a tab to look.`)}
          />
        </div>
      )}
    </TooltipProvider>
  );
}

const root = createRoot(document.getElementById("root")!);
const id = new URLSearchParams(location.search).get("id");
const app = id && (await getApp(id));
root.render(app ? <Page app={app} /> : <p className="p-10 text-muted-foreground">This app doesn't exist any more.</p>);

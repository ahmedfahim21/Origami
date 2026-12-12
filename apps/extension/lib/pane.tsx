import { siteOf } from "@origami/core";
import { Button, SiteIcon, type Source } from "@origami/core/ui";
import { ExternalLink, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const TRIES = 8;
const GAP_MS = 500;

/** Ask the page in the frame to highlight a line; true once it has. Pages fill in late, so it asks a few times. */
function useHighlight(frame: React.RefObject<HTMLIFrameElement | null>, source: Source, onMissing: () => void) {
  const missing = useRef(onMissing);
  missing.current = onMissing;
  useEffect(() => {
    if (source.quote === null) return;
    let ready = false;
    let tries = 0;
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      if (done || !frame.current?.contentWindow) return;
      if (tries++ >= TRIES) {
        done = true;
        missing.current();
        return;
      }
      frame.current.contentWindow.postMessage({ type: "origami-highlight", id: tries, quote: source.quote, value: source.value }, "*");
      timer = setTimeout(ask, GAP_MS);
    };
    const onMessage = (e: MessageEvent<{ type?: string; found?: boolean }>) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === "origami-frame-ready" && !ready) {
        ready = true;
        ask();
      }
      if (e.data?.type === "origami-highlighted" && e.data.found) {
        done = true;
        clearTimeout(timer);
      }
    };
    addEventListener("message", onMessage);
    // The frame may have said it's ready before this listener existed (same page, new quote).
    if (frame.current?.contentWindow) {
      ready = true;
      ask();
    }
    return () => {
      done = true;
      clearTimeout(timer);
      removeEventListener("message", onMessage);
    };
  }, [frame, source.url, source.quote, source.value]);
}

/** A source page beside the app, Disco-style, with the value it was asked about highlighted. */
export function SourcePane({ source, onClose, onOpenInTab, onMissing }: { source: Source; onClose: () => void; onOpenInTab: () => void; onMissing: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
  }, [source.url]);
  useHighlight(frame, source, onMissing);
  return (
    <aside className="flex h-full min-w-0 flex-col border-l bg-card animate-in fade-in slide-in-from-right-4" aria-label={`Source: ${siteOf(source.url)}`}>
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <SiteIcon url={source.url} />
        <span className="min-w-0 flex-1 truncate text-sm">{siteOf(source.url)}</span>
        {loading && <LoaderCircle className="size-3.5 animate-spin text-muted-foreground" aria-label="Loading" />}
        <Button size="xs" variant="ghost" onClick={onOpenInTab}>
          <ExternalLink /> Open in tab
        </Button>
        <Button size="icon-xs" variant="ghost" aria-label="Close source" onClick={onClose}>
          <X />
        </Button>
      </div>
      <iframe ref={frame} key={source.url} src={source.url} title={siteOf(source.url)} onLoad={() => setLoading(false)} className="min-h-0 w-full flex-1 bg-white" referrerPolicy="no-referrer" />
    </aside>
  );
}

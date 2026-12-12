import { explain } from "../explain";
import { chatJson } from "../sarvam/client";
import { MODELS } from "../sarvam/models";
import type { AppData, Idea, TabDoc } from "../types";
import { buildAppData, type FoundItem, withPictures } from "./appData";
import { type Allowed } from "../react/check";
import { type StreamText, type WriteEvent, writeApp } from "../react/write";
import { type Deps, extractItems } from "./pipeline";
import { ideasMessages } from "./prompts";
import { ideasSchema, parseIdeas, toJsonSchema } from "./schemas";

/**
 * Making an app in one go, for the Mac notch: choose the one best app with the fast model,
 * read every source for it at once, then write it as a React app, saying what's happening as it goes.
 * Timed on saved pages (scripts/timeIdeas.ts, timeMake.ts): about 1 s to the idea and 1 to 2 s
 * to read the sources; writing the app is the long step.
 */

export type MakeEvent =
  /** Pictures turned into pages before anything else, so the caller has every page the app is made from. */
  | { type: "pictures"; docs: TabDoc[] }
  | { type: "idea"; idea: Idea }
  /** One source has been read for the idea; `error` if reading it failed, which doesn't stop the rest. */
  | { type: "found"; tabId: string; count: number; error?: string }
  | { type: "data"; data: AppData }
  | WriteEvent;

export interface MakeOptions {
  goal?: string;
  about?: string;
  signal?: AbortSignal;
  deps?: Deps;
  /** What a written app may import, and the catalog the model reads: the web app owns both. */
  allowed?: Allowed;
  catalog?: string;
  stream?: StreamText;
}

/** The single app that would help most, or null if the sources share nothing to build on. */
export async function pickIdea(docs: TabDoc[], { goal, about, signal, deps }: MakeOptions = {}): Promise<Idea | null> {
  const [system, user] = ideasMessages(docs, goal, about, "one");
  const { value } = await (deps?.chatJson ?? chatJson)(
    { model: MODELS.glmFlash, messages: [system!, user!], maxTokens: 4000, temperature: 0, jsonSchema: { name: "ideas", schema: toJsonSchema(ideasSchema) } },
    (raw) => parseIdeas(raw),
    { tag: "pick idea", signal },
  );
  return value[0] ?? null;
}

export async function* makeApp(docs: TabDoc[], opts: MakeOptions = {}): AsyncGenerator<MakeEvent> {
  const { signal, deps, about } = opts;
  try {
    const idea = await pickIdea(docs, opts);
    if (!idea) return yield { type: "error", message: "Origami couldn't see an app to make from this. Say what you want, or add more of what you're working on." };
    yield { type: "idea", idea };

    const pending = new Map(
      docs.map((doc) => [
        doc.id,
        extractItems(doc, idea, { deps, signal }).then(
          (items): { tabId: string; items: FoundItem[]; error?: string } => ({ tabId: doc.id, items }),
          (err: unknown) => {
            if (signal?.aborted) throw err;
            console.error(`make: reading ${doc.id} failed:`, err);
            return { tabId: doc.id, items: [], error: explain(err).message };
          },
        ),
      ]),
    );
    const found: FoundItem[] = [];
    while (pending.size > 0) {
      const done = await Promise.race(pending.values());
      pending.delete(done.tabId);
      found.push(...done.items);
      yield { type: "found", tabId: done.tabId, count: done.items.length, ...(done.error ? { error: done.error } : {}) };
    }

    const data = withPictures(buildAppData(idea, docs, found), docs);
    if (data.items.length === 0) return yield { type: "error", message: `Nothing to build "${idea.title}" from: no ${idea.item} was found in what you picked.` };
    yield { type: "data", data };
    if (!opts.allowed || !opts.catalog) throw new Error("makeApp needs the component catalog to write an app.");
    yield* writeApp(data, { allowed: opts.allowed, catalog: opts.catalog, about, signal, stream: opts.stream });
  } catch (err) {
    if (signal?.aborted) return;
    console.error("make failed:", err);
    yield { type: "error", message: explain(err).message };
  }
}

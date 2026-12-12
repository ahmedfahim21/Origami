import { type AppData, type AskEvent, type ComposeEvent, type FoundItem, type FoundPages, type Idea, type TabDoc, type Turn } from "@origami/core";

import { getAbout } from "./about";
import { ORIGAMI_URL } from "./config";
import { accessToken, SignedOut } from "./session";

/**
 * Origami's server. Only extension pages and the background can call it (it checks the
 * extension's origin), and only for a signed-in user, whose allowance each request spends.
 */

async function post(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  const token = await accessToken();
  let res: Response;
  try {
    res = await fetch(`${ORIGAMI_URL}/api/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal,
    });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new Error(`Can't reach Origami at ${ORIGAMI_URL}.`, { cause });
  }
  if (res.ok) return res;
  if (res.status === 401) throw new SignedOut();
  const text = await res.text();
  if (!res.headers.get("content-type")?.includes("json")) throw new Error(`Origami's server failed (HTTP ${res.status}).`);
  throw new Error((JSON.parse(text) as { error: string }).error);
}

/** One JSON value per line, as they arrive. */
async function* lines<T>(res: Response): AsyncGenerator<T> {
  if (!res.body) throw new Error("Origami's server sent nothing back.");
  let buffer = "";
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const parts = buffer.split("\n");
    buffer = parts.pop()!;
    for (const line of parts) if (line) yield JSON.parse(line) as T;
  }
}

/** Search the web for a goal: a reply in words, and the pages worth opening. `earlier`: what was asked before in the task. */
export async function findPages(goal: string, earlier: string[] = []): Promise<FoundPages> {
  return (await (await post("find", { goal, earlier })).json()) as FoundPages;
}

export async function fetchIdeas(tabs: TabDoc[], goal?: string): Promise<Idea[]> {
  return ((await (await post("ideas", { tabs, goal, about: (await getAbout()) || undefined })).json()) as { ideas: Idea[] }).ideas;
}

export async function extract(tab: TabDoc, idea: Idea, signal?: AbortSignal): Promise<FoundItem[]> {
  return ((await (await post("extract", { tab, idea }, signal)).json()) as { items: FoundItem[] }).items;
}

export async function* compose(data: AppData, signal?: AbortSignal): AsyncGenerator<ComposeEvent> {
  yield* lines<ComposeEvent>(await post("compose", { data, about: (await getAbout()) || undefined }, signal));
}

export async function* refine(data: AppData, program: string, request: string): AsyncGenerator<ComposeEvent> {
  yield* lines<ComposeEvent>(await post("refine", { data, program, request, about: (await getAbout()) || undefined }));
}

export async function* ask(question: { page: TabDoc; selection?: string; question: string; history: Turn[] }, signal?: AbortSignal): AsyncGenerator<AskEvent> {
  yield* lines<AskEvent>(await post("ask", question, signal));
}

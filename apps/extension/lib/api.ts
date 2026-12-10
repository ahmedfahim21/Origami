import { API_URL, type AppData, type ComposeEvent, type FoundItem, type Idea, type TabDoc } from "@burned/core";

/** Burned's server. */

async function post(path: string, body: unknown): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch (cause) {
    throw new Error("Burned's server isn't running. Start it with: pnpm dev", { cause });
  }
  if (res.ok) return res;
  const text = await res.text();
  if (!res.headers.get("content-type")?.includes("json")) throw new Error(`Burned's server failed (HTTP ${res.status}).`);
  throw new Error((JSON.parse(text) as { error: string }).error);
}

export async function fetchIdeas(tabs: TabDoc[], goal?: string): Promise<Idea[]> {
  return ((await (await post("ideas", { tabs, goal })).json()) as { ideas: Idea[] }).ideas;
}

export async function extract(tab: TabDoc, idea: Idea): Promise<FoundItem[]> {
  return ((await (await post("extract", { tab, idea })).json()) as { items: FoundItem[] }).items;
}

export async function* compose(data: AppData): AsyncGenerator<ComposeEvent> {
  const res = await post("compose", { data });
  if (!res.body) throw new Error("Burned's server sent nothing back.");
  let buffer = "";
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) if (line) yield JSON.parse(line) as ComposeEvent;
  }
}

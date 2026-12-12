import { EXTENSION_ID, type AppData, type ComposeEvent } from "@origami/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as ask from "./ask/route";
import * as compose from "./compose/route";
import * as extract from "./extract/route";
import * as find from "./find/route";
import * as ideas from "./ideas/route";
import * as make from "./make/route";
import * as refine from "./refine/route";
import { signedIn } from "@/lib/auth";

/** Who's signed in is stubbed; the allowance check (spend) is real, against a stub database. */
vi.mock("@/lib/auth", async (real) => ({ ...(await real<typeof import("@/lib/auth")>()), signedIn: vi.fn() }));
const rpc = vi.fn();
const db = { rpc } as unknown as import("@/lib/auth").Db;

/** The real routes, with only Sarvam's and Anthropic's HTTP replaced. */

const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const post = (path: string, body: unknown, origin: string | null = ORIGIN) =>
  new Request(`http://127.0.0.1:4747/api/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "127.0.0.1:4747", ...(origin ? { origin } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const idea = { kind: "decide", title: "Which laptop", pitch: "Pick one", item: "laptop", fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }], suggestions: ["Rank by price"] } as const;
const tab = { id: "t1", url: "https://shop.test/air", title: "Air", blocks: [{ id: "t1.1", text: "Price ₹99,900" }] };
const fact = (text: string, num: number) => ({ text, num, blockIds: ["t1.1"], quote: `Price ${text}`, confirmed: true });
const data = {
  idea,
  tabs: [{ id: "t1", url: tab.url, title: "Air" }],
  items: [
    { id: "i1", tabId: "t1", name: "Air", facts: { price: fact("₹99,900", 99900) } },
    { id: "i2", tabId: "t1", name: "Zen", facts: { price: fact("₹84,990", 84990) } },
  ],
} as unknown as AppData;
const PROGRAM = 'root = App("Pick", [rank])\nrank = Ranker(["i1", "i2"], [c])\nc = Criterion("price", 5)';

const sarvam = vi.fn<typeof fetch>();
const jsonReply = (value: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) }, finish_reason: "stop" }] }));
const streamReply = (...parts: string[]) => {
  const frames = [...parts.map((content) => ({ choices: [{ delta: { content } }] })), { choices: [{ delta: {}, finish_reason: "stop" }] }];
  return new Response(`${frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join("")}data: [DONE]\n\n`);
};
/** A Claude reply, as the Messages API sends it. */
const claudeReply = (content: unknown[], stop_reason = "end_turn") =>
  new Response(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } }), { headers: { "content-type": "application/json" } });
const claudeJsonReply = (value: unknown) => claudeReply([{ type: "text", text: JSON.stringify(value) }]);
const claudeError = (status: number, message: string) =>
  new Response(JSON.stringify({ type: "error", error: { type: "api_error", message } }), { status, headers: { "content-type": "application/json" } });
const isClaude = (n = 0) => String(sarvam.mock.calls[n]![0]).startsWith("https://api.anthropic.com/");
const sarvamError = (status: number) => new Response(JSON.stringify({ error: { message: "upstream said no" } }), { status });
const sent = (n = 0) => JSON.parse(String(sarvam.mock.calls[n]![1]?.body)) as { model: string; messages: { content: string }[] };
const events = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as ComposeEvent);

beforeEach(() => {
  vi.mocked(signedIn).mockResolvedValue({ db, userId: "u1" });
  rpc.mockResolvedValue({ data: 9, error: null });
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
  vi.stubGlobal("fetch", sarvam);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  sarvam.mockReset();
  rpc.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const routes = [
  ["ideas", ideas.POST, { tabs: [tab] }, "ideas"],
  ["extract", extract.POST, { tab, idea }, "read"],
  ["compose", compose.POST, { data }, "build"],
  ["find", find.POST, { goal: "compare laptops" }, "search"],
  ["ask", ask.POST, { page: tab, question: "How much?" }, "ask"],
  ["refine", refine.POST, { data, program: PROGRAM, request: "add a table" }, "change"],
  ["make", make.POST, { docs: [tab] }, "build"],
] as const;

describe.each(routes)("POST /api/%s", (path, handler, good, kind) => {
  it.each([["no origin", null], ["a website", "https://evil.test"], ["another extension", "chrome-extension://abcdefghijklmnopabcdefghijklmnop"]])("refuses %s without calling Sarvam", async (_, origin) => {
    const res = await handler(post(path, good, origin));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Only Origami's site and extension may use this server." });
    expect(sarvam).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("refuses anyone not signed in, without spending or calling a model", async () => {
    vi.mocked(signedIn).mockResolvedValue(null);
    const res = await handler(post(path, good));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in to Origami to do this." });
    expect(rpc).not.toHaveBeenCalled();
    expect(sarvam).not.toHaveBeenCalled();
  });
  it(`spends one "${kind}" from today's allowance`, async () => {
    sarvam.mockResolvedValue(new Response("{}", { status: 500 }));
    await (await handler(post(path, good))).text();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("use_quota", { kind });
  });
  it("refuses once today's allowance is used, without calling a model", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0429", message: "quota exceeded", details: JSON.stringify({ kind, limit: 3 }) } });
    const res = await handler(post(path, good));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["error", "kind", "limit"]);
    expect(body.kind).toBe(kind);
    expect(body.limit).toBe(3);
    expect(body.error).toMatch(/^You've used today's 3 .+\. More free tomorrow, or upgrade for more\.$/);
    expect(sarvam).not.toHaveBeenCalled();
  });
  it("fails loudly when the allowance can't be checked", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "08006", message: "connection lost", details: null } });
    const res = await handler(post(path, good));
    expect(res.status).toBe(500);
    expect(sarvam).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });
  it.each([["same-origin", 200], ["cross-site", 403], ["none", 403]])("with no Origin, goes by the browser's Sec-Fetch-Site (%s)", async (site, want) => {
    sarvam.mockResolvedValue(new Response("{}", { status: 500 }));
    const req = post(path, good, null);
    req.headers.set("sec-fetch-site", site);
    const res = await handler(req);
    expect(res.status === 403).toBe(want === 403);
  });
  it("refuses a site whose name only resembles this one", async () => {
    const res = await handler(post(path, good, "http://127.0.0.1:4747.evil.test"));
    expect(res.status).toBe(403);
  });
  it("lets this site's own pages call it", async () => {
    sarvam.mockResolvedValue(new Response("{}", { status: 500 }));
    const res = await handler(post(path, good, "http://127.0.0.1:4747"));
    expect(res.status).not.toBe(403);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("refuses a body that isn't JSON", async () => {
    const res = await handler(post(path, "{nope"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "The request wasn't JSON." });
  });
  it("refuses the wrong shape without calling Sarvam or spending", async () => {
    const res = await handler(post(path, { nope: 1 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/^Bad request: /);
    expect(sarvam).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("only lets the extension read the answer", async () => {
    const res = await handler(post(path, { nope: 1 }));
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
});

describe.each([routes[1]])("POST /api/%s when Sarvam fails", (path, handler, good) => {
  it.each([
    [402, 402, "Your Sarvam credits have run out. Add more at dashboard.sarvam.ai."],
    [403, 502, "Sarvam rejected the API key. Check SARVAM_API_KEY in apps/web/.env."],
    [400, 502, "Sarvam failed (HTTP 400): upstream said no"],
  ])("turns a %i into a %i that says why", async (from, to, error) => {
    sarvam.mockResolvedValue(sarvamError(from));
    const res = await handler(post(path, good));
    expect(res.status).toBe(to);
    expect(await res.json()).toEqual({ error });
  });
  it("says when the key isn't set", async () => {
    vi.stubEnv("SARVAM_API_KEY", "");
    const res = await handler(post(path, good));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain("SARVAM_API_KEY is not set");
  });
  it("fails on a reply of the wrong shape", async () => {
    sarvam.mockResolvedValue(jsonReply({ surprise: true }));
    const res = await handler(post(path, good));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("wrong shape");
  });
});

describe.each([routes[0], routes[3]])("POST /api/%s when Claude fails", (path, handler, good) => {
  it.each([
    [401, "invalid x-api-key", 502, "Anthropic rejected the API key. Check ANTHROPIC_API_KEY in apps/web/.env."],
    [400, "Your credit balance is too low to access the Anthropic API.", 402, "Your Anthropic credits have run out. Add more at console.anthropic.com."],
  ])("turns a %i into a %i that says why", async (from, upstream, to, error) => {
    sarvam.mockResolvedValue(claudeError(from, upstream));
    const res = await handler(post(path, good));
    expect(res.status).toBe(to);
    expect(await res.json()).toEqual({ error });
  });
  it("says when the key isn't set", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const res = await handler(post(path, good));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "ANTHROPIC_API_KEY is not set. Add it to apps/web/.env." });
    expect(sarvam).not.toHaveBeenCalled();
  });
});

describe("POST /api/ideas", () => {
  it("returns Claude's ideas", async () => {
    sarvam.mockResolvedValue(claudeJsonReply({ ideas: [idea] }));
    const res = await ideas.POST(post("ideas", { tabs: [tab], goal: "the cheapest" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ideas: [idea] });
    expect(isClaude()).toBe(true);
    const body = sent() as unknown as { model: string; messages: { content: string }[]; output_config: { effort: string } };
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.output_config.effort).toBe("low");
    expect(body.messages[0]!.content).toContain("Price ₹99,900");
    expect(body.messages[0]!.content).toContain("the cheapest");
  });
  it("passes on what the person said about themselves, and leaves it out when they said nothing", async () => {
    sarvam.mockResolvedValue(claudeJsonReply({ ideas: [idea] }));
    await ideas.POST(post("ideas", { tabs: [tab], about: "I travel light and work remotely." }));
    expect(sent().messages[0]!.content).toContain("About this person, in their own words.");
    expect(sent().messages[0]!.content).toContain("I travel light and work remotely.");
    await ideas.POST(post("ideas", { tabs: [tab] }));
    expect(sent(1).messages[0]!.content).not.toContain("About this person");
    expect((await ideas.POST(post("ideas", { tabs: [tab], about: "x".repeat(501) }))).status).toBe(400);
  });
  it("returns none for unrelated tabs", async () => {
    sarvam.mockResolvedValue(claudeJsonReply({ ideas: [] }));
    expect(await (await ideas.POST(post("ideas", { tabs: [tab] }))).json()).toEqual({ ideas: [] });
  });
  it.each([["no tabs", []], ["too many", Array.from({ length: 13 }, () => tab)], ["a page that isn't a website", [{ ...tab, url: "file:///etc/passwd" }]]])("refuses %s", async (_, tabs) => {
    expect((await ideas.POST(post("ideas", { tabs }))).status).toBe(400);
  });
});

describe("POST /api/find", () => {
  it("returns the pages Claude chose from its search", async () => {
    sarvam.mockResolvedValue(
      claudeReply(
        [
          { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "laptops" } },
          { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: "https://a.test/air", title: "Air", encrypted_content: "x", page_age: null }] },
          { type: "tool_use", id: "c1", name: "choose_pages", input: { reply: "Here's the Air.", pages: [{ url: "https://a.test/air", title: "Air", why: "Specs" }] } },
        ],
        "tool_use",
      ),
    );
    const res = await find.POST(post("find", { goal: "compare laptops" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: "Here's the Air.", pages: [{ url: "https://a.test/air", title: "Air", why: "Specs" }] });
    expect((sent() as unknown as { messages: { content: string }[] }).messages[0]!.content).toBe("What they want to do: compare laptops");
  });
  it("refuses an empty goal", async () => expect((await find.POST(post("find", { goal: "" }))).status).toBe(400));
});

describe("POST /api/ask", () => {
  it("streams an answer about the page", async () => {
    sarvam.mockResolvedValue(streamReply("₹99,900 ", "[1]."));
    const res = await ask.POST(post("ask", { page: tab, selection: "Price", question: "How much?", history: [{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }] }));
    expect(res.headers.get("content-type")).toBe("application/x-ndjson");
    expect((await res.text()).trim().split("\n").map((l) => JSON.parse(l))).toEqual([{ type: "delta", text: "₹99,900 " }, { type: "delta", text: "[1]." }, { type: "done" }]);
    expect(sent().model).toBe("glm5.3-flash");
    expect(sent().messages.map((m) => m.content).at(-1)).toBe('They selected: "Price"\n\nHow much?');
  });
  it("refuses an empty question", async () => expect((await ask.POST(post("ask", { page: tab, question: "" }))).status).toBe(400));
});

describe("POST /api/refine", () => {
  it("changes only what it rewrote", async () => {
    sarvam.mockResolvedValue(streamReply('rank = Ranker(["i2", "i1"], [c])'));
    const res = await refine.POST(post("refine", { data, program: PROGRAM, request: "put Zen first" }));
    const events = (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as ComposeEvent);
    expect(events.at(-1)).toEqual({ type: "done", program: PROGRAM.replace('Ranker(["i1", "i2"]', 'Ranker(["i2", "i1"]'), repaired: false });
    expect(sent().messages.at(-1)!.content).toContain("Change it: put Zen first");
  });
  it("keeps the person's note in view while changing", async () => {
    sarvam.mockResolvedValue(streamReply('rank = Ranker(["i2", "i1"], [c])'));
    await (await refine.POST(post("refine", { data, program: PROGRAM, request: "put Zen first", about: "Battery matters most to me." }))).text();
    expect(sent().messages.at(-1)!.content).toContain("Battery matters most to me.");
  });
});

describe("POST /api/extract", () => {
  it("returns checked facts", async () => {
    sarvam.mockResolvedValue(
      jsonReply({ items: [{ name: "Air", facts: [{ field: "price", text: "₹99,900", num: 99900, blocks: ["t1.1"] }] }] }),
    );
    const res = await extract.POST(post("extract", { tab, idea }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      items: [{ tabId: "t1", name: "Air", facts: { price: { text: "₹99,900", num: 99900, blockIds: ["t1.1"], quote: "Price ₹99,900", confirmed: true } } }],
    });
  });
});

describe("stopping", () => {
  /** Sarvam, taking its time until whoever asked stops waiting. */
  const slow = () =>
    sarvam.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })))),
    );
  it("stops reading a page with the model when the extension stops waiting", async () => {
    slow();
    const stop = new AbortController();
    const req = new Request(post("extract", { tab, idea }), { signal: stop.signal });
    const res = extract.POST(req);
    await vi.waitFor(() => expect(sarvam).toHaveBeenCalledTimes(1));
    stop.abort();
    expect((await res).status).toBe(499);
    expect(sarvam.mock.calls[0]![1]!.signal!.aborted).toBe(true);
    expect(sarvam).toHaveBeenCalledTimes(1);
    expect(console.error).not.toHaveBeenCalled();
  });
  it("stops writing an app, and says nothing more, when the extension stops waiting", async () => {
    slow();
    const stop = new AbortController();
    const res = await compose.POST(new Request(post("compose", { data }), { signal: stop.signal }));
    const body = res.text();
    await vi.waitFor(() => expect(sarvam).toHaveBeenCalledTimes(1));
    stop.abort();
    expect(await body).toBe("");
    expect(sarvam.mock.calls[0]![1]!.signal!.aborted).toBe(true);
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("POST /api/compose", () => {
  it("streams the app, one event a line", async () => {
    sarvam.mockResolvedValue(streamReply(PROGRAM.slice(0, 20), PROGRAM.slice(20)));
    const res = await compose.POST(post("compose", { data }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-ndjson");
    expect(await events(res)).toEqual([
      { type: "delta", text: PROGRAM.slice(0, 20) },
      { type: "delta", text: PROGRAM.slice(20) },
      { type: "done", program: PROGRAM, repaired: false },
    ]);
  });
  it("composes with the person's note, and keeps it for the repair", async () => {
    sarvam.mockResolvedValueOnce(streamReply('root = App("x", [gone])')).mockResolvedValueOnce(streamReply(PROGRAM));
    await events(await compose.POST(post("compose", { data, about: "Vegetarian." })));
    expect(sent(0).messages.at(-1)!.content).toContain("Vegetarian.");
    expect(sent(1).messages.some((m) => m.content.includes("Vegetarian."))).toBe(true);
  });
  it("repairs a broken app", async () => {
    sarvam.mockResolvedValueOnce(streamReply('root = App("x", [gone])')).mockResolvedValueOnce(streamReply(PROGRAM));
    expect((await events(await compose.POST(post("compose", { data })))).at(-1)).toEqual({ type: "done", program: PROGRAM, repaired: true });
    expect(sarvam).toHaveBeenCalledTimes(2);
  });
  it("says why when Sarvam fails part-way", async () => {
    sarvam.mockResolvedValue(new Response('data: {"choices":[{"delta":{"content":"root"}}]}\n\n'));
    expect(await events(await compose.POST(post("compose", { data })))).toEqual([
      { type: "delta", text: "root" },
      { type: "error", message: "Sarvam failed (HTTP 200): stream ended before the reply finished" },
    ]);
  });
  it("says when credits run out", async () => {
    sarvam.mockResolvedValue(sarvamError(402));
    expect(await events(await compose.POST(post("compose", { data })))).toEqual([{ type: "error", message: "Your Sarvam credits have run out. Add more at dashboard.sarvam.ai." }]);
  });
  it("refuses an app with no items", async () => {
    expect((await compose.POST(post("compose", { data: { ...data, items: [] } }))).status).toBe(400);
  });
});

describe("POST /api/make", () => {
  const two = [tab, { id: "t2", url: "https://shop.test/zen", title: "Zen", blocks: [{ id: "t2.1", text: "Price ₹84,990" }] }];
  const foundIn = (name: string, text: string, num: number, block: string) => ({ items: [{ name, facts: [{ field: "price", text, num, blocks: [block] }] }] });
  /** Sarvam answers by what's asked: the idea, a page's facts, or the app. */
  const answers = (overrides: { ideas?: unknown } = {}) =>
    sarvam.mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { response_format?: { json_schema?: { name: string } }; stream?: boolean; messages: { content: string }[] };
      if (body.stream) return streamReply(PROGRAM.slice(0, 20), PROGRAM.slice(20));
      if (body.response_format?.json_schema?.name === "ideas") return jsonReply(overrides.ideas ?? { ideas: [idea] });
      return JSON.stringify(body.messages).includes("t2.1") ? jsonReply(foundIn("Zen", "₹84,990", 84990, "t2.1")) : jsonReply(foundIn("Air", "₹99,900", 99900, "t1.1"));
    });

  it("streams the idea, each page as it's read, the data, then the app", async () => {
    answers();
    const res = await make.POST(post("make", { docs: two, goal: "cheapest" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-ndjson");
    const got = (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as { type: string; [k: string]: unknown });
    expect(got.map((e) => e.type)).toEqual(["idea", "found", "found", "data", "delta", "delta", "done"]);
    expect(got[0]).toEqual({ type: "idea", idea });
    expect(got.filter((e) => e.type === "found").map((e) => [e.tabId, e.count]).sort()).toEqual([["t1", 1], ["t2", 1]]);
    const made = got.find((e) => e.type === "data")!.data as AppData;
    expect(made.tabs).toEqual([{ id: "t1", url: tab.url, title: "Air" }, { id: "t2", url: "https://shop.test/zen", title: "Zen" }]);
    expect(made.items.map((i) => [i.id, i.name, i.facts.price!.num, i.facts.price!.confirmed])).toEqual([["i1", "Air", 99900, true], ["i2", "Zen", 84990, true]]);
    expect(got.at(-1)).toEqual({ type: "done", program: PROGRAM, repaired: false });
    // One idea, one read per page, one app: nothing else.
    expect(sarvam).toHaveBeenCalledTimes(4);
    expect(sent(0).messages.at(-1)!.content).toContain("They say what they want: cheapest");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("use_quota", { kind: "build" });
  });

  it("describes a picture with Claude first and builds from what it shows", async () => {
    let n = 0;
    sarvam.mockImplementation(async (url, init) => {
      if (String(url).startsWith("https://api.anthropic.com/")) return claudeJsonReply({ lines: ["Air laptop", "Price ₹99,900"] });
      const body = JSON.parse(String(init?.body)) as { response_format?: { json_schema?: { name: string } }; stream?: boolean };
      n++;
      if (body.stream) return streamReply('root = App("Pick", [take])\ntake = Take("Get i1.", ["i1"])');
      if (body.response_format?.json_schema?.name === "ideas") return jsonReply({ ideas: [idea] });
      return jsonReply(foundIn("Air", "₹99,900", 99900, "p1.2"));
    });
    const res = await make.POST(post("make", { docs: [], pictures: [{ tabId: "p1", app: "Preview", png: "iVBORw0KGgo=" }] }));
    const got = (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as { type: string; data?: AppData });
    expect(isClaude(0)).toBe(true);
    const claudeBody = JSON.parse(String(sarvam.mock.calls[0]![1]?.body)) as { model: string; messages: { content: { type: string }[] }[] };
    expect(claudeBody.model).toBe("claude-haiku-5-5");
    expect(claudeBody.messages[0]!.content[0]!.type).toBe("image");
    const made = got.find((e) => e.type === "data")!.data!;
    expect(made.tabs).toEqual([{ id: "p1", url: "origami-window://app/Preview/Picture%20from%20Preview", title: "Picture from Preview" }]);
    expect(made.items[0]!.facts.price!.confirmed).toBe(true);
    expect(got.at(-1)!.type).toBe("done");
    expect(n).toBe(3);
  });

  it("says so when nothing fits, without reading the pages", async () => {
    answers({ ideas: { ideas: [] } });
    const got = (await (await make.POST(post("make", { docs: two }))).text()).trim().split("\n").map((l) => JSON.parse(l));
    expect(got).toEqual([{ type: "error", message: expect.stringContaining("couldn't see an app") }]);
    expect(sarvam).toHaveBeenCalledTimes(1);
  });

  it("refuses an empty request and a picture that isn't base64, spending nothing", async () => {
    expect((await make.POST(post("make", { docs: [] }))).status).toBe(400);
    expect((await make.POST(post("make", { docs: [], pictures: [{ tabId: "p1", app: "A", png: "not base64!" }] }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect(sarvam).not.toHaveBeenCalled();
  });
});

describe("OPTIONS", () => {
  it("answers for the extension only, letting it send its sign-in", () => {
    const res = ideas.OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(res.headers.get("access-control-allow-headers")).toBe("content-type, authorization");
  });
});

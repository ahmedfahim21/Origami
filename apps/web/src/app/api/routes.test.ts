import { type AppData, type ComposeEvent } from "@origami/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as compose from "./compose/route";
import * as extract from "./extract/route";
import * as find from "./find/route";
import * as make from "./make/route";
import * as refine from "./refine/route";
import { signedIn } from "@/lib/auth";

/** Who's signed in is stubbed; the allowance check (spend) is real, against a stub database. */
vi.mock("@/lib/auth", async (real) => ({ ...(await real<typeof import("@/lib/auth")>()), signedIn: vi.fn() }));
const rpc = vi.fn();
const db = { rpc } as unknown as import("@/lib/auth").Db;

/** The real routes, with external provider HTTP replaced. */

const ORIGIN = "http://127.0.0.1:4747";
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
const PROGRAM = `import { useApp, Fact } from "origami";
export default function App() {
  const { items } = useApp();
  return <ul>{items.map((i) => <li key={i.id}>{i.name} <Fact item={i} field="price" /></li>)}</ul>;
}`;
/** An app that fails the check: it imports something outside the catalog. */
const BROKEN = PROGRAM.replace('import { useApp, Fact } from "origami";', 'import { useApp, Fact } from "origami";\nimport leftPad from "left-pad";');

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
/** Claude writing an app: the Messages API's server-sent events, text in the given pieces. */
const claudeStream = (parts: string[], stop_reason = "end_turn") => {
  const ev = (type: string, body: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`;
  const body = [
    ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }),
    ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
    ...parts.map((text) => ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } })),
    ev("content_block_stop", { index: 0 }),
    ev("message_delta", { delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 5 } }),
    ev("message_stop", {}),
  ].join("");
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
};
/** What Claude was asked in call n: the system prompt and the turns. */
const asked = (n = 0) => JSON.parse(String(sarvam.mock.calls[n]![1]?.body)) as { model: string; system: string; messages: { role: string; content: string }[] };
const isClaude = (n = 0) => String(sarvam.mock.calls[n]![0]).startsWith("https://api.anthropic.com/");
const sarvamError = (status: number) => new Response(JSON.stringify({ error: { message: "upstream said no" } }), { status });
const sent = (n = 0) => JSON.parse(String(sarvam.mock.calls[n]![1]?.body)) as { model: string; messages: { content: string }[] };
const events = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as ComposeEvent);

beforeEach(() => {
  vi.mocked(signedIn).mockResolvedValue({ db, userId: "u1" });
  rpc.mockResolvedValue({ data: 9, error: null });
  vi.stubEnv("MONID_API_KEY", "");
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
  ["extract", extract.POST, { tab, idea }, "read"],
  ["compose", compose.POST, { data }, "build"],
  ["find", find.POST, { goal: "compare laptops" }, "search"],
  ["refine", refine.POST, { data, program: PROGRAM, request: "add a table" }, "change"],
  ["make", make.POST, { docs: [tab] }, "build"],
] as const;

describe.each(routes)("POST /api/%s", (path, handler, good, kind) => {
  it.each([["no origin", null], ["a website", "https://evil.test"], ["a browser extension", "chrome-extension://cflddnhbigonbjlgaacbmiefbgopmmmp"]])("refuses %s without calling Sarvam", async (_, origin) => {
    const res = await handler(post(path, good, origin));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Only Origami's own site may use this server." });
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
    sarvam.mockResolvedValue(new Response("{}", { status: 400 }));
    const req = post(path, good, null);
    req.headers.set("sec-fetch-site", site);
    const res = await handler(req);
    await res.text(); // Finish streaming handlers before the shared fetch mock resets.
    expect(res.status === 403).toBe(want === 403);
  });
  it("refuses a site whose name only resembles this one", async () => {
    const res = await handler(post(path, good, "http://127.0.0.1:4747.evil.test"));
    expect(res.status).toBe(403);
  });
  it("lets this site's own pages call it", async () => {
    sarvam.mockResolvedValue(new Response("{}", { status: 400 }));
    const res = await handler(post(path, good, "http://127.0.0.1:4747"));
    await res.text();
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
  it("lets no other site read the answer", async () => {
    const res = await handler(post(path, { nope: 1 }));
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

const route = (name: string) => routes.find((r) => r[0] === name)!;

describe.each([route("extract")])("POST /api/%s when Sarvam fails", (path, handler, good) => {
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
    vi.stubEnv("MONID_API_KEY", "");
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

describe.each([route("find")])("POST /api/%s when Claude fails", (path, handler, good) => {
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

describe("POST /api/find", () => {
  const tool = (queries: string[]) => claudeReply([
    { type: "tool_use", id: "search", name: "monid_search", input: { queries } },
  ], "tool_use");

  it("runs bounded Monid searches, then only accepts URLs returned by the tool", async () => {
    vi.stubEnv("MONID_API_KEY", "secret-test");
    const page = { url: "https://www.iitm.ac.in/", title: "IIT Madras" };
    const pick = { ...page, why: "Admissions" };
    sarvam.mockResolvedValueOnce(tool(["IIT", "IIT", "NIT", "BITS", "extra"]));
    for (let i = 0; i < 3; i++) sarvam.mockResolvedValueOnce(Response.json({
      status: "COMPLETED", output: { results: [{ ...page, unused: "discard" }, { url: "file:///etc", title: "Bad" }] },
    }));
    sarvam.mockResolvedValueOnce(claudeReply([{ type: "tool_use", id: "pick", name: "choose_pages",
      input: { reply: "Admissions", pages: [pick, pick, { ...pick, url: "https://invented.test" }] } }], "tool_use"));
    const res = await find.POST(post("find", { goal: "Compare colleges", earlier: ["Earlier context"] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: "Admissions", pages: [pick], provider: "Monid" });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("use_quota", { kind: "search" });
    expect(sarvam).toHaveBeenCalledTimes(5);
    for (const [i, query] of ["IIT", "NIT", "BITS"].entries()) {
      const [url, opts] = sarvam.mock.calls[i + 1]!;
      expect(url).toBe("https://api.monid.ai/v1/run");
      expect(opts?.method).toBe("POST");
      expect(new Headers(opts?.headers).get("authorization")).toBe("Bearer secret-test");
      expect(sent(i + 1)).toEqual({ provider: "exa", endpoint: "/search", input: { body: { query, type: "fast", numResults: 6 } } });
    }
    expect(asked(4).messages.at(-1)).toEqual({ role: "user", content: [
      { type: "tool_result", tool_use_id: "search", content: JSON.stringify([page]) },
    ] });
  });

  it("reports failed searches without returning provider secrets or invented pages", async () => {
    vi.stubEnv("MONID_API_KEY", "secret-test");
    sarvam.mockResolvedValueOnce(tool(["college"])).mockResolvedValueOnce(new Response("secret-test", { status: 402 }));
    const res = await find.POST(post("find", { goal: "Compare colleges" }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Monid couldn’t find usable pages. Try a more specific search or paste public links." });
    expect(sarvam).toHaveBeenCalledTimes(2);
  });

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

describe("POST /api/refine", () => {
  it("writes the changed app with Claude, sending the current code and the request", async () => {
    const changed = PROGRAM.replace("<ul>", '<ul className="grid gap-2">');
    sarvam.mockResolvedValue(claudeStream([changed]));
    const res = await refine.POST(post("refine", { data, program: PROGRAM, request: "space the rows out" }));
    const got = (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as ComposeEvent);
    expect(got.at(-1)).toEqual({ type: "done", program: changed, repaired: false });
    expect(isClaude(0)).toBe(true);
    expect(asked().model).toBe("claude-opus-5-5");
    expect(asked().messages.at(-1)!.content).toContain("space the rows out");
    expect(asked().messages.at(-1)!.content).toContain('<li key={i.id}>');
    expect(rpc).toHaveBeenCalledWith("use_quota", { kind: "change" });
  });
  it("keeps the person's note in view while changing", async () => {
    sarvam.mockResolvedValue(claudeStream([PROGRAM]));
    await (await refine.POST(post("refine", { data, program: PROGRAM, request: "put Zen first", about: "Battery matters most to me." }))).text();
    expect(asked().messages.at(-1)!.content).toContain("Battery matters most to me.");
  });
});

describe("POST /api/extract", () => {
  it("extracts a new screen region into an existing app without returning the image", async () => {
    sarvam.mockResolvedValueOnce(claudeJsonReply({lines:["Price ₹99,900"]}))
      .mockResolvedValueOnce(jsonReply({ items: [{name:"Air",facts:[{field:"price", text:"₹99,900",num:99900,blocks:["t1.1"]}]}]}));
    const res = await extract.POST(post("extract",{picture:{tabId:"t1",app:"Preview",png:"iVBORw0KGgo="},idea}));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({items:[{tabId:"t1",name:"Air",facts:{price:fact("₹99,900",99900)}}]});
    expect(isClaude(0)).toBe(true);
    expect(isClaude(1)).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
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
  it("stops reading a page with the model when the caller stops waiting", async () => {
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
  it("stops writing an app, and says nothing more, when the caller stops waiting", async () => {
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
  it("streams the app Claude writes, one event a line", async () => {
    sarvam.mockResolvedValue(claudeStream([PROGRAM.slice(0, 20), PROGRAM.slice(20)]));
    const res = await compose.POST(post("compose", { data }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-ndjson");
    expect(await events(res)).toEqual([
      { type: "delta", text: PROGRAM.slice(0, 20) },
      { type: "delta", text: PROGRAM.slice(20) },
      { type: "done", program: PROGRAM, repaired: false },
    ]);
    expect(isClaude(0)).toBe(true);
    expect(asked().system).toContain("@/components/ui/");
    expect(asked().messages[0]!.content).toContain("Which laptop");
  });
  it("preserves the original goal on a controls-only retry", async () => {
    const goal = "Plan a two-week interview schedule with Fridays free";
    sarvam.mockResolvedValueOnce(claudeStream([PROGRAM]));
    const res = await compose.POST(post("compose", { data, goal }));
    expect(res.status).toBe(200);
    expect(await events(res)).toEqual([
      { type: "delta", text: PROGRAM }, { type: "done", program: PROGRAM, repaired: false },
    ]);
    expect(asked().messages[0]!.content).toContain(goal);
    expect((await compose.POST(post("compose", { data, goal: "x".repeat(501) }))).status).toBe(400);
  });
  it("writes with the person's note, and keeps it for the repair", async () => {
    sarvam.mockResolvedValueOnce(claudeStream([BROKEN])).mockResolvedValueOnce(claudeStream([PROGRAM]));
    await events(await compose.POST(post("compose", { data, about: "Vegetarian." })));
    expect(asked(0).messages.at(-1)!.content).toContain("Vegetarian.");
    expect(asked(1).messages.some((m) => m.content.includes("Vegetarian."))).toBe(true);
  });
  it("repairs a broken app once, telling Claude exactly what failed", async () => {
    sarvam.mockResolvedValueOnce(claudeStream([BROKEN])).mockResolvedValueOnce(claudeStream([PROGRAM]));
    const got = await events(await compose.POST(post("compose", { data })));
    expect(got.find((e) => e.type === "repairing")).toBeTruthy();
    expect(got.at(-1)).toEqual({ type: "done", program: PROGRAM, repaired: true });
    expect(sarvam).toHaveBeenCalledTimes(2);
    expect(asked(1).messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(asked(1).messages[2]!.content).toContain("left-pad");
  });
  it("says why when Claude cuts off part-way", async () => {
    sarvam.mockResolvedValue(claudeStream(["import"], "max_tokens"));
    expect(await events(await compose.POST(post("compose", { data })))).toEqual([
      { type: "delta", text: "import" },
      { type: "error", message: expect.stringContaining("too long") },
    ]);
  });
  it("says why when Claude refuses the request", async () => {
    sarvam.mockResolvedValue(claudeError(400, "invalid request"));
    const got = await events(await compose.POST(post("compose", { data })));
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ type: "error" });
  });
  it("refuses an app with no items", async () => {
    expect((await compose.POST(post("compose", { data: { ...data, items: [] } }))).status).toBe(400);
  });
});

describe("POST /api/make", () => {
  it("asks one grounded question before extracting or writing when the notch selection is ambiguous", async () => {
    const question = "Which of the listed prices should I track?";
    answers({ ideas: { ideas: [], question, choices: [" Both ", "Both", "First offer", ""] } });
    const res = await make.POST(post("make", { docs: two, interactive: true }));
    expect(res.status).toBe(200);
    expect(JSON.parse(await res.text())).toEqual({ type: "clarify", question, choices: ["Both", "First offer"] });
  });
  const two = [tab, { id: "t2", url: "https://shop.test/zen", title: "Zen", blocks: [{ id: "t2.1", text: "Price ₹84,990" }] }];
  const foundIn = (name: string, text: string, num: number, block: string) => ({ items: [{ name, facts: [{ field: "price", text, num, blocks: [block] }] }] });
  /** Sarvam answers the idea and each page's facts; Claude writes the app. */
  const answers = (overrides: { ideas?: unknown } = {}) =>
    sarvam.mockImplementation(async (url, init) => {
      if (String(url).startsWith("https://api.anthropic.com/")) return claudeStream([PROGRAM.slice(0, 20), PROGRAM.slice(20)]);
      const body = JSON.parse(String(init?.body)) as { response_format?: { json_schema?: { name: string } }; messages: { content: string }[] };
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
    expect(isClaude(3)).toBe(true);
    expect(sent(0).messages.at(-1)!.content).toContain("They say what they want: cheapest");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("use_quota", { kind: "build" });
  });

  it("describes a picture with Claude first and builds from what it shows", async () => {
    let n = 0;
    sarvam.mockImplementation(async (url, init) => {
      if (String(url).startsWith("https://api.anthropic.com/")) {
        const body = JSON.parse(String(init?.body)) as { stream?: boolean };
        return body.stream ? claudeStream([PROGRAM]) : claudeJsonReply({ lines: ["Air laptop", "Price ₹99,900"] });
      }
      const body = JSON.parse(String(init?.body)) as { response_format?: { json_schema?: { name: string } } };
      n++;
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
    expect(got[0]).toEqual({ type: "pictures", docs: [{ id: "p1", url: "origami-window://app/Preview/Picture%20from%20Preview", title: "Picture from Preview", blocks: [{ id: "p1.1", text: "Air laptop" }, { id: "p1.2", text: "Price ₹99,900" }] }] });
    expect(got.map((e) => e.type)).toEqual(["pictures", "idea", "found", "data", "delta", "done"]);
    expect(made.tabs).toEqual([{ id: "p1", url: "origami-window://app/Preview/Picture%20from%20Preview", title: "Picture from Preview" }]);
    expect(made.items[0]!.facts.price!.confirmed).toBe(true);
    expect(got.at(-1)!.type).toBe("done");
    expect(n).toBe(2);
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


it("continues the next verified day through compose without exposing partial code", async () => {
  const plan = { ...data, idea: { ...data.idea, kind: "plan", title: "Study schedules" } };
  const first = [["i1", "Identify the tradeoffs", 20]];
  const second = [["i2", "Explain the differences", 15]];
  const request = { data: plan, goal: "2-day practice plan", resume: { total: 2, days: [first] } };
  const row = JSON.stringify([2, 2, ...second]);
  sarvam.mockResolvedValueOnce(claudeStream([row.slice(0, 7), row.slice(7)]));
  const res = await compose.POST(post("compose", request));
  expect(res.status).toBe(200);
  expect(await events(res)).toEqual([
    { type: "study", total: 2 }, { type: "study", total: 2, day: second },
    { type: "done", program: expect.stringContaining(JSON.stringify([first, second])), repaired: false },
  ]);
  expect(asked().messages[0]!.content).toContain("Continue at day 2");
  expect(sarvam).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledTimes(1);
  const invalid = await compose.POST(post("compose", { ...request, resume: { total: 2, days: [[], [], []] } }));
  expect(invalid.status).toBe(400);
  expect(rpc).toHaveBeenCalledTimes(1);
});

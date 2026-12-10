import { EXTENSION_ID, type AppData, type ComposeEvent } from "@burned/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as compose from "./compose/route";
import * as extract from "./extract/route";
import * as ideas from "./ideas/route";

/** The real routes, with only Sarvam's HTTP replaced. */

const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const post = (path: string, body: unknown, origin: string | null = ORIGIN) =>
  new Request(`http://127.0.0.1:4747/api/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const idea = { kind: "decide", title: "Which laptop", pitch: "Pick one", item: "laptop", fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }] } as const;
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
const sarvamError = (status: number) => new Response(JSON.stringify({ error: { message: "upstream said no" } }), { status });
const sent = (n = 0) => JSON.parse(String(sarvam.mock.calls[n]![1]?.body)) as { model: string; messages: { content: string }[] };
const events = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as ComposeEvent);

beforeEach(() => {
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.stubGlobal("fetch", sarvam);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  sarvam.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const routes = [
  ["ideas", ideas.POST, { tabs: [tab] }],
  ["extract", extract.POST, { tab, idea }],
  ["compose", compose.POST, { data }],
] as const;

describe.each(routes)("POST /api/%s", (path, handler, good) => {
  it.each([["no origin", null], ["a website", "https://evil.test"], ["another extension", "chrome-extension://abcdefghijklmnopabcdefghijklmnop"]])("refuses %s without calling Sarvam", async (_, origin) => {
    const res = await handler(post(path, good, origin));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Only the Burned extension may use this server." });
    expect(sarvam).not.toHaveBeenCalled();
  });
  it("refuses a body that isn't JSON", async () => {
    const res = await handler(post(path, "{nope"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "The request wasn't JSON." });
  });
  it("refuses the wrong shape without calling Sarvam", async () => {
    const res = await handler(post(path, { nope: 1 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/^Bad request: /);
    expect(sarvam).not.toHaveBeenCalled();
  });
  it("only lets the extension read the answer", async () => {
    const res = await handler(post(path, { nope: 1 }));
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
});

describe.each(routes.slice(0, 2))("POST /api/%s when Sarvam fails", (path, handler, good) => {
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

describe("POST /api/ideas", () => {
  it("returns the ideas", async () => {
    sarvam.mockResolvedValue(jsonReply({ ideas: [idea] }));
    const res = await ideas.POST(post("ideas", { tabs: [tab], goal: "the cheapest" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ideas: [idea] });
    expect(sent().model).toBe("glm5.3-flash");
    expect(sent().messages[1]!.content).toContain("Price ₹99,900");
    expect(sent().messages[1]!.content).toContain("the cheapest");
  });
  it("returns none for unrelated tabs", async () => {
    sarvam.mockResolvedValue(jsonReply({ ideas: [] }));
    expect(await (await ideas.POST(post("ideas", { tabs: [tab] }))).json()).toEqual({ ideas: [] });
  });
  it.each([["no tabs", []], ["too many", Array.from({ length: 13 }, () => tab)], ["a page that isn't a website", [{ ...tab, url: "file:///etc/passwd" }]]])("refuses %s", async (_, tabs) => {
    expect((await ideas.POST(post("ideas", { tabs }))).status).toBe(400);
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

describe("OPTIONS", () => {
  it("answers for the extension only", () => {
    const res = ideas.OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
});

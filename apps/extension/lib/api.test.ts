import type { AppData, ComposeEvent, Idea, TabDoc } from "@origami/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getAbout } from "./about";
import { ask, compose, extract, fetchIdeas, findPages, refine } from "./api";
import { accessToken, SignedOut } from "./session";

vi.mock("./about", () => ({ getAbout: vi.fn(async () => "") }));
vi.mock("./session", async (real) => ({ ...(await real<typeof import("./session")>()), accessToken: vi.fn(async () => "token-1") }));

const idea: Idea = { kind: "decide", title: "T", pitch: "P", item: "laptop", fields: [] };
const doc: TabDoc = { id: "t1", url: "https://a.test/", title: "A", blocks: [] };
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("the server's API", () => {
  it("asks for ideas", async () => {
    fetchMock.mockResolvedValue(json({ ideas: [idea] }));
    expect(await fetchIdeas([doc], "cheap")).toEqual([idea]);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://127.0.0.1:4747/api/ideas");
    expect(init).toMatchObject({ method: "POST", headers: { "content-type": "application/json", authorization: "Bearer token-1" } });
    expect(JSON.parse(String(init!.body))).toEqual({ tabs: [doc], goal: "cheap" });
  });
  it("sends what the person said about themselves with ideas, composing and changing, and nothing when they said nothing", async () => {
    vi.mocked(getAbout).mockResolvedValue("Vegetarian, in Pune.");
    fetchMock.mockResolvedValue(json({ ideas: [] }));
    await fetchIdeas([doc]);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({ tabs: [doc], about: "Vegetarian, in Pune." });
    fetchMock.mockResolvedValue(new Response(`${JSON.stringify({ type: "done", program: "p", repaired: false })}\n`));
    for await (const _ of compose({ idea, tabs: [], items: [] })) void _;
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]!.body)).about).toBe("Vegetarian, in Pune.");
    fetchMock.mockResolvedValue(new Response(`${JSON.stringify({ type: "done", program: "p", repaired: false })}\n`));
    for await (const _ of refine({ idea, tabs: [], items: [] }, "p", "r")) void _;
    expect(JSON.parse(String(fetchMock.mock.calls[2]![1]!.body)).about).toBe("Vegetarian, in Pune.");
    vi.mocked(getAbout).mockResolvedValue("");
  });
  it("asks for a tab's facts", async () => {
    const items = [{ tabId: "t1", name: "Air", facts: {} }];
    fetchMock.mockResolvedValue(json({ items }));
    expect(await extract(doc, idea)).toEqual(items);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({ tab: doc, idea });
  });
  it("passes on what the server says went wrong", async () => {
    fetchMock.mockResolvedValue(json({ error: "Your Sarvam credits have run out." }, 402));
    await expect(extract(doc, idea)).rejects.toThrow("Your Sarvam credits have run out.");
  });
  it("says when the server crashed", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 500 }));
    await expect(extract(doc, idea)).rejects.toThrow("Origami's server failed (HTTP 500).");
  });
  it("says when the server isn't running", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(fetchIdeas([doc])).rejects.toThrow("Can't reach Origami at http://127.0.0.1:4747.");
  });
  it("asks the person to connect their account when they aren't signed in, without calling the server", async () => {
    vi.mocked(accessToken).mockRejectedValueOnce(new SignedOut());
    await expect(fetchIdeas([doc])).rejects.toThrow("Connect your Origami account to use the extension: http://127.0.0.1:4747/connect");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("asks the person to connect again when the server says they're signed out", async () => {
    fetchMock.mockResolvedValue(json({ error: "Sign in to Origami to do this." }, 401));
    await expect(fetchIdeas([doc])).rejects.toBeInstanceOf(SignedOut);
  });
  it("passes on the allowance message when today's is used up", async () => {
    fetchMock.mockResolvedValue(json({ error: "You've used today's 15 app builds. More free tomorrow, or upgrade for more.", kind: "build", limit: 15 }, 429));
    await expect(fetchIdeas([doc])).rejects.toThrow("You've used today's 15 app builds. More free tomorrow, or upgrade for more.");
  });
  it("reads events however the stream is cut up", async () => {
    const text = '{"type":"delta","text":"₹"}\n{"type":"done","program":"p","repaired":false}\n';
    const bytes = new TextEncoder().encode(text);
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bytes) c.enqueue(new Uint8Array([b]));
        c.close();
      },
    });
    fetchMock.mockResolvedValue(new Response(body));
    const events: ComposeEvent[] = [];
    for await (const e of compose({} as AppData)) events.push(e);
    expect(events).toEqual([
      { type: "delta", text: "₹" },
      { type: "done", program: "p", repaired: false },
    ]);
  });
  it("finds pages for a goal", async () => {
    const pages = [{ url: "https://a.test/", title: "A", why: "specs" }];
    fetchMock.mockResolvedValue(json({ reply: "Here.", pages }));
    expect(await findPages("compare phones")).toEqual({ reply: "Here.", pages });
    expect(fetchMock.mock.calls[0]![0]).toBe("http://127.0.0.1:4747/api/find");
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({ goal: "compare phones", earlier: [] });
  });
  it("streams a change and an answer", async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"type":"done","program":"p2","repaired":false}\n'));
    const changes: ComposeEvent[] = [];
    for await (const e of refine({} as AppData, "p1", "add a table")) changes.push(e);
    expect(changes).toEqual([{ type: "done", program: "p2", repaired: false }]);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({ data: {}, program: "p1", request: "add a table" });

    fetchMock.mockResolvedValueOnce(new Response('{"type":"delta","text":"Yes [2]."}\n{"type":"done"}\n'));
    const stop = new AbortController();
    const answer = [];
    for await (const e of ask({ page: doc, question: "q", history: [] }, stop.signal)) answer.push(e);
    expect(answer).toEqual([{ type: "delta", text: "Yes [2]." }, { type: "done" }]);
    expect(fetchMock.mock.calls[1]![0]).toBe("http://127.0.0.1:4747/api/ask");
    expect(fetchMock.mock.calls[1]![1]!.signal).toBe(stop.signal);
  });
  it("doesn't blame the server when the asker stopped", async () => {
    const stop = new AbortController();
    stop.abort();
    fetchMock.mockRejectedValue(new DOMException("aborted", "AbortError"));
    await expect(ask({ page: doc, question: "q", history: [] }, stop.signal).next()).rejects.toThrow("aborted");
  });
});

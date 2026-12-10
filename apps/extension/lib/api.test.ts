import type { AppData, ComposeEvent, Idea, TabDoc } from "@burned/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { compose, extract, fetchIdeas } from "./api";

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
    expect(init).toMatchObject({ method: "POST", headers: { "content-type": "application/json" } });
    expect(JSON.parse(String(init!.body))).toEqual({ tabs: [doc], goal: "cheap" });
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
    await expect(extract(doc, idea)).rejects.toThrow("Burned's server failed (HTTP 500).");
  });
  it("says when the server isn't running", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(fetchIdeas([doc])).rejects.toThrow("Burned's server isn't running. Start it with: pnpm dev");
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
});

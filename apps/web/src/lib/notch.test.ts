import { type AppData, windowUrl } from "@origami/core";
import { describe, expect, it, vi } from "vitest";

import { displayedProgress, planProgress } from "./planProgress";
import { macCallback } from "./macConnect";
import { appendScreen, clipForm, desktopCard, partsOf, widgetCard, type ScreenSource, sourceMessage } from "./notch";

const sources: ScreenSource[] = [
  { id: "s1", kind: "selection", app: "Preview", text: "Battery: 18 h\nPrice: ₹89,990" },
  { id: "w1", kind: "window", app: "Preview", title: "specs.pdf", lines: ["Zen 13", "Battery 18 h"] },
  { id: "w2", kind: "window", app: "Finder", title: "Downloads", lines: [] },
  { id: "b1", kind: "tab", app: "Google Chrome", url: "https://example.com/aero", title: "Aero 14 review" },
  { id: "b2", kind: "tab", app: "Safari", url: "file:///Users/me/secret.html", title: "local file" },
  { id: "x1", kind: "shot", app: "Numbers", lines: ["Model", "Price", "Zen 13", "₹89,990", "Aero 14", "₹1,04,990", "Forge 16", "₹1,49,990"], png: "AAAA" },
  { id: "x2", kind: "shot", app: "Photos", lines: ["Q3"], png: "iVBORw0KGgo=" },
];

describe("partsOf", () => {
  it("makes pages here, leaves web tabs for the server and sends boxes with little text as pictures, numbered in order", () => {
    const parts = partsOf(sources);
    expect(parts.docs.map((d) => [d.id, d.url, d.title, d.blocks.map((b) => b.text)])).toEqual([
      ["t1", windowUrl("Preview", "Selected text"), "Selected in Preview", ["Battery: 18 h", "Price: ₹89,990"]],
      ["t2", windowUrl("Preview", "specs.pdf"), "specs.pdf", ["Zen 13", "Battery 18 h"]],
      [
        "t4",
        windowUrl("Numbers", "Selection in Numbers"),
        "Selection in Numbers",
        ["Model", "Price", "Zen 13", "₹89,990", "Aero 14", "₹1,04,990", "Forge 16", "₹1,49,990"],
      ],
    ]);
    expect(parts.toRead).toEqual([{ id: "t3", url: "https://example.com/aero" }]);
    expect(parts.pictures).toEqual([{ tabId: "t5", app: "Photos", png: "iVBORw0KGgo=" }]);
    // An empty window and a file:// tab are left out, and don't use up a number.
    expect(parts.keys).toEqual({ t1: "s1", t2: "w1", t3: "b1", t4: "x1", t5: "x2" });
  });

  it("stops at 12 pages and 4 pictures", () => {
    const many: ScreenSource[] = Array.from({ length: 20 }, (_, i) => ({ id: `w${i}`, kind: "window", app: "Notes", title: `n${i}`, lines: [`note ${i}`] }));
    expect(partsOf(many).docs).toHaveLength(12);
    const pics: ScreenSource[] = Array.from({ length: 6 }, (_, i) => ({ id: `x${i}`, kind: "shot", app: "Photos", lines: [], png: "AAAA" }));
    const parts = partsOf(pics);
    expect(parts.pictures.map((p) => p.tabId)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(Object.values(parts.keys)).toEqual(["x0", "x1", "x2", "x3"]);
  });
});

describe("macCallback", () => {
  const session = { access_token: "a.b.c", refresh_token: "r1" };
  it("puts the state and tokens in the fragment of the app's address", () => {
    const url = new URL(macCallback("abcdefghijklmnop", session));
    expect(url.protocol).toBe("origami:");
    expect(Object.fromEntries(new URLSearchParams(url.hash.slice(1)))).toEqual({ state: "abcdefghijklmnop", access_token: "a.b.c", refresh_token: "r1" });
  });
  it.each([[null], ["short"], ["has spaces in it ok"], ["<script>alert(1)</script>xx"]])(
    "refuses to hand over a session without a proper state (%s)",
    (state) => {
      expect(() => macCallback(state, session)).toThrow("only works when the Origami Mac app opens it");
    },
  );
});

describe("sourceMessage", () => {
  const link = (s: { url: string }) => `${s.url}#quoted`;

  it("points at the value in the window it came from", () => {
    const url = windowUrl("Numbers", "Laptops 2026");
    expect(sourceMessage({ url, quote: "Zen 13 costs ₹89,990", value: "₹89,990" }, link)).toEqual({
      type: "focus",
      app: "Numbers",
      title: "Laptops 2026",
      value: "₹89,990",
      quote: "Zen 13 costs ₹89,990",
    });
  });

  it("opens a web source at its quote", () => {
    expect(sourceMessage({ url: "https://example.com/aero", quote: "18 hours", value: "18" }, link)).toEqual({
      type: "open",
      url: "https://example.com/aero#quoted",
    });
  });

  it("keeps a missing value and quote as null, for the Mac to bring the window forward alone", () => {
    expect(sourceMessage({ url: windowUrl("Preview", "a.pdf"), quote: null, value: null }, link)).toEqual({
      type: "focus",
      app: "Preview",
      title: "a.pdf",
      value: null,
      quote: null,
    });
  });
});

describe("clipForm", () => {
  it("turns the Mac's base64 recording into the WAV file the route takes, byte for byte", async () => {
    const bytes = new Uint8Array([82, 73, 70, 70, 0, 255, 16, 128]);
    const form = clipForm(btoa(String.fromCharCode(...bytes)));
    const file = form.get("audio") as File;
    expect([...form.keys()]).toEqual(["audio"]);
    expect(file.name).toBe("ask.wav");
    expect(file.type).toBe("audio/wav");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);
  });
});

describe("appendScreen", () => {
  it("extracts two selections from the same native app under separate ids, with no build or page fetch", async () => {
    const data: AppData = {
      idea: { kind: "decide", item: "laptop", title: "Laptops", pitch: "Compare", fields: [] },
      items: [],
      tabs: [{ id: "t2", title: "Old", url: "https://test.example" }],
    };
    const http = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", http);
    try {
      const progress = vi.fn();
      const first = { name: "Aero", tabId: "t3", facts: {} };
      const second = { name: "Zen", tabId: "t4", facts: {} };
      for (const item of [first, second]) http.mockResolvedValueOnce(Response.json({ items: [item] }));
      const result = await appendScreen(data, [sources[0], sources[0]], progress);
      const url = windowUrl("Preview", "Selected text");
      const title = "Selected in Preview";
      expect(result).toEqual({
        ...data,
        tabs: [...data.tabs, { id: "t3", url, title }, { id: "t4", url, title }],
        items: [
          { ...first, id: "i1" },
          { ...second, id: "i2" },
        ],
      });
      expect(data.items).toEqual([]);
      expect(data.tabs).toHaveLength(1);
      expect(http.mock.calls.map(([path, init]) => [path, JSON.parse(String(init?.body))])).toEqual(
        ["t3", "t4"].map((id) => [
          "/api/extract",
          {
            idea: data.idea,
            tab: {
              id,
              url,
              title,
              blocks: [
                { id: id + ".1", text: "Battery: 18 h" },
                { id: id + ".2", text: "Price: ₹89,990" },
              ],
            },
          },
        ]),
      );
      expect(progress.mock.calls).toEqual([["Reading Preview · 1 of 2"], ["Reading Preview · 2 of 2"]]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});


it("sends only confirmed, populated fields to native cards in display order", () => {
  const field = { kind: "text", unit: null, better: null } as const;
  const fact = { num: null, quote: "private source", blockIds: ["t1.1"], confirmed: true };
  const data: AppData = {
    idea: {
      title: "Laptops", kind: "decide", item: "Laptop", pitch: "Choose a laptop",
      fields: ["Price", "Display", "Battery", "Weight", "CPU"].map((label) => ({ ...field, key: label, label })),
    },
    tabs: [{ id: "t1", url: "https://private.test", title: "Personal" }],
    items: [
      { id: "1", name: "Zen", tabId: "t1", facts: {
        Battery: { ...fact, text: "18 h" }, Weight: { ...fact, text: " " },
        Display: { ...fact, text: "4K", confirmed: false }, Price: { ...fact, text: "₹89,990" },
      } },
      { id: "2", name: "Aero", tabId: "t1", facts: {} },
    ],
  };
  const request = { title: "My widget", appId: "123", items: ["2"] };
  expect(widgetCard({ appId: request.appId, title: "Interview", tasks: ["Trees", "Graphs"] }, data)).toEqual({
    title: "Interview", kind: "plan", rows: [{ name: "Trees", details: [] }, { name: "Graphs", details: [] }],
  });
  expect(widgetCard(request, data)).toEqual({ title: "My widget", kind: "decide", rows: [{ name: "Aero", details: [] }] });
  expect(() => widgetCard({ ...request, items: ["missing"] }, data)).toThrow("changed");
  expect(desktopCard("My picks", data)).toEqual({
    title: "My picks", kind: "decide",
    rows: [
      { name: "Zen", details: [{ label: "Price", value: "₹89,990" }, { label: "Battery", value: "18 h" }] },
      { name: "Aero", details: [] },
    ],
  });
});

it("keeps units and file references on a merged comparison without exposing file contents", () => {
  const data: AppData = {
    idea: {
      title: "College offers", kind: "decide", item: "college", pitch: "Compare fees",
      fields: [
        { key: "fees", kind: "number", label: "Fees", unit: "INR/year", better: "lower" },
        { key: "seats", kind: "number", label: "Seats", unit: null, better: null },
        { key: "address", kind: "text", label: "Location", unit: null, better: null },
      ],
    },
    tabs: ["College.csv", "Offer.pdf", "Other.pdf"].map((title, i) => ({
      id: "t" + i, url: windowUrl("Imported file", title), title,
    })),
    items: [{ id: "i1", tabId: "t0", name: "IIT Madras", facts: {
      fees: { confirmed: true, text: "120000", num: 120000, blockIds: ["t1.5"], quote: "Page 3 · fees 120000, confidential notes" },
      seats: { confirmed: true, text: "80", num: 80, blockIds: ["t0.1"], quote: "Row 2 · seats = 80" },
      address: { confirmed: false, text: "other", num: null, blockIds: ["t2.1"], quote: "Page 1 · hidden" },
    } }],
  };
  const before = structuredClone(data);
  expect(desktopCard("Shortlist", data)).toEqual({
    title: "Shortlist", kind: "decide", rows: [{ name: "IIT Madras", details: [
      { label: "Fees (INR/year)", value: "120000" }, { label: "Seats", value: "80" },
      { label: "Source", value: "Offer.pdf · Page 3 · College.csv · Row 2" },
    ] }],
  });
  expect(data).toEqual(before);
});

it("uses whole-plan progress, never the day index, sources or an ambiguous counter", () => {
  const read = (innerText: string, counters: Record<string, string>[] = []) => displayedProgress({
    innerText, querySelectorAll: () => counters.map(values => ({ getAttribute: (name: string) => values[name] })),
  } as unknown as HTMLElement);
  expect(read("Day 5 of 63\n25 planning inputs\n7% done\n8 of 117 suggested tasks")).toEqual({ current: 8, total: 117 });
  expect(read("Day 5 of 63\n25 planning inputs")).toBeNull();
  expect(read("1 of 3 tasks\n5 of 6 tasks")).toBeNull();
  expect(read("1 of 3 tasks", [{ "data-plan-completed": "9", "data-plan-total": "117" }])).toEqual({ current: 9, total: 117 });
  for (const current of [1.2, -1, 118, NaN, "1"]) expect(planProgress({ current, total: 117 })).toBeNull();
  expect(planProgress({ current: 0, total: 0 })).toBeNull();
  expect(planProgress({ current: 0, total: 17, private: true })).toEqual({ current: 0, total: 17 });
});

it("keeps a planner’s independent measures separate from source and schedule counts", () => {
  const read = (innerText: string) => displayedProgress({ innerText, querySelectorAll: () => [] } as unknown as HTMLElement);
  const label = "63 days · 9 weeks\nAll 150 problems by day 29, plus 16 design topics. From the page: 0/150Solved\n17 items · 3 sources";
  const initial = read(label + "\nDays done\n3 %\nProblems done\n12/ 150\nTopics mastered\n3 / 16");
  expect(initial).toEqual({ current: 12, total: 150, unit: "problems", alternatives: [
    { current: 3, total: 16, unit: "topics" }, { current: 3, total: 100, unit: "daysPercent" },
  ] });
  expect(planProgress({ ...initial, notes: "private" })).toEqual(initial);
  expect(read(label + "\nDays done 3% Problems done 12/150 Topics mastered 4/16")).toEqual({
    ...initial, alternatives: [{ current: 4, total: 16, unit: "topics" }, { current: 3, total: 100, unit: "daysPercent" }],
  });
  expect(read(label)).toBeNull();
  expect(read("Days completed 2 of 63")).toEqual({ current: 2, total: 63, unit: "days" });
  expect(read("Problems done 4/5 Problems done 2/4")).toBeNull();
  expect(read("Topics mastered 19/16 Days done 101%")).toBeNull();
  expect(read("Problems done 1.5/150")).toBeNull();
  expect(planProgress({ ...initial, alternatives: [initial] })).toBeNull();
  expect(planProgress({ current: 1, total: 10, unit: "notes" })).toBeNull();
  expect(planProgress({ current: 1, total: 10, unit: "daysPercent" })).toBeNull();
});

it("tracks the percentage and problem fraction in a saved NeetCode planner without reading its inputs", () => {
  const read = (innerText: string) => displayedProgress({ innerText, querySelectorAll: () => [] } as unknown as HTMLElement);
  const inputs = "13 items · 3 sources\nEasy0/28 Medium0/101 Hard0/21 0/150Solved";
  expect(read("0%\n0 / 150 problems\n" + inputs)).toEqual({ current: 0, total: 150, unit: "problems" });
  expect(read("8 %\n12 / 150 problems\n" + inputs)).toEqual({ current: 12, total: 150, unit: "problems" });
  expect(read("1% 1 of 150 problems")).toEqual({ current: 1, total: 150, unit: "problems" });
  expect(read("80% 12 / 150 problems")).toBeNull();
  expect(read("8% 12 / 150 problems 50% 1 / 2 problems")).toBeNull();
  expect(read("Try 5 / 10 problems today\n" + inputs)).toBeNull();
});

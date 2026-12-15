import type { AppData, Idea, MakeEvent, TabDoc } from "@origami/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildFromSources, linksIn, MAX_LINKS, type StartProgress, type BuildRetry, startApp } from "./start";

const idea = { kind: "decide", title: "Which laptop", pitch: "Pick one", item: "laptop", fields: [] } as unknown as Idea;
const data = { idea, tabs: [], items: [] } as unknown as AppData;
const doc = (id: string, url: string): TabDoc => ({ id, url, title: id, blocks: [{ id: `${id}.1`, text: "x" }] });
const ndjson = (events: MakeEvent[]) =>
  new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""), { headers: { "content-type": "application/x-ndjson" } });
const fetcher = vi.fn<typeof fetch>();
const body = (n: number) => JSON.parse(String(fetcher.mock.calls[n]![1]?.body));
const path = (n: number) => String(fetcher.mock.calls[n]![0]);

/** Answers each API path the way the server would. */
function serve(routes: Record<string, (init: RequestInit) => Response>) {
  fetcher.mockImplementation(async (input, init) => {
    const p = String(input)
      .replace(/^\/api\//, "")
      .replace(/\/[0-9a-f-]{36}$/, "/:id");
    const route = routes[p];
    if (!route) throw new Error(`unexpected call to ${p}`);
    return route(init ?? {});
  });
}

const app = { id: "11111111-1111-1111-1111-111111111111", title: "Which laptop", idea, program: "export default 1", data };
const made = (): MakeEvent[] => [
  { type: "idea", idea },
  { type: "found", tabId: "t1", count: 3 },
  { type: "found", tabId: "t2", count: 0 },
  { type: "data", data },
  { type: "delta", text: "a\nb\n" },
  { type: "delta", text: "c" },
  { type: "done", program: "a\nb\nc", repaired: false },
];

beforeEach(() => vi.stubGlobal("fetch", fetcher));
afterEach(() => {
  fetcher.mockReset();
  vi.unstubAllGlobals();
});

it("starts from Mac text directly and reveals real items before the full table and final save", async () => {
  const selection = doc("t1", "origami-window://app/Notes/Selected");
  serve({
    make: () => ndjson(made().map(e => e.type === "found" && e.count ? { ...e, names: ["IIT Madras"] } : e)),
    apps: () => Response.json({ ...app, program: null, data: null }, { status: 201 }),
    "apps/:id": () => Response.json(app),
  });
  const seen: StartProgress[] = [];
  const result = await buildFromSources({ goal: "Compare", docs: [selection], pictures: [], toRead: [] }, "", p => seen.push(p), new AbortController().signal);
  expect(result).toEqual(app);
  expect([path(0), path(1), path(2)]).toEqual(["/api/make", "/api/apps", "/api/apps/" + app.id]);
  expect(body(0)).toEqual({ docs: [selection], goal: "Compare", pictures: [], interactive: true });
  expect(seen[0].sources).toEqual([{ id: "t1", label: "t1", state: "reading" }]);
  expect(seen.find(p => p.sources[0].names)?.preview).toBeUndefined();
  expect(seen.at(-1)).toEqual({ title: idea.title, stage: "Saving", lines: 3, preview: data,
    sources: [{ id: "t1", label: "t1", state: "done", names: ["IIT Madras"], note: "3 found" }] });
});

it("retains the interpreted capture through clarification without uploading it again", async () => {
  const screen = doc("t1", "origami-window://app/Notes/Trip");
  const question = "Which part of the trip?";
  const choices = ["Travel costs", "Packing"];
  serve({ make: () => ndjson([{ type: "pictures", docs: [screen] }, { type: "clarify", question, choices }]) });
  await expect(buildFromSources({ goal: "Trip", docs: [], pictures: [{tabId: "t1", app: "Notes", png: "abc"}], toRead: [] },
    "", () => {}, new AbortController().signal)).rejects.toMatchObject({ question, choices, docs: [screen], goal: "Trip" });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(path(0)).toBe("/api/make");
});

it("streams confirmed rows before the final app, including if writing fails", async () => {
  const source = doc("t1", "https://example.com");
  const row = { name: "Offer", tabId: "t1", facts: { price: { text: "₹50", num: 50, quote: "₹50", confirmed: true, blockIds: ["t1.1"] } } };
  serve({ make: () => ndjson([{ type: "idea", idea }, { type: "found", tabId: "t1", rows: [row], count: 1 },
    { type: "repairing", problems: ["Missing control"] }, { type: "error", message: "Could not render" }]) });
  const seen: StartProgress[] = [];
  await expect(buildFromSources({ goal: "Compare", docs: [source], pictures: [], toRead: [] }, "", p => seen.push(p),
    new AbortController().signal)).rejects.toThrow("Could not render");
  expect(seen.at(-1)?.partial?.items).toEqual([{ ...row, id: expect.any(String) }]);
  expect(seen.at(-1)?.stage).toBe("Checking and fixing controls");
  expect(seen.at(-1)?.preview).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

describe("linksIn", () => {
  it("takes the links out, without trailing punctuation, and keeps the rest as the goal", () => {
    expect(linksIn("compare https://a.test/x, and https://b.test/y). for coding")).toEqual({
      urls: ["https://a.test/x", "https://b.test/y"],
      goal: "compare and for coding",
    });
  });

  it("drops repeats but keeps extra links visible for correction", () => {
    const many = Array.from({ length: MAX_LINKS + 3 }, (_, i) => `https://s${i}.test/`).join(" ");
    expect(linksIn(`https://a.test/ https://a.test/ ${many}`).urls).toHaveLength(MAX_LINKS + 4);
    expect(linksIn("https://a.test/ https://a.test/").urls).toEqual(["https://a.test/"]);
  });

  it("leaves a plain goal alone", () => {
    expect(linksIn("  Plan 3 days in   Hampi ")).toEqual({ urls: [], goal: "Plan 3 days in Hampi" });
  });
});

describe("startApp", () => {
  it("rejects overflow before spending allowance", async () => {
    for (const text of [Array.from({ length: 13 }, (_, i) => "https://a.test/" + i).join(" "), "x".repeat(501)]) {
      await expect(startApp(text, "", vi.fn(), new AbortController().signal)).rejects.toThrow();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("finds pages for a goal, reads them, makes the app in one stream, saves it built, and reports each step", async () => {
    serve({
      find: () =>
        Response.json({
          reply: "Found two.",
          provider: "Monid",
          pages: [
            { url: "https://a.test/", title: "Aero 14", why: "Battery specs" },
            { url: "https://b.test/", title: "", why: "" },
          ],
        }),
      read: () =>
        Response.json({
          pages: [
            { id: "t1", url: "https://a.test/", doc: doc("t1", "https://a.test/") },
            { id: "t2", url: "https://b.test/", doc: doc("t2", "https://b.test/") },
          ],
        }),
      make: () => ndjson(made()),
      apps: () => Response.json({ ...app, program: null, data: null }, { status: 201 }),
      "apps/:id": () => Response.json(app),
    });
    const seen: StartProgress[] = [];
    const saved = await startApp("Which laptop for coding", "student", (p) => seen.push(p), new AbortController().signal);

    expect(saved).toEqual(app);
    expect([path(0), path(1), path(2), path(3), path(4)]).toEqual(["/api/find", "/api/read", "/api/make", "/api/apps", `/api/apps/${app.id}`]);
    expect(body(0)).toEqual({ goal: "Which laptop for coding" });
    expect(body(1)).toEqual({
      pages: [
        { id: "t1", url: "https://a.test/" },
        { id: "t2", url: "https://b.test/" },
      ],
    });
    expect(body(2)).toEqual({
      docs: [doc("t1", "https://a.test/"), doc("t2", "https://b.test/")],
      pictures: [],
      goal: "Which laptop for coding",
      about: "student",
      interactive: true,
    });
    expect(body(3)).toEqual({ idea, docs: [doc("t1", "https://a.test/"), doc("t2", "https://b.test/")] });
    expect(body(4)).toMatchObject({ data, program: "a\nb\nc", docs: [] });

    expect(seen.map((p) => p.stage)).toEqual(
      expect.arrayContaining(["Finding the pages", "Reading 2 pages found with Monid", "Choosing what to make", "Reading what's needed", "Writing the app", "Saving"]),
    );
    const last = seen.at(-1)!;
    expect(last.title).toBe("Which laptop");
    expect(last.lines).toBe(3);
    expect(seen.find((step) => step.stage === "Writing the app")?.preview).toEqual(data);
    expect(last.sources).toEqual([
      { id: "t1", label: "Aero 14", state: "done", note: "3 found", discovery: { provider: "Monid", site: "a.test", why: "Battery specs" } },
      { id: "t2", label: "b.test", state: "failed", note: "Nothing for this app", discovery: { provider: "Monid", site: "b.test", why: "" } },
    ]);
  });

  it("uses pasted links without searching, and the rest of the text as the goal", async () => {
    serve({
      read: () => Response.json({ pages: [{ id: "t1", url: "https://a.test/x", doc: doc("t1", "https://a.test/x") }] }),
      make: () => ndjson(made()),
      apps: () => Response.json(app, { status: 201 }),
      "apps/:id": () => Response.json(app),
    });
    await startApp("rank these https://a.test/x", "", () => {}, new AbortController().signal);
    expect(path(0)).toBe("/api/read");
    expect(body(1)).toMatchObject({ goal: "rank these" });
    expect(body(1).about).toBeUndefined();
  });

  it("says what the search said when it found nothing, and stops", async () => {
    serve({ find: () => Response.json({ reply: "I couldn't find pages about that.", pages: [] }) });
    await expect(startApp("zzzz qqq", "", () => {}, new AbortController().signal)).rejects.toThrow("I couldn't find pages about that.");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("stops when no page can be read, naming why, without making anything", async () => {
    serve({ read: () => Response.json({ pages: [{ id: "t1", url: "https://a.test/", error: "Blocked by the site" }] }) });
    const seen: StartProgress[] = [];
    await expect(startApp("https://a.test/", "", (p) => seen.push(p), new AbortController().signal)).rejects.toThrow("None of those pages could be read");
    expect(seen.at(-1)!.sources).toEqual([{ id: "t1", label: "a.test", state: "failed", note: "Blocked by the site" }]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("passes the server's failure through", async () => {
    serve({
      read: () => Response.json({ pages: [{ id: "t1", url: "https://a.test/", doc: doc("t1", "https://a.test/") }] }),
      make: () =>
        ndjson([
          { type: "idea", idea },
          { type: "error", message: "Nothing to build from." },
        ]),
    });
    await expect(startApp("https://a.test/", "", () => {}, new AbortController().signal)).rejects.toThrow("Nothing to build from.");
  });
});

it("retries a stalled Mac writer without fetching sources or uploading the picture twice", async () => {
  const retry: BuildRetry = {};
  const capture = doc("t1", "origami-window://app/Notes/Selected");
  const input = { goal: "Plan", docs: [], toRead: [], pictures: [{ tabId: "t1", app: "Notes", png: "abc" }] };
  const seen: StartProgress[] = [];
  serve({
    make: () => ndjson([{ type: "pictures", docs: [capture] }, { type: "idea", idea },
      { type: "found", tabId: "t1", count: 2 }, { type: "data", data }]),
    compose: () => ndjson([{ type: "done", program: "ok", repaired: false }]),
    apps: () => Response.json({ ...app, program: null, data: null }, { status: 201 }),
    "apps/:id": () => Response.json(app),
  });
  const run = () => buildFromSources(input, "student", p => seen.push(p), new AbortController().signal, undefined, retry);
  await expect(run()).rejects.toThrow("stopped");
  expect(retry.ready).toEqual({ data, docs: [capture], sources: [{ id: "t1", label: "Capture from Notes", state: "done", note: "2 found" }] });
  seen.length = 0;
  expect(await run()).toEqual(app);
  expect([0,1,2,3].map(path)).toEqual(["/api/make", "/api/compose", "/api/apps", "/api/apps/" + app.id]);
  expect(body(1)).toEqual({ data, goal: "Plan", about: "student" });
  expect(body(2)).toEqual({ idea, docs: [capture] });
  expect(seen[0]).toEqual({ preview: data, title: idea.title, stage: "Writing the app", sources: retry.ready!.sources, lines: 0 });
});

it("aborts a silent build and releases the idle timer", async () => {
  vi.useFakeTimers();
  try {
    fetcher.mockImplementation((_path, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason));
    }));
    const run = buildFromSources({ docs: [doc("t1", "https://example.com")], goal: "Plan", pictures: [], toRead: [] },
      "", vi.fn(), new AbortController().signal);
    const check = expect(run).rejects.toThrow("No build updates");
    await vi.advanceTimersByTimeAsync(120_001);
    await check;
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

it("persists a reader's checks, pace and current day together with the final task count", async () => {
  const study = { ...idea, kind: "plan" as const, title: "Study schedule" };
  const plan = { ...data, idea: study };
  const task: [string, string, number] = ["i1", "Review graph traversal", 30];
  const events: MakeEvent[] = [
    { type: "idea", idea: study }, { type: "data", data: plan }, { type: "study", total: 3 },
    { type: "study", total: 3, day: [task] }, { type: "study", total: 3, day: [task, task] },
    { type: "repairing", problems: ["Resume at day 3"] }, { type: "study", total: 3, day: [task] },
    { type: "done", program: "ready", repaired: true },
  ];
  const state = { study: { day: 2, checked: ["1:0:i1"], pace: 80 }, "origami:planProgress": { current: 1, total: 4 } };
  serve({
    make: () => ndjson(events),
    apps: () => Response.json(app, { status: 201 }),
    "apps/:id": () => Response.json({ ...app, state, program: "ready", data: plan, idea: study }),
  });
  const seen: StartProgress[] = [];
  const saved = await buildFromSources({ docs: [doc("t1", "https://a.test")], goal: "Study", pictures: [], toRead: [] }, "", p => {
    seen.push(p);
    const s = p.study;
    if (s?.days.length === 1 && !s.value.checked.length) s.onChange({ day: 1, checked: ["1:0:i1"], pace: 80 });
    if (s?.days.length === 2 && s.value.day === 1) s.onChange({ ...s.value, day: 2 });
  }, new AbortController().signal);
  expect(seen.filter(p => p.study).map(p => p.study!.days.length)).toEqual([0, 1, 1, 2, 2, 2, 3, 3]);
  expect(seen.find(p => p.study)?.study?.value).toEqual({ day: 1, checked: [], pace: 100 });
  expect(seen.at(-1)?.stage).toBe("Saving");
  expect(body(2)).toEqual({ data: plan, program: "ready", readAt: expect.any(String), docs: [], state });
  expect(saved).toEqual({ ...app, state, program: "ready", data: plan, idea: study });
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("keeps an interrupted plan out of the library even when the stream claims completion", async () => {
  serve({ make: () => ndjson([{ type: "idea", idea }, { type: "data", data }, { type: "study", total: 30 },
    { type: "study", total: 30, day: [["i1", "Read", 10]] }, { type: "done", program: "oops", repaired: false }]) });
  await expect(buildFromSources({ docs: [doc("t1", "https://a.test")], goal: "Study", pictures: [], toRead: [] }, "",
    vi.fn(), new AbortController().signal)).rejects.toThrow("incomplete");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("resumes from completed days on Mac and retries a failed save on the same app without another model call", async () => {
  const retry: BuildRetry = {};
  const task: [string, string, number] = ["i1", "Practice", 30];
  const input = { docs: [doc("t1", "https://a.test")], goal: "Study", pictures: [], toRead: [] };
  let tries = 0;
  serve({
    make: () => ndjson([{ type: "idea", idea }, { type: "data", data }, { type: "study", total: 2 },
      { type: "study", total: 2, day: [task] }, { type: "error", message: "Interrupted" }]),
    compose: () => ndjson([{ type: "study", total: 2 }, { type: "study", total: 2, day: [task] },
      { type: "done", program: "ready", repaired: false }]),
    apps: () => Response.json(app, { status: 201 }),
    "apps/:id": () => ++tries === 1 ? Response.json({ error: "save failed" }, { status: 503 }) : Response.json(app),
  });
  const run = () => buildFromSources(input, "", p => {
    if (p.study?.days.length === 1 && !p.study.value.checked.length)
      p.study.onChange({ ...p.study.value, checked: ["1:0:i1"] });
  }, new AbortController().signal, undefined, retry);
  await expect(run()).rejects.toThrow("Interrupted");
  await expect(run()).rejects.toThrow("save failed");
  expect(body(1)).toEqual({ data, goal: "Study", resume: { total: 2, days: [[task]] } });
  expect(await run()).toEqual(app);
  expect([0,1,2,3,4].map(path)).toEqual(["/api/make","/api/compose","/api/apps","/api/apps/"+app.id,"/api/apps/"+app.id]);
  expect(body(4).state).toEqual({ study: { checked: ["1:0:i1"], day: 1, pace: 100 }, "origami:planProgress": { current: 1, total: 2 } });
  expect(body(4)).toEqual({ ...body(3), readAt: expect.any(String) });
  expect(fetcher).toHaveBeenCalledTimes(5);
});

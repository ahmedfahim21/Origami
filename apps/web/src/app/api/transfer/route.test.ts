import { describe, expect, it, vi } from "vitest";
import { signedIn, type Db } from "@/lib/auth";
import { makeRequest } from "@origami/core/server";
import { partsOf } from "@/lib/notch";
import { POST } from "./route";

vi.mock("@/lib/auth", async (real) => ({ ...(await real<typeof import("@/lib/auth")>()), signedIn: vi.fn() }));
const origin = "http://127.0.0.1:4747";
const post = async (body: unknown, userId = "owner") => {
  vi.mocked(signedIn).mockResolvedValue(userId ? { userId, db: {} as Db } : null);
  const res = await POST(new Request(origin + "/api/transfer", {
    method: "POST", headers: { origin, host: "127.0.0.1:4747", "content-type": "application/json" }, body: JSON.stringify(body),
  }), { params: Promise.resolve({}) });
  if (res.ok) expect(res.headers.get("cache-control")).toBe("private, no-store");
  return { status: res.status, body: await res.json() };
};
const build = { kind: "build", goal: "Compare", docs: [], pictures: [], toRead: [{ id: "t1", url: "https://college.test/" }] };
const widget = { kind: "widget", appId: crypto.randomUUID(), title: "College finder", items: ["i1"] };

describe("private Mac transfers", () => {
  it("hands a Notes selection, Preview document and small capture to the build API without browser tabs", async () => {
    const { docs, pictures, toRead } = partsOf([
      { kind: "selection", id: "sel", app: "Notes", text: "Arrays, sorting and graphs" },
      { kind: "window", id: "w1", app: "Preview", title: "Guide.pdf", lines: ["Trees and tries", "Graph traversal"] },
      { kind: "shot", id: "x1", app: "Numbers", lines: ["45 min"], png: "iVBORw0KGgo=" },
    ]);
    const goal = "Make a two-week study plan";
    const created = await post({ kind: "build", docs, pictures, toRead, goal });
    expect(created).toEqual({ status: 201, body: { ticket: expect.any(String) } });
    const take = { ...created.body, kind: "take", purpose: "build" };
    const result = await post(take);
    expect(result).toEqual({ status: 200, body: {
      kind: "build", goal, toRead: [], pictures: [{ tabId: "t3", app: "Numbers", png: "iVBORw0KGgo=" }],
      docs: [
        { id: "t1", title: "Selected in Notes", url: "origami-window://app/Notes/Selected%20text",
          blocks: [{ id: "t1.1", text: "Arrays, sorting and graphs" }] },
        { id: "t2", title: "Guide.pdf", url: "origami-window://app/Preview/Guide.pdf",
          blocks: [{ id: "t2.1", text: "Trees and tries" }, { id: "t2.2", text: "Graph traversal" }] },
      ],
    } });
    expect(makeRequest.parse({ ...result.body, interactive: true })).toEqual({ docs, pictures, goal, interactive: true });
    expect((await post(take)).status).toBe(404);
  });

  it.each([build, widget, { ...widget, gallery: true }, ...["review", "checklist", "floating"].map(destination => ({ ...widget, destination }))])("only the owner can redeem a $kind once for its intended purpose", async (data) => {
    const created = await post({ ...data, ignored: "never passed along" });
    expect(created).toEqual({ status: 201, body: { ticket: expect.any(String) } });
    const take = { ...created.body, kind: "take", purpose: data.kind };
    expect((await post(take, "another")).status).toBe(404);
    expect((await post({ ...take, purpose: data.kind === "build" ? "widget" : "build" })).status).toBe(404);
    expect(await post(take)).toEqual({ status: 200, body: data });
    expect((await post(take)).status).toBe(404);
  });
  it.each([true, false])("reports actual delivery (%s) only to the owner, without replaying widget contents", async added => {
    const custom = { ...widget, tasks: ["Book train", "Pack"] };
    expect((await post(custom)).status).toBe(400);
    const data = { ...custom, items: undefined };
    expect((await post({ ...data, tasks: [" "] })).status).toBe(400);
    const { body } = await post(data);
    const status = { ...body, kind: "status" };
    const finish = { ...body, kind: "finish", added };
    const unavailable = { status: 404, body: { error: "This widget transfer is unavailable." } };
    expect(await post(status)).toEqual({ status: 200, body: { state: "waiting" } });
    expect(await post(status, "other")).toEqual(unavailable);
    expect(await post(finish)).toEqual(unavailable);
    expect(await post({ ...body, kind: "take", purpose: "widget" })).toEqual({ status: 200, body: data });
    expect(await post(finish, "other")).toEqual(unavailable);
    expect(await post(status)).toEqual({ status: 200, body: { state: "opening" } });
    const result = { status: 200, body: { state: added ? "added" : "failed" } };
    expect(await post(finish)).toEqual(result);
    expect(await post({ ...finish, added: !added })).toEqual({ status: 409, body: { error: "Already confirmed." } });
    expect(await post(status)).toEqual(result);
    expect(await post(status, "other")).toEqual(unavailable);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 301000);
    try { expect(await post(status)).toEqual(unavailable); }
    finally { clock.mockRestore(); }
  });

  it("requires a session, valid input and a fresh ticket", async () => {
    expect((await post(build, "")).status).toBe(401);
    expect((await post({ ...build, toRead: [] })).status).toBe(400);
    expect((await post({ ...widget, items: [] })).status).toBe(400);
    expect((await post({ ...widget, destination: "unknown" })).status).toBe(400);
    expect((await post({ ...widget, destination: "review", gallery: true })).status).toBe(400);
    const created = await post(build);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 301000);
    try {
      expect((await post({ ...created.body, kind: "take", purpose: "build" })).status).toBe(404);
    } finally { clock.mockRestore(); }
  });
});

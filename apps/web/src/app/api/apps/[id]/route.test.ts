import { expect, it, vi } from "vitest";
import { signedIn, type Db } from "@/lib/auth";
import { controlWrites } from "@/lib/client/control-writes";
import { addColumn, decisionKey, readDecision, removeColumn } from "@/lib/client/decision";
import { GET, PATCH } from "./route";

vi.mock("@/lib/auth", async real => ({ ...(await real<typeof import("@/lib/auth")>()), signedIn: vi.fn() }));

it("gates private refreshes on the exact revision, stripping both guard fields", async () => {
  const version = "2026-12-12T10:00:00.001234+00:00";
  const row = { id: "a", title: "Before", idea: {}, docs: [], program: "App", data: null, state: { progress: 2 },
    shareId: null, createdAt: version, updatedAt: version, readAt: null };
  const query = { update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(), maybeSingle: vi.fn() };
  const from = vi.fn(() => query);
  vi.mocked(signedIn).mockResolvedValue({ userId: "owner", db: { from } as unknown as Db });
  async function patch() {
    const origin = "http://127.0.0.1:4747";
    return PATCH(new Request(origin + "/api/apps/a", { method: "PATCH", headers: { origin, host: "127.0.0.1:4747", "content-type": "application/json" },
      body: JSON.stringify({ title: "After", requirePrivate: true, expectedUpdatedAt: version }) }), { params: Promise.resolve({ id: "a" }) });
  }
  query.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  const stale = await patch();
  expect(stale.status).toBe(409);
  expect(await stale.json()).toEqual({ error: "The app changed or is no longer private. Reopen it before refreshing." });
  expect(from.mock.calls).toEqual([["apps"]]);
  expect(query.update.mock.calls).toEqual([[{ title: "After" }]]);
  expect(query.eq.mock.calls).toEqual([["id","a"],["updatedAt",version]]);
  expect(query.is.mock.calls).toEqual([["shareId",null]]);
  const after = { ...row, title: "After", updatedAt: "2026-12-13T10:00:00Z" };
  query.maybeSingle.mockResolvedValueOnce({ data: after, error: null });
  const saved = await patch();
  expect(saved.status).toBe(200);
  expect(await saved.json()).toEqual(after);
});

it("checks just the revision when a visible app has not changed", async () => {
  const version = "2026-12-13T10:00:00.123456+00:00";
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { updatedAt: version }, error: null }) };
  const from = vi.fn(() => query);
  vi.mocked(signedIn).mockResolvedValue({ userId: "viewer", db: { from } as unknown as Db });
  const origin = "http://127.0.0.1:4747";
  const response = await GET(new Request(origin + "/api/apps/a?since=" + encodeURIComponent(version), { headers: { origin } }),
    { params: Promise.resolve({ id: "a" }) });
  expect(response.status).toBe(204);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.text()).toBe("");
  expect(query.select.mock.calls).toEqual([["updatedAt"]]);
  expect(query.eq.mock.calls).toEqual([["id","a"]]);
});

it("serializes the real state PATCH across a delayed slider save, add and undo", async () => {
  const version = "2026-12-13T10:00:00Z";
  const initial = { id: "a", title: "Choices", idea: {}, docs: [], program: "App", data: null, state: { weights: [1, 2] },
    shareId: null, createdAt: version, updatedAt: version, readAt: null };
  const before = { weights: [4, 2], [decisionKey]: { pin: "i1", columns: [] } };
  const withColumn = { ...before, [decisionKey]: addColumn(readDecision(before), "commute time") };
  const latest = { ...withColumn, weights: [4, 3] };
  const undone = { weights: latest.weights, [decisionKey]: removeColumn(readDecision(latest), "commute time") };
  const expected = [before, latest, undone];
  const query = { update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn() };
  const from = vi.fn(() => query);
  vi.mocked(signedIn).mockResolvedValue({ userId: "owner", db: { from } as unknown as Db });
  let start!: () => void, finish!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const release = new Promise<void>(resolve => { finish = resolve; });
  const received: unknown[] = [];
  const writes = controlWrites(async (id, state) => {
    const index = received.length;
    if (!index) { start(); await release; }
    const row = { ...initial, state: expected[index] };
    query.maybeSingle.mockResolvedValueOnce({ data: row, error: null });
    const origin = "http://127.0.0.1:4747";
    const response = await PATCH(new Request(origin + "/api/apps/" + id, {
      method: "PATCH", headers: { origin, host: "127.0.0.1:4747", "content-type": "application/json" },
      body: JSON.stringify({ state }),
    }), { params: Promise.resolve({ id }) });
    expect(response.status).toBe(200);
    received.push(await response.json());
  }, err => { throw err; });
  writes.queue("a", before);
  const saving = writes.flush("a");
  await started;
  writes.queue("a", withColumn);
  writes.queue("a", latest);
  expect(writes.dirty("a")).toBe(true);
  expect(writes.flush("a")).toBe(saving);
  finish();
  await saving;
  writes.queue("a", undone);
  await writes.flush("a");
  expect(writes.dirty("a")).toBe(false);
  expect(received).toEqual(expected.map(state => ({ ...initial, state })));
  expect(query.update.mock.calls).toEqual(expected.map(state => [{ state }]));
  expect(query.eq.mock.calls).toEqual(expected.map(() => ["id", "a"]));
  expect(undone).toEqual({ weights: [4, 3], [decisionKey]: before[decisionKey] });
});

it("keeps a failed save available for retry without crossing app IDs", async () => {
  const write = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(undefined);
  const writes = controlWrites(write, err => { throw err; });
  writes.queue("a", { score: 4 });
  await expect(writes.flush("a")).rejects.toThrow("Offline");
  expect(writes.dirty("a")).toBe(true);
  writes.queue("b", { score: 1 });
  await writes.flush("b");
  await writes.flush("a");
  expect(write.mock.calls).toEqual([["a", { score: 4 }], ["b", { score: 1 }], ["a", { score: 4 }]]);
});

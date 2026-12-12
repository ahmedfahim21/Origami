import { expect, it, vi } from "vitest";
import { signedIn, type Db } from "@/lib/auth";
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

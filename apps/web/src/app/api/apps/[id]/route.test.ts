import { expect, it, vi } from "vitest";
import { signedIn, type Db } from "@/lib/auth";
import { PATCH } from "./route";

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

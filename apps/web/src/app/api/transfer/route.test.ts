import { describe, expect, it, vi } from "vitest";
import { signedIn, type Db } from "@/lib/auth";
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
  it.each([build, widget])("only the owner can redeem a $kind once for its intended purpose", async (data) => {
    const created = await post({ ...data, ignored: "never passed along" });
    expect(created).toEqual({ status: 201, body: { ticket: expect.any(String) } });
    const take = { ...created.body, kind: "take", purpose: data.kind };
    expect((await post(take, "another")).status).toBe(404);
    expect((await post({ ...take, purpose: data.kind === "build" ? "widget" : "build" })).status).toBe(404);
    expect(await post(take)).toEqual({ status: 200, body: data });
    expect((await post(take)).status).toBe(404);
  });
  it("requires a session, valid input and a fresh ticket", async () => {
    expect((await post(build, "")).status).toBe(401);
    expect((await post({ ...build, toRead: [] })).status).toBe(400);
    expect((await post({ ...widget, items: [] })).status).toBe(400);
    const created = await post(build);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 301000);
    try {
      expect((await post({ ...created.body, kind: "take", purpose: "build" })).status).toBe(404);
    } finally { clock.mockRestore(); }
  });
});

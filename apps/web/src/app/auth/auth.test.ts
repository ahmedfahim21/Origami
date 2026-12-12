import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const exchangeCodeForSession = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ serverClient: async () => ({ auth: { exchangeCodeForSession, signOut } }) }));

const { GET: callback } = await import("./callback/route");
const { POST: signout } = await import("./signout/route");
const { redirectTo, safeNext } = await import("@/lib/redirect");

// 127.0.0.1 on purpose: Next shows it as localhost in req.url, which redirects must not follow.
const at = (query: string) => new NextRequest(new URL(`/auth/callback${query}`, "http://127.0.0.1:4747"));

afterEach(() => {
  exchangeCodeForSession.mockReset();
  signOut.mockReset();
});

describe("the sign-in callback", () => {
  it("trades the code for a session and goes on with a path only, so the browser keeps its host", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const res = await callback(at("?code=c1&next=%2Fapp%2Fsettings"));
    expect(exchangeCodeForSession).toHaveBeenCalledWith("c1");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("/app/settings");
  });
  it.each([["no next", ""], ["another site", "&next=https%3A%2F%2Fevil.test"], ["a protocol-relative link", "&next=%2F%2Fevil.test"]])("goes to /app with %s", async (_, next) => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    expect((await callback(at(`?code=c1${next}`))).headers.get("location")).toBe("/app");
  });
  it("sends them to sign in with the reason when the code is refused", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: new Error("invalid flow state") });
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect((await callback(at("?code=bad"))).headers.get("location")).toBe("/login?error=invalid%20flow%20state");
  });
  it("sends them to sign in when there's no code, without asking Supabase", async () => {
    expect((await callback(at(""))).headers.get("location")).toBe("/login?error=missing-code");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });
  it("only accepts paths on this site", () => {
    expect([safeNext("/app/x"), safeNext(null), safeNext("//evil.test"), safeNext("https://evil.test")]).toEqual(["/app/x", "/app", "/app", "/app"]);
  });
});

describe("sign out", () => {
  it("ends the session and goes home with a path only", async () => {
    signOut.mockResolvedValue({ error: null });
    const res = await signout();
    expect(signOut).toHaveBeenCalled();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/");
  });
  it("fails loudly when Supabase can't sign out", async () => {
    signOut.mockResolvedValue({ error: new Error("network") });
    await expect(signout()).rejects.toThrow("network");
  });
});

describe("redirectTo", () => {
  it("refuses anything that isn't a path on this site", () => {
    expect(() => redirectTo("https://evil.test")).toThrow("Not a path on this site");
    expect(() => redirectTo("//evil.test")).toThrow("Not a path on this site");
  });
});

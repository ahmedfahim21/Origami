import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getClaims = vi.fn();
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims } }) }));
vi.mock("./lib/supabase/env", () => ({ supabaseEnv: () => ({ url: "http://supabase.test", key: "k" }) }));

const { proxy } = await import("./proxy");

const req = (path: string) => new NextRequest(new URL(path, "http://localhost:4747"));
const missing = Object.assign(new Error("Auth session missing!"), { name: "AuthSessionMissingError", status: 400, code: undefined });

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  getClaims.mockReset();
  logged.mockRestore();
});

describe("proxy", () => {
  it("sends a signed-out visitor from a private page to sign in, and back after, without logging", async () => {
    getClaims.mockResolvedValue({ data: null, error: missing });
    const res = await proxy(req("/app/tasks/1?x=2"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:4747/login?next=%2Fapp%2Ftasks%2F1%3Fx%3D2");
    expect(logged).not.toHaveBeenCalled();
  });
  it("logs any other failure to check the session, then still sends them to sign in", async () => {
    getClaims.mockResolvedValue({ data: null, error: Object.assign(new Error("JWKS fetch failed"), { name: "AuthApiError", status: 500, code: "unexpected_failure" }) });
    const res = await proxy(req("/app"));
    expect(res.headers.get("location")).toBe("http://localhost:4747/login?next=%2Fapp");
    expect(logged).toHaveBeenCalledWith("proxy: couldn't check the session for", "/app", { name: "AuthApiError", status: 500, code: "unexpected_failure", message: "JWKS fetch failed" });
  });
  it("lets a signed-in visitor through", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } }, error: null });
    const res = await proxy(req("/app"));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });
  it("leaves open pages open when signed out", async () => {
    getClaims.mockResolvedValue({ data: null, error: missing });
    for (const path of ["/", "/login", "/s/abc"]) expect((await proxy(req(path))).headers.get("location"), path).toBeNull();
  });
});

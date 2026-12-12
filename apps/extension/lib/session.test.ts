import { describe, expect, it } from "vitest";

import { takeSession } from "./session";

const good = { type: "origami:session", accessToken: "a", refreshToken: "r" };

describe("takeSession", () => {
  it.each([["no origin", undefined], ["another site", "https://evil.test"], ["a look-alike", "http://127.0.0.1:4747.evil.test"]])("refuses a session from %s", async (_, origin) => {
    expect(await takeSession(good, origin)).toEqual({ ok: false, error: "Only Origami's site can connect the extension." });
  });
  it.each([["nothing", null], ["another message", { type: "hello" }], ["a token that isn't text", { ...good, accessToken: 5 }], ["no refresh token", { type: "origami:session", accessToken: "a" }]])("refuses %s", async (_, msg) => {
    expect(await takeSession(msg, "http://127.0.0.1:4747")).toEqual({ ok: false, error: "That wasn't a session." });
  });
});

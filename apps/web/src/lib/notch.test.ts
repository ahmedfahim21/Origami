import { windowUrl } from "@origami/core";
import { describe, expect, it } from "vitest";

import { macCallback } from "./macConnect";
import { type DesktopContext, pagesOf, sourcesOf } from "./notch";

const ctx: DesktopContext = {
  selection: "Battery: 18 h\nPrice: ₹89,990",
  windows: [
    { app: "Preview", title: "specs.pdf", lines: ["Zen 13", "Battery 18 h"], front: true },
    { app: "Notes", title: "Shortlist", lines: ["Zen 13 or Aero 14"], front: false },
    { app: "Finder", title: "Downloads", lines: [], front: false },
  ],
  tabs: [
    { app: "Google Chrome", url: "https://example.com/aero", title: "Aero 14 review" },
    { app: "Safari", url: "file:///Users/me/secret.html", title: "local file" },
  ],
  problems: [],
};

describe("sourcesOf", () => {
  it("lists the selection, windows with text, and web tabs, in that order, leaving out empty windows and non-web tabs", () => {
    expect(sourcesOf(ctx)).toEqual([
      { key: "selection", kind: "selection", app: "Preview", title: "Selected text" },
      { key: "window:Preview:specs.pdf", kind: "window", app: "Preview", title: "specs.pdf" },
      { key: "window:Notes:Shortlist", kind: "window", app: "Notes", title: "Shortlist" },
      { key: "tab:https://example.com/aero", kind: "tab", app: "Google Chrome", title: "Aero 14 review" },
    ]);
  });
});

describe("pagesOf", () => {
  it("makes pages of the selection and windows, and leaves web tabs for the server to read", () => {
    const { docs, toRead } = pagesOf(ctx, new Set());
    expect(docs).toEqual([
      { id: "t1", url: windowUrl("Preview", "Selected text"), title: "Selected in Preview", blocks: [{ id: "t1.1", text: "Battery: 18 h" }, { id: "t1.2", text: "Price: ₹89,990" }] },
      { id: "t2", url: windowUrl("Preview", "specs.pdf"), title: "specs.pdf", blocks: [{ id: "t2.1", text: "Zen 13" }, { id: "t2.2", text: "Battery 18 h" }] },
      { id: "t3", url: windowUrl("Notes", "Shortlist"), title: "Shortlist", blocks: [{ id: "t3.1", text: "Zen 13 or Aero 14" }] },
    ]);
    expect(toRead).toEqual([{ id: "t4", url: "https://example.com/aero" }]);
  });
  it("leaves out what the person turned off, numbering the rest from t1", () => {
    const { docs, toRead } = pagesOf(ctx, new Set(["selection", "window:Notes:Shortlist"]));
    expect(docs.map((d) => [d.id, d.title])).toEqual([["t1", "specs.pdf"]]);
    expect(toRead).toEqual([{ id: "t2", url: "https://example.com/aero" }]);
  });
  it("sends nothing when everything is off", () => {
    expect(pagesOf(ctx, new Set(sourcesOf(ctx).map((s) => s.key)))).toEqual({ docs: [], toRead: [] });
  });
});

describe("macCallback", () => {
  const session = { access_token: "a.b.c", refresh_token: "r1" };
  it("puts the state and tokens in the fragment of the app's address", () => {
    const url = new URL(macCallback("abcdefghijklmnop", session));
    expect(url.protocol).toBe("origami:");
    expect(Object.fromEntries(new URLSearchParams(url.hash.slice(1)))).toEqual({ state: "abcdefghijklmnop", access_token: "a.b.c", refresh_token: "r1" });
  });
  it.each([[null], ["short"], ["has spaces in it ok"], ["<script>alert(1)</script>xx"]])("refuses to hand over a session without a proper state (%s)", (state) => {
    expect(() => macCallback(state, session)).toThrow("only works when the Origami Mac app opens it");
  });
});

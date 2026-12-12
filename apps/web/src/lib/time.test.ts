import { describe, expect, it } from "vitest";

import { ago } from "./time";

describe("ago", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  it.each([
    ["2026-12-12T11:59:40Z", "just now"],
    ["2026-12-12T11:48:00Z", "12 min ago"],
    ["2026-12-12T07:00:00Z", "5 h ago"],
    ["2026-12-11T12:00:00Z", "24 h ago"],
  ])("%s reads as %s", (iso, text) => expect(ago(iso, now)).toBe(text));
  it("gives the date after two days", () => expect(ago("2026-12-01T12:00:00Z", now)).toBe(new Date("2026-12-01T12:00:00Z").toLocaleDateString()));
});

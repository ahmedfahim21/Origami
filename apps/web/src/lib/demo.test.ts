import { describe, expect, it, vi } from "vitest";

import { prepareApp } from "./prepare";
import { DEMO_CODE, DEMO_DATA, offerInPaise } from "./demo";

describe("the landing page's sample app", () => {
  it("keeps paise and rejects malformed pasted offers", () => {
    expect(["₹1,04,999.50", "₹ 65,000", "64999.9", "1,999", "", "-1", "0", "1.5.2", "25,00", "₹3k"].map(offerInPaise))
      .toEqual([10499950, 6500000, 6499990, 199900, null, null, null, null, null, null]);
  });
  it("starts with editable personal fit ratings for three distinct options", () => {
    expect(DEMO_DATA.items.map(({ name, facts }) => [name, ...Object.values(facts).map(f => f.num)])).toEqual([
      ["IIT Madras · Civil", 3, 4, 5], ["NIT Trichy · ECE", 4, 5, 3], ["BITS Pilani · CSE", 5, 2, 2],
    ]);
    expect(DEMO_DATA.tabs.map(t => t.title)).toEqual(["IIT Madras · Sample ratings", "NIT Trichy · Sample ratings", "BITS Pilani · Sample ratings"]);
  });
  it("reuses identical checked programs, isolates input edits and retries failures and expired entries", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    try {
      const code = DEMO_CODE + "\n// cache behaviour";
      const [first, concurrent] = await Promise.all([prepareApp(code, DEMO_DATA), prepareApp(code, structuredClone(DEMO_DATA))]);
      expect(first.ok).toBe(true);
      expect(concurrent).toBe(first);
      expect(await prepareApp(code, DEMO_DATA)).toBe(first);
      const changed = structuredClone(DEMO_DATA);
      changed.items[0].facts.interest.text = "1/5";
      expect(await prepareApp(code, changed)).not.toBe(first);
      const failure = await prepareApp("invalid code", DEMO_DATA);
      expect(failure.ok).toBe(false);
      expect(await prepareApp("invalid code", DEMO_DATA)).not.toBe(failure);
      clock.mockReturnValue(1_800_000_600_001);
      const afterExpiry = await prepareApp(code, DEMO_DATA);
      expect(afterExpiry).not.toBe(first);
      expect(afterExpiry).toEqual(first);
    } finally { clock.mockRestore(); }
  });
  it("passes the same checks a generated app must, and compiles for the sandbox", async () => {
    const prepared = await prepareApp(DEMO_CODE, DEMO_DATA);
    expect(prepared.ok ? [] : prepared.errors).toEqual([]);
    if (prepared.ok) {
      expect(prepared.css).toContain(".bg-blueberry");
      expect(prepared.css).toContain(".bg-chart-1");
      expect(prepared.js).toContain("aria-valuenow");
    }
  }, 60_000);
});

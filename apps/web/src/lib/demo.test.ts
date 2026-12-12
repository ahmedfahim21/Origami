import { describe, expect, it } from "vitest";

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
  it("passes the same checks a generated app must, and compiles for the sandbox", async () => {
    const prepared = await prepareApp(DEMO_CODE, DEMO_DATA);
    expect(prepared.ok ? [] : prepared.errors).toEqual([]);
    if (prepared.ok) expect(prepared.css).toContain(".bg-blueberry");
  }, 60_000);
});

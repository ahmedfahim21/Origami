import { describe, expect, it } from "vitest";

import { quoteOf } from "./mark";

describe("quoteOf", () => {
  it.each([
    ["# Pixel 10 Pro", "Pixel 10 Pro"],
    ["- Fast charging", "Fast charging"],
    ["3. Preheat the oven", "Preheat the oven"],
    ["Battery | 5050 mAh, 30W wired", "5050 mAh, 30W wired"],
    ["Plain line", "Plain line"],
  ])("%j → %j", (block, quote) => expect(quoteOf(block)).toBe(quote));
});

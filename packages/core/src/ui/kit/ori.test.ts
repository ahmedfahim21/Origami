import { describe, expect, it } from "vitest";

import { FLAVORS, flavorOf } from "./ori";

describe("flavorOf", () => {
  it("gives the same app the same flavour every time", () => {
    expect(flavorOf("app-123")).toBe(flavorOf("app-123"));
  });
  it("only ever picks one of the six flavours, and spreads across them", () => {
    const seen = new Set(Array.from({ length: 60 }, (_, i) => flavorOf(`app-${i}`)));
    for (const f of seen) expect(Object.keys(FLAVORS)).toContain(f);
    expect(seen.size).toBeGreaterThanOrEqual(5);
  });
});

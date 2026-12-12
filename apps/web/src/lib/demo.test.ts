import { describe, expect, it } from "vitest";

import { prepareApp } from "./prepare";
import { DEMO_CODE, DEMO_DATA } from "./demo";

describe("the landing page's sample app", () => {
  it("passes the same checks a generated app must, and compiles for the sandbox", async () => {
    const prepared = await prepareApp(DEMO_CODE, DEMO_DATA);
    expect(prepared.ok ? [] : prepared.errors).toEqual([]);
    if (prepared.ok) expect(prepared.css).toContain(".bg-blueberry");
  }, 60_000);
});

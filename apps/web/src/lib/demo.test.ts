import { checkApp } from "@origami/core/server";
import { describe, expect, it } from "vitest";

import { DEMO_DATA, DEMO_PROGRAM } from "./demo";

describe("the landing page's demo app", () => {
  it("passes the same checks a generated app must", () => expect(checkApp(DEMO_PROGRAM, DEMO_DATA)).toEqual([]));
});

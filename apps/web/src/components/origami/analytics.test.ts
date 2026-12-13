import { expect, it } from "vitest";
import { cleanPageView } from "./analytics";

it.each([
  ["/", "/"],
  ["/?example=colleges#examples", "/"],
  ["/docs", "/docs"],
  ["/s/private-token?from=mac", "/s/[shareId]"],
  ["/app/apps/abc123#selection", "/app/apps/[id]"],
  ["/app/settings", "/app/settings"],
  ["/connect/mac?code=private&state=value", "/connect/mac"],
])("counts %s without exposing credentials or personal identifiers", (path, expected) => {
  const origin = "https://origami.ahmedfahim.dev";
  const event = Object.freeze({ type: "pageview" as const, url: origin + path });
  expect(cleanPageView(event)).toEqual({ type: "pageview", url: origin + expected });
});

import { expect, it } from "vitest";
import { shareTarget } from "./share";

const preview = "http://127.0.0.1:4747";

it.each([preview, "http://localhost:4747", "http://[::1]:4747", "http://0.0.0.0", "https://app.localhost"])(
  "marks %s as a device-only link", origin => {
    expect(shareTarget(origin, "")).toEqual({ origin, local: true });
  },
);

it("uses the configured reader in a local workspace and the site origin on a hosted build", () => {
  const reader = "https://origami.example";
  expect(shareTarget(preview, reader + "/")).toEqual({ origin: reader, local: false });
  expect(shareTarget(reader, "")).toEqual({ origin: reader, local: false });
});

it.each(["bad", "javascript:alert(1)", "http://example.org", "https://user@example.org", "https://example.org/path", "https://example.org/?token=x"])(
  "never appends a share ID to an invalid configured origin %s", bad => {
    expect(shareTarget(preview, bad)).toEqual({ error: "Check NEXT_PUBLIC_SHARE_ORIGIN. Use an HTTPS origin without a path, credentials or query." });
  },
);

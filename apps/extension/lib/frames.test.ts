// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

import { highlightFrame, readFrame } from "./frames";

/** A stand-in for a page in a frame running frame.content.ts. */
function fakeFrame(answer: (msg: { type: string; id: number }) => object | null) {
  const win = {
    postMessage: vi.fn((msg: { type: string; id: number }) => {
      const reply = answer(msg);
      if (reply) queueMicrotask(() => dispatchEvent(new MessageEvent("message", { data: { ...reply, id: msg.id }, source: win as never })));
    }),
  };
  const frame = { contentWindow: win } as unknown as HTMLIFrameElement;
  const ready = () => dispatchEvent(new MessageEvent("message", { data: { type: "origami-frame-ready" }, source: win as never }));
  return { frame, win, ready };
}

const doc = (texts: string[]) => ({ id: "t", url: "https://a.test/", title: "A", blocks: texts.map((text, n) => ({ id: `t.${n + 1}`, text })) });
const preview = { image: null, description: "d" };

afterEach(() => vi.useRealTimers());

describe("readFrame", () => {
  it("reads until the text settles, renumbering blocks under the doc id", async () => {
    const reads = [["a"], ["a", "₹10"], ["a", "₹10"]];
    let n = 0;
    const { frame, ready } = fakeFrame((m) => (m.type === "origami-read" ? { type: "origami-page", doc: doc(reads[Math.min(n++, 2)]!), preview } : null));
    ready();
    const got = await readFrame(frame, "t3");
    expect(got).toEqual({ preview, doc: { id: "t3", url: "https://a.test/", title: "A", blocks: [{ id: "t3.1", text: "a" }, { id: "t3.2", text: "₹10" }] } });
    expect(n).toBe(3);
  });

  it("ignores answers from other frames", async () => {
    const other = fakeFrame(() => null);
    const { frame, ready } = fakeFrame((m) => {
      // Another page answers first with the same id: must be ignored.
      dispatchEvent(new MessageEvent("message", { data: { type: "origami-page", id: m.id, doc: doc(["evil"]), preview }, source: other.win as never }));
      return { type: "origami-page", doc: doc(["good"]), preview };
    });
    ready();
    expect((await readFrame(frame, "t1")).doc.blocks).toEqual([{ id: "t1.1", text: "good" }]);
  });

  it("fails on a page with no text", async () => {
    const { frame, ready } = fakeFrame(() => ({ type: "origami-page", doc: doc([]), preview }));
    ready();
    await expect(readFrame(frame, "t1")).rejects.toThrow("There's no text on this page.");
  });
});

describe("highlightFrame", () => {
  it("asks again until the line appears", async () => {
    let tries = 0;
    const { frame, ready, win } = fakeFrame((m) => ({ type: "origami-highlighted", found: m.type === "origami-highlight" && ++tries === 2 }));
    ready();
    expect(await highlightFrame(frame, "Battery 4870 mAh", "4870 mAh")).toBe(true);
    expect(win.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "origami-highlight", quote: "Battery 4870 mAh", value: "4870 mAh" }), "*");
    expect(tries).toBe(2);
  });
});

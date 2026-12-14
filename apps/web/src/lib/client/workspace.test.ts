import { expect, it, vi } from "vitest";
import { makeRequest } from "@origami/core/server";
import { notifyWidgetSave, workspaceInput, shouldCheckRevision } from "./workspace";

it("signals private saves once without sending state or source content to widgets", () => {
  const send = vi.fn();
  const saved = { id: "planner", shareId: null, data: { items: ["private"] } };
  notifyWidgetSave(saved, send);
  notifyWidgetSave({ ...saved, shareId: "shared" }, send);
  expect(send.mock.calls).toEqual([[{ type: "controlsSaved", id: "planner" }]]);
});

it("hands a Notes selection, Preview document and small capture to the build API without browser tabs", async () => {
  const sources = [
    { kind: "selection", id: "sel", app: "Notes", text: "Arrays, sorting and graphs" },
    { kind: "window", id: "w1", app: "Preview", title: "Guide.pdf", lines: ["Trees and tries", "Graph traversal"] },
    { kind: "shot", id: "x1", app: "Numbers", lines: ["45 min"], png: "iVBORw0KGgo=" },
  ];
  const goal = "Make a two-week study plan";
  const bridge = { postMessage: vi.fn().mockResolvedValue({ sources, goal, question: "" }) };
  const result = await workspaceInput("owner", bridge);
  expect(bridge.postMessage.mock.calls).toEqual([[{ type: "build", owner: "owner" }]]);
  expect(result).toEqual({
    goal, question: undefined, toRead: [], pictures: [{ tabId: "t3", app: "Numbers", png: "iVBORw0KGgo=" }],
    docs: [
      { id: "t1", title: "Selected in Notes", url: "origami-window://app/Notes/Selected%20text",
        blocks: [{ id: "t1.1", text: "Arrays, sorting and graphs" }] },
      { id: "t2", title: "Guide.pdf", url: "origami-window://app/Preview/Guide.pdf",
        blocks: [{ id: "t2.1", text: "Trees and tries" }, { id: "t2.2", text: "Graph traversal" }] },
    ],
  });
  expect(makeRequest.parse({ ...result, interactive: true })).toEqual({ docs: result.docs, pictures: result.pictures, goal, interactive: true });
});

it("does not continue without an authenticated, readable selection", async () => {
  await expect(workspaceInput("owner")).rejects.toThrow("notch");
  await expect(workspaceInput("owner", { postMessage: async () => ({ sources: [], goal: "test" }) })).rejects.toThrow("readable");
  await expect(workspaceInput("owner", { postMessage: async () => { throw new Error("Account changed"); } })).rejects.toThrow("Account changed");
});

it("checks a covered workspace on a Mac revision without interrupting drafts", () => {
  const signal = new Event("origamiRevision");
  expect(shouldCheckRevision(undefined, false, false, false)).toBe(true);
  expect(shouldCheckRevision(undefined, true, false, false)).toBe(false);
  expect(shouldCheckRevision(new Event("focus"), true, false, false)).toBe(false);
  expect(shouldCheckRevision(signal, true, false, false)).toBe(true);
  expect(shouldCheckRevision(signal, true, true, false)).toBe(false);
  expect(shouldCheckRevision(signal, false, false, true)).toBe(false);
});

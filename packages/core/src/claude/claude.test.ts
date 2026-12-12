import type Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { claudeJson, type ClaudeMessages } from "./client";
import { findPages } from "./findPages";

type Message = Anthropic.Beta.BetaMessage;
const message = (content: unknown[], stop_reason: string, extra: object = {}) =>
  ({ id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason, usage: { input_tokens: 10, output_tokens: 5, server_tool_use: { web_search_requests: 1 } }, ...extra }) as unknown as Message;
const results = (...urls: string[]) => ({ type: "web_search_tool_result", tool_use_id: "s", content: urls.map((url) => ({ type: "web_search_result", url, title: url, encrypted_content: "", page_age: null })) });
const choose = (...urls: string[]) => ({ type: "tool_use", id: "c", name: "choose_pages", input: { reply: " Found them. ", pages: urls.map((url) => ({ url, title: `T ${url}`, why: "specs" })) } });

let replies: Message[] = [];
const create = vi.fn(async (_params: unknown) => replies.shift()!);
const parse = vi.fn(async (_params: unknown) => replies.shift()!);
const fake = { create, parse } as unknown as ClaudeMessages;

beforeEach(() => {
  replies = [];
  create.mockClear();
  parse.mockClear();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("findPages", () => {
  it("searches, then returns the chosen pages it really found", async () => {
    replies = [message([results("https://a.test/x", "https://b.test/y"), choose("https://a.test/x", "https://made-up.test/", "https://b.test/y/")], "tool_use")];
    expect(await findPages("compare phones", [], fake)).toEqual({
      reply: "Found them.",
      pages: [
        { url: "https://a.test/x", title: "T https://a.test/x", why: "specs" },
        { url: "https://b.test/y/", title: "T https://b.test/y/", why: "specs" },
      ],
    });
    const params = create.mock.calls[0]![0] as Record<string, unknown>;
    expect(params).toMatchObject({ model: "claude-opus-5-5", output_config: { effort: "low" }, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
    expect(params.tools).toEqual([expect.objectContaining({ type: "web_search_20260209", name: "web_search", max_uses: 5 }), expect.objectContaining({ name: "choose_pages", strict: true })]);
    expect(params.messages).toEqual([{ role: "user", content: "What they want to do: compare phones" }]);
  });
  it("reads a follow-up in the light of what came before", async () => {
    replies = [message([results("https://a.test/"), choose("https://a.test/")], "tool_use")];
    await findPages("what about cheaper ones?", ["compare phones"], fake);
    expect((create.mock.calls[0]![0] as { messages: unknown[] }).messages).toEqual([{ role: "user", content: "Earlier in this task they asked:\n- compare phones\n\nNow: what about cheaper ones?" }]);
  });
  it("carries on a paused search", async () => {
    replies = [message([results("https://a.test/")], "pause_turn"), message([choose("https://a.test/")], "tool_use")];
    expect((await findPages("x", [], fake)).pages).toHaveLength(1);
    const second = (create.mock.calls[1]![0] as { messages: Anthropic.Beta.BetaMessageParam[] }).messages;
    expect(second.map((m) => m.role)).toEqual(["user", "assistant"]);
  });
  it("asks again when it stops without choosing", async () => {
    replies = [message([results("https://a.test/"), { type: "text", text: "Here you go" }], "end_turn"), message([choose("https://a.test/")], "tool_use")];
    await findPages("x", [], fake);
    const second = (create.mock.calls[1]![0] as { messages: Anthropic.Beta.BetaMessageParam[] }).messages;
    expect(second.at(-1)).toEqual({ role: "user", content: "Now call choose_pages with the best pages." });
  });
  it("fails when every choice was made up", async () => {
    replies = [message([results("https://a.test/"), choose("https://nope.test/")], "tool_use")];
    await expect(findPages("x", [], fake)).rejects.toThrow("didn't find pages");
  });
  it("fails on a refusal", async () => {
    replies = [message([], "refusal")];
    await expect(findPages("x", [], fake)).rejects.toThrow("declined");
  });
  it("gives up after a few turns", async () => {
    replies = Array.from({ length: 4 }, () => message([{ type: "text", text: "hm" }], "end_turn"));
    await expect(findPages("x", [], fake)).rejects.toThrow("didn't settle");
    expect(create).toHaveBeenCalledTimes(4);
  });
});

describe("claudeJson", () => {
  const req = { system: "s", user: "u", schema: z.object({ a: z.number() }), maxTokens: 100, effort: "low" as const, tag: "t" };
  it("returns the parsed answer", async () => {
    replies = [message([], "end_turn", { parsed_output: { a: 1 } })];
    expect(await claudeJson(req, fake)).toEqual({ a: 1 });
    expect(parse.mock.calls[0]![0]).toMatchObject({ model: "claude-opus-5-5", max_tokens: 100, system: "s", messages: [{ role: "user", content: "u" }], output_config: { effort: "low" } });
  });
  it.each([
    ["refusal", null, "declined"],
    ["max_tokens", null, "cut off"],
    ["end_turn", null, "wrong shape"],
  ])("fails on %s", async (stop, parsed, error) => {
    replies = [message([], stop, { parsed_output: parsed })];
    await expect(claudeJson(req, fake)).rejects.toThrow(error);
  });
});

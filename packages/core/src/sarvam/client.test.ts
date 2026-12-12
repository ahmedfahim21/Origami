import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chat, chatJson, chatStream, type ChatRequest, retryAfterMs, SarvamError, transcribe } from "./client";
import { MODELS } from "./models";

const req: ChatRequest = { model: MODELS.conversations, messages: [{ role: "user", content: "hi" }], maxTokens: 100 };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
const reply = (content: string, finish_reason = "stop") => json({ choices: [{ message: { content }, finish_reason }], usage: { prompt_tokens: 3, completion_tokens: 5 } });
const sse = (...chunks: string[]) =>
  new Response(new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(new TextEncoder().encode(x)); c.close(); } }));
const frame = (content: string | null, finish_reason: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;
const collect = async (gen: AsyncGenerator<string>) => { const out: string[] = []; for await (const x of gen) out.push(x); return out; };

const sleep = vi.fn(async () => {});
const mock = (...responses: (Response | Error)[]) => {
  const queue = [...responses];
  return vi.fn(async (_url: unknown, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    return next;
  });
};

beforeEach(() => {
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.spyOn(console, "info").mockImplementation(() => {});
  sleep.mockClear();
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("chat", () => {
  it("sends the request v2 expects and returns content and usage", async () => {
    const fetch = mock(reply("hello"));
    expect(await chat(req, { fetch: fetch as never })).toEqual({ content: "hello", usage: { promptTokens: 3, completionTokens: 5 } });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.sarvam.ai/v2/chat/completions");
    expect(init?.headers).toEqual({ "content-type": "application/json", "api-subscription-key": "test-key" });
    expect(JSON.parse(String(init?.body))).toEqual({
      model: "sarvam-105b-conversations", messages: [{ role: "user", content: "hi" }], max_tokens: 100, temperature: 0.2, stream: false,
    });
  });
  it("turns reasoning off where the model has it on by default", async () => {
    const fetch = mock(reply("x"));
    await chat({ ...req, model: MODELS.deepseekFlash }, { fetch: fetch as never });
    expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body)).reasoning_effort).toBe("none");
  });
  it("retries a rate limit and waits as long as it's told to", async () => {
    const fetch = mock(json({}, 429, { "retry-after": "7" }), reply("ok"));
    expect((await chat(req, { fetch: fetch as never, sleep })).content).toBe("ok");
    expect(sleep).toHaveBeenCalledWith(7000);
  });
  it("gives up after three server errors, with Sarvam's message", async () => {
    const bad = () => json({ error: { message: "overloaded" } }, 503);
    const fetch = mock(bad(), bad(), bad());
    await expect(chat(req, { fetch: fetch as never, sleep })).rejects.toMatchObject({ status: 503, detail: "overloaded" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it.each([402, 403, 404])("does not retry a %i", async (status) => {
    const fetch = mock(json({ error: { message: "no" } }, status));
    await expect(chat(req, { fetch: fetch as never, sleep })).rejects.toMatchObject({ status, detail: "no" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("retries a dropped connection but not a timeout", async () => {
    expect((await chat(req, { fetch: mock(new Error("reset"), reply("ok")) as never, sleep })).content).toBe("ok");
    const timeout = Object.assign(new Error("t"), { name: "TimeoutError" });
    const fetch = mock(timeout);
    await expect(chat(req, { fetch: fetch as never, sleep, timeoutMs: 9 })).rejects.toThrow("timed out after 9ms");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("rejects a reply that was cut off or empty", async () => {
    await expect(chat(req, { fetch: mock(reply("half", "length")) as never })).rejects.toThrow("cut off at 100 tokens");
    await expect(chat(req, { fetch: mock(reply("")) as never })).rejects.toThrow("no content");
  });
  it("stops when the caller stops, without retrying, and passes the stop on to the request", async () => {
    const stop = new AbortController();
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      stop.abort();
      expect(init?.signal?.aborted).toBe(true);
      throw Object.assign(new Error("aborted"), { name: "AbortError" });
    });
    await expect(chat(req, { fetch: fetch as never, sleep, signal: stop.signal })).rejects.toMatchObject({ status: 499, detail: "stopped by the caller" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
  it("doesn't start a call that was stopped before it began, nor retry one stopped while waiting", async () => {
    const stop = new AbortController();
    stop.abort();
    const fetch = mock(reply("x"));
    await expect(chat(req, { fetch: fetch as never, signal: stop.signal })).rejects.toMatchObject({ status: 499 });
    expect(fetch).not.toHaveBeenCalled();
    const later = new AbortController();
    const busy = mock(json({}, 503), reply("x"));
    await expect(chat(req, { fetch: busy as never, signal: later.signal, sleep: async () => later.abort() })).rejects.toMatchObject({ status: 499 });
    expect(busy).toHaveBeenCalledTimes(1);
  });
  it("says so when the key is missing", async () => {
    vi.stubEnv("SARVAM_API_KEY", "");
    await expect(chat(req)).rejects.toThrow("SARVAM_API_KEY is not set");
  });
});

describe("chatJson", () => {
  const jsonReq = { ...req, jsonSchema: { name: "n", schema: { type: "object" } } };
  it("parses through the checker", async () => {
    const { value, usage } = await chatJson(jsonReq, (v) => (v as { a: number }).a, { fetch: mock(reply('{"a":4}')) as never });
    expect(value).toBe(4);
    expect(usage).toEqual({ promptTokens: 3, completionTokens: 5 });
  });
  it("rejects JSON that doesn't parse", async () => {
    await expect(chatJson(jsonReq, (v) => v, { fetch: mock(reply("{nope")) as never })).rejects.toBeInstanceOf(SarvamError);
  });
});

describe("chatStream", () => {
  it("joins frames split across chunks", async () => {
    const whole = frame("Hel") + frame("lo") + frame(null, "stop") + "data: [DONE]\n\n";
    expect(await collect(chatStream(req, { fetch: mock(sse(whole.slice(0, 25), whole.slice(25))) as never }))).toEqual(["Hel", "lo"]);
  });
  it("throws when the reply is cut off", async () => {
    await expect(collect(chatStream(req, { fetch: mock(sse(frame("x"), frame(null, "length"))) as never }))).rejects.toThrow("cut off");
  });
  it("throws when the stream dies part-way", async () => {
    await expect(collect(chatStream(req, { fetch: mock(sse(frame("x"))) as never }))).rejects.toThrow("ended before the reply finished");
  });
  it("throws on an error frame", async () => {
    await expect(collect(chatStream(req, { fetch: mock(sse('data: {"error":{"message":"boom"}}\n\n')) as never }))).rejects.toThrow("boom");
  });
});

describe("retryAfterMs", () => {
  it("reads seconds, dates and nothing", () => {
    expect(retryAfterMs("2")).toBe(2000);
    expect(retryAfterMs("Thu, 01 Jan 1970 00:00:05 GMT", 1000)).toBe(4000);
    expect(retryAfterMs(null)).toBeNull();
    expect(retryAfterMs("soon")).toBeNull();
  });
});

describe("transcribe", () => {
  const audio = new Blob(["RIFF"], { type: "audio/wav" });

  it("sends the clip to Saaras in code-mix mode, finding the language itself", async () => {
    const fetch = mock(json({ transcript: "  laptops under 1 lakh compare करो ", language_code: "hi-IN" }));
    await expect(transcribe(audio, { fetch, sleep })).resolves.toEqual({ transcript: "laptops under 1 lakh compare करो", languageCode: "hi-IN" });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.sarvam.ai/speech-to-text");
    expect(init!.headers).toEqual({ "api-subscription-key": "test-key" });
    const form = init!.body as FormData;
    expect([...form.keys()]).toEqual(["file", "model", "mode", "language_code"]);
    expect(form.get("model")).toBe("saaras:v4");
    expect(form.get("mode")).toBe("codemix");
    expect(form.get("language_code")).toBe("unknown");
    expect((form.get("file") as File).name).toBe("ask.wav");
  });

  it("fails loudly when the answer has no transcript", async () => {
    const fetch = mock(json({ language_code: "en-IN" }));
    await expect(transcribe(audio, { fetch, sleep })).rejects.toThrow("no transcript");
  });

  it("passes Sarvam's own error through", async () => {
    const fetch = mock(json({ error: { message: "Audio too long" } }, 400));
    await expect(transcribe(audio, { fetch, sleep })).rejects.toMatchObject({ status: 400, message: expect.stringContaining("Audio too long") });
  });
});


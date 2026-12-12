import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signedIn } from "@/lib/auth";

import { MAX_AUDIO_BYTES, POST } from "./route";

vi.mock("@/lib/auth", async (real) => ({ ...(await real<typeof import("@/lib/auth")>()), signedIn: vi.fn() }));

const rpc = vi.fn();
const db = { rpc } as unknown as import("@/lib/auth").Db;
const sarvam = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const ctx = { params: Promise.resolve({}) };

const send = (audio: Blob | string | null, origin: string | null = "http://127.0.0.1:4747") => {
  const form = new FormData();
  if (typeof audio === "string") form.set("audio", audio);
  else if (audio) form.set("audio", audio, "ask.wav");
  return new Request("http://127.0.0.1:4747/api/transcribe", { method: "POST", headers: { host: "127.0.0.1:4747", ...(origin ? { origin } : {}) }, body: form });
};
const wav = (bytes = 64) => new Blob([new Uint8Array(bytes)], { type: "audio/wav" });

beforeEach(() => {
  vi.mocked(signedIn).mockResolvedValue({ db, userId: "u1" });
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.stubGlobal("fetch", sarvam);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  sarvam.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/transcribe", () => {
  it("returns what was said and its language, and spends no allowance", async () => {
    sarvam.mockResolvedValue(Response.json({ transcript: "compare these laptops for coding", language_code: "en-IN" }));
    const res = await POST(send(wav()), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ transcript: "compare these laptops for coding", languageCode: "en-IN" });
    expect(sarvam.mock.calls[0]![0]).toBe("https://api.sarvam.ai/speech-to-text");
    const form = sarvam.mock.calls[0]![1]!.body as FormData;
    expect((form.get("file") as File).size).toBe(64);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses another site, and anyone signed out, without calling Sarvam", async () => {
    expect((await POST(send(wav(), "https://evil.test"), ctx)).status).toBe(403);
    vi.mocked(signedIn).mockResolvedValue(null);
    const res = await POST(send(wav()), ctx);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in to Origami to do this." });
    expect(sarvam).not.toHaveBeenCalled();
  });

  it.each([
    ["no recording", null, 400, "Send the recording as the form field “audio”."],
    ["an empty one", wav(0), 400, "Send the recording as the form field “audio”."],
    ["text instead of audio", "hello", 400, "Send the recording as the form field “audio”."],
    ["one over 30 seconds", wav(MAX_AUDIO_BYTES + 1), 413, "That recording is longer than 30 seconds. Say it more briefly."],
  ])("refuses %s", async (_, audio, status, error) => {
    const res = await POST(send(audio), ctx);
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
    expect(sarvam).not.toHaveBeenCalled();
  });

  it("says plainly when Sarvam fails", async () => {
    sarvam.mockResolvedValue(new Response(JSON.stringify({ error: { message: "Unsupported audio format" } }), { status: 400 }));
    const res = await POST(send(wav()), ctx);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await res.json()).error).toMatch(/Unsupported audio format|Sarvam/);
  });
});

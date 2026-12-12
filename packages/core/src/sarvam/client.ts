/**
 * Thin fetch client for Sarvam's v2 chat completions, adapted from Learnify.
 * v2 because the v1 endpoint serves only Sarvam's own two models.
 *
 * Server-only: reads SARVAM_API_KEY from the environment. 5xx and dropped
 * connections are retried with exponential backoff, and 429 with more attempts
 * and a slower one, both honouring Retry-After. Everything else throws a
 * SarvamError carrying the status and Sarvam's own message. Timeouts aren't
 * retried: the long calls are the ones that time out, and a retry doubles the bill.
 *
 * At most SARVAM_MAX_CONCURRENCY calls (default 6) are in flight; the rest queue.
 */
import { createLimiter } from "./limiter";
import type { ModelSpec } from "./models";

const ENDPOINT = "https://api.sarvam.ai/v2/chat/completions";
const MAX_RETRY_WAIT_MS = 30_000;
const RATE_LIMIT_ATTEMPTS = 6;

function maxConcurrency(): number {
  const raw = process.env.SARVAM_MAX_CONCURRENCY;
  if (!raw) return 6;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error(`SARVAM_MAX_CONCURRENCY must be a positive integer, got "${raw}"`);
  return n;
}

const limiter = createLimiter(maxConcurrency());

export class SarvamError extends Error {
  constructor(
    /** HTTP status; 0 when no response arrived, 200 when the reply itself was unusable. */
    readonly status: number,
    readonly detail: string,
  ) {
    super(`Sarvam failed (HTTP ${status}): ${detail}`);
    this.name = "SarvamError";
  }
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  model: ModelSpec;
  messages: ChatMessage[];
  maxTokens: number;
  temperature?: number;
  /** Strict structured output. */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
}

export interface Usage {
  promptTokens: number;
  completionTokens: number;
}

export interface ChatResult {
  content: string;
  usage: Usage | null;
}

export interface RequestOptions {
  timeoutMs?: number;
  retries?: number;
  /** What the call is for, so a log line can be traced to work. */
  tag?: string;
  /** Injected in tests. */
  sleep?: (ms: number) => Promise<void>;
  fetch?: typeof fetch;
  /** Stops the call, and any retry, when whoever asked for it has gone (the user pressed Stop). */
  signal?: AbortSignal;
}

function apiKey(): string {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY is not set. See .env.example.");
  return key;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function errorDetail(res: Response): Promise<string> {
  const text = await res.text();
  try {
    const body = JSON.parse(text) as { error?: { message?: string }; message?: string };
    return body.error?.message ?? body.message ?? text.slice(0, 500);
  } catch {
    // Not JSON (gateway HTML, plain text): the raw body is the detail.
    return text.slice(0, 500) || res.statusText;
  }
}

/** Seconds or an HTTP date, per RFC 9110; null when absent or unparseable. */
export function retryAfterMs(header: string | null, now: number = Date.now()): number | null {
  if (!header) return null;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(header);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

function requestBody(req: ChatRequest, stream: boolean): string {
  return JSON.stringify({
    model: req.model.id,
    messages: req.messages,
    max_tokens: req.maxTokens,
    temperature: req.temperature ?? 0.2,
    ...(req.model.reasoningEffort ? { reasoning_effort: req.model.reasoningEffort } : {}),
    ...(req.jsonSchema
      ? { response_format: { type: "json_schema", json_schema: { name: req.jsonSchema.name, schema: req.jsonSchema.schema, strict: true } } }
      : {}),
    stream,
  });
}

async function post(body: string | FormData, opts: RequestOptions, url: string = ENDPOINT): Promise<Response> {
  const { timeoutMs = 60_000, retries = 3, sleep = defaultSleep, tag, fetch: doFetch = fetch, signal } = opts;
  const key = apiKey();
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    const log = (status: number | "timeout" | "network" | "stopped") =>
      console.info(`sarvam ${JSON.stringify({ tag, status, ms: Date.now() - started, attempt })}`);
    let res: Response;
    try {
      // The slot is held until headers arrive, so one long stream can't starve short calls.
      res = await limiter.run(() => {
        // Stopped while waiting for a slot: don't start at all.
        signal?.throwIfAborted();
        const timeout = AbortSignal.timeout(timeoutMs);
        return doFetch(url, {
          method: "POST",
          // A form sets its own content type, with the boundary.
          headers: typeof body === "string" ? { "content-type": "application/json", "api-subscription-key": key } : { "api-subscription-key": key },
          body,
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
      });
    } catch (err) {
      if (signal?.aborted) {
        log("stopped");
        throw new SarvamError(499, "stopped by the caller");
      }
      const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      log(timedOut ? "timeout" : "network");
      if (timedOut) throw new SarvamError(0, `timed out after ${timeoutMs}ms`);
      if (attempt >= retries) throw new SarvamError(0, `network error: ${err instanceof Error ? err.message : String(err)}`);
      await sleep(500 * 2 ** (attempt - 1));
      continue;
    }
    log(res.status);
    if (res.ok) return res;
    const limited = res.status === 429;
    const allowed = limited ? Math.max(retries, RATE_LIMIT_ATTEMPTS) : retries;
    if (!(limited || res.status >= 500) || attempt >= allowed) throw new SarvamError(res.status, await errorDetail(res));
    const wait = Math.min(
      MAX_RETRY_WAIT_MS,
      Math.max((limited ? 1000 : 500) * 2 ** (attempt - 1), retryAfterMs(res.headers.get("retry-after")) ?? 0),
    );
    await res.body?.cancel();
    await sleep(wait);
    if (signal?.aborted) throw new SarvamError(499, "stopped by the caller");
  }
}

interface RawUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
}

const toUsage = (u: RawUsage | null | undefined): Usage | null =>
  u ? { promptTokens: u.prompt_tokens ?? 0, completionTokens: u.completion_tokens ?? 0 } : null;

function logUsage(req: ChatRequest, opts: RequestOptions, usage: RawUsage | undefined) {
  if (usage) console.info(`sarvam ${JSON.stringify({ tag: opts.tag, model: req.model.id, in: usage.prompt_tokens, out: usage.completion_tokens })}`);
}

const truncated = (req: ChatRequest) => new SarvamError(200, `output was cut off at ${req.maxTokens} tokens`);

export async function chat(req: ChatRequest, opts: RequestOptions = {}): Promise<ChatResult> {
  const res = await post(requestBody(req, false), opts);
  const body = (await res.json()) as {
    choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
    usage?: RawUsage;
  };
  logUsage(req, opts, body.usage);
  const choice = body.choices?.[0];
  if (choice?.finish_reason === "length") throw truncated(req);
  const content = choice?.message?.content;
  if (!content) throw new SarvamError(200, `reply had no content (finish_reason ${choice?.finish_reason ?? "none"})`);
  return { content, usage: toUsage(body.usage) };
}

/** Chat that must come back as JSON. `parse` checks its shape and throws if it's wrong. */
export async function chatJson<T>(
  req: ChatRequest & { jsonSchema: NonNullable<ChatRequest["jsonSchema"]> },
  parse: (value: unknown) => T,
  opts: RequestOptions = {},
): Promise<{ value: T; usage: Usage | null }> {
  const { content, usage } = await chat(req, opts);
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    throw new SarvamError(200, `structured output was not valid JSON: ${content.slice(0, 200)}`);
  }
  return { value: parse(raw), usage };
}

/** Split an SSE byte stream into `data:` payloads, holding a partial trailing line until the next chunk. */
export async function* sseData(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newline).replace(/\r$/, "");
      buffer = buffer.slice(newline + 1);
      if (line.startsWith("data:")) yield line.slice(5).trimStart();
    }
  }
  const rest = buffer.trim();
  if (rest.startsWith("data:")) yield rest.slice(5).trimStart();
}

interface Frame {
  usage?: RawUsage;
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  error?: { message?: string };
}

/** Content deltas as they arrive. Throws if the reply is cut off or the stream ends without finishing. */
export async function* chatStream(req: ChatRequest, opts: RequestOptions = {}): AsyncGenerator<string> {
  const res = await post(requestBody(req, true), opts);
  if (!res.body) throw new SarvamError(200, "stream had no body");
  let finished = false;
  for await (const data of sseData(res.body)) {
    if (data === "[DONE]") break;
    let frame: Frame;
    try {
      frame = JSON.parse(data) as Frame;
    } catch {
      throw new SarvamError(200, `malformed stream frame: ${data.slice(0, 200)}`);
    }
    logUsage(req, opts, frame.usage);
    if (frame.error) throw new SarvamError(200, frame.error.message ?? "stream error");
    const choice = frame.choices?.[0];
    if (choice?.delta?.content) yield choice.delta.content;
    if (choice?.finish_reason === "length") throw truncated(req);
    if (choice?.finish_reason) finished = true;
  }
  if (!finished) throw new SarvamError(200, "stream ended before the reply finished");
}

// --- Speech to text (Saaras) ------------------------------------------------

const SPEECH = "https://api.sarvam.ai/speech-to-text";

/**
 * What someone said, as text. Saaras in code-mix mode keeps English words in English when
 * they're mixed into Hindi, Tamil and the rest, which is how people ask for things. The
 * language is found from the audio.
 */
export async function transcribe(audio: Blob, opts: RequestOptions & { filename?: string } = {}): Promise<{ transcript: string; languageCode: string | null }> {
  const form = new FormData();
  // A real extension helps Sarvam pick the codec.
  form.set("file", audio, opts.filename ?? "ask.wav");
  form.set("model", "saaras:v4");
  form.set("mode", "codemix");
  form.set("language_code", "unknown");
  const res = await post(form, { timeoutMs: 30_000, tag: "transcribe", ...opts }, SPEECH);
  const body = (await res.json()) as { transcript?: unknown; language_code?: string | null };
  if (typeof body.transcript !== "string") throw new SarvamError(200, "speech-to-text answered with no transcript");
  return { transcript: body.transcript.trim(), languageCode: body.language_code ?? null };
}


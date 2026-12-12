"use client";

/** This site's own API, from the browser. The session cookie signs each request in. */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Which allowance ran out, on a 429. */
    readonly kind?: string,
  ) {
    super(message);
  }
}

export async function call(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<Response> {
  const res = await fetch(`/api/${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: init.body === undefined ? undefined : { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  if (res.ok) return res;
  if (res.status === 401) {
    window.location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  }
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) throw new ApiError(`Origami's server failed (HTTP ${res.status}).`, res.status);
  const body = (await res.json()) as { error: string; kind?: string };
  throw new ApiError(body.error, res.status, body.kind);
}

export async function json<T>(path: string, init?: Parameters<typeof call>[1]): Promise<T> {
  return (await (await call(path, init)).json()) as T;
}

/** One JSON value per line, as they arrive. */
export async function* lines<T>(res: Response): AsyncGenerator<T> {
  if (!res.body) throw new Error("Origami's server sent nothing back.");
  let buffer = "";
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const parts = buffer.split("\n");
    buffer = parts.pop()!;
    for (const line of parts) if (line) yield JSON.parse(line) as T;
  }
}

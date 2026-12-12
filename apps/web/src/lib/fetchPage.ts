import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { readPage } from "@origami/core";
import type { TabDoc } from "@origami/core";
import { parseHTML } from "linkedom";

const MAX_BYTES = 3_000_000;
const TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 4;

/** Addresses a server must never be sent to by a user: loopback, private networks, link-local (cloud metadata), and the like. */
export function privateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v6 = ip.toLowerCase();
    if (v6 === "::1" || v6 === "::") return true;
    const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return privateAddress(mapped[1]!);
    return /^(fc|fd|fe8|fe9|fea|feb)/.test(v6);
  }
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
}

export class PageError extends Error {}

async function checkHost(url: URL): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new PageError(`Only web pages can be read, not ${url.protocol} links.`);
  if (url.username || url.password) throw new PageError("Links with a password in them can't be read.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((r) => r.address);
  if (!ips.length || ips.some(privateAddress)) throw new PageError(`${url.hostname} isn't a public website.`);
}

/** The page's HTML, following redirects only to public hosts, with a size and time cap. */
async function fetchHtml(start: string, signal?: AbortSignal): Promise<{ url: string; html: string }> {
  let url = new URL(start);
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const both = signal ? AbortSignal.any([signal, timeout]) : timeout;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await checkHost(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: both,
      headers: { "user-agent": "Mozilla/5.0 (compatible; OrigamiReader/1.0)", accept: "text/html,application/xhtml+xml" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (!res.ok) throw new PageError(`${url.hostname} answered ${res.status}.`);
    const type = res.headers.get("content-type") ?? "";
    if (!/html|xml/.test(type)) throw new PageError(`${url.hostname} sent ${type.split(";")[0] || "something"} rather than a web page.`);
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > MAX_BYTES) throw new PageError(`That page is too big to read (${Math.round(length / 1e6)} MB).`);
    const html = await res.text();
    return { url: url.toString(), html: html.slice(0, MAX_BYTES) };
  }
  throw new PageError("That link redirects too many times.");
}

/** A page read on the server, the same way the extension reads an open tab (minus layout, which linkedom doesn't have). */
export async function fetchPage(url: string, id: string, signal?: AbortSignal): Promise<TabDoc> {
  const page = await fetchHtml(url, signal);
  const { document } = parseHTML(page.html);
  // linkedom has no baseURI from a URL; a <base> makes relative image links resolve.
  if (!document.querySelector("base")) {
    const base = document.createElement("base");
    base.setAttribute("href", page.url);
    document.head?.prepend(base);
  }
  return readPage(document as unknown as Document, { id, url: page.url });
}

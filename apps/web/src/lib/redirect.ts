/**
 * A redirect to a path on this site, kept on the host the browser is using. The Location is
 * relative on purpose: Next rewrites 127.0.0.1 to localhost in req.url, and a redirect built
 * from it would move the browser to another host, where its session cookie doesn't exist.
 */
export function redirectTo(path: string, status: 303 | 307 = 307): Response {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error(`Not a path on this site: ${path}`);
  return new Response(null, { status, headers: { location: path } });
}

/** Only paths on this site, so the link can't send someone elsewhere. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/app";
}

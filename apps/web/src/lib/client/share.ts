/** A local workspace can use the public reader on the same Supabase project. */
export function shareTarget(current: string, configured = process.env.NEXT_PUBLIC_SHARE_ORIGIN) {
  const origin = configured?.trim() || current;
  const url = URL.canParse(origin) ? new URL(origin) : null;
  if (!url || url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      (configured?.trim() && url.protocol !== "https:") || !["http:", "https:"].includes(url.protocol)) {
    return { error: "Check NEXT_PUBLIC_SHARE_ORIGIN. Use an HTTPS origin without a path, credentials or query." } as const;
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const local = host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || host === "0.0.0.0" || /^127\.\d+\.\d+\.\d+$/.test(host);
  return { origin: url.origin, local } as const;
}

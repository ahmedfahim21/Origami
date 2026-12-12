import type { AppData } from "@origami/core";

export async function fingerprint(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), n => n.toString(16).padStart(2, "0")).join("");
}

// No source text, identifiers, titles or rendered programs in persistent storage.
type Entry = { key: string; version: string; expires: number; hashes: [string, string][] };
const storeKey = "origami.fingerprints.v1";
const ttl = 24 * 60 * 60_000;

export class Fingerprints {
  private recent: Entry[] = [];
  constructor(private storage?: Pick<Storage, "getItem" | "setItem">) {
    try {
      const raw = storage?.getItem(storeKey);
      if (!raw) return;
      const rows: unknown = JSON.parse(raw);
      if (!Array.isArray(rows)) throw new Error("Expected an array of source fingerprints");
      this.recent = rows.filter(row => row && row.expires > Date.now() && Array.isArray(row.hashes)
        && row.hashes.every((pair: unknown) => Array.isArray(pair) && /^t\d+$/.test(pair[0]) && /^[a-f0-9]{64}$/.test(pair[1]))).slice(-32);
    } catch (error) { console.warn("Discarding unreadable source fingerprints", error); }
  }

  async open(owner: string, app: string, data: AppData) {
    const key = await fingerprint([owner, app]);
    const version = await fingerprint(data);
    const hit = this.recent.find(e => e.key === key && e.version === version && e.expires > Date.now());
    const hashes = new Map(hit?.hashes);
    return { hashes, commit: async (saved: AppData) => {
      const next = await fingerprint(saved);
      if (hit && version === next && JSON.stringify(hit.hashes) === JSON.stringify([...hashes])) return;
      this.recent = this.recent.filter(e => e.key !== key && e.expires > Date.now()).slice(-31);
      this.recent.push({ key, version: next, expires: Date.now() + ttl, hashes: [...hashes].filter(([id]) => /^t\d+$/.test(id)) });
      try { this.storage?.setItem(storeKey, JSON.stringify(this.recent)); }
      catch (error) { console.warn("Could not persist source fingerprints", error); }
    } };
  }
}

export function localFingerprints() {
  try { return new Fingerprints(typeof window === "undefined" ? undefined : window.localStorage); }
  catch (error) {
    console.warn("Source fingerprints will expire when the window closes", error);
    return new Fingerprints();
  }
}

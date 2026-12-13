import { readText, windowOf } from "@origami/core";
import { linkedCard, type SyncRequest } from "../notch";
import type { ApiApp } from "../rows";
import { call, json } from "./api";
import { refreshApp } from "./build";

import { localFingerprints } from "./fingerprints";

const digests = localFingerprints();

export async function syncApp(request: SyncRequest) {
  const account = await json<{ id: string }>("me");
  if (request.owner !== account.id) throw new Error("Sign in with the original account.");
  const path = "apps/" + request.id;
  const since = request.sources.length ? undefined : request.since;
  const response = await call(since ? path + "?since=" + encodeURIComponent(since) : path);
  if (since && response.status === 204) return null;
  let app: ApiApp = await response.json();
  if (!app.data || !app.program || app.shareId) throw new Error("Updates require a completed, private app.");
  const data = app.data;
  let warnings: string[] = [];
  if (request.sources.length) {
    const cache = await digests.open(account.id, request.id, data);
    const ids = new Set<string>();
    const windows = request.sources.flatMap(source => {
      const tab = data.tabs.find(t => t.id === source.id && t.url === source.url);
      if (!tab || ids.has(tab.id)) throw new Error("Sources changed. Review them again.");
      ids.add(tab.id);
      if (!windowOf(tab.url) || !source.lines) return [];
      return [readText(source.lines, tab)];
    });
    const result = await refreshApp(data, { ids, windows, fingerprints: cache.hashes });
    warnings = result.problems;
    if (JSON.stringify(data) !== JSON.stringify(result.data)) {
      app = await json<ApiApp>(path, { method: "PATCH", body: {
        requirePrivate: true, expectedUpdatedAt: app.updatedAt, data: result.data,
        ...(warnings.length || ids.size !== data.tabs.length ? {} : { readAt: new Date().toISOString() }),
      } });
    }
    if (app.data && !app.shareId) await cache.commit(app.data);
  }
  if (!app.data || app.shareId) throw new Error("This app is no longer private.");
  return { app, warnings, card: linkedCard(app.id, app.title, app.data, undefined, app.state) };
}

"use client";

import { Analytics, type BeforeSend } from "@vercel/analytics/next";

// Keep share tokens, workspace IDs and sign-in parameters out of page URLs.
export const cleanPageView: BeforeSend = (event) => {
  const url = new URL(event.url);
  url.search = "";
  url.hash = "";
  url.pathname = url.pathname
    .replace(/^\/s\/[^/]+$/, "/s/[shareId]")
    .replace(/^\/app\/apps\/[^/]+$/, "/app/apps/[id]");
  return { ...event, url: url.href };
};

export function WebAnalytics() {
  return <Analytics beforeSend={cleanPageView} />;
}

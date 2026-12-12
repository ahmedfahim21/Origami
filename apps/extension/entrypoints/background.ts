import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";

import { ask, findPages } from "../lib/api";
import { type AskMessage, chatKey, type FindMoreReply, type HandedChat, type Message, type Reply } from "../lib/messages";
import { openInGroup } from "../lib/search";
import { takeSession } from "../lib/session";
import { appPath, queueAdd } from "../lib/store";
import { openWorkspace } from "../lib/workspaces";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export default defineBackground(() => {
  // The toolbar button opens the workspace; the side panel opens from the pointer and Chrome's own menu.
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  browser.action.onClicked.addListener(() => void openWorkspace().catch((err: unknown) => console.error("Couldn't open Origami:", err)));

  // The pointer lives in web pages, whose origin the server refuses; it asks through here.
  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== "ask") return;
    const stop = new AbortController();
    port.onDisconnect.addListener(() => stop.abort());
    port.onMessage.addListener(async (question: AskMessage) => {
      try {
        for await (const event of ask(question, stop.signal)) port.postMessage(event);
      } catch (err) {
        if (stop.signal.aborted) return; // The pointer was closed: no one to tell.
        console.error("ask failed:", err);
        port.postMessage({ type: "error", message: message(err) });
      }
    });
  });

  // Origami's /connect page hands over the signed-in session (only its origins can: externally_connectable).
  browser.runtime.onMessageExternal.addListener((msg: unknown, sender, reply: (r: unknown) => void) => {
    const origin = sender.origin ?? (sender.url ? new URL(sender.url).origin : undefined);
    void takeSession(msg, origin).then(reply, (err: unknown) => {
      console.error("Couldn't take the session from Origami:", err);
      reply({ ok: false, error: message(err) });
    });
    return true;
  });

  browser.runtime.onMessage.addListener((msg: Message, sender, reply: (r: Reply | FindMoreReply) => void) => {
    const tab = sender.tab;
    if (!tab?.id) return false;
    switch (msg.type) {
      case "continue-in-panel": {
        // Opening the panel needs the click that sent this, so it comes before anything is awaited.
        const opening = browser.sidePanel.open({ tabId: tab.id });
        const chat: HandedChat = { url: msg.url, title: msg.title, history: msg.history };
        Promise.all([opening, browser.storage.session.set({ [chatKey(tab.id)]: chat })]).then(
          () => reply({ ok: true }),
          (err: unknown) => reply({ ok: false, error: message(err) }),
        );
        return true;
      }
      case "find-more":
        findPages(msg.query)
          .then(({ pages }) => openInGroup(pages, msg.query, tab.windowId))
          .then(
            ({ opened }) => reply({ ok: true, opened: opened.length }),
            (err: unknown) => reply({ ok: false, error: message(err) }),
          );
        return true;
      case "add-to-gentab":
        queueAdd(msg.appId, { tabId: tab.id, url: tab.url!, title: tab.title ?? tab.url! })
          .then(() => focusApp(msg.appId))
          .then(
            () => reply({ ok: true }),
            (err: unknown) => reply({ ok: false, error: message(err) }),
          );
        return true;
      default:
        return false;
    }
  });

  browser.commands.onCommand.addListener((command, tab) => {
    if (command !== "ask-pointer" || !tab?.id) return;
    browser.tabs.sendMessage(tab.id, { type: "open-pointer" } satisfies Message).catch((err: unknown) => console.warn("No pointer on this page (Chrome's own pages can't have one):", message(err)));
  });
});

/** Bring an app's tab forward, opening it if it isn't open. It picks up waiting pages itself. */
async function focusApp(appId: string): Promise<void> {
  // WXT types getURL for generated paths only; app.html takes a query string.
  const url = (browser.runtime as unknown as { getURL: (path: string) => string }).getURL(appPath(appId));
  const open = (await browser.tabs.query({})).find((t) => t.url === url);
  if (!open) {
    await browser.tabs.create({ url, active: true });
    return;
  }
  await browser.tabs.update(open.id!, { active: true });
  await browser.windows.update(open.windowId, { focused: true });
}

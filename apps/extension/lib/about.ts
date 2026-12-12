import { browser } from "wxt/browser";

/**
 * What the person wants Origami to keep in mind about them, in their own words.
 * Kept only in this browser; sent with the requests that choose and arrange apps.
 */

const KEY = "about";
export const ABOUT_MAX = 500;

export async function getAbout(): Promise<string> {
  return (((await browser.storage.local.get(KEY))[KEY] as string | undefined) ?? "").slice(0, ABOUT_MAX);
}

export async function setAbout(text: string): Promise<void> {
  const said = text.trim().slice(0, ABOUT_MAX);
  if (said) await browser.storage.local.set({ [KEY]: said });
  else await browser.storage.local.remove(KEY);
}

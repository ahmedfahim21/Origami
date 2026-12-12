/** The address that hands a session back to the Mac app. Its sign-in sheet catches it; nothing else should see it. */
export function macCallback(state: string | null, session: { access_token: string; refresh_token: string }): string {
  if (!state || !/^[A-Za-z0-9_-]{16,128}$/.test(state)) throw new Error("This page only works when the Origami Mac app opens it to sign in.");
  const fragment = new URLSearchParams({ state, access_token: session.access_token, refresh_token: session.refresh_token });
  return `origami://session#${fragment}`;
}

# Origami

Origami opens from the Mac notch. Use the web app to build from public links, revisit tools and share them.

| Shortcut | What happens |
|---|---|
| ⌃⌥F | Point searches the main window of up to four visible apps. Type two or more characters and press Return or choose a match to bring it forward and highlight it. Refresh after switching windows. |
| ⌃⌥Space | Make starts with your selection or front window. Choose other windows and tabs, review the sources, then type a goal or press Return to let Origami infer one. |
| ⌃⌥X | Drag around a region. Repeat to collect more. In a saved app, confirm Add to extend it with the same fields. |
| Hold ⌃⌥ | Speak a request or change. Releasing the keys sends the recording for transcription and submits the request. |

Try selecting a laptop offer in Preview and adding a shop window. Ask to compare battery life within a budget. If the selection is unclear, answer the follow-up or add another source. Copy the early results while the controls are being built. Close the panel and follow the menu-bar icon, or pin the panel over your work. Recent apps reopen from the clock menu. Undo restores the last addition or edit during that session.

## What leaves the Mac

Point works offline without signing in. It uses Accessibility and skips browser tab enumeration. An app must expose text and positions for highlighting to work.

Make reads selected text, window text and browser tab titles and URLs locally. The front window can include signed-in content. Review the selected sources before submission. Browser links are fetched as public pages. Captures with at least 60 UTF-16 units of recognised text send text only. Shorter captures send the cropped picture. Choose up to 12 sources including up to four captures.

Sarvam Token Factory chooses a tool or asks a clarifying question, then extracts facts. Claude interprets pictures and writes the interactive React app. Citations check against extracted text. Check the original for important decisions. Local questions are free. Each submitted make request, including a model follow-up, uses build allowance.

Supabase stores accounts and apps. Share links expose app data, source titles and quotes, including future changes. Personal control settings stay private. Stop sharing before adding screen content.

## Run it

Use Node 22 or newer and pnpm. Origami uses the hosted Supabase project for development and normal use. The Mac app calls the web API. Database passwords belong only in a secure prompt or secret manager.

1. Run `pnpm install`.
2. Configure `apps/web/.env` using `apps/web/.env.example`. Set the hosted project URL and publishable key, plus the server-side [Anthropic](https://console.anthropic.com) and [Sarvam](https://dashboard.sarvam.ai) API keys.
3. Run `pnpm dev`. Open http://127.0.0.1:4747 and sign in with Google.

### The Mac notch app

A menu bar app that opens from the notch. Press ⌃⌥Space in any app, say what you want or press Return, and it makes an app from the windows and browser tabs on your screen. It needs macOS 14.4 or newer and the web app running.

1. Build it. Set `ORIGAMI_URL` to use a deployed site instead of `http://127.0.0.1:4747`:

   ```bash
   apps/mac/scripts/bundle.sh
   ```

2. Open it:

   ```bash
   open apps/mac/build/Origami.app
   ```

3. Allow Origami under System Settings ▸ Privacy & Security ▸ Accessibility. Screen captures need Screen Recording. Voice needs Microphone. An ad hoc signature can cause macOS to ask again after a rebuild.
4. Press ⌃⌥Space and sign in with Google. Sign-in opens in a browser sheet, because Google doesn't allow it inside an app's web view.

## Test it

```bash
pnpm test && pnpm typecheck
```

The optional database fixture suites create test accounts and schema objects. Keep them isolated from the hosted project.

Run `swift test --package-path apps/mac` for the native suite and `pnpm build` for production. If Turbopack cannot start its local worker, use `pnpm --filter @origami/web build --webpack`.

Test cleanup in an empty disposable PostgreSQL database with `psql -X -f supabase/tests/cleanup.sql`. The fixture checks current apps, drafts, share links, account data and usage before rolling back.

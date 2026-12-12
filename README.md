# Origami

Origami opens from the Mac notch. Use the web app to build from public links, revisit tools and share them.

| Shortcut | What happens |
|---|---|
| ⌃⌥F | Point searches the main window of up to four visible apps. Type two or more characters and press Return or choose a match to bring it forward and highlight it. Refresh after switching windows. |
| ⌃⌥Space | Make starts with your selection or front window. Choose other windows and tabs, review the sources, then type a goal or press Return to let Origami infer one. |
| ⌃⌥X | Drag around a region. Repeat to collect more. In a saved app, confirm Add to extend it with the same fields. |
| Hold ⌃⌥ | Speak a request or change. Releasing the keys sends the recording for transcription and submits the request. |

Try selecting a laptop offer in Preview and adding a shop window. Ask to compare battery life within a budget. If the selection is unclear, answer the follow-up or add another source. Copy the early results while the controls are being built. Close the panel and follow the menu-bar icon, or pin the panel over your work. Recent apps reopen from the clock menu. Undo restores the last addition or edit during that session.

## Desktop cards and Apple widgets

- Choose Desktop on a saved app to open a floating snapshot of its items and verified details. A plan becomes a checklist, a comparison shows facts, and study cards let you reveal answers. Pin keeps a card above other windows. Use the share button to send a text summary through the Mac share sheet.
- For an offline checklist, select lines in Notes and choose Services → Make Checklist in Origami. Or use Checklist from Clipboard in the menu bar, Checklist on selected text or readable captures in the notch, or Make Desktop Checklist in Shortcuts. Each line becomes one task.
- Choose Copy for Widget to copy the remaining names. On the Mac desktop, choose Edit Widgets → Origami Checklist, add it, then choose Edit Widget and paste into List. You can also type `Packing :: Passport | Adapter | Keys`. Tap tasks to complete them. The arrow cycles through longer lists.

Floating cards last until closed. They show the source items at the time you opened them, so a generated schedule can have more days than the card has topics. The widget has its own checklist copy. Identical lists share progress locally in the widget extension. Give a list a different title for independent progress. Changes in either view stay separate from the saved app.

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

A menu bar app that opens from the notch. Press ⌃⌥Space in any app, say what you want or press Return, and it makes an app from the windows and browser tabs on your screen. Use macOS 14.4 or newer and full Xcode for bundling. Make needs the web app running. Point and local checklists also work offline.

1. To keep the same signing identity between builds, run `apps/mac/scripts/make-signing-identity.sh` once. It imports a local signing identity into your login Keychain. Set `ORIGAMI_URL` to use a deployed site instead of `http://127.0.0.1:4747`:

   ```bash
   apps/mac/scripts/bundle.sh
   ```

2. Open it:

   ```bash
   open apps/mac/build/Origami.app
   ```

3. Quit any earlier copy before opening a new build. Use the Origami menu to allow reading windows and screen capture, then choose Check Permissions. In System Settings → Privacy & Security, enable Accessibility and Screen & System Audio Recording for the same bundle. Origami captures no system audio. Switching from ad hoc signing can require replacing the old Settings entries with the current app once. Voice needs Microphone.
4. Press ⌃⌥Space and sign in with Google. Sign-in opens in a browser sheet, because Google doesn't allow it inside an app's web view.

## Test it

```bash
pnpm test && pnpm typecheck
```

The optional database fixture suites create test accounts and schema objects. Keep them isolated from the hosted project.

Run `swift test --package-path apps/mac` for the native suite and `pnpm build` for production. If Turbopack cannot start its local worker, use `pnpm --filter @origami/web build --webpack`.

Test cleanup in an empty disposable PostgreSQL database with `psql -X -f supabase/tests/cleanup.sql`. The fixture checks current apps, drafts, share links, account data and usage before rolling back.

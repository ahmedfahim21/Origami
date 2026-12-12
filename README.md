<p align="center"><img src="apps/web/public/guide/origami.png" alt="" width="94"></p>
<h1 align="center">Origami for Mac</h1>
<p align="center">Turn what’s open on your Mac into a small tool you can use again.</p>
<p align="center"><a href="#run-it">Run it</a> · <a href="#desktop-widgets">Widgets</a> · <a href="#shortcuts">Shortcuts</a> · <a href="#privacy-and-sharing">Privacy</a></p>

<p align="center"><img src="apps/web/public/guide/suggest.webp" width="580" alt="Origami spots a related interview guide in Preview and suggests a study plan for topics selected in Notes"></p>

Select a few topics in Notes with a PDF open in Preview. Press ⌃⌥Space. Origami suggests a study plan and shows `+1` for the related PDF. Choose the suggestion, review the sources and press Return. Watch the topics appear in your browser while Origami builds the controls. Edit the schedule there or reopen it from the clock in the notch.

For a checklist, study deck or table, select text and press ⌃⌥W. This path works offline.

## Screenshots

These views use sample inputs. College scores are personal preferences. Enter current phone offers yourself to compare the prices you’d actually pay.

| Choose what to use | Check the extracted values |
| --- | --- |
| <img width="440" src="apps/web/public/guide/colleges.webp" alt="IIT Madras, NIT Trichy, BITS Pilani and JoSAA pages selected in Safari"> | <img width="440" src="apps/web/public/guide/handoff.webp" alt="Browser showing preferences for three branches as the college comparison builds"> |
| Compare open pages | Reopen a saved tool |
| <img width="440" src="apps/web/public/guide/phones.webp" alt="Apple India and Samsung India specifications with Amazon.in offers"> | <img width="440" src="apps/web/public/guide/plan.webp" alt="Two-week coding interview plan with daily progress in the notch"> |
| Clarify a vague selection | Find text on screen |
| <img width="440" src="apps/web/public/guide/clarify.webp" alt="Origami asks what the selected phrase the dates refers to"> | <img width="440" src="apps/web/public/guide/point.webp" alt="Point finds graphs in Notes and Preview"> |

Try the [interactive examples](http://127.0.0.1:4747/#examples) after starting the web app. Compare an iPhone 16 with a Galaxy S25, rank three engineering offers, rearrange a day in Jaipur, practise Kannada or check off a packing list.

## Desktop widgets

<p align="center"><img width="540" src="apps/web/public/guide/compose.webp" alt="Offline widget editor in the notch with a packing list from Notes"></p>

| Checklist | Study cards | Comparison |
| --- | --- | --- |
| <img src="apps/web/public/guide/checklist.webp" width="290" alt="Interview prep with two completed tasks"> | <img src="apps/web/public/guide/studydeck.webp" width="290" alt="Kannada study deck with Reveal and Next controls"> | <img src="apps/web/public/guide/shortlist.webp" width="290" alt="Rent, commute and deposit for two Bengaluru flats"> |
| One task per line. Existing checkmarks carry over. | One pair per line, such as `ನೀರು :: water`. | Select a header and rows in Numbers. Tabs or pipes separate columns. |

- From a Mac app, press ⌃⌥W to review the selection, choose a format and click Add to desktop. If the source app doesn’t expose selected text, enter the items in the editor. Use Add widget in the source list for a direct snapshot.
- From a saved web app, choose Widget on a Mac. Pick source items or use Edit as list to write your own tasks. Preview the result and click Add to Mac desktop. Allow the browser to open Origami when prompted. The browser confirms when the Mac has saved the widget.
- Pin a widget above other windows or unpin it to let windows cover it. Use Show Desktop Widgets in the menu bar to bring them back. Origami restores widgets, positions and checkmarks when it reopens. Closing a widget removes its saved copy.
- Widgets are independent snapshots. A generated schedule can contain more days than its source topics. Use Edit as list to choose the exact tasks. Checking them off changes only the local widget.

### Apple’s widget gallery

<img src="apps/web/public/guide/widget.webp" width="344" alt="Origami Checklist in the Apple widget gallery with completed and remaining tasks">

For a separate WidgetKit checklist, use the desktop widget’s … menu to copy remaining tasks. In [Edit Widgets](https://support.apple.com/en-gb/guide/mac-help/mchl52be5da5/mac), add Origami Checklist, then edit its List. You can also enter `Packing :: Tickets | Adapter | Keys`. Identical lists share their progress in the extension. Give a list a different title to track it independently. The direct Add to desktop flow above uses an Origami window and skips this setup.

## Shortcuts

| Press | Action |
| --- | --- |
| ⌃⌥Space | Open Make. Pick a suggestion, type a goal or let Origami infer one. Review shows the selected sources. |
| ⌃⌥W | Make a local widget from selected text, even when signed out. |
| ⌃⌥F | Point searches visible windows locally. Type two characters, then choose a match to bring it forward. Highlighting depends on the app exposing text positions. |
| ⌃⌥X | Drag over a region. Repeat for more captures. In a reopened app, confirm Add to extend its data. |
| Hold ⌃⌥ | Speak a request or edit. Releasing the keys sends the recording for transcription and submits the request. |

You can also start a checklist from Services → Make Checklist in Origami, the menu bar clipboard action or Make Desktop Checklist in Shortcuts.

## Run it

Use Node 22+, pnpm, macOS 14.4+ and Xcode 27 with Swift 6.4 or later. The Mac app uses the web API and hosted Supabase. Point and local widgets work independently of the web server.

1. Run `pnpm install`. Configure `apps/web/.env` from [the example](apps/web/.env.example) with your hosted Supabase URL and publishable key plus server-side [Anthropic](https://console.anthropic.com) and [Sarvam](https://dashboard.sarvam.ai) keys.
2. Run `pnpm dev`. Open [127.0.0.1:4747](http://127.0.0.1:4747) and sign in with Google.
3. Run `apps/mac/scripts/make-signing-identity.sh` once to create the Origami Development identity in your login Keychain. Reuse it across builds to keep macOS permissions stable.
4. Quit any previous copy. In another terminal, build and start the app.

   ```sh
   apps/mac/scripts/bundle.sh
   open apps/mac/build/Origami.app
   ```

5. Use the menu bar to request Accessibility for reading selections and Screen & System Audio Recording for region capture. Origami captures no system audio. Voice needs Microphone. Choose Check Permissions. If a switch is already on for an earlier ad hoc build, quit Origami, replace that entry with the signed bundle in System Settings → Privacy & Security and reopen it.
6. Press ⌃⌥Space and sign in with the same Google account as your browser. Google sign-in opens in a browser sheet.

The default web origin is `http://127.0.0.1:4747`. To change it, set `ORIGAMI_URL` when bundling. Both sides need the same running Next.js process for browser handoffs. An unused transfer expires after five minutes. If the server restarts or you reload a redeemed link, start again from the notch.

## Privacy and sharing

- Opening Make reads selected text, accessible window content and browser tab titles and URLs locally. Suggestions use the selection and related titles. Deselect anything private. Up to 12 sources, including four captures, can be submitted. Sign-in may expose private text in windows. Browser links are fetched as public pages.
- OCR runs on your Mac. Captures with at least 60 UTF-16 units of recognised text send text only. Shorter captures send the crop. Point skips tab enumeration. A widget created with ⌃⌥W needs no model call.
- A handoff URL carries a single-use, account-bound ticket. The Next.js server holds the pending content in memory. Sarvam Token Factory chooses a tool or asks for context and extracts facts. Claude interprets pictures and writes the interactive app. Each submitted build, including a model follow-up, counts against the build allowance.
- Check cited passages for important decisions. Source photos can contact the original image host. The bundled [paper illustrations](apps/web/public/art) are decorative.
- Supabase stores accounts and apps. A share link exposes values, source details, quotations and future updates. Personal control settings remain private. Stop sharing before adding sensitive material.
- Desktop snapshots are stored locally in `~/Library/Application Support/app.origami.notch/widgets.json`. Origami shows account widgets only after the same account signs in. Local widgets are available to anyone using that macOS login.

## Export a PDF

Use the document icon on a floating card to preview it with [OpenUI Apple](https://ahmedfahim21.github.io/OpenUIApple/). Choose comparison rows for a PDF shortlist, edit a checklist copy or save a study guide. The preview runs locally. It preserves supplied labels and units and leaves the original card unchanged.

## Test it

```sh
pnpm test
pnpm typecheck
swift test --package-path apps/mac
pnpm --filter @origami/web build --webpack
codesign --verify --deep --strict apps/mac/build/Origami.app
```

The default suites exercise API routes with mocked accounts, the sandbox, extraction and native behaviour. Keep optional database fixtures away from the hosted project.

For a manual check, select two lines in Notes, press ⌃⌥W, add a checklist and check an item. Relaunch Origami and verify the checkmark survives. Then open a related PDF, select a topic in Notes and press ⌃⌥Space. Review the suggested sources, build in the browser, reopen from Recents and add a widget from the saved app.

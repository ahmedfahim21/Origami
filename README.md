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

## Import a file

<p align="center"><img width="540" src="apps/web/public/guide/files.webp" alt="The notch reviews Jaipur expense rows, including the payer and the currency, and offers to split costs"></p>

In Make, choose File and review the extracted lines. The Mac reads the file locally. Building sends the filename and extracted text, excluding the local path and original file. Check the other selected sources before continuing. To use a CSV or TSV as a local table, choose Card instead.

- PDFKit reads up to 100 pages of selectable text in a PDF up to 20 MiB. Page labels stay with the text. For a scanned page, open it in Preview and use ⌃⌥X.
- Text, Markdown, CSV and TSV must be UTF-8 and at most 1 MiB. Delimited files need unique, nonempty headings and matching column counts. Origami keeps quoted prices together and labels each cell with its heading.
- The preview accepts up to 3,000 lines and 46,000 UTF-16 units including labels. A labelled table row can contain up to 500 units. Shorten a file that exceeds these limits before importing.

## From the notch to OpenUI

Origami starts with a selection. It suggests a task and related windows locally. Pick the sources to send. When “the dates” could mean either deadlines or travel, the browser asks a focused question and keeps the sources for the answer.

The first interactive screen arrives while the remaining sources are being read. The decision model chooses a constrained [OpenUI Lang](https://www.openui.com/docs/openui-lang/overview) view such as `root = Workspace("compare", "budget")`. The [React renderer](apps/web/src/components/origami/workspace.tsx) binds it to verified facts. Sort a shortlist, reveal a study answer or select rows and copy them into Numbers. Long pages are sampled by relevance with original block IDs so evidence in the middle can still surface.

The full tool is a separate generated React view checked against the component catalog. Use Review & copy results to get back to the sources, or Undo edit to restore the previous layout in the current session. If generation fails after extraction, you can still use the verified rows.

## Desktop widgets

| Origami Checklist | Origami Focus |
| --- | --- |
| <img src="apps/web/public/guide/widget.webp" width="344" alt="WidgetKit checklist with three interview tasks and a progress bar"> | <img src="apps/web/public/guide/focus.webp" width="344" alt="WidgetKit 25 minute focus timer with an illustrated paper crane"> |

These are previews of the native views with sample data. macOS provides the background and controls placement.

1. Launch the bundled Origami.app once. Right-click the desktop, choose [Edit Widgets](https://support.apple.com/en-gb/guide/mac-help/mchl52be5da5/mac) and search for Origami. Add Checklist, Focus or Snapshot. Running the Swift executable alone skips the extension.
2. For a checklist, select lines in Notes and press ⌃⌥W. Choose Copy for Widget. From a saved web app on Mac, choose Widget, select the names or use Edit as list, choose Copy for Widget and confirm in the Mac app.
3. Click Import list on the empty widget or the import arrow on an existing list. Widgets with a blank List follow the most recent import. To keep a different list, right-click the widget → Edit Widget → List and enter `Packing :: Tickets | Adapter | Keys`. Identical lists share progress.
4. For Focus, use Edit Widget to set the subject and a duration from 1 to 120 minutes. Start and stop it on the desktop. The timer has no alarm.
5. For Snapshot, choose Widget → Use on Mac in a saved app, or press ⌃⌥W → Use in apps… for a local table. Open Widget in the review window. Pick a row and one or two values, then choose Copy Snapshot. Click Import on the desktop widget. The small size shows the first value and medium shows both. To keep up to four separate snapshots, select a different slot in Edit Widget before importing. Use the × button to clear that slot.

<p align="center"><img width="760" src="apps/web/public/guide/snapshot.webp" alt="Small and medium desktop widget previews for Indiranagar, with monthly rent and walking time to the metro"></p>

Snapshots stay as imported until you replace them. Save Widget.json exports the same values for the [OpenUIApple watchOS sample](https://github.com/ahmedfahim21/OpenUIApple). There is no automatic transfer to a watch.

<p align="center"><img width="540" src="apps/web/public/guide/compose.webp" alt="Offline editor with separate Open floating card and Copy for Widget actions"></p>

### Floating cards

Choose Open floating card for a resizable window with more room for answers or detailed comparisons. Pin a card above other windows, or use Show Floating Cards in the menu bar. Closing a card removes its local snapshot. Progress is independent of the original app and WidgetKit.

| Checklist | Study cards | Comparison |
| --- | --- | --- |
| <img src="apps/web/public/guide/checklist.webp" width="290" alt="Interview prep with two completed tasks"> | <img src="apps/web/public/guide/studydeck.webp" width="290" alt="Kannada study deck with Reveal and Next controls"> | <img src="apps/web/public/guide/shortlist.webp" width="290" alt="Rent, commute and deposit for two Bengaluru flats"> |
| One task per line. Existing checkmarks carry over. | One pair per line, such as `ನೀರು :: water`. | Select a header and rows in Numbers. Tabs or pipes separate columns. |

## Shortcuts

| Press | Action |
| --- | --- |
| ⌃⌥Space | Open Make. Pick a suggestion, type a goal or let Origami infer one. Review shows the selected sources. |
| ⌃⌥W | Prepare a checklist, study deck or table and use it with Mac apps, even when signed out. |
| ⌃⌥F | Point searches visible windows locally. Search for text or filter by amounts, dates or links. Click a result to bring it forward, copy its value or collect lines with + and choose Make list. Highlighting depends on the app exposing text positions. |
| ⌃⌥X | Drag over a region. Repeat for more captures. In a reopened app, confirm Add to extend its data. |
| Hold ⌃⌥ | Speak a request or edit. Releasing the keys sends the recording for transcription and submits the request. |

You can also start a floating checklist from Services → Make Checklist in Origami, the menu bar clipboard action or Make Desktop Checklist in Shortcuts.

In Shortcuts, connect a text source to Make Origami PDF and send its output to Quick Look, Save File or Share. It accepts one task per line, `question :: answer` pairs or a table with a header and tab or pipe separators. Checked tasks stay checked in the PDF.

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
- Floating cards are stored locally in `~/Library/Application Support/app.origami.notch/widgets.json`. Account cards require the same account to reopen. Local cards and imported widget lists are visible to anyone using that Mac login. Copy for Widget and Copy Snapshot replace the clipboard. The extension reads the corresponding Origami format only on import. Each imported list or snapshot stays in extension storage on that Mac login, even after sign-out.

## Use a result on your Mac

Start with ⌃⌥W → Use in apps…, a reopened app in the notch → Use → Use in apps and widgets…, or Widget → Use on Mac in the browser. On a floating card choose Use…. These routes open the same local [OpenUIApple](https://github.com/ahmedfahim21/OpenUIApple) review. Closing it leaves the original untouched.

<p align="center"><img width="760" src="apps/web/public/guide/review.webp" alt="Native shortlist review for three Bengaluru flats with PDF sharing and CSV export"></p>

- Review a comparison and uncheck rows to exclude them across destinations. Filtering the table only changes what is visible. On a checklist the checkboxes record progress, so the exported plan still contains every task.
- Share or drag the PDF, save it to preview with Quick Look, or choose Save CSV for Numbers. File references stay with unchanged rows. Renaming the card preserves them. Editing a row drops its automatic reference and editing the headings drops all automatic references.
- In Calendar choose a row, start time and duration. Save the event and choose Open event to review the `.ics` file before importing. Origami leaves your calendars untouched.
- Maps appears when selected rows have unambiguous numeric latitude and longitude columns. Pick a place to open in Maps. Origami never looks up places from private notes.
- In Widget select a summary or an individual row. Check the preview before copying. Only its title, chosen labels and values, and timestamp go into the snapshot.

## Test it

```sh
pnpm test
pnpm typecheck
swift test --package-path apps/mac
pnpm --filter @origami/web build --webpack
codesign --verify --deep --strict apps/mac/build/Origami.app
```

The default suites exercise API routes with mocked accounts, the sandbox, extraction and native behaviour. Keep optional database fixtures away from the hosted project.

For a manual check, select two lines in Notes, press ⌃⌥W and import a checklist. Check a task, then verify it survives a relaunch. Open a related PDF, select a topic in Notes and press ⌃⌥Space. Build in the browser, copy a verified row while the controls are being written and reopen the saved app from Recents.

### Mac preview archive

Run `apps/mac/scripts/package.sh`. It builds the host and extension, unpacks the archive for signature and version checks, then writes a ZIP and SHA-256 checksum in `apps/mac/build`. GitHub Actions workflows are local during development. This preview requires the matching local web server for generation and has no Apple notarization.

# Origami guide

[Overview](README.md) · [Install](#install-the-mac-preview) · [First app](#make-your-first-app) · [Files](#import-a-file) · [Widgets](#desktop-widgets) · [Shortcuts](#shortcuts) · [Privacy](#privacy-and-sharing) · [Build](#run-it) · [Test](#test-it) · [Deploy](#deploy-the-web-app-to-vercel)

## Install the Mac preview

The preview is unnotarized. It requires macOS 14.4 or later. Choose `arm64` for Apple silicon or `x86_64` for Intel if that build is available. The preview connects to [origami.ahmedfahim.dev](https://origami.ahmedfahim.dev/) for sign-in, generation, saved apps and sharing. You can install it without Node, pnpm or API keys. Collect and local cards work offline.

1. Open a successful [Checks run on main](https://github.com/ahmedfahim21/Origami/actions/workflows/checks.yml?query=branch%3Amain), download the `origami-mac-preview` artifact while available and extract it to find the ZIP and matching `.zip.sha256`. Sign in to GitHub to download artifacts, or [build from source](#build-the-mac-app). Keep both files in Downloads. For the Apple silicon preview, check the archive in Terminal.

   ```sh
   cd ~/Downloads
   shasum -a 256 -c Origami-0.2.0-arm64.zip.sha256
   ```

   Expect `Origami-0.2.0-arm64.zip: OK`. Use the matching filename for other builds. This checks file integrity. Verify the source separately. Stop if the checksum differs.
2. Quit any running copy from the menu bar. Unzip in Finder, move Origami.app to Applications and open it there. Keep the app bundle intact so macOS can discover its widgets.
3. If macOS cannot verify the developer or check the app for malicious software, dismiss the warning. Only if you trust this particular build, open System Settings → Privacy & Security, scroll to Security, choose Open Anyway beside Origami and confirm. If the button is missing, try opening the app once more first. Managed Macs may disallow exceptions. [Apple’s instructions](https://support.apple.com/en-us/102445) cover the different warnings.
4. If macOS reports malware, damage or tampering, stop and obtain a verified build. Leave Gatekeeper enabled.
5. Look for Origami in the menu bar. Press ⌃⌥Space to sign in. Use Check Permissions for Accessibility (selections) and Screen & System Audio Recording (region capture). Grant only the access you need. Quit and reopen the copy in Applications if requested. Right-click the desktop → Edit Widgets and search for Origami.

## Make your first app

<p align="center"><img src="apps/web/public/guide/suggest.webp" width="580" alt="Origami spots a related interview guide in Preview and suggests a study plan for topics selected in Notes"></p>

Select a few topics in Notes with a PDF open in Preview. Press ⌃⌥Space. Origami suggests a study plan and shows `+1` for the related PDF. Choose the suggestion, review the sources and press Return. Watch the topics appear in a resizable Mac workspace while Origami builds the controls. Edit the schedule there or reopen it from the clock in the notch.

Turn on Suggest from Open Titles in the menu bar for proactive suggestions. While you’re signed in, Origami periodically matches the frontmost window with related open titles locally. Click the suggestion to review sources before sending anything. The same menu resumes a saved app, finishes an incomplete build in a workspace or restores one unsent draft for up to 30 minutes. Discard draft clears it early.

For a checklist, study deck or table, select text and press ⌃⌥W. This path works offline.

## Screenshots

These views use sample inputs. College scores are personal preferences. Enter current phone offers yourself to compare the prices you’d actually pay.

| Choose what to use | Check the extracted values |
| --- | --- |
| <img width="440" src="apps/web/public/guide/colleges.webp" alt="IIT Madras, NIT Trichy, BITS Pilani and JoSAA pages selected in Safari"> | <img width="440" src="apps/web/public/guide/handoff.webp" alt="Workspace showing preferences for three branches as the college comparison builds"> |
| Compare open pages | Reopen a saved tool |
| <img width="440" src="apps/web/public/guide/phones.webp" alt="Apple India and Samsung India specifications with Amazon.in offers"> | <img width="440" src="apps/web/public/guide/plan.webp" alt="Two-week coding interview plan with daily progress in the notch"> |
| Clarify a vague selection | Collect from visible windows |
| <img width="440" src="apps/web/public/guide/clarify.webp" alt="Origami asks what the selected phrase the dates refers to"> | <img width="440" src="apps/web/public/guide/collect.webp" alt="Collect compares fares and gathers reminders and links in Mail, Preview and Notes"> |

<p align="center"><img width="880" src="apps/web/public/guide/workspace.webp" alt="The Mac workspace editor showing how branch, budget and location weights change the scores for NIT Trichy, IIT Madras and BITS Pilani"></p>

In College finder, drag Budget fit to see the rankings change. Use the edit field to ask for a change such as “Add a hostel cost column”. In the Mac toolbar, open Sources to check a value or Desktop Widget to publish the shortlist.

Press ⌘K in a Mac workspace to find a saved tool or field. For example, search for `college budget` and choose Budget fit. Origami opens the matching column with its source links. Missing values appear as Unknown. Search uses the latest 200 app summaries and leaves the other workspaces closed.

Explore the [interactive examples](https://origami.ahmedfahim.dev/#examples) without signing in. Compare an iPhone 16 with a Galaxy S25, rank three engineering offers, rearrange a day in Jaipur, practise Kannada or check off a packing list.

## Import a file

<p align="center"><img width="540" src="apps/web/public/guide/files.webp" alt="The notch reviews Jaipur expense rows, including the payer and the currency, and offers to split costs"></p>

Choose File in the notch or drop a single file on Import File in the workspace toolbar. Review the extracted lines in the notch. The Mac reads the file locally. Building sends the filename and extracted text, excluding the local path and original file. Check the other selected sources before continuing. To use a CSV or TSV as a local table, choose Card instead.

- PDFKit reads up to 100 pages of selectable text in a PDF up to 20 MiB. Page labels stay with the text. For a scanned page, open it in Preview and use ⌃⌥X.
- Text, Markdown, CSV and TSV must be UTF-8 and at most 1 MiB. Delimited files need unique, nonempty headings and matching column counts. Origami keeps quoted prices together and labels each cell with its heading.
- The preview accepts up to 3,000 lines and 46,000 UTF-16 units including labels. A labelled table row can contain up to 500 units. Shorten a file that exceeds these limits before importing.

## Shortcuts

| Press | Action |
| --- | --- |
| ⌃⌥Space | Open Create. Pick a suggestion, type a goal or let Origami infer one. Review shows the selected sources. |
| ⌃⌥W | Prepare a checklist, study deck or table and use it with Mac apps, even when signed out. |
| ⌃⌥C | Open Collect. Compare prices from Mail and Preview, review dates, copy links or create a widget from selected text. Refresh reads the visible windows again. No model call or sign-in is needed. |
| ⌃⌥X | Drag over a region. Repeat for more captures. In a reopened app, confirm Add to extend its data. |
| Hold ⌃⌥ | Speak a request or edit. Releasing the keys sends the recording for transcription and submits the request. |

You can also start a floating checklist from Services → Make Checklist in Origami, the menu bar clipboard action or Make Desktop Checklist in Shortcuts.

In Shortcuts, connect a text source to Make Origami PDF and send its output to Quick Look, Save File or Share. It accepts one task per line, `question :: answer` pairs or a table with a header and tab or pipe separators. Checked tasks stay checked in the PDF.

## Desktop widgets

| Origami Checklist | Origami Focus |
| --- | --- |
| <img src="apps/web/public/guide/widget.webp" width="344" alt="WidgetKit checklist with three interview tasks and a progress ring"> | <img src="apps/web/public/guide/focus.webp" width="161" alt="Small WidgetKit timer set for 25 minutes"> |

These are previews of the native views with sample data. macOS provides the background and controls placement.

1. In a saved app, click the folded checklist in the Mac toolbar or choose More → Desktop widget. For a local list, select lines in Notes, press ⌃⌥W and choose Desktop widget.
2. Choose a layout and size. Each size selects one slot automatically. Medium uses Slot 1, small uses Slot 2, large uses Slot 3 and extra large uses Slot 4. Check the current occupant before choosing Publish or Replace.
3. The first time you use a size, right-click the desktop → [Edit Widgets](https://support.apple.com/en-gb/guide/mac-help/mchl52be5da5/mac) → Origami. Choose the matching size and slot. Unused slots have a dashed outline and say Available. Replacing a publication updates the existing widget after macOS refreshes it.

For a private study plan, choose Progress. If the plan reports several measures, choose which one to track. Progress links automatically. To freeze the displayed value, turn off More → Keep linked to app. To replace an older snapshot, pick its size and confirm Replace. Linked widgets follow saves while Origami runs. Snapshots stay fixed. Source inputs never count as scheduled tasks. When the plan has no supported measure, Progress is hidden.

Focus (small) and Checklist (medium) work independently of the four slots. Edit Focus to set the subject and duration, then start or stop it on the desktop. It has no alarm. For an independent checklist, choose ⌃⌥W → More → Copy unfinished tasks for Origami Checklist and use Import list on the widget. Identical imported lists share progress. With larger text, Checklist can show two tasks per page. Use the arrow to reach the remaining tasks.

<p align="center"><img width="760" src="apps/web/public/guide/snapshot.webp" alt="Native sample previews of a Bengaluru rent comparison, an Indiranagar rent and metro card, a study progress ring and a focus timer"></p>

| Layout | What appears on the desktop | Updates |
| --- | --- | --- |
| Spotlight | One or two reviewed values, such as rent and metro time | Link a saved row or publish a snapshot |
| Compare | Bars for the first six reviewed options with comparable values in one unit | Link the displayed options or publish a snapshot |
| Progress | A task or metric count, or a percentage when only that is known | Link an eligible private plan or publish a snapshot |
| List | Up to six unfinished tasks, shortlisted names or study topics | Snapshot |
| Countdown | Days until an event you choose, with a week strip at larger sizes | The saved date stays fixed. The day count advances locally |

Small and medium charts show fewer rows. Check the confirmation before publishing to see the complete set of values being published. The reusable views and validation live in [OpenUIAppleWidgets](https://github.com/ahmedfahim21/OpenUIApple/tree/c09be2bb93b92fc8bd0729405919a7a69cd0bfc4/Sources/OpenUIAppleWidgets). Origami manages access, selection, storage and refresh.

More → Clear Slot disconnects the slot and reveals any earlier manual import. For a manual copy in Spotlight, choose More → Copy Snapshot, then Import on an unused widget. For any layout, choose More → Save Widget.json to review and export a static snapshot. The file includes the full visual, even when the small preview shows fewer rows. The [OpenUIApple watchOS sample](https://github.com/ahmedfahim21/OpenUIApple) displays the primary metric. There is no automatic transfer to a watch.

<p align="center"><img width="540" src="apps/web/public/guide/compose.webp" alt="Offline editor with Desktop widget as the main action"></p>

### Live updates

A linked widget checks for saved changes on workspace updates and about every two minutes while Origami runs under your account. The row ID, title and labels must still match. If you rename a row or remove a field, review the values again. macOS controls when the widget redraws.

To refresh the underlying data, open Updates, select the browser tabs, public pages or exact app windows you want to follow and choose Save and refresh. Origami checks roughly every 15 minutes while running and signed in. Reading pages and extracting changes can use your allowance. Screenshots, selections and imported files are one-time inputs. Sharing pauses updates. Use the menu bar to check status, refresh now or stop and unlink.

A visible workspace or browser tab checks for a new revision every minute. Identical revisions return no app body. For automatic source checks, Origami keeps hashes for up to 32 apps for 24 hours, separated by account, app and saved data. Unchanged documents skip model extraction. The render server reuses up to 24 successful checked programs for ten minutes per process, keyed by the exact code and data.

### Floating windows

Choose More → Open floating window for a separate copy you can resize. The pin keeps this window above other windows. Show Floating Windows in the menu bar brings them back. Closing one removes its local copy. Its checkmarks are independent of the saved plan and WidgetKit.

| Checklist | Study cards | Comparison |
| --- | --- | --- |
| <img src="apps/web/public/guide/checklist.webp" width="290" alt="Interview prep with two completed tasks"> | <img src="apps/web/public/guide/studydeck.webp" width="290" alt="Kannada study deck with Reveal and Next controls"> | <img src="apps/web/public/guide/shortlist.webp" width="290" alt="Rent, commute and deposit for two Bengaluru flats"> |
| One task per line. Existing checkmarks carry over. | One pair per line, such as `ನೀರು :: water`. | Select a header and rows in Numbers. Tabs or pipes separate columns. |

## Use a result on your Mac

Choose More → Review and export in the workspace or ⌃⌥W editor. The notch preview offers Use → Review and export. These routes open the same local [OpenUIApple](https://github.com/ahmedfahim21/OpenUIApple) review. Closing it leaves the original untouched.

<p align="center"><img width="760" src="apps/web/public/guide/review.webp" alt="Native shortlist review for three Bengaluru flats with side-by-side rent and metro charts, PDF sharing and CSV export"></p>

- Compare two numeric fields side by side in Chart. Switch to Table and uncheck rows to exclude them across destinations. Filtering the table only changes what is visible. On a checklist the checkboxes record progress, so the exported plan still contains every task.
- Share or drag the PDF, save it to preview with Quick Look, or choose Save CSV for Numbers. File references stay with unchanged rows. Renaming the card preserves them. Editing a row drops its automatic reference and editing the headings drops all automatic references.
- In Calendar choose a row, start time and duration. Save the event and choose Open event to review the `.ics` file before importing. Origami leaves your calendars untouched.
- Maps appears when selected rows have unambiguous numeric latitude and longitude columns. Pick a place to open in Maps. Origami never looks up places from private notes.
- In Desktop widget → Spotlight, select a summary or an individual row. Check your chosen size before publishing. Only its title, chosen labels and values, and timestamp go into the snapshot.
- In Mac apps, preview the text, create a note, save a text file or confirm which titles to add to your default Reminders list. Completed tasks stay out of the list. Calendar also offers a timed reminder for a future start. macOS may request permission for Notes automation or Reminders.

## Privacy and sharing

Choose Share in the workspace toolbar. Check the source titles and quotes, then make a link. Preview as a visitor opens the interactive app without the editor. Recipients need only a browser. Their changes stay in that tab. Stop sharing revokes the link.

An address starting with `127.0.0.1` only opens on this Mac. Creating a link still enables sharing in the hosted database. For links you can send to other people, use a publicly reachable Origami site. If the workspace connects to a local server, set `NEXT_PUBLIC_SHARE_ORIGIN` in `apps/web/.env` to the trusted HTTPS origin of your own Origami site backed by the same Supabase project. Restart the dev server or rebuild the web app after changing it.

- Opening Create reads selected text, accessible window content and browser tab titles and URLs locally. Suggestions use the selection and related titles. Deselect anything private. Up to 12 sources, including four captures, can be submitted. Sign-in may expose private text in windows. Use Browser tabs to pick a running browser. Selected Safari and supported Chromium tabs are read locally from that browser’s front window. Review the text, including any private details, before sending it with the browser name and page label. Origami does not copy session cookies. Brave briefly selects the requested tab, reads it with macOS Accessibility and restores your previous tab unless you switched away. Keep Brave’s Automation and Accessibility permissions for Origami enabled. No JavaScript developer setting is needed. Scheduled checks skip inactive tabs while Brave is the foreground app. Choose Check now for a manual read. Other browsers may block background access. Open the tab and retry or use Capture. Only choose Use public URL for a public page, after checking the address including its path. This option strips the query and fragment.
- A linked widget follows saved values. To also send updated page text, explicitly select that source under Updates. Keep the page loaded in the same window at the same address. Origami checks the rendered text without reloading the site. Safari identifies pages by window and address, so avoid duplicate tabs. Changing accounts within a site can change what the same address displays. Stop updates before switching accounts.
- OCR runs on your Mac. Captures with at least 60 UTF-16 units of recognised text send text only. Shorter captures send the crop. Collect processes visible windows and the front selection locally without enumerating browser tabs. A widget created with ⌃⌥W needs no model call.
- The Mac passes a selection in memory to the signed-in workspace once. Only the matching account can claim it. No selected text or images go in the workspace URL. A widget sent from an external browser uses a one-time ticket that expires after five minutes. Sarvam Token Factory chooses a tool or asks for context and extracts facts. Claude interprets pictures and writes the interactive app. Each submitted build, including a model follow-up, counts against the build allowance.
- Check cited passages for important decisions. Source photos can contact the original image host. The bundled [paper illustrations](apps/web/public/art) are decorative.
- Supabase stores accounts and apps. A share link exposes values, source details, quotations and future updates. Personal control settings remain private. Stop sharing before adding sensitive material.
- Floating cards are stored locally in `~/Library/Application Support/app.origami.notch/widgets.json`. Account cards require the same account to reopen. Local cards and imported widget lists are visible to anyone using that Mac login. Copy for Widget and Copy Snapshot replace the clipboard. The extension reads the corresponding Origami format only on import. Each imported list or snapshot stays in extension storage on that Mac login, even after sign-out.
- The bundled extension has read-only access to the published widget directory under `~/Library/Application Support/app.origami.notch/Published/`. Linked files clear on sign-out. Static publications stay until cleared. Watch settings, including approved URLs or window titles, are stored locally per account. An unsent draft stays in memory only.

## From the notch to OpenUI

Origami starts with a selection. It suggests a task and related windows locally. Pick the sources to send. The workspace keeps their icons and reviewed labels visible while it builds. Reduce Motion keeps the list in place. When “the dates” could mean either deadlines or travel, the workspace asks a focused question and keeps the sources for the answer.

The first interactive screen arrives while the remaining sources are being read. The decision model chooses a constrained [OpenUI Lang](https://www.openui.com/docs/openui-lang/overview) view such as `root = Workspace("compare", "budget")`. The [React renderer](apps/web/src/components/origami/workspace.tsx) binds it to verified facts. Sort a shortlist, reveal a study answer or select rows and copy them into Numbers. Long pages are sampled by relevance with original block IDs so evidence in the middle can still surface.

For numeric comparisons, change the sort field to graph it. Each bar starts at zero. A rating out of five uses the full five-point scale. Unconfirmed or conflicting values stay out of the chart. Check Sources for differences, missing facts, possible duplicates and old prices.

The full tool is a separate generated React view checked against the component catalog. Use Review & copy results to get back to the sources, or Undo edit to restore the previous layout in the current session. If generation fails after extraction, you can still use the verified rows.

## Run it

### Build the Mac app

Use macOS 14.4+ and Xcode 27 with Swift 6.4 or later. The default build connects to [Origami](https://origami.ahmedfahim.dev/).

1. Run `apps/mac/scripts/make-signing-identity.sh` once to create the Origami Development identity in your login Keychain. Reuse it across builds to keep macOS permissions stable.
2. Quit any previous copy, then build and start the app.

   ```sh
   apps/mac/scripts/bundle.sh
   open apps/mac/build/Origami.app
   ```

3. Use the menu bar to request Accessibility for reading selections and Screen & System Audio Recording for region capture. Origami captures no system audio. Voice needs Microphone. Choose Check Permissions. If a switch is already on for an earlier ad hoc build, quit Origami, replace that entry with the signed bundle in System Settings → Privacy & Security and reopen it.
4. Press ⌃⌥Space and sign in once through the Google sign-in sheet. The notch and Mac workspaces share this session.

### Develop the web app locally

Use Node 22+ and pnpm. Run `pnpm install` and configure `apps/web/.env` from [the example](apps/web/.env.example) with your hosted Supabase URL and publishable key plus server-side [Anthropic](https://console.anthropic.com) and [Sarvam](https://dashboard.sarvam.ai) keys. Run `pnpm dev` to serve the web app at `http://127.0.0.1:4747`.

To test that server from the Mac, quit Origami and run `ORIGAMI_URL=http://127.0.0.1:4747 apps/mac/scripts/bundle.sh` in another terminal. Reopen the app and keep the server running. Rebuild without the override to return to the hosted site.

The workspace loads the editor in WebKit. The server handles sign-in, access policies, usage, AI generation, saving and sharing. Keep provider keys on the server. No browser tab is required while building.

## Test it

```sh
pnpm test
pnpm typecheck
swift test --package-path apps/mac
pnpm --filter @origami/web build
codesign --verify --deep --strict apps/mac/build/Origami.app
```

The default suites exercise API routes with mocked accounts, the sandbox, extraction and native behaviour. Keep optional database fixtures away from the hosted project.

For a manual check, select two lines in Notes, press ⌃⌥W and import a checklist. Check a task, then verify it survives a relaunch. Open a related PDF, select a topic in Notes and press ⌃⌥Space. Build in the workspace, copy a verified row while the controls are being written and reopen the saved app from Recents. For a comparison, switch between Chart and Table. Exclude a row and verify it disappears from CSV and widget choices. Link a remaining row, edit its source, choose Check now, and verify only that slot updates.

### Mac preview archive

Run `apps/mac/scripts/package.sh`. It builds the host and extension, unpacks the archive for signature and version checks, then writes a ZIP and SHA-256 checksum in `apps/mac/build`. GitHub Actions runs [Checks](.github/workflows/checks.yml) on pull requests and pushes to main. Download the verified ZIP and checksum from the origami-mac-preview artifact. A version tag such as `v1.2.3` also creates a [draft prerelease](.github/workflows/release.yml) for manual review. The unnotarized archive uses the hosted Origami site by default.

## Deploy the web app to Vercel

Import the GitHub repository with `main` as the production branch. Select Next.js, use `apps/web` as the root directory and include files outside the root so pnpm can resolve `packages/core`. Use Node 22 and `pnpm build`. Keep the default install and output settings. The build prepares the sandbox and checks its runtime styles. The Mac host and WidgetKit extension ship separately.

Add these variables from your local `apps/web/.env` in Vercel’s project settings before deploying. See [the environment template](apps/web/.env.example). Keep test credentials and database passwords out of Vercel.

| Variable | Used by |
| --- | --- |
| `ANTHROPIC_API_KEY` | Server only, app generation and image interpretation |
| `SARVAM_API_KEY` | Server only, decisions and extraction |
| `NEXT_PUBLIC_SUPABASE_URL` | Hosted Supabase project |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public client and authenticated API requests |

In [Supabase URL configuration](https://supabase.com/docs/guides/auth/redirect-urls), set Site URL to `https://origami.ahmedfahim.dev` for Origami or your own HTTPS origin for a separate deployment. Allow its `/auth/callback` route including the `next` query used for Mac sign-in. Keep local callbacks if developing locally. Test sign-in and a shared link in a private browser window.

For another deployment, set `ORIGAMI_URL` to its HTTPS origin when running `apps/mac/scripts/package.sh`.

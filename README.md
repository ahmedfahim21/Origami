<p align="center">
  <img src="apps/web/public/guide/origami.png" width="96" height="96" alt="Origami app icon">
</p>

<h1 align="center">Origami</h1>

<p align="center">Turn open tabs, notes and PDFs into interactive apps on your Mac.</p>

<p align="center">
  <a href="https://origami.ahmedfahim.dev/">Watch the demo</a> ·
  <a href="https://github.com/ahmedfahim21/Origami/releases/download/v0.2.1/Origami-0.2.1-arm64.dmg">Download for Mac</a> ·
  <a href="GUIDE.md">User guide</a> ·
  <a href="#development">Development</a> ·
  <a href="LICENSE">MIT license</a>
</p>

Origami is an open-source macOS app that lives in the notch. Select something you’re working on, press <kbd>⌃</kbd> <kbd>⌥</kbd> <kbd>Space</kbd> and choose which sources to send. Origami uses AI to turn them into a tool you can edit, save and reopen.

Say you have course pages open for IIT Madras, NIT Trichy and BITS Pilani. Choose Compare colleges and you get a ranked shortlist. Move the budget slider to see which option comes out on top, then ask “Add hostel costs” without starting over.

<p align="center">
  <img src="apps/web/public/guide/workspace.webp" width="800" alt="Origami’s college finder ranks three courses using adjustable weights for branch interest, budget and location.">
</p>

## What you can do

- Plan a study week. Combine topics from Notes with a guide in Preview. Adjust the pace, check off tasks and follow saved progress in a desktop widget.
- Compare apartments. Bring rent and commute times into one table, check a figure against its source and export your shortlist as CSV or PDF.
- Share a working app. Send an interactive link. Anyone with the link can explore their own choices in a browser without changing your saved version.

[See more examples](GUIDE.md#screenshots) · [How widgets work](GUIDE.md#desktop-widgets) · [Privacy and sharing](GUIDE.md#privacy-and-sharing)

## Get started

[Download Origami 0.2.1 for Mac](https://github.com/ahmedfahim21/Origami/releases/download/v0.2.1/Origami-0.2.1-arm64.dmg) · Apple silicon · macOS 14.4 or later

This preview isn’t notarized by Apple. If macOS can’t verify it, follow the [first-open instructions](GUIDE.md#install-the-mac-preview). You can also [build from source](GUIDE.md#build-the-mac-app).

1. Open the DMG, drag Origami into Applications and launch it there. Look for the folded paper in the menu bar.
2. Select text in Notes and press <kbd>Control</kbd> + <kbd>Option</kbd> + <kbd>Space</kbd>. Sign in when prompted and grant Accessibility access to read the selection.
3. Choose a suggestion or describe what you want. Review the sources, remove anything you want to keep private and press Return to open the workspace.

AI generation uses the hosted service. For offline work, press <kbd>Control</kbd> + <kbd>Option</kbd> + <kbd>C</kbd> to collect text, prices and dates locally without signing in.

## How it works

![Origami architecture showing Mac capture, public web search through Monid and Exa, AI generation, saved apps and linked widgets](diagrams/architecture.webp)

[Editable Excalidraw diagram](diagrams/architecture.excalidraw)

Need sources? Open the Mac library, choose “Search the web” and try “Compare colleges”. Claude searches through [Monid](https://monid.ai/docs) using Exa, then selects pages for Origami to read. You can see why each page was picked. Pasted links and Mac selections skip web search.

## Development

[apps/mac](apps/mac) contains the Swift notch, workspace and WidgetKit extension. [apps/web](apps/web) serves the Next.js editor, AI endpoints and shared apps. [packages/core](packages/core) handles extraction, generation and rendering. Native previews and exports use [OpenUIApple](https://github.com/ahmedfahim21/OpenUIApple).

For the web app, use Node.js 22+ and pnpm. From the repository root, run `pnpm install`, then [configure the web environment](GUIDE.md#develop-the-web-app-locally).

```sh
pnpm dev        # http://127.0.0.1:4747
pnpm test       # Web and core tests
pnpm typecheck
```

To enable Monid, set `MONID_API_KEY` in the server environment. Each web search uses up to three paid Exa queries. Without the key, Origami uses Claude’s built-in search.

For native changes, follow the [Mac build guide](GUIDE.md#build-the-mac-app) and run `swift test --package-path apps/mac`. See the [verification commands](GUIDE.md#test-it) before opening a pull request.

## License

Origami is available under the [MIT License](LICENSE).

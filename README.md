# Origami

Say what you want to get done. Origami searches the web, reads the best pages, and folds them into a small app you can use: a ranking you can adjust, filters for your budget, a guided finder, a day plan on a map, a board to track where things stand, a graph of how ideas connect, a quiz. Every value links back to the line of the page it came from.

Claude searches the web and suggests apps; Sarvam models read the pages and write the apps; the interface is built with OpenUI and shadcn, with maps from mapcn.

## Run it

You need Node 22 or newer, pnpm, an [Anthropic API key](https://console.anthropic.com) and a [Sarvam API key](https://dashboard.sarvam.ai).

1. Put both keys in `apps/web/.env`:

   ```
   ANTHROPIC_API_KEY=your-key
   SARVAM_API_KEY=your-key
   ```

2. Install, build the extension and start the server:

   ```bash
   pnpm install && pnpm build && pnpm dev
   ```

3. In Chrome, open `chrome://extensions`, turn on Developer mode, choose Load unpacked, and pick `apps/extension/.output/chrome-mv3`.

4. Click Origami in the toolbar and say what you want to do.

After changing the extension, run `pnpm build` again and press reload on `chrome://extensions`.

## Use it

- **Workspace** (toolbar button): ask, and the thread shows what was found as cards with each page's own picture, then ideas for apps. Pick one and it opens as a view of its own. The shelf on the right lists the task's apps and pages; a page slides in beside the app, and clicking a value highlights it there. Ask follow-ups from the bar at the bottom.
- **Change an app**: type in its bar or pick a suggestion; undo and redo are next to it. Refresh reads the pages again; a page whose words haven't changed costs no model call.
- **About you** (person icon, top right): a note such as "vegetarian, no car" that steers which apps are suggested and how they're laid out. It stays in your browser and goes only with your requests.
- **Pointer**: select text on any page for Ask or Explain, or press Alt+J to ask at the mouse. Answers cite the page's lines, and can find more on the web, add the page to an app, or carry on in the side panel.
- **From your tabs**: the side panel makes an app from tabs you already have open, and offers one when it spots a group (products, papers, jobs, trips, docs, properties, recipes) from their addresses alone.

## Test it

```bash
pnpm test && pnpm typecheck
```

`pnpm --filter @origami/core fixtures` saves real pages, and `pnpm --filter @origami/core spike` compares models on them. The second one spends Sarvam credits, about ₹6 a run.

## How it works

| Part | What it does |
|---|---|
| `apps/extension` | The workspace, side panel and pointer; reads pages in its own frames and highlights sources |
| `apps/web` | The server on port 4747. Holds the keys and answers only this extension |
| `packages/core` | Prompts, fact checks, and the components apps are built from |

Apps are built from about 30 components: rankings, comparison tables, filters every part follows, a decision-tree finder, a trade-off plot, a cost calculator, itineraries whose times follow the stops you move, kanban boards, maps, galleries, timelines, relationship graphs, quizzes and more. Every interaction runs in the browser without a model call, and its state is saved with the app.

The model chooses and arranges components, and points at facts by id. It never writes a value it wasn't given: `packages/core/src/facts/verify.ts` checks each fact against its page, and `packages/core/src/openui/check.ts` rejects apps that refer to anything else. Pictures come from the pages themselves; map pins come from looking each place's name up with Photon (OpenStreetMap).

Your question goes to Anthropic, and the text of the pages read goes to Anthropic and Sarvam. Place names on a map go to Photon. Apps and tasks are saved only in your browser.

The map component is adapted from [mapcn](https://mapcn.dev) (MIT); the prompt box from [Cult UI](https://www.cult-ui.com).

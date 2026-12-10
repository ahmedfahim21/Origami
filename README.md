# Burned

Turns your open browser tabs into a small app: a ranking you can adjust, a plan you can drag around, a quiz. Every value links back to the line of the page it came from.

Models run on Sarvam; the interface is built with OpenUI.

## Run it

You need Node 22 or newer, pnpm and a [Sarvam API key](https://dashboard.sarvam.ai).

1. Put your key in `apps/web/.env`:

   ```
   SARVAM_API_KEY=your-key
   ```

2. Install, build the extension and start the server:

   ```bash
   pnpm install && pnpm build && pnpm dev
   ```

3. In Chrome, open `chrome://extensions`, turn on Developer mode, choose Load unpacked, and pick `apps/extension/.output/chrome-mv3`.

4. Open a few related pages, click Burned in the toolbar and tick them.

After changing the extension, run `pnpm build` again and press reload on `chrome://extensions`.

## Test it

```bash
pnpm test && pnpm typecheck
```

`pnpm --filter @burned/core fixtures` saves real pages, and `pnpm --filter @burned/core spike` compares models on them. The second one spends Sarvam credits, about ₹6 a run.

## How it works

| Part | What it does |
|---|---|
| `apps/extension` | Reads the tabs you tick, shows the app, highlights sources |
| `apps/web` | The server on port 4747. Holds the Sarvam key and answers only this extension |
| `packages/core` | Prompts, fact checks and the components apps are built from |

The model chooses and arranges components, and points at facts by id. It never writes a value it wasn't given: `packages/core/src/facts/verify.ts` checks each fact against its page, and `packages/core/src/openui/check.ts` rejects apps that refer to anything else.

The text of the tabs you tick is sent to Sarvam. Apps are saved only in your browser.

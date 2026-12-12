# Origami

Say what you want to get done. Origami searches the web, reads the best pages, and folds them into a small app you can use: a ranking you can adjust, filters for your budget, a guided finder, a day plan on a map, a board to track where things stand, a graph of how ideas connect, a quiz. Every value links back to the line of the page it came from.

It's a web app with accounts. Each account has a daily allowance of searches, page reads and app builds. A Chrome extension adds two things: it builds apps from tabs you already have open, including pages behind a login, and it answers questions about the page you're reading. The extension signs in with the same account.

Claude searches the web and suggests apps. Sarvam models read the pages and write the apps. Supabase stores accounts and data. The interface uses OpenUI, Tailwind and shadcn, with components from Kokonut UI, Cult UI, Tailark, Canvas UI, Beautiful UI and mapcn.

## Run it

You need:

- Node 22 or newer
- pnpm
- Docker, for the local Supabase
- an [Anthropic API key](https://console.anthropic.com)
- a [Sarvam API key](https://dashboard.sarvam.ai)

1. Put your keys in `apps/web/.env` (see `apps/web/.env.example`). Use the local Supabase values that `supabase start` prints, or your hosted project's:

   ```
   ANTHROPIC_API_KEY=your-key
   SARVAM_API_KEY=your-key
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

2. Start Supabase, which also applies the schema in `supabase/migrations`:

   ```bash
   pnpm exec supabase start
   ```

3. Install and start the web app:

   ```bash
   pnpm install && pnpm dev
   ```

4. Open http://127.0.0.1:4747, sign in with Google, and say what you want to do.

Sign-in is Google only. For the local Supabase, make an OAuth client (type Web) in Google Cloud with the redirect URI `http://127.0.0.1:54321/auth/v1/callback`. Export its ID and secret as `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` before `supabase start`.

### The extension

1. Build it:

   ```bash
   pnpm --filter @origami/extension build
   ```

2. In Chrome, open `chrome://extensions` and turn on Developer mode.
3. Choose Load unpacked and pick `apps/extension/.output/chrome-mv3`.
4. In the web app, open the account menu and choose **Connect the Chrome extension**.

To point a build at a deployed site, set the values in `apps/extension/.env.example`.

### The Mac notch app (prototype)

A menu bar app that opens from the notch. Press ⌃⌥Space in any app, say what you want or press Return, and it makes an app from the windows and browser tabs on your screen. It needs macOS 14.4 or newer and the web app running.

1. Build it. Set `ORIGAMI_URL` to use a deployed site instead of `http://127.0.0.1:4747`:

   ```bash
   apps/mac/scripts/bundle.sh
   ```

2. Open it:

   ```bash
   open apps/mac/build/Origami.app
   ```

3. Allow Origami under System Settings ▸ Privacy & Security ▸ Accessibility. The build is signed ad hoc, so macOS asks again after each rebuild.
4. Press ⌃⌥Space and sign in with Google. Sign-in opens in a browser sheet, because Google doesn't allow it inside an app's web view.

The first time it reads a browser's tabs, macOS asks to let Origami control that browser. It reads nothing until you press the shortcut, and it shows what it will use before anything is sent. You can turn any window or tab off.

What it reads:

- the text of the front window of up to four apps on screen, through Accessibility
- the text selected in the app you were in
- the tabs in Chrome's, Brave's, Edge's, Arc's or Safari's front window

The open tab is read from the screen, so pages you're signed in to work. The other tabs are read by the server, which only fetches public pages.

### A hosted Supabase project

1. Link the project and push the schema. The push asks for the database password.

   ```bash
   pnpm exec supabase link --project-ref <project-ref>
   ```

   ```bash
   pnpm exec supabase db push
   ```

2. In the project's Auth settings, set the Site URL to your site's address.
3. Add `<site>/auth/callback` to the Redirect URLs.
4. Under Sign In / Providers, turn on Google with your OAuth client, whose redirect URI is `https://<project-ref>.supabase.co/auth/v1/callback`. Turn off Email.
5. Use the project's URL and publishable key in `apps/web/.env`.

Neither the app nor the extension needs a secret Supabase key. Every request acts as the signed-in user, and row level security applies to all of them.

## Use it

- **Tasks**: Ask a question. Origami finds pages and says why it chose each, then reads them on the server and suggests apps. Pick one to build it. Follow-up questions add to the same task.
- **Apps**: Use an app, then change it by typing what you want. **Refresh** reads its pages again and marks every value that changed. **Share** makes a link that anyone can open. The link shows the app and where its values came from, but not the pages it was read from or what you did in it.
- **Settings**: Write a note about yourself, such as "vegetarian, no car". It steers which apps are suggested and how they're laid out. Settings also show your allowance for the last 24 hours.
- **Extension**: In the side panel, build an app from your open tabs. Select text on any page, or press Alt+J, to ask about it. Answers cite the page's lines.

## Limits

Each request that costs model time spends one unit of the account's allowance for that kind of request. A unit frees up 24 hours after it's spent. The `limits` table sets the allowance per plan:

| Kind | What spends it | Free | Pro |
|---|---|---|---|
| `search` | Finding pages for a question | 20 | 200 |
| `ideas` | A set of suggested apps | 30 | 300 |
| `read` | Reading one page for an app or a refresh | 200 | 2,000 |
| `build` | Writing a new app | 15 | 150 |
| `change` | Changing an app | 40 | 400 |
| `ask` | A question about a page (extension) | 60 | 600 |

The `use_quota` function in Postgres counts and refuses requests. It holds a lock, so simultaneous requests can't spend past the limit. Users can't write to `usage`, `limits` or their own plan.

## Test it

```bash
pnpm test && pnpm typecheck
```

The data routes have their own tests, which run against the local Supabase:

```bash
pnpm --filter @origami/web test:db
```

They cover tokens, row level security, sharing and limits.

The Mac app's tests:

```bash
cd apps/mac && swift test
```

`pnpm --filter @origami/core fixtures` saves real pages, and `pnpm --filter @origami/core spike` compares models on them. The spike spends Sarvam credits, about ₹6 a run.

## How it works

| Part | What it does |
|---|---|
| `apps/web` | The site and its API. It holds the model keys, signs requests in, checks allowances, reads pages for web tasks and stores tasks and apps |
| `apps/extension` | The side panel, the workspace over your tabs, and the pointer. Its requests carry your account's token |
| `apps/mac` | The notch app (Swift). Reads the screen when asked and shows the site's `/notch` page in a panel |
| `packages/core` | Prompts, fact checks, and the components apps are built from |
| `supabase` | The schema, row level security and the allowance function |

Apps are built from about 30 components:

- rankings and comparison tables
- filters that every part of the app follows
- a decision-tree finder, a trade-off plot and a cost calculator
- itineraries whose times follow the stops you move
- kanban boards, maps, galleries and timelines
- relationship graphs and quizzes

Every interaction runs in the browser without a model call, and its state is saved with the app.

The model chooses and arranges components, and points at facts by id. It never writes a value it wasn't given:

- `packages/core/src/facts/verify.ts` checks each fact against its page.
- `packages/core/src/openui/check.ts` rejects apps that refer to anything else.
- The server's page reader only fetches public addresses.
- Map pins come from looking each place's name up with Photon (OpenStreetMap).

Your question goes to Anthropic. The text of the pages read goes to Anthropic and Sarvam. Place names on a map go to Photon. Tasks and apps are stored in your Supabase project.

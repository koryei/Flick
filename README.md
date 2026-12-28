<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="logo/wordmark-light.svg">
    <img alt="Flick" src="logo/wordmark-light.svg" height="56">
  </picture>
</p>

<p align="center">
  <strong>Design world-class, production-ready apps. Search recordings and DESIGN.md notes in your browser, scripts or AI tools.</strong>
</p>

<p align="center">
  <a href="https://design.koryei.tech">Website</a> ·
  <a href="https://api.design.koryei.tech">REST API</a> ·
  <a href="https://mcp.design.koryei.tech">MCP Server</a> ·
  <a href="#removals">Removals</a> ·
  <a href="#credits">Credits</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/home-light.png">
    <img alt="Flick recordings gallery" src="docs/screenshots/home-light.png" width="100%">
  </picture>
</p>

See how real apps move, then grab the notes and build it. Flick indexes the public details and GitHub file paths from [Open UI](https://openui.lol/) (`21ar/open-ui`): 2,978 entries across 753 apps. Filter them by flow (what someone is doing), screen, UI element, gesture and motion. Videos and images play straight from GitHub. Nothing is copied or hosted here.

## What you get

### Browse without signing in
Open the site and filter 2,475 interaction recordings and 503 app overviews. No account needed. The gallery reads plain data files and never calls the API, so browsing doesn’t use up your daily requests. It works on desktop and phone, in light or dark.

<p align="center">
  <img alt="Flick recording detail modal with DESIGN.md notes" src="docs/screenshots/detail-light.png" width="100%">
</p>

### Download an app kit
Every app page has a **Download kit** button. Your browser builds a zip from the static catalogue and the files on Open UI's GitHub: `KIT.md` lists the recordings grouped by flow with video and DESIGN.md links, alongside the notes, poster images and a numbered contact sheet. Videos stay on GitHub. If a file fails to load, the kit still saves and `KIT.md` lists what was missing. It needs no account and makes no API request.

### Sorted by flow, screen, element and motion
A script tags every entry from a fixed word list (`src/lib/taxonomy-vocab.ts`), so the same input always gets the same tags. The list has 18 user flows, 24 screen types, 32 UI elements, 28 interaction types, and 22 app categories.

<table>
  <tr>
    <td width="68%"><img alt="Flick flows view" src="docs/screenshots/flows-light.png" width="100%"></td>
    <td width="32%"><img alt="Flick mobile view" src="docs/screenshots/phone-light.png" width="100%"></td>
  </tr>
</table>

### An API for scripts, MCP for AI tools
The REST API gives your scripts the data as JSON. MCP (Model Context Protocol) lets AI tools such as Claude Code search Flick themselves. Both need a key: sign in with GitHub at `design.koryei.tech/account` and create one (keys start with `koryei-`). Each account gets **500 requests a day**, shared between the two, and the count resets at midnight UTC. Need more? Once a month you can get **1,000 a day for 7 days** from the account page.

<table>
  <tr>
    <td width="50%"><img alt="Flick connect page with MCP setup" src="docs/screenshots/connect-light.png" width="100%"></td>
    <td width="50%"><img alt="Flick account page showing daily usage and API key creation" src="docs/screenshots/account-light.png" width="100%"></td>
  </tr>
</table>

## Quick start

### Connect an MCP client
Point your client at `https://mcp.design.koryei.tech` (stateless Streamable HTTP, JSON-RPC 2.0).

Claude Code:
```sh
claude mcp add --transport http flick https://mcp.design.koryei.tech \
  --header "Authorization: Bearer YOUR_KEY"
```

Other MCP clients:
```json
{
  "mcpServers": {
    "flick": {
      "url": "https://mcp.design.koryei.tech",
      "headers": {
        "Authorization": "Bearer YOUR_KEY"
      }
    }
  }
}
```

Your AI tool gets these:
- `search_interactions`
- `get_interaction`
- `get_design_guide`
- `get_app_kit`
- `list_apps`
- `list_tags`
- `list_taxonomy`
- `list_categories`

MCP batches may call `get_app_kit` once; extra calls return a normal tool error. A kit comes back once as compact JSON text.

### Query the REST API
Base URL: `https://api.design.koryei.tech` (`https://design.koryei.tech/api/v1/*` works too). Send your key as `Authorization: Bearer YOUR_KEY` or `X-API-Key: YOUR_KEY`.

```sh
curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/entries?user_flow=onboarding&interaction_type=swipe&limit=5"

curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/entries/1641945550"

curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/entries/1641945550/guide?format=markdown"

curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/apps?q=bevel"

curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/apps/bevel/kit"
```

Every response tells you where you stand in the `X-Quota-Limit`, `X-Quota-Remaining` and `X-Quota-Reset` headers, and is marked `Cache-Control: private, no-store`. Searches combine up to 6 distinct filters; when more matches existed than were counted, the response includes `total_capped: true` and `total` is a floor. Page `offset` values are capped at 3,000. `GET /v1/apps/{slug}/kit` returns an app's recordings grouped by flow, with media and guide links, in one request (up to 200 recordings per app). The full API description (OpenAPI 3.1) is public at `https://api.design.koryei.tech/openapi.json`.

## How it runs, and why it fits the free tier

Flick runs on two Cloudflare Workers sharing one D1 database:

1. **`flick-site`** (`wrangler.jsonc`) serves `design.koryei.tech` via Workers Static Assets. Only `/api`, `/api/*`, `/auth/*`, `/v1/*`, `/mcp`, `/mcp/*`, and `/openapi.json` run the Worker (`run_worker_first`).
2. **`flick-api`** (`wrangler.api.jsonc`) serves `api.design.koryei.tech` and `mcp.design.koryei.tech` with no static assets binding, so root `/` always hits the API or MCP handler.

Account tables (`users`, `sessions`, `api_keys`) live in the same `db/schema.sql` using `CREATE TABLE IF NOT EXISTS` so re-syncing the index never wipes accounts or keys.

Measured against the current index (`9cb21bdeb84792eefdb07a08a99145890113c048`):

| Metric | Measured | Cloudflare Free tier |
| --- | ---: | ---: |
| Indexed rows (`entries` / `apps` / `tags` / `entry_facets`) | 2,978 / 753 / 237 / 74,897 | — |
| D1 SQLite database size | 9.59 MB | 500 MB |
| D1 row writes on full reseed | ~89,945 | 100,000 / day |
| Worker bundle (raw / gzip) | 111.10 KiB / 29.04 KiB | 3 MiB compressed |
| Static `public/` directory | 34 files, 4.24 MB raw | Unlimited static requests |
| `public/data/index.json` (raw / gzip) | 2,510.1 KB / 648.0 KB | 25 MiB per file |
| `public/data/taxonomy.json` (raw / gzip) | 1,052.9 KB / 114.3 KB | 25 MiB per file |
| `public/data/facets.json` (raw / gzip) | 135.4 KB / 21.3 KB | 25 MiB per file |

Reloading the whole database writes at least ~89,945 rows, so do it on the live database once a day at most.

## Local development

You need Node.js 22.6 or newer. Tests and sync scripts run on what Node ships with, so there’s nothing to install.

```sh
npm test                  # unit, API, MCP, auth, quota, removals, taxonomy, and compliance tests
npm run check:compliance  # verifies Open UI attribution, media policy, and banned phrasing
npm run sync              # refreshes public/data/*.json, db/seed.sql, and src/generated/removals.ts
npm run taxonomy          # rebuilds taxonomy.json, db/seed.sql, and src/generated/removals.ts
```

For local Workers testing with Wrangler:
```sh
npm run cf:d1:local
npm run cf:dev
```

## Deploy

1. Create a D1 database and update `database_id` in both `wrangler.jsonc` and `wrangler.api.jsonc`:
   ```sh
   npx wrangler d1 create flick
   ```
2. Apply the combined schema and load the generated seed (once per day max on the free tier):
   ```sh
   npx wrangler d1 execute flick --remote --file=db/schema.sql
   npx wrangler d1 execute flick --remote --file=db/seed.sql
   ```
3. Create a GitHub OAuth App (no scopes requested):
   - Homepage URL: `https://design.koryei.tech`
   - Authorization callback URL: `https://design.koryei.tech/auth/github/callback`
4. Set secrets on `flick-site` (see [`docs/AUTH.md`](docs/AUTH.md) for details):
   ```sh
   npx wrangler secret put GITHUB_CLIENT_ID_KORYEI --config wrangler.jsonc
   npx wrangler secret put GITHUB_CLIENT_SECRET_KORYEI --config wrangler.jsonc
   ```
5. Deploy both Workers (ensure `koryei.tech` is active in your Cloudflare account so custom domains attach automatically):
   ```sh
   npm run cf:deploy
   ```

## Removals

Own an app or recording on Flick and want it gone? Open a pull request on [`github.com/koryei/Flick`](https://github.com/koryei/Flick) adding one entry per line to [`REMOVALS.txt`](REMOVALS.txt):

- An **app slug** (for example `example-app`) removes every entry for that app.
- A **10-digit reference code** (for example `1641945550`, shown under each recording) removes that single entry.

Lines starting with `#` are ignored. Both the sync/build scripts (`scripts/sync-index.mjs`, `scripts/build-taxonomy.mjs`, `scripts/seed-sql.mjs`) and the live API/guide services (`src/services/library-service.ts`, `src/services/guide-service.ts`) skip every slug or reference code listed in `REMOVALS.txt`.

## Credits

Recordings, descriptions, and `DESIGN.md` notes come from **[Open UI](https://openui.lol/)** by **[21ar](https://github.com/21ar/open-ui)**, indexed with permission. Flick claims no rights or license over Open UI's data, videos, images, or notes, and does not copy or re-host any media. App interfaces belong to their respective owners.

## Privacy & safety

- Browsing collects no personal data.
- GitHub sign-in requests zero OAuth scopes and stores only your GitHub numeric ID, login, display name, and avatar URL.
- Session tokens and API keys are stored only as SHA-256 hashes.
- Indexed descriptions and `DESIGN.md` guides are treated strictly as untrusted reference data in both the UI and MCP responses.

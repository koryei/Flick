<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="logo/wordmark-light.svg">
    <img alt="Flick" src="logo/wordmark-light.svg" height="56">
  </picture>
</p>

<p align="center">
  <strong>Search real mobile interaction recordings and DESIGN.md notes, from a browser, REST API, or MCP client.</strong>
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

Flick indexes the public metadata and GitHub media paths from [Open UI](https://openui.lol/) (`21ar/open-ui`) so you can filter 2,978 entries across 753 apps by user flow, screen type, UI element, gesture, and motion. Videos and posters play straight from GitHub; nothing is copied or re-hosted here.

## What you get

### Browse without signing in
Open the site and filter all 2,475 interaction recordings and 503 app overviews straight from static JSON. The gallery makes zero API calls, so browsing never spends a daily quota and works on desktop and phone in light or dark mode.

<p align="center">
  <img alt="Flick recording detail modal with DESIGN.md notes" src="docs/screenshots/detail-light.png" width="100%">
</p>

### Structured taxonomy across flows, screens, elements, and motion
Every entry is classified deterministically into canonical vocabularies (`src/lib/taxonomy-vocab.ts`) covering 18 user flows, 24 screen types, 32 UI elements, 28 interaction types, and 22 app categories.

<table>
  <tr>
    <td width="68%"><img alt="Flick flows view" src="docs/screenshots/flows-light.png" width="100%"></td>
    <td width="32%"><img alt="Flick mobile view" src="docs/screenshots/phone-light.png" width="100%"></td>
  </tr>
</table>

### Keyed REST API and remote MCP server
Sign in with GitHub on `design.koryei.tech/account` to create API keys (starting with `koryei-`). Each account gets **500 requests per day** shared across REST and MCP, resetting at midnight UTC. When you need extra room, request a **1,000/day bonus for 7 days** once per calendar month from the account page.

<table>
  <tr>
    <td width="50%"><img alt="Flick connect page with MCP setup" src="docs/screenshots/connect-light.png" width="100%"></td>
    <td width="50%"><img alt="Flick account page showing daily usage and API key creation" src="docs/screenshots/account-light.png" width="100%"></td>
  </tr>
</table>

## Quick start

### Connect an MCP client
Endpoint: `https://mcp.design.koryei.tech` (stateless Streamable HTTP, JSON-RPC 2.0).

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

MCP tools exposed:
- `search_interactions`
- `get_interaction`
- `get_design_guide`
- `list_apps`
- `get_app`
- `list_facets`
- `get_library_stats`

### Query the REST API
Base URL: `https://api.design.koryei.tech` (also reachable under `https://design.koryei.tech/api/v1/*`). Pass your key via `Authorization: Bearer YOUR_KEY` or `X-API-Key: YOUR_KEY`.

```sh
curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/entries?user_flow=onboarding&interaction_type=swipe&limit=5"

curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/entries/1641945550"

curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/entries/1641945550/guide?format=markdown"

curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/apps?q=bevel"
```

Responses carry `X-Quota-Limit`, `X-Quota-Remaining`, and `X-Quota-Reset` headers and `Cache-Control: private, no-store`. The OpenAPI 3.1 schema is public at `https://api.design.koryei.tech/openapi.json`.

## Architecture & measured free-tier fit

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
| Static `public/` directory | 29 files, 4.01 MB raw | Unlimited static requests |
| `public/data/index.json` (raw / gzip) | 2,510.1 KB / 648.0 KB | 25 MiB per file |
| `public/data/taxonomy.json` (raw / gzip) | 1,052.9 KB / 114.3 KB | 25 MiB per file |
| `public/data/facets.json` (raw / gzip) | 135.4 KB / 21.3 KB | 25 MiB per file |

Because a full reseed writes ~89,945 rows (lower bound), reseed production D1 at most once per day.

## Local development

Requires Node.js 22+ (uses built-in `node:test`, `node:sqlite`, and type-stripping; no `node_modules` needed for tests or sync scripts).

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
   npm run cf:deploy:site
   npm run cf:deploy:api
   ```

## Removals

If you own an app or recording shown in Flick and want it removed, open a pull request on [`github.com/koryei/Flick`](https://github.com/koryei/Flick) adding one entry per line to [`REMOVALS.txt`](REMOVALS.txt):

- An **app slug** (for example `example-app`) removes every entry for that app.
- A **10-digit reference code** (for example `1641945550`, shown under each recording) removes that single entry.

Lines starting with `#` are ignored. Both the sync/build scripts (`scripts/sync-index.mjs`, `scripts/build-taxonomy.mjs`, `scripts/seed-sql.mjs`) and the live API/guide services (`src/services/library-service.ts`, `src/services/guide-service.ts`) skip every slug or reference code listed in `REMOVALS.txt`.

## Credits

Recordings, descriptions, and `DESIGN.md` notes come from **[Open UI](https://openui.lol/)** by **[21ar](https://github.com/21ar/open-ui)**, indexed with permission. Flick claims no rights or license over Open UI's data, videos, images, or notes, and does not copy or re-host any media. App interfaces belong to their respective owners.

## Privacy & safety

- No personal data is collected when browsing the site.
- GitHub sign-in requests zero OAuth scopes and stores only your GitHub numeric ID, login, display name, and avatar URL.
- Session tokens and API keys are stored only as SHA-256 hashes.
- Indexed descriptions and `DESIGN.md` guides are treated strictly as untrusted reference data in both the UI and MCP responses.

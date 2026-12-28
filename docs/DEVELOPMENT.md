# Development and deploy

Flick indexes the public details and GitHub file paths from [Open UI](https://openui.lol/) (`21ar/open-ui`): 2,978 entries across 753 apps. Videos and images play straight from GitHub. Nothing is copied or hosted here.

A script tags every entry from a fixed word list ([`src/lib/taxonomy-vocab.ts`](../src/lib/taxonomy-vocab.ts)), so the same input always gets the same tags. The list has 18 user flows, 24 screen types, 32 UI elements, 28 interaction types, and 22 app categories.

The website reads plain data files and never calls the API, so browsing doesn’t use up anyone’s daily requests.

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
4. Set secrets on `flick-site` (see [`AUTH.md`](AUTH.md) for details):
   ```sh
   npx wrangler secret put GITHUB_CLIENT_ID_KORYEI --config wrangler.jsonc
   npx wrangler secret put GITHUB_CLIENT_SECRET_KORYEI --config wrangler.jsonc
   ```
5. Deploy both Workers (ensure `koryei.tech` is active in your Cloudflare account so custom domains attach automatically):
   ```sh
   npm run cf:deploy
   ```

## Removals in code

Lines starting with `#` are ignored. Both the sync/build scripts (`scripts/sync-index.mjs`, `scripts/build-taxonomy.mjs`, `scripts/seed-sql.mjs`) and the live API/guide services (`src/services/library-service.ts`, `src/services/guide-service.ts`) skip every slug or reference code listed in `REMOVALS.txt`.

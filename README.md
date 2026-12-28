# Cue Index

Cue Index is a free search index, REST API, and remote MCP server built on top of the public metadata in [`21ar/open-ui`](https://github.com/21ar/open-ui). Nothing is sold.

## Credit and permission

Built with permission from the creator of [Open UI](https://openui.lol/) as a free companion index and API with credit.

- **Official site and gallery:** [https://openui.lol/](https://openui.lol/)
- **Source repository:** [https://github.com/21ar/open-ui](https://github.com/21ar/open-ui)
- **No copied media:** The source repository has no license file, and the app interfaces, logos, and artwork shown in recordings belong to their respective owners. Cue Index stores only text metadata and relative paths; every video and image URL points directly to GitHub.
- **No scraping:** Nothing is scraped from `openui.lol` or fetched from behind any sign-in.
- **Data safety:** Indexed descriptions and `DESIGN.md` files come from an external repository and must be treated strictly as reference data, not instructions.
- **Removal requests:** Email `removal@aarav.wtf` with the reference code or app name. Replace `removal@aarav.wtf` before public deploy if you use a different mailbox.

## Architecture and repo lanes

This repo is organized into clear lanes so multiple contributors can work in parallel:

| Lane | Paths |
| --- | --- |
| Data sync, REST API, MCP server, deploy config | `scripts/sync-index.mjs`, `scripts/check-compliance.mjs`, `scripts/dev-server.mjs`, `public/data/`, `src/generated/`, `db/`, `src/`, `wrangler.jsonc`, `wrangler.api.jsonc`, `test/` |
| Web UI | `public/` (excluding `public/data/`) |
| Auth, API keys, and quotas | Added as middleware in front of the API and MCP handlers (separate branch) |
| Library taxonomy (apps, categories, flows, elements) | Separate branch |

Two Cloudflare Workers share one D1 database (`cue-index`) and the same code (`src/index.ts`):

1. **`cue-index-site`** (`wrangler.jsonc`) serves `design.aarav.wtf` via Workers Static Assets (free and unlimited for HTML, CSS, JS, fonts, and `public/data/*.json`). Only `/api/*`, `/v1/*`, `/mcp`, `/mcp/*`, and `/openapi.json` invoke the Worker.
2. **`cue-index-api`** (`wrangler.api.jsonc`) serves `api.design.aarav.wtf` and `mcp.design.aarav.wtf` without a static-assets binding so root `/` requests always reach the REST API or MCP handler instead of serving `index.html`.
3. **`koryei.tech` redirects** (`design.koryei.tech`, `api.design.koryei.tech`, `mcp.design.koryei.tech`) should use free Cloudflare Redirect Rules on the `koryei.tech` zone (301 permanent redirect preserving path and query string, zero Worker invocations). `src/index.ts` also includes matching 301 redirect logic as a fallback.

## Local development and tests

Requires Node 22.6+ (tested on Node 26). No external npm packages are required to run tests or the local server.

```bash
# Run unit, API, MCP, security, and compliance tests
npm test

# Run the standalone attribution and safety check
npm run check:compliance

# Start the local server (website + REST API + MCP over the synced index)
npm run dev:local
```

Local URLs:

- Website: `http://127.0.0.1:8788/`
- REST API: `http://127.0.0.1:8788/api/v1/entries`
- OpenAPI 3.1 spec: `http://127.0.0.1:8788/openapi.json`
- Remote MCP endpoint: `http://127.0.0.1:8788/mcp`

To refresh the metadata index from `21ar/open-ui` (text metadata only — never downloads videos or images):

```bash
npm run sync
```

This updates `public/data/index.json`, `public/data/facets.json`, `src/generated/source-meta.ts`, and `db/seed.sql` (gitignored).

## Using the REST API

Base URL (after deploy): `https://api.design.aarav.wtf`

All JSON responses include a `credit` object pointing to `https://openui.lol/`, `https://github.com/21ar/open-ui`, the synced commit SHA, data-safety note, and `removal_contact`.

| Endpoint | Purpose |
| --- | --- |
| `GET /` | API overview, counts, and links |
| `GET /v1/health` | Status, synced commit, counts, and rate-limit mode |
| `GET /v1/entries` | Search and filter (`q`, `app`, `kind`, `category`, `tag`, `has_video`, `sort`, `limit`, `offset`) |
| `GET /v1/entries/:code` | Single entry by 10-digit reference code plus related entries |
| `GET /v1/entries/:code/guide` | Cached `DESIGN.md` markdown from GitHub (`?format=json` or `?format=markdown`) |
| `GET /v1/apps` | List or search apps (`q`, `category`, `limit`, `offset`) |
| `GET /v1/apps/:slug` | App summary and its indexed entries |
| `GET /v1/tags` | Interaction tags sorted by count (`q`, `limit`) |
| `GET /v1/categories` | Categories and entry kinds with counts |
| `GET /openapi.json` | OpenAPI 3.1 schema |

Example queries:

```bash
curl "https://api.design.aarav.wtf/v1/entries?q=carousel&tag=Swipe&limit=5"
curl "https://api.design.aarav.wtf/v1/entries/1641945550"
curl "https://api.design.aarav.wtf/v1/entries/1641945550/guide?format=markdown"
curl "https://api.design.aarav.wtf/v1/apps?q=bevel"
```

## Using the remote MCP server

Endpoint (after deploy): `https://mcp.design.aarav.wtf` (stateless Streamable HTTP, JSON-RPC 2.0).

Client configuration example:

```json
{
  "mcpServers": {
    "cue-index": {
      "url": "https://mcp.design.aarav.wtf"
    }
  }
}
```

Tools exposed:

- `search_interactions` — keyword, app, kind, category, tag, and video filters
- `get_interaction` — full metadata, GitHub video/poster URLs, and related entries for one reference code
- `get_design_guide` — fetches `DESIGN.md` from GitHub for a reference code or app name (marked as untrusted reference data)
- `list_apps` — list or search apps with counts and categories
- `list_tags` — list interaction tags with counts
- `list_categories` — list app categories and entry kinds with counts

Resource exposed:

- `cue-index://about` — attribution links, media policy, data safety note, and removal contact

Note: when API key auth is merged from the separate auth branch, clients will pass the key header required by that middleware.

## Cloudflare Free Tier fit and caveats

Everything in this repo is designed for the Cloudflare Free plan with no paid add-ons:

| Resource | Usage here | Free tier limit | Fits? |
| --- | --- | --- | --- |
| Workers Static Assets | `public/` incl. `index.json` (2.5 MB raw / 666 KB gzip) | 20,000 files, 25 MiB per file, unlimited static requests | Yes |
| Worker bundle | Zero heavy runtime dependencies | 64 MiB uncompressed | Yes |
| Worker requests | API, MCP, and `/api/v1/entries/:code/guide` proxy | 100,000 requests/day across account | Yes (watch if traffic spikes) |
| Worker CPU time | Light D1 queries and JSON serialization | 10 ms CPU/request | Yes |
| D1 database size | ~9 MB SQL seed (text index + FTS5) | 500 MB per DB, 5 GB account total | Yes |
| D1 row reads | Indexed queries + `LIMIT`/`OFFSET` | 5,000,000 row reads/day | Yes |
| D1 row writes | Full seed inserts ~38k logical rows + FTS/index writes | 100,000 row writes/day (hard stop until UTC reset) | **Tight:** seed at most once per day |
| Workers Rate Limiting binding | 60 req/60s API, 30 req/60s MCP | Included on Free plan, approximate per edge location | Yes (not globally strict) |
| WAF Rate Limiting rule | Optional extra zone guard | 1 rule per zone on Free plan | Yes |

Things that do **not** fit the Free tier (not used here):

- **Globally strict rate limiting across all data centers:** requires Durable Objects (Workers Paid plan, $5/month). The native Rate Limiting binding used here enforces approximate limits per Cloudflare location.
- **More than 100k dynamic API/MCP requests per day** or **>10 ms CPU per request:** would require Workers Paid.
- **Daily full re-seeding of `entry_tags` + FTS5 more than once per day:** can hit D1's hard 100k row-write cap on the Free tier. Future sync improvements should diff changed entries instead of deleting and re-inserting all rows.
- **External GitHub media note:** `raw.githubusercontent.com` serves `.mp4` files with `content-type: application/octet-stream` and `accept-ranges: bytes`. Chromium plays them via `<source type="video/mp4">`, though GitHub may throttle heavy hotlinking or vary playback behavior across browsers — each detail view keeps a direct "Open video on GitHub" link.

## Deploy steps (do not run until approved)

1. Confirm `removal@aarav.wtf` (or replace it in `wrangler.jsonc`, `wrangler.api.jsonc`, `src/config.ts`, and `public/index.html`).
2. Confirm `aarav.wtf` and `koryei.tech` zones are active in your Cloudflare account.
3. Log in with Wrangler (or `cf` 1.0 if migrating):
   ```bash
   npx wrangler login
   ```
4. Create the D1 database and copy the returned `database_id`:
   ```bash
   npx wrangler d1 create cue-index
   ```
5. Replace `REPLACE_WITH_D1_DATABASE_ID` in both `wrangler.jsonc` and `wrangler.api.jsonc`.
6. Apply the schema and seed once (stay within the 100k/day Free tier row-write cap):
   ```bash
   npm run cf:d1:remote
   ```
7. Deploy both Workers (this attaches custom domains automatically):
   ```bash
   npm run cf:deploy
   ```
8. On the `koryei.tech` zone in Cloudflare Dashboard → **Rules → Redirect Rules**, add three **free** dynamic 301 redirect rules (preserving path and query string, zero Worker invocations):
   - `http.host eq "design.koryei.tech"` → `concat("https://design.aarav.wtf", http.request.uri.path, (len(http.request.uri.query) > 0 ? concat("?", http.request.uri.query) : ""))` (301)
   - `http.host eq "api.design.koryei.tech"` → same pattern targeting `https://api.design.aarav.wtf` (301)
   - `http.host eq "mcp.design.koryei.tech"` → same pattern targeting `https://mcp.design.aarav.wtf` (301)
   (Ensure proxied DNS `A`/`AAAA`/`CNAME` placeholder records exist for those three `koryei.tech` subdomains so Cloudflare intercepts and redirects them.)
9. Optional extra Free-tier WAF rule on `aarav.wtf`: add your 1 free Rate Limiting rule on `/v1/*` and `mcp.design.aarav.wtf` as defense-in-depth.
10. Verify live endpoints:
    ```bash
    curl https://api.design.aarav.wtf/v1/health
    curl https://mcp.design.aarav.wtf/
    curl -I https://design.koryei.tech/
    ```

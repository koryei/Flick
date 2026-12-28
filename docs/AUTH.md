# Sign-in, API keys and quotas

## What people can do

1. Sign in with GitHub on `design.koryei.tech`.
2. Create up to 10 API keys. A key is shown once; only a one-way fingerprint and
   its last 4 characters are stored. Revoking a key takes effect immediately.
3. Call the REST API or MCP server with `Authorization: Bearer <key>` (or `X-API-Key`).

Keys are prefixed with the domain the account was first created on: `koryei-`
for `design.koryei.tech` and `aarav-` for `design.aarav.wtf`. The same GitHub
account is one user across domains, with one shared quota.

## Limits

| Limit | Value |
| --- | --- |
| Requests per user per UTC day (all keys together) | 500 |
| After "Request more" | 1000 a day for 7 UTC days, counting today |
| "Request more" | once per calendar month (UTC) |
| Keys per user | 10 |
| Burst limit per IP address (unchanged) | 60 a minute for REST, 30 for MCP |

Every request with a valid key counts, including ones that end in an error. MCP
set-up messages (`initialize`, `tools/list`) count too, and each message in a
batch counts separately. An MCP batch may include at most one `get_app_kit` call;
extra calls return a tool error and still count. Going over returns HTTP 429 with
`Retry-After` and `X-Quota-Reset`. A refused request is not counted.

## One-time setup (owner)

### 1. GitHub OAuth apps

Create one OAuth app per website domain: GitHub → Settings → Developer
settings → OAuth Apps → New OAuth App.

| Setting | `koryei.tech` app | `aarav.wtf` app |
| --- | --- | --- |
| Application name | `Flick` | `Flick (aarav.wtf)` |
| Homepage URL | `https://design.koryei.tech` | `https://design.aarav.wtf` |
| Authorization callback URL | `https://design.koryei.tech/auth/github/callback` | `https://design.aarav.wtf/auth/github/callback` |
| Wildcard matching (if shown) | off | off |
| Enable Device Flow | off | off |
| Expire user access tokens (if shown) | either; the token is used once and thrown away | either |

No scope is requested, so the apps can only read public profile information.

### 2. Four secrets, on the website Worker (`flick-site`)

Run each command and paste the matching OAuth app value when asked. Never put
them in a file in the repo.

```bash
npx wrangler secret put GITHUB_CLIENT_ID_KORYEI
npx wrangler secret put GITHUB_CLIENT_SECRET_KORYEI
npx wrangler secret put GITHUB_CLIENT_ID_AARAV
npx wrangler secret put GITHUB_CLIENT_SECRET_AARAV
```

The API Worker (`flick-api`) needs no secrets. Both domains (`koryei.tech` and
`aarav.wtf`) are already configured in `wrangler.jsonc` and
`wrangler.api.jsonc`; each domain signs in through its own OAuth app and returns
503 if its pair of secrets is missing.

### 3. Database

`db/schema.sql` contains both the index tables and the account tables (`users`,
`sessions`, `api_keys`). Re-running `db/schema.sql` and `db/seed.sql` drops and
rebuilds only the index tables; account tables use `CREATE TABLE IF NOT EXISTS`
and are never dropped, so accounts and API keys survive every re-sync.

```bash
npm run cf:d1:remote
```

### Trying sign-in locally

Make an OAuth app with callback `http://localhost:8787/auth/github/callback`,
put its ID and secret in `.dev.vars` (already ignored by git) as
`GITHUB_CLIENT_ID_KORYEI` and `GITHUB_CLIENT_SECRET_KORYEI`, then run
`npm run cf:d1:local` and `npm run cf:dev`. `npm run dev:local` has no sign-in.

## Why neither domain redirects to the other

A sign-in cookie belongs to one domain, and a key is named after the domain the
person signed up on. Many API clients also drop the key when a redirect points at
a different host. Serve every configured domain directly. Do **not** add
Cloudflare redirect rules for `koryei.tech` or `aarav.wtf`.

## Security notes

- OAuth uses a `state` check tied to the browser, plus PKCE.
- Cookies are `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`. Sessions last 30 days.
- Requests that change data must carry an `Origin` header matching the website.
- The account endpoints send no CORS headers, so other websites cannot read them.
- Keys and session tokens are stored only as SHA-256 fingerprints.
- If usage cannot be counted, the request is refused (503) rather than served.
- Keys control the API and MCP server only. The website's `public/data/*.json`
  files are still downloadable by anyone, because the site itself reads them.

## Free tier capacity

Counting one request costs one Worker request, about 3 D1 row reads and 1 D1
row write for the key lookup and daily counter. The 100,000 Worker requests and
100,000 row writes daily caps both allow about **100,000 requests a day**, which
is 200 people using their full 500. Sign-ins, key changes and re-seeding the
index come out of the same allowance.

Search reads are bounded. Measured with Wrangler's local D1 loaded from
`db/schema.sql` and `db/seed.sql`:

- An unfiltered newest page (`/v1/entries`, 24 entries) reads about 28 rows
  (100 entries: about 104).
- A single-filter newest page reads about 76 rows for 24 entries.
- A text-only search (`q=a`, limit 100) reads about 1,700 rows.
- The heaviest search tested (text plus 6 filters, limit 100) reads about 3,200
  rows, including the request counter and page fetch.
- A deep one-filter page (`has_video=true&limit=100&offset=2400`) reads about
  2,600 rows, down from 4,952 before paging loaded only the requested ids.
  Offsets are capped at 3,000, enough to page the whole 2,978-entry index at
  the default page size.
- An app kit for the largest app (Duolingo, 159 recordings) reads about 490 rows.

The 5,000,000 row read daily cap therefore covers roughly **1,500 of the
heaviest searches a day**; for ordinary browsing and unfiltered pages the request
and row write caps bind first. Text search still costs more than browsing.
Counts are precomputed. Searches that combine filters, sort by anything other
than newest, or use text search inspect only a bounded prefix: at most the
newest 500 matches, or the newest 1,000 full-text matches before filters, and
set `total_capped: true` when more matches existed than were counted.

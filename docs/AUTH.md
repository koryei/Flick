# Sign-in, API keys and quotas

## What people can do

1. Sign in with GitHub on `design.koryei.tech`.
2. Create up to 10 API keys. A key is shown once; only a one-way fingerprint and
   its last 4 characters are stored. Revoking a key takes effect immediately.
3. Call the REST API or MCP server with `Authorization: Bearer <key>` (or `X-API-Key`).

Keys start with `koryei-` (if `design.aarav.wtf` is added later, accounts created
there get `aarav-` keys). The same GitHub account is one user across domains,
with one shared quota.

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
batch counts separately. Going over returns HTTP 429 with `Retry-After` and
`X-Quota-Reset`. A refused request is not counted.

## One-time setup (owner)

### 1. GitHub OAuth app

GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.

| Setting | Launch app (`koryei.tech`) | Optional later (`aarav.wtf`) |
| --- | --- | --- |
| Application name | `Flick` | `Flick (aarav.wtf)` |
| Homepage URL | `https://design.koryei.tech` | `https://design.aarav.wtf` |
| Authorization callback URL | `https://design.koryei.tech/auth/github/callback` | `https://design.aarav.wtf/auth/github/callback` |
| Wildcard matching (if shown) | off | off |
| Enable Device Flow | off | off |
| Expire user access tokens (if shown) | either; the token is used once and thrown away | either |

No scope is requested, so the app can only read public profile information.

### 2. Two secrets, on the website Worker (`flick-site`)

Run each command and paste the value when asked. Never put them in a file in the repo.

```bash
npx wrangler secret put GITHUB_CLIENT_ID_KORYEI
npx wrangler secret put GITHUB_CLIENT_SECRET_KORYEI
```

The API Worker (`flick-api`) needs no secrets.

To add `aarav.wtf` later, append its custom domains in `wrangler.jsonc` and
`wrangler.api.jsonc`, create the second OAuth app above, and set
`GITHUB_CLIENT_ID_AARAV` and `GITHUB_CLIENT_SECRET_AARAV` on `flick-site`.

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

## Why `koryei.tech` is not redirected

A sign-in cookie belongs to one domain, and a key is named after the domain the
person signed up on. Many API clients also drop the key when a redirect points at
a different host. Serve every configured domain directly. Do **not** add
Cloudflare redirect rules for `koryei.tech`.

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

Counting one request costs one Worker request, about 2 D1 row reads and 1 D1
row write. Both free daily caps that matter here (100,000 Worker requests and
100,000 row writes, shared across the Cloudflare account) run out at about
**100,000 requests a day**, which is 200 people using their full 500. Sign-ins,
key changes and re-seeding the index come out of the same allowance.

**The search queries run out much sooner.** An unfiltered `/v1/entries` call
counts and sorts all ~3,000 entries, so it reads roughly 6,000 rows. The free
cap of 5,000,000 rows read a day allows only about **800 such calls a day**
(an estimate from the query plans, not measured on D1). Caching or precomputing
counts and indexing the sort column would raise this.

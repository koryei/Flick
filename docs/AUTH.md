# Sign-in, API keys and quotas

## What people can do

1. Sign in with GitHub on `design.aarav.wtf` or `design.koryei.tech`.
2. Create up to 10 API keys. A key is shown once; only a one-way fingerprint and
   its last 4 characters are stored. Revoking a key takes effect immediately.
3. Call the REST API or MCP server with `Authorization: Bearer <key>` (or `X-API-Key`).

Keys start with `aarav-` or `koryei-`, after the domain the account was **first**
created on. The same GitHub account is one user on both domains, with one quota.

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

### 1. Two GitHub OAuth apps

GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.

| Setting | App 1 | App 2 |
| --- | --- | --- |
| Application name | `Cue Index` | `Cue Index (koryei.tech)` |
| Homepage URL | `https://design.aarav.wtf` | `https://design.koryei.tech` |
| Authorization callback URL | `https://design.aarav.wtf/auth/github/callback` | `https://design.koryei.tech/auth/github/callback` |
| Wildcard matching (if shown) | off | off |
| Enable Device Flow | off | off |
| Expire user access tokens (if shown) | either; the token is used once and thrown away | either |

No scope is requested, so the apps can only read public profile information.

### 2. Four secrets, on the website Worker (`cue-index-site`)

Run each command and paste the value when asked. Never put them in a file in the repo.

```bash
npx wrangler secret put GITHUB_CLIENT_ID_AARAV
npx wrangler secret put GITHUB_CLIENT_SECRET_AARAV
npx wrangler secret put GITHUB_CLIENT_ID_KORYEI
npx wrangler secret put GITHUB_CLIENT_SECRET_KORYEI
```

The API Worker (`cue-index-api`) needs no secrets.

### 3. Database

`npm run cf:d1:remote` now also applies `db/auth-schema.sql`. That file never
drops anything, so re-running it keeps accounts and keys. To add only the
account tables:

```bash
npx wrangler d1 execute cue-index --remote --file=db/auth-schema.sql
```

### Trying sign-in locally

Make a third OAuth app with callback `http://localhost:8787/auth/github/callback`,
put its ID and secret in `.dev.vars` (already ignored by git) as
`GITHUB_CLIENT_ID_AARAV` and `GITHUB_CLIENT_SECRET_AARAV`, then run
`npm run cf:d1:local` and `npm run cf:dev`. `npm run dev:local` has no sign-in.

## Why `koryei.tech` is no longer a redirect

A sign-in cookie belongs to one domain, and a key is named after the domain the
person signed up on. A redirect would send everyone to `aarav.wtf`, so nobody
could get a `koryei-` key. Many API clients also drop the key when a redirect
points at a different host. Both domains are therefore served directly. Do **not**
add Cloudflare redirect rules for `koryei.tech`.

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

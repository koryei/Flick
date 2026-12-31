# Sign-in, browser login, API keys and quotas

## What people can do

1. Sign in with GitHub on `design.koryei.tech`.
2. Connect an AI tool through the browser (see [Browser login](#browser-login-for-ai-tools)).
3. Create up to 10 API keys for scripts. A key is shown once; only a one-way fingerprint and
   its last 4 characters are stored. Revoking a key takes effect immediately.
4. Call the REST API or MCP server with `Authorization: Bearer <key>` (or `X-API-Key`).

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
| Connected apps per user | 20 |
| App sign-ins and token refreshes per user per UTC day | 200 |
| Burst limit per IP address (unchanged) | 60 a minute for REST, 30 for MCP |
| Requests kept in each account's history | 200 (ring buffer) |

Every request with a valid key or app login counts, including ones that end in an error, except
MCP connection set-up messages: `initialize`, `tools/list`, `ping`, and notifications
(`notifications/*`) are free and are not logged. They still need a valid key or app login and
still pass the per-IP rate limit. Each counted message in a batch counts separately; set-up
messages in the same batch do not. An MCP batch may include at most one `get_app_kit` call;
extra calls return a tool error and still count. Going over returns HTTP 429 with
`Retry-After` and `X-Quota-Reset`. A refused request is not counted and is not logged.

**Request history.** Each account keeps its last 200 counted requests, newest first, as a ring
buffer in one row per request (`db/requests.sql`). A row records the time, which connected app
(client name) or API key (prefix and last 4) made the request, what it did in plain words
(including search words, app or reference code, truncated) and the outcome (result count or error). Keys,
tokens, IP addresses and full request bodies are never stored there. Rows are visible only to
the signed-in account on its account page, and can be cleared there. Set-up messages,
unauthenticated requests and refused 429s are never logged; a failed log write does not fail the
request.

## Browser login for AI tools

This follows the [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
(revision 2026-07-28). In plain words:

1. The tool calls the MCP server without a key. The answer is "401, sign in here".
2. The tool opens the person's browser on the website (`/oauth/authorize`).
3. The person signs in with GitHub and presses **Allow** on a page that names the
   tool and shows where they will be sent back.
4. The tool receives a one-time code and swaps it for tokens it stores itself.

| Address | On | What it is |
| --- | --- | --- |
| `/.well-known/oauth-protected-resource` (and `/mcp`) | MCP, API and website hosts | Says which sign-in server covers this address (RFC 9728) |
| `/.well-known/oauth-authorization-server` | website | Lists the addresses below (RFC 8414) |
| `/oauth/authorize` | website | The **Allow** page |
| `/oauth/token` | website | Swaps a code or refresh token for new tokens |
| `/oauth/register` | website | Dynamic registration (RFC 7591), used by tools without a published description |
| `/oauth/revoke` | website | Lets a tool sign itself out (RFC 7009) |

Each domain is its own sign-in server: a token from `aarav.wtf` does not work on
`koryei.tech`, or the other way round. A token also works only on the exact MCP
address it was asked for, and never on the REST API.

**How tools identify themselves.** A tool either gives the web address of a small
file describing it (Client ID Metadata Document, used by Claude Code, Codex, VS
Code and Antigravity), or registers first (Mistral Vibe by default). Registration
stores nothing: the details are packed into the client ID, so strangers cannot
use up the free database by calling it.

**How long things last.** Code: 5 minutes, one use. Access token: 1 hour.
Refresh token: 30 days from its last use, and replaced every time. If an old
refresh token or a used code appears again, the app is disconnected.

**Why not a library?** Cloudflare's `workers-oauth-provider` is well maintained,
but it keeps everything in Workers KV, where the free plan allows about 1,000
writes a day for the whole account. Public registration could use them all. The
code in `src/oauth/` is small and covered by `test/oauth.test.ts`.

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

**Adding browser login to a database that is already live:** run only the new
file. It adds two tables and one index, and changes nothing that exists. Do not
run `cf:d1:remote` for this, because it also rebuilds the whole index.

```bash
npx wrangler d1 execute flick --remote --file=db/oauth.sql
```

**Adding request history to a database that is already live:** run only
`db/requests.sql`, once. It adds one column to `users` (`request_slot`, default
0) and one table (`request_log`), and changes nothing that exists. Do not run
`cf:d1:remote` for this, because it also rebuilds the whole index.

```bash
npx wrangler d1 execute flick --remote --file=db/requests.sql
```

Fresh local or remote setups run `db/schema.sql`, `db/oauth.sql`,
`db/requests.sql`, then the seed.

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
- Keys, session tokens, and app codes and tokens are stored only as SHA-256 fingerprints.
- The **Allow** page cannot be framed, and its form needs a matching `Origin` header and a token only that page has.
- Redirect addresses must match exactly. Only the port may differ, and only for an app on the person's own computer.
- If usage cannot be counted, the request is refused (503) rather than served.
- Keys control the API and MCP server only. The website's `public/data/*.json`
  files are still downloadable by anyone, because the site itself reads them.

## Free tier capacity

Counting one request costs one Worker request, about 3 D1 row reads and 2 D1
row writes: the daily counter on the user row (which also advances the request
log slot) plus at most one row in the 200-entry request log. The 100,000 Worker
requests cap allows 100,000 requests a day, but the 100,000 row writes daily cap
allows about **50,000 counted requests a day**, which is 100 people using their
full 500. MCP set-up messages, unauthenticated requests and refused 429s add no
row writes. Sign-ins, key changes, clearing a request history (up to 200 row
deletes at once) and re-seeding the index come out of the same allowance. The
account page's Requests tab reads at most 200 rows per visit.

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

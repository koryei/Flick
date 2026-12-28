# Flick

A free, searchable library of UI references from Open UI (always with credit),
with a website, a REST API and a remote MCP server.

## Layout

- `flick-site` (`wrangler.jsonc`): website, GitHub sign-in, account page, browser login.
- `flick-api` (`wrangler.api.jsonc`): REST API and MCP server.
- Both share the D1 database `flick` and serve `koryei.tech` and `aarav.wtf`
  without redirecting between them.
- `src/auth/` accounts, keys, quotas. `src/oauth/` browser login for AI tools.
  Details in `docs/AUTH.md`.

## Rules that matter

- No runtime dependencies. Free Cloudflare tier only, and its daily limits are
  shared across the whole account: unauthenticated requests must not write to D1.
- `db/schema.sql` rebuilds the index tables. Account tables only ever add
  (`CREATE TABLE IF NOT EXISTS`); browser login's are in `db/oauth.sql`.
- Never deploy or touch the live database without being asked.
- Check with `npm test` and `npm run check:compliance`.

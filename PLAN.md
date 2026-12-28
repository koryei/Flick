# Plan: browser login for the MCP server

**Goal:** a person adds Flick to their AI tool, signs in with GitHub in the
browser, presses Allow, and is connected. No key to copy.

**Status:** built and tested locally on `feat/mcp-browser-login`. Not yet
reviewed, merged or deployed.

## Decisions

| Decision | Why |
| --- | --- |
| Follow MCP authorization, revision 2026-07-28 | The current standard. |
| The website (`design.*`) is the sign-in server; MCP and API hosts point to it | The GitHub session cookie lives on the website. Each domain stays on its own. |
| Own code in `src/oauth/`, not `workers-oauth-provider` | The library needs Workers KV: about 1,000 free writes a day for the whole account, which public registration could use up. |
| Support Client ID Metadata Documents and dynamic registration | The standard prefers the first; Mistral Vibe uses the second by default. |
| Registration stores nothing (details are inside the client ID) | Strangers cannot use up free database writes. |
| New tables in `db/oauth.sql`, separate from `db/schema.sql` | Safe to run on the live database; `schema.sql` rebuilds the index. |

## Before and after deploying

1. `npx wrangler d1 execute flick --remote --file=db/oauth.sql` (first, or the
   account page fails).
2. `npx wrangler deploy` (website), then
   `npx wrangler deploy --config wrangler.api.jsonc` (API and MCP).
3. Sign in once with a real tool. In particular check that Claude Code's sign-in
   page loads, since it needs the Worker to fetch a file from claude.ai.

## Not done

- The MCP protocol itself is still the 2025-06-18 version. Only sign-in follows
  the newer revision.
- VS Code and Antigravity were not run; their published details were replayed.
- Grok Build's browser login works: confirmed with the real app and a real GitHub sign-in.

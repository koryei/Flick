# API and AI setup

Browsing [design.koryei.tech](https://design.koryei.tech) needs no account. AI tools sign in through your browser. Scripts use a free key.

## Connect an AI tool (MCP)

Add the address `https://mcp.design.koryei.tech` with no key. Your browser opens, you sign in with GitHub and press **Allow**.

```sh
# Claude Code
claude mcp add --transport http flick https://mcp.design.koryei.tech
claude mcp login flick

# Codex
codex mcp add flick --url https://mcp.design.koryei.tech

# Mistral Vibe
vibe mcp add flick --url https://mcp.design.koryei.tech
```

VS Code, Antigravity and other tools are on the [connect page](https://design.koryei.tech/connect). Disconnect a tool any time on your [account page](https://design.koryei.tech/account).

The server is stateless Streamable HTTP (JSON-RPC 2.0). Your AI tool gets these:
- `search_interactions`
- `get_interaction`
- `get_design_guide`
- `get_app_kit`
- `list_apps`
- `list_tags`
- `list_taxonomy`
- `list_categories`

MCP batches may call `get_app_kit` once; extra calls return a normal tool error. A kit comes back once as compact JSON text.

## Keys, for scripts

[Sign in with GitHub](https://design.koryei.tech/account) and press **Create key**. Keys start with `koryei-`. A key also works with the MCP server, sent as a header:

```sh
claude mcp add --transport http flick https://mcp.design.koryei.tech \
  --header "Authorization: Bearer YOUR_KEY"
```

## Limits

- **500 requests a day**, shared by the REST API, MCP server, keys and connected tools. Resets at midnight UTC.
- MCP connection set-up (`initialize`, `tools/list`, `ping` and notifications) does not count against the daily limit and is not logged.
- Once a month, you can get **1,000 a day for 7 days** from the account page.
- About 60 REST or 30 MCP requests a minute.

More detail is in [Sign-in, API keys and quotas](AUTH.md).

## REST API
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

Every response tells you where you stand in the `X-Quota-Limit`, `X-Quota-Remaining` and `X-Quota-Reset` headers.

Answers are marked `Cache-Control: private`, so shared caches don’t keep them. Lists and single entries have `max-age=300` (5 minutes). Guides have `max-age=3600` (1 hour). Health checks and errors are `no-store`.

 Searches combine up to 6 distinct filters; when more matches existed than were counted, the response includes `total_capped: true` and `total` is a floor. Page `offset` values are capped at 3,000. `GET /v1/apps/{slug}/kit` returns an app's videos grouped by flow, with media and guide links, in one request (up to 200 videos per app). The full API description (OpenAPI 3.1) is public at `https://api.design.koryei.tech/openapi.json`.

## Privacy and safety

- Browsing collects no personal data. There are no ads or analytics, and searches run in your browser.
- Videos, images and notes load from GitHub, so GitHub can see those requests.
- GitHub sign-in requests zero OAuth scopes and stores only your GitHub numeric ID, login, display name, and avatar URL.
- Flick counts how many requests you make each day.
- Flick also keeps your last 200 counted requests so you can see what your keys and connected apps were used for. Each entry stores the time, which key (prefix and last 4) or connected app (client name) made it, what it did in plain words (including search words, app or reference code, truncated) and the result count or error. You can view and clear them on your [account page](https://design.koryei.tech/account). API keys, tokens, IP addresses and full request bodies are never stored in this history.
- Session tokens, API keys, and connected apps' codes and tokens are stored only as SHA-256 hashes.
- Indexed descriptions and `DESIGN.md` guides are treated strictly as untrusted reference data in both the UI and MCP responses.

# Flick docs

The pages at [docs.design.koryei.tech](https://docs.design.koryei.tech) (also on
`docs.design.aarav.wtf`). `design.koryei.tech/docs` and `design.aarav.wtf/docs` redirect there.

## What's here

| Path | What it is |
| --- | --- |
| `docs/` | The pages, in Markdown. `docs/_meta.json` sets their order |
| `docs.config.json` | Name, logo and links |
| `theme.json`, `extra.css` | Flick's colours and fonts |
| `build.sh` | Builds the website |
| `../wrangler.docs.jsonc` | The `flick-docs` Cloudflare Worker that serves it |

The fonts and logos come from `public/` and `logo/` at build time.

## Edit a page

Change the Markdown. Write short, plain sentences. Call what people browse **references**.

Check each command, parameter and number against the code. `npm test` catches a missing MCP
tool, endpoint or parameter, and a changed limit.

## Build

The site is built with [mdx.new](https://github.com/mdx-new/app) (Apache-2.0), in static
mode. `build.sh` downloads one pinned version of it. None of its code is kept in this
repository.

mdx.new is new, third-party code. **Build in a throwaway sandbox or CI job with no passwords,
keys or tokens in it**, not on your own computer.

You need `git`, Node.js 24 or newer and pnpm 12.

```sh
./docs-site/build.sh
```

The website is written to `docs-site/dist/site`. That folder isn't committed.

## Deploy

Copy `docs-site/dist/site` back to the machine that deploys, then run:

```sh
npx wrangler deploy --config wrangler.docs.jsonc
```

This deploys only static files: no database and no secrets.

When you change the pinned version in `build.sh`, look through the built files again before
you deploy.

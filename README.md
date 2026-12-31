<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="logo/wordmark-light.svg">
    <img alt="Flick" src="logo/wordmark-light.svg" height="56">
  </picture>
</p>

<p align="center">
  <strong>World-class design for your next app. The open-source Mobbin alternative. Powered by OpenUI.</strong>
</p>

<p align="center">
  <a href="https://design.koryei.tech">Website</a> ·
  <a href="https://docs.design.koryei.tech">Docs</a> ·
  <a href="#removals">Removals</a> ·
  <a href="#credits">Credits</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/home-light.png">
    <img alt="Flick references gallery" src="docs/screenshots/home-light.png" width="100%">
  </picture>
</p>

See how real apps move. Then build it.

Flick is a free, searchable library of 2,978 references from 753 apps: 2,475 videos and 503 app overviews. They come from [Open UI](https://openui.lol/), with build notes (`DESIGN.md`).

## Use it in a minute

1. Open [design.koryei.tech](https://design.koryei.tech). No account needed.
2. Search for something, like `swipe` or `paywall`.
3. Open a reference. Watch it.
4. Press **Copy DESIGN.md** and paste it into your project.

Want a whole app? Open its page and press **Download kit**. You get a zip of its notes and preview images. Videos stay on GitHub.

## Use it with your AI

No key to copy. You sign in in your browser.

1. Add Flick to your tool. For Claude Code:

```sh
claude mcp add --transport http flick https://mcp.design.koryei.tech
claude mcp login flick
```

2. Your browser opens. Sign in with GitHub and press **Allow**.
3. Ask: “Show me three pull gestures and their notes.”

Or just tell your agent: “Read design.koryei.tech/llms.txt and set up Flick.”

You get 500 requests a day, free. For other tools, keys for scripts and the REST API, see [API and AI setup](docs/API.md).

## Removals

Is your app or reference here, and you want it gone? Open a pull request on [`github.com/koryei/Flick`](https://github.com/koryei/Flick) that adds one line to [`REMOVALS.txt`](REMOVALS.txt):

- An **app slug** (like `example-app`) removes the whole app.
- A **10-digit code** (like `1641945550`, shown under each reference) removes just that one.

## Credits

Full credit to **[Open UI](https://openui.lol/)** for every reference here. The references, descriptions and `DESIGN.md` notes are by **[21ar](https://github.com/21ar/open-ui)**. Flick claims no rights or license over Open UI's data, videos, images, or notes, and does not copy or re-host any media. App interfaces belong to their respective owners. Open UI is MIT licensed; its copyright line and license text are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## Privacy

Browsing needs no account. If you sign in, Flick stores a little about you, including the apps you connected. [See exactly what](docs/API.md#privacy-and-safety).

## Run it yourself

See [Development and deploy](docs/DEVELOPMENT.md).

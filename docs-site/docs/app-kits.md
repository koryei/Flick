---
title: App kits
description: One app's references, packed up for your next build.
pageType: how-to
---

An app kit is everything Flick has on one app, grouped by what the person is doing.

## Download a kit

No account or key needed.

1. Open [Apps](https://design.koryei.tech/apps) and choose an app.
2. Click **Download kit**.

Your browser builds a zip file named after the app, such as `bevel-kit.zip`. Unzip it and
give the folder to your AI tool.

| In the zip | What it is |
| --- | --- |
| `KIT.md` | The list of recordings by flow, with links. Start here |
| `contact-sheet.png` | Every poster on one numbered page |
| `posters/` | One picture per recording |
| `notes/` | Build notes for each recording |
| `DESIGN.md` | Notes on the whole app |

A kit only has the files that exist for that app. Videos aren't included. `KIT.md` links
to them on GitHub. If a file fails to load, you still get the kit, and `KIT.md` lists what's
missing.

## Get a kit with a key

Ask your [AI tool](/connect):

```text
Get the Flick app kit for Bevel.
```

Or use the [API](/api-reference#app-kit):

```bash
curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/apps/bevel/kit"
```

These return links as JSON, not a zip, with up to 200 recordings.

## Using a kit

App screens belong to the companies that made them. Use a kit to learn how something works,
then design your own. Credit [Open UI](https://openui.lol/) when you show or share references.

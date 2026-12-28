---
title: Use the API
description: Make your first request in two steps.
pageType: tutorial
---

The API gives your code Flick's references as JSON.

## 1. Get a key

[Create a free key](/limits#get-a-key). Then save it in your terminal:

```bash
export FLICK_KEY="YOUR_KEY"
```

## 2. Ask for references

Find onboarding screens that use a swipe:

```bash
curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/entries?user_flow=onboarding&interaction_type=swipe&limit=5"
```

The answer looks like this, shortened:

```json
{
  "items": [
    {
      "reference_code": "1317234982",
      "app": "Ahead",
      "title": "Ahead Stats to Commit to Pricing",
      "video_url": "https://raw.githubusercontent.com/21ar/open-ui/...",
      "web_url": "https://design.koryei.tech/?code=1317234982"
    }
  ],
  "total": 86,
  "limit": 5,
  "offset": 0,
  "credit": { "source": "Open UI" }
}
```

In the API, a reference is called an **entry**.

## Get the build notes

Take a `reference_code` and ask for its notes as plain text:

```bash
curl -H "Authorization: Bearer $FLICK_KEY" \
  "https://api.design.koryei.tech/v1/entries/1317234982/guide?format=markdown"
```

## Good to know

- Base address: `https://api.design.koryei.tech`. `https://design.koryei.tech/api/v1/...` works too.
- Send your key as `Authorization: Bearer YOUR_KEY` or `X-API-Key: YOUR_KEY`.
- The API only reads. Use `GET`.
- Browsers can call it from any website. Keep your key on your server, not in a web page.

Next: see every endpoint in the [API reference](/api-reference).

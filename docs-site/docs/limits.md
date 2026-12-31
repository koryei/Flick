---
title: Limits and keys
description: Flick is free. Here's what you get.
pageType: reference
---

## Get a key

AI tools sign in [in your browser](/connect), so they need no key. Keys are for scripts and the API.

1. Go to [your account](https://design.koryei.tech/account).
2. Click **Sign in with GitHub**. Flick only sees your public profile.
3. Click **Create key**.
4. Click **Copy key**. You won't see it again.

Keep it secret. If it leaks, click **Delete** next to it and create another. You can have
10 keys.

## Daily limit

| Account | Requests a day |
| --- | --- |
| Every account | 500 |
| After **Get more** | 1,000, for 7 days |

- One limit covers the API, your connected AI tools and all your keys.
- It resets at midnight UTC.
- You can get more once a calendar month, on your account page.
- Browsing the website doesn't count.

## What counts

Every signed-in request counts, even one that ends in an error, except MCP connection set-up
(`initialize`, `tools/list`, `ping` and notifications), which is free and not logged. Each
other message in a batch counts. Requests refused for going over a limit don't count.

Your account page's **Requests** tab shows your last 200 counted requests, including search
words, and you can clear them there. Keys, tokens and IP addresses are never kept there.

## Speed limit

| Used by | Requests a minute, about |
| --- | --- |
| API | 60 |
| AI tools (MCP) | 30 |

The speed limit is per network address.

## Check what's left

Your account page shows today's use. Answers to your requests carry it too:

| Header | What it tells you |
| --- | --- |
| `X-Quota-Limit` | Your limit today |
| `X-Quota-Remaining` | Requests left |
| `X-Quota-Reset` | When it resets |

Over a limit, you get status 429. The `Retry-After` header says how many seconds to wait.

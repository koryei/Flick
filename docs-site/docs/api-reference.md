---
title: API reference
description: Every endpoint and what you can send it.
pageType: reference
---

All endpoints are `GET` and start at `https://api.design.koryei.tech`. All need
[a key](/limits#get-a-key), except `/openapi.json`.

| Endpoint | Returns |
| --- | --- |
| `/v1/entries` | [References that match a search](#search-references) |
| `/v1/entries/{code}` | [One reference](#one-reference) |
| `/v1/entries/{code}/guide` | [Its build notes](#build-notes) |
| `/v1/apps` | [Apps](#apps) |
| `/v1/apps/{slug}` | [One app and its references](#one-app) |
| `/v1/apps/{slug}/kit` | [Every recording for one app](#app-kit) |
| `/v1/tags` | [Tags](#tags-and-filter-values) |
| `/v1/taxonomy` | [Filter values](#tags-and-filter-values) |
| `/v1/categories` | [App categories and kinds](#tags-and-filter-values) |
| `/v1/health` | Status and counts |
| `/openapi.json` | The machine-readable description (OpenAPI 3.1) |

## Search references

`GET /v1/entries`

| Parameter | What it does |
| --- | --- |
| `q` | Words to find in the title, app, description, tags or reference code |
| `app` | One app, by name or slug |
| `kind` | `shots`, `motion`, `appsites` or `apps` |
| `category` | App category, such as `Productivity` |
| `tag` | Tags, separated by commas. All must match |
| `has_video` | `true` for references with a video, `false` for those without |
| `app_category` | Value from `/v1/taxonomy` |
| `user_flow` | What the person is doing, such as `onboarding` |
| `screen_type` | Kind of screen, such as `paywall-checkout` |
| `ui_element` | Part of the screen, such as `bottom-sheet` |
| `interaction_type` | Gesture or motion, such as `swipe` |
| `sort` | `newest` (default), `title`, `app` or `duration` |
| `limit` | 1 to 100. Default 24 |
| `offset` | 0 to 3,000. Default 0 |

The answer has `items`, `total`, `limit` and `offset`.

Search limits:

- Use up to 6 filters at once. `q` and `sort` don't count. More returns error 400.
- Searches with `q`, several filters, or a `title`, `app` or `duration` sort look at
  the newest 500 matches at most. With `q` and filters together, the filters apply to the
  newest 1,000 text matches.
- When there were more matches than Flick counted, `total_capped` is `true` and `total`
  is the lowest it could be.

The flow, screen, element and interaction labels are added by a script. They can be wrong,
so check the recording.

## One reference

`GET /v1/entries/{code}`

`{code}` is the reference code. The answer has `entry` and `related`, up to six similar ones.

Each entry includes:

| Field | What it is |
| --- | --- |
| `reference_code`, `kind`, `title`, `description` | What it is |
| `app`, `app_slug`, `category`, `tags` | Where it's from |
| `app_category`, `user_flow`, `screen_type`, `ui_elements`, `interaction_types` | Filter labels |
| `poster_url`, `video_url` | The image and video on GitHub. Can be `null` |
| `raw_guide_url`, `guide_api_url` | The build notes |
| `web_url` | The reference on the Flick website |

## Build notes

`GET /v1/entries/{code}/guide`

| Parameter | What it does |
| --- | --- |
| `format` | `json` (default) or `markdown` |

With `json`, the notes are in `markdown`. Error 502 means GitHub didn't send the file. Try again later.

## Apps

`GET /v1/apps`

| Parameter | What it does |
| --- | --- |
| `q` | Part of an app's name |
| `category` | App category |
| `limit` | 1 to 200. Default 50 |
| `offset` | 0 to 3,000. Default 0 |

## One app

`GET /v1/apps/{slug}`

`{slug}` is the app's short name, such as `bevel`. The answer has `app` and `entries`.

| Parameter | What it does |
| --- | --- |
| `limit` | 1 to 100. Default 24 |
| `offset` | 0 to 3,000. Default 0 |

## App kit

`GET /v1/apps/{slug}/kit`

One request gets every recording for an app, grouped by flow. The answer has `app`,
`groups` and `recording_count`. It holds up to 200 recordings. If the app has more,
`total_capped` is `true`.

## Tags and filter values

| Endpoint | Parameters |
| --- | --- |
| `GET /v1/tags` | `q`: part of a tag's name. `limit`: 1 to 300, default 100 |
| `GET /v1/taxonomy` | none |
| `GET /v1/categories` | none |

## Errors

An error has a code in `error` and a plain sentence in `message`.

| Status | Code | What to do |
| --- | --- | --- |
| 400 | `bad_request` | Fix the request. `message` says what's wrong |
| 401 | `missing_api_key` | Send your key |
| 401 | `invalid_api_key` | The key is wrong or revoked. Create a new one |
| 404 | `not_found` | Check the code, slug or address |
| 405 | `method_not_allowed` | Use `GET` |
| 429 | `rate_limit_exceeded` | Too fast. Wait a minute |
| 429 | `daily_quota_exceeded` | Today's requests are used up. See [limits](/limits) |
| 500 | `internal_error` | Try again later |
| 502 | `upstream_error` | GitHub didn't answer. Try again later |
| 503 | `quota_unavailable`, `database_unavailable` | Flick's side. Try again later |

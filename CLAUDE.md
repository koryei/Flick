# Cue Index

Searchable index, REST API and remote MCP server over UI interaction metadata
from 21ar/open-ui. Text and GitHub paths only; media is never copied.

## Taxonomy
- Vocabulary: `src/lib/taxonomy-vocab.ts`. Classifier: `scripts/build-taxonomy.mjs`.
- `npm run taxonomy` rebuilds `public/data/taxonomy.json` and `db/seed.sql` from
  the committed index; `npm run sync` does it after fetching.
- Labels come from rules over tags and descriptions. A random sample of 50
  recordings (2026-12-27, judged by an AI agent from text, not video) had at
  least one clearly wrong label in 13, mostly user flow or screen type.

## D1 free tier
- Filters go through `entry_facets`; totals are precomputed in `facet_counts`.
- Search and multi-filter totals stop at 500 (`total_capped: true`).
- A full seed writes about 94,000 rows of the 100,000 free per day.

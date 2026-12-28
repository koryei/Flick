#!/usr/bin/env bash
# Builds the docs into docs-site/dist/site with mdx.new (Apache-2.0).
#
# mdx.new is third-party code. Run this only in a throwaway sandbox or CI job that
# holds no credentials, never on a machine you care about. See README.md.
set -euo pipefail

# The exact version this site was built and checked with. Change it on purpose.
MDX_COMMIT=6083c253a76a8333b11d7b9bbfa36281aa8779d4

here=$(cd "$(dirname "$0")" && pwd)
repo=$(dirname "$here")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

git clone -q https://github.com/mdx-new/app.git "$work/mdx"
git -C "$work/mdx" checkout -q "$MDX_COMMIT"
(cd "$work/mdx" && pnpm install --frozen-lockfile)

# Assemble the project: our pages and theme, plus the website's own fonts and logos,
# so those files live in one place in this repository.
project="$work/project"
mkdir -p "$project/fonts" "$project/brand"
cp -r "$here"/{docs,docs.config.json,theme.json,extra.css} "$project/"
cp "$repo/public/fonts/instrument-sans/latin.woff2" "$project/fonts/instrument-sans.woff2"
cp "$repo/public/fonts/newsreader/latin.woff2" "$project/fonts/newsreader.woff2"
cp "$repo"/logo/wordmark-{light,dark}.svg "$repo/public/favicon.svg" "$project/brand/"

(cd "$work/mdx" && pnpm cli build --strict --root "$project" --out "$here/dist")

# mdx.new also writes instruction files that tell AI agents to run `npx docs`. We don't
# ship that tool, and npm would fetch an unrelated package by that name, so remove them.
rm -rf "$here/dist/site/skill.md" "$here/dist/site/AGENTS.md" "$here/dist/site/.well-known/agent-skills"
echo "Static site: $here/dist/site"

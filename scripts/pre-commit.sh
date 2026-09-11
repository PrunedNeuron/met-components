#!/bin/sh
# Pre-commit hook, installed automatically via `simple-git-hooks` (see
# package.json's "simple-git-hooks"/"prepare" fields - runs once after
# every `pnpm install`, so a fresh clone gets this without any manual
# setup step). Deliberately fast and staged-files-only: catches the
# cheap, common mistakes (an unformatted file, an obvious lint error)
# before they even reach a commit. This is NOT a replacement for
# `pnpm run check`/CI (full test suite, build, bundle-size budgets,
# generated-file freshness) - those still run on every push and are the
# real gate; this is a first, fast line of defense.
set -eu

staged=$(git diff --name-only --cached --diff-filter=ACM)
if [ -z "$staged" ]; then
  exit 0
fi

pnpm exec biome check --write --staged --no-errors-on-unmatched

# `biome check --write` fixes files in the WORKING TREE, not the index -
# re-stage exactly the files that were already staged. Never `git add -u`/
# `-A` here: that would also stage unrelated working-tree changes the
# commit was never meant to include, silently widening the commit.
# -r/--no-run-if-empty is GNU-only (not POSIX, missing on macOS's default
# xargs) - not needed anyway, $staged is already guaranteed non-empty here.
echo "$staged" | xargs git add --

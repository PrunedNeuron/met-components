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

# Files that ALSO have unstaged changes, captured before formatting:
# re-adding one of those after `--write` would commit its unstaged hunks
# too (the `git add -p` case), so its formatting fixes are left unstaged
# with a notice instead.
partial=$(git diff --name-only)

pnpm exec biome check --write --staged --no-errors-on-unmatched

# `biome check --write` fixes files in the WORKING TREE, not the index -
# re-stage exactly the fully-staged files that were already staged. Never
# `git add -u`/`-A` here: that would also stage unrelated working-tree
# changes the commit was never meant to include. Read line by line, so
# paths containing spaces stay intact.
printf '%s\n' "$staged" | while IFS= read -r file; do
  if printf '%s\n' "$partial" | grep -qxF -- "$file"; then
    echo "pre-commit: $file is partially staged - its formatting fixes were left unstaged; review and stage them." >&2
  else
    git add -- "$file"
  fi
done

# Staged Markdown and MDX: markdownlint (Markdown only, as in `lint:md`)
# and cspell, on just those files - the same checks CI runs on all of
# them. -z keeps paths with spaces intact.
git diff -z --name-only --cached --diff-filter=ACM -- '*.md' |
  xargs -0 -r pnpm exec markdownlint-cli2
git diff -z --name-only --cached --diff-filter=ACM -- '*.md' '*.mdx' |
  xargs -0 -r pnpm exec cspell --no-progress --no-must-find-files

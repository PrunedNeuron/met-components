#!/usr/bin/env bash
#
# Release invariants, checked by CI's frontend job on every run (see
# .github/workflows/ci.yml and docs/RELEASING.md):
#
# - package.json carries a plain MAJOR.MINOR.PATCH version;
# - origin/main is an ancestor of origin/next, and is exactly the commit
#   its annotated v<version> tag names;
# - a release tag run is the annotated tag for package.json's version, on
#   a commit already on main;
# - a release/vX.Y.Z branch push is exactly one commit on top of next,
#   carrying that version;
# - a main push is exactly the annotated tag for its version;
# - next, and pull requests into it, contain main and keep main's version
#   (the version is only bumped by the release transaction itself).
#
# Needs a full-history checkout with tags (fetch-depth: 0) and these
# variables, set from the github context by the workflow:
#   EVENT_NAME  github.event_name
#   REF_TYPE    github.ref_type
#   REF_NAME    github.ref_name
#   BASE_REF    github.base_ref (empty outside pull requests)
set -euo pipefail

version=$(node -p "require('./package.json').version")
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]

git rev-parse --verify origin/main
git rev-parse --verify origin/next
git merge-base --is-ancestor origin/main origin/next

main_version=$(
  git show origin/main:package.json |
    node -p "JSON.parse(require('fs').readFileSync(0, 'utf8')).version"
)

test "$(git cat-file -t "refs/tags/v${main_version}")" = tag
test "$(git rev-parse "v${main_version}^{commit}")" = "$(git rev-parse origin/main)"

if [[ "$REF_TYPE" = tag ]]; then
  test "$REF_NAME" = "v${version}"
  test "$(git cat-file -t "refs/tags/${REF_NAME}")" = tag
  test "$(git rev-parse "${REF_NAME}^{commit}")" = "$(git rev-parse HEAD)"

  # Historical release reruns remain valid after main advances.
  git merge-base --is-ancestor HEAD origin/main

elif [[ "$EVENT_NAME" = push && "$REF_NAME" = release/v* ]]; then
  expected_version="${REF_NAME#release/v}"

  test "$version" = "$expected_version"
  test "$(git rev-parse HEAD^)" = "$(git rev-parse origin/next)"
  git merge-base --is-ancestor origin/main HEAD

elif [[ "$EVENT_NAME" != pull_request && "$REF_NAME" = main ]]; then
  test "$(git cat-file -t "refs/tags/v${version}")" = tag
  test "$(git rev-parse "v${version}^{commit}")" = "$(git rev-parse HEAD)"

elif [[ "$REF_NAME" = next || "$BASE_REF" = next ]]; then
  git merge-base --is-ancestor origin/main HEAD
  test "$version" = "$main_version"
fi

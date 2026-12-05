<!--
Thanks for the PR. A short description of what changed and why is more
useful here than a long one - the diff itself, plus commit messages,
already carry the detail. See docs/ARCHITECTURE.md if you're picking this
project up without other context.
-->

## What changed

## Why

## Release impact

<!--
Every public API, rendered behavior, DokuWiki syntax, compatibility, or
user-visible behavior change should include a Changeset.

Documentation-only, test-only, tooling-only, and internal refactors normally
do not need one unless they are important enough to appear in release notes.

Run:
    pnpm run changeset

CI notes a missing Changeset in its plan summary for PRs to next, but does not fail because a
Changeset is absent.
-->

- [ ] Release-worthy change - a `.changeset/*.md` file is included.
- [ ] No release impact - no Changeset is required.

## Verification

<!-- Check what you actually ran - not what you assume would pass. -->

- [ ] `pnpm run check` (lint, unit tests, typecheck, build, bundle-size budgets)
- [ ] `pnpm run test:browser` (only needed if this touches layout, Shadow DOM, the lightbox, or pointer/touch behavior)
- [ ] Real-PHP verification via `test-syntax.php` (only needed if `dokuwiki-plugin/metcomponents/syntax/` changed - CI's PHP suite also runs this automatically)
- [ ] Something CI can't check (a design choice, a real-browser observation, backward compatibility with already-published wiki content) - explain below

## Backward compatibility

<!--
This project has real, already-published content depending on it (see
docs/ARCHITECTURE.md §8). Does this change anything a wiki author could
already have typed, or any tag/prop already registered? If so, how is
the old form still supported?
-->

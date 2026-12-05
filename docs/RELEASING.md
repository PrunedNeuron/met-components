# Release and versioning guide

met-components is a standalone repository; the repository root is the package
root. SPP2115 and RealPEP are independent plugin consumers. Production
publication and University deployment are intentionally separate operations.

The release model is deliberately small:

- `main` is the exact current production release;
- `next` is ongoing development toward the next release;
- releases are immutable annotated `vMAJOR.MINOR.PATCH` tags, and the release
  transaction signs every new release tag;
- `package.json` keeps the current released version while work continues on
  `next`;
- Changesets records unreleased semantic impact and generates the next version
  plus `CHANGELOG.md`;
- `pnpm run release` creates and validates an exact release candidate before
  any production ref moves;
- GitHub Actions builds the downloadable complete DokuWiki plugin for release
  tags;
- GitHub Actions never deploys to the University DokuWiki server.

## 1. One-time bootstrap

Existing releases already have tags. The historical `v0.*` tags predate the
signing requirement; they remain immutable rather than being rewritten. Do not
repeat bootstrap for this repository. Verify the current release instead:

```bash
git fetch --prune --tags origin
version=$(node -p "require('./package.json').version")
test "$(git cat-file -t "refs/tags/v${version}")" = tag
test "$(git rev-parse origin/main)" = "$(git rev-parse "v${version}^{commit}")"
```

For a historical repository with no release tag yet, create the initial
annotated tag only while `main` still points at the known-good production
commit. After bootstrap, release tags are never recreated or moved.

## 2. Release-machine prerequisites

pnpm is the only supported package manager. The exact version is declared by
`packageManager` in `package.json`, and the release preflight rejects a different
pnpm version.

Enable Corepack if necessary and install the frozen dependency graph:

```bash
corepack enable
pnpm install --frozen-lockfile
```

Do not run `npm install` and do not add a `package-lock.json`.

The release machine also needs GitHub CLI authentication:

```bash
gh auth status
```

Release commits and release tags are signed. Verify Git signing before the
first release from a machine:

```bash
git tag --sign signing-test -m "Signing test"
git verify-tag signing-test
git tag -d signing-test
```

`pnpm run release:preflight` performs an equivalent disposable signing check
automatically and refuses to continue if the test tag cannot be removed.

## 3. Everyday development

Development integrates into `next`:

```bash
git switch next
git pull --ff-only origin next
```

The complete local source-quality gate is:

```bash
pnpm run check
```

It checks generated source files, Biome, Markdown, spelling, Vitest, TypeScript,
the production Vite build, and bundle-size/isolation budgets. Real-browser and
real-DokuWiki integration tests are additionally run by GitHub Actions.

## 4. Record release-worthy changes with Changesets

For every public API, behavior, DokuWiki syntax, compatibility, or meaningful
user-visible bug fix, run:

```bash
pnpm run changeset
```

Choose the semantic impact:

- `patch` - backward-compatible bug fix or behavior correction;
- `minor` - backward-compatible public capability/API addition;
- `major` - breaking API, syntax, compatibility, or behavior change.

Write a short user-facing summary and commit the generated `.changeset/*.md`
file with the change it describes.

Documentation-only changes, tests, CI/tooling work, and internal refactors do
not normally need a Changeset unless they deserve a release note. The PR review
process should therefore report Changeset status without making its absence a
blanket merge failure. `pnpm run changeset:empty` is available when recording
an explicit no-release decision is useful, but the advisory PR status does not
require one.

The Changesets base branch is `next`, because `next` is the integration branch
against which unreleased work is evaluated. `main` is a production pointer, not
the development merge target.

Changesets owns version intent, `package.json` versioning, and `CHANGELOG.md`.
It does not create release tags, GitHub Releases, or deployments.

Never manually edit during ordinary development:

- the version in `package.json`;
- generated release sections in `CHANGELOG.md`;
- release tags.

## 5. Preview a release

Start from a clean and completely pushed `next`:

```bash
git switch next
git pull --ff-only origin next
pnpm install --frozen-lockfile
pnpm run release:preflight
```

Preflight publishes nothing. It verifies that:

1. the current branch is `next`;
2. the working tree is clean;
3. GitHub CLI is authenticated;
4. the running pnpm version exactly matches `packageManager`;
5. local `next` exactly equals `origin/next`;
6. `origin/main` is an ancestor of `next`;
7. `origin/main` exactly equals the current `v<package.version>` annotated tag;
8. at least one meaningful pending Changeset calculates a newer stable version;
9. Changesets produces one unambiguous package release plan;
10. the intended release tag does not already exist locally or remotely;
11. no local or remote `release/vX.Y.Z` candidate branch already exists;
12. CI for the exact current `next` commit has succeeded;
13. a signed annotated Git tag can be created and verified locally.

A successful preflight prints the current release, semantic bump, planned tag,
pending Changeset count, source CI run, and temporary candidate branch.

## 6. Publish a release

When `next` is ready, run exactly:

```bash
pnpm run release
```

The command repeats the complete preflight and then performs a two-phase
release transaction.

### Phase A: create and validate the exact candidate

The release command:

1. consumes pending Changesets with `changeset version`;
2. verifies the resulting version is exactly the version predicted by
   preflight;
3. derives one UTC `YYYY-MM-DD` release date;
4. regenerates `plugin.info.txt` for that version/date;
5. runs the complete local `pnpm run check` gate and rejects unexpected release
   file changes;
6. creates and verifies one signed `chore(release): vX.Y.Z` commit;
7. requires that release commit to be exactly one commit on top of the
   validated `next` source commit;
8. creates only temporary branch `release/vX.Y.Z`, with a lease proving that
   the ref did not already exist;
9. selects and waits for the push-triggered CI run matching the exact workflow,
   branch, SHA, and run ID;
10. requires both the complete workflow and its authoritative `CI gate` job to
    succeed.

Until candidate CI succeeds, neither `main`, `next`, nor any release tag is
changed.

### Phase B: publish the validated candidate atomically

After candidate CI succeeds, the release command re-fetches the repository and
refuses publication if `main`, `next`, or the candidate branch moved while CI
was running. It then:

1. creates and verifies the signed annotated `vX.Y.Z` tag on the validated
   candidate commit;
2. atomically pushes that one SHA as `main`, `next`, and `vX.Y.Z`, with leases
   requiring the rechecked remote values to remain unchanged;
3. deletes the temporary `release/vX.Y.Z` branch only if it still identifies
   the validated candidate commit;
4. moves the ordinary local `main` branch to the release commit when possible.

The atomic push prevents partial publication: there cannot be a new `main` with
an old `next`, or a branch update without its release tag.

If publication is confirmed not to have reached the remote, the script deletes
the temporary local tag and candidate branch and restores the clean local
`next` state from which release began. If the atomic push reports an error, the
script first reads `main`, `next`, and the peeled remote tag directly. A fully
published state is treated as success; a partial or unreachable state is left
intact for manual inspection. Candidate cleanup after confirmed publication is
best-effort and cannot turn a completed release into a reported failure.

After success the graph is intentionally:

```text
                         main
                           |
... -- development -- release-commit
                           |
                           +-- vX.Y.Z
                           |
                         next
```

New development continues directly from `next`.

## 7. GitHub Actions release validation

The CI workflow runs for pull requests, development pushes,
`release/v*` candidate pushes, release tags, and manual dispatch.

The release-candidate path must execute the same real validation used for
release tags before any production ref moves:

- release/branch invariant checks (`scripts/ci/verify-release-invariants.sh`);
- frozen dependency installation;
- generated plugin metadata validation;
- generated-source drift checks;
- Biome;
- Markdown linting;
- spelling;
- Vitest with coverage;
- TypeScript compilation;
- production Vite build;
- bundle-size/code-splitting budgets;
- Storybook build;
- Chromium Playwright and accessibility tests;
- PHP syntax checks;
- the complete syntax/rendering regression suite against a pinned real
  DokuWiki Mort installation on PHP 8.4.28, matching production.

A release candidate (`release/v*` push) always runs every suite in full,
coverage included: no result is reused from an earlier run, whatever the
pass markers below say.

Everywhere else, the `plan` job decides per suite (lint, workflows, build,
unit, php, browser) whether it must run. Each suite has a fingerprint, a
hash of the exact Git blobs of every file it reads (`scripts/ci/plan.mjs`
lists what each suite ignores; any new file counts as an input). When a
suite passes, the gate records a small `ci-pass-<suite>-<fingerprint>`
artifact; a later run with the same fingerprint - the merge of a tested
pull request into `next`, a re-run, a docs-only change - skips that suite
and names the run that already passed it. Only markers produced in this
repository are trusted (never a fork's). A dispatch with `force` runs
everything; the weekly scheduled run does too (with coverage) whenever
`next` has moved since the last one. Draft pull requests run only the
fast checks (lint, workflows, build, unit); marking one ready runs the rest.

A single aggregate `CI gate` status succeeds only when every suite the plan
scheduled succeeded in its job (`verify`, `browser`); a job that failed, was
cancelled, or was skipped without the plan asking for it fails the gate. Its
summary lists each suite with its outcome and reason. That stable status
context can then be required for `main` in the repository ruleset.

The candidate run also packages the plugin. For a tag, CI runs no suite
again (the candidate's pass markers cover the same commit) and publishes that same
package, taken from the candidate run, so the released archive is the one
that was tested. If that run's package has expired, the tag run packages
the commit itself. The package is exactly:

```text
metcomponents-vX.Y.Z.zip
metcomponents-vX.Y.Z.zip.sha256
```

After validation, the release job extracts the Changesets-generated section
from `CHANGELOG.md`, appends stable distribution/deployment notes, creates a
draft GitHub Release, uploads both assets, and only then publishes the immutable
release as latest. Reruns reuse a draft and replace its assets; an already
published release is treated as complete.

No GitHub Actions workflow should contain production SSH credentials, rsync,
SCP, or a University deployment step.

## 8. One-time GitHub ruleset setup

The repository already protects `main`/`next` from deletion and non-fast-forward
updates and protects `v*` release tags from deletion or movement.

After a `CI gate` job exists and has run successfully at least once, add one
additional ruleset requiring that status for `main`. This makes GitHub itself
reject an untested production commit even if somebody bypasses the local
release script.

Apply this requirement to `main`, not `next`. `next` remains the convenient
integration branch; `main` is the production pointer whose commits must already
have passed the exact candidate CI gate.

Do not add a rule that requires `main` updates to arrive through a pull request:
the release transaction intentionally promotes the already-tested candidate SHA
with an atomic fast-forward push.

## 9. Production deployment

Release creation and production deployment remain deliberately separate.

A release answers: "what exact source/version is approved?"

Deployment answers: "put that approved release onto the University server."

Use the institution-compatible deployment procedure. For maximum
reproducibility, deploy the complete plugin from the immutable GitHub Release
artifact, not an arbitrary working-tree build.

Verify the downloaded artifact before deployment:

```bash
gh release download vX.Y.Z
sha256sum -c metcomponents-vX.Y.Z.zip.sha256
```

### Caching and deployment requirements

What each response may be cached as, and why that is safe:

| Resource | Cached | Why it is safe |
| --- | --- | --- |
| Wiki pages (HTML) | not at all - DokuWiki sends `no-store` | edits and new releases show on the next page view |
| `dist/chunks/*`, `dist/mathjax-fonts/*` | one year, `immutable` (the plugin's `.htaccess`) | their file names carry a hash of their content |
| `dist/met-components.js`, `.css` | revalidated on every use (`no-cache`; a `304` while unchanged) | their file names are fixed and their bytes change with each release; the server ignores the `?v=<hash>` pages add (`dist/asset-map.json`), so an old `?v=` URL returns the new bytes after a deploy and must never be stored as immutable |
| runtime config (`ajax.php?call=metcomponents_config`) | revalidated every time (`no-cache`) | pages inline the config instead; this endpoint is only for other embeddings |

The deployment must provide:

- **Apache `mod_headers` and `AllowOverride FileInfo`** (or `All`) for
  `lib/plugins/metcomponents/`, so the plugin's `.htaccess` applies. Without
  them nothing breaks - the server's default caching (`Last-Modified`/`ETag`
  revalidation) applies to the bundle instead. Equivalent rules in the
  virtual host work too.
- **The previous release's `dist/chunks/` kept for a while.** A page opened
  before an update keeps loading components by the chunk names of the release
  it was rendered with. `scripts/deploy-university.sh` carries the live
  release's chunks into the new payload and drops carried chunks older than
  30 days; a manual deployment should do the same (copy the old
  `dist/chunks/` into the new one without overwriting, before switching).
  If an old chunk is missing anyway, that page shows the components'
  server-rendered fallback until it is reloaded - never broken markup.
- **Compression of text responses** (`mod_deflate`, on by default in Debian's
  Apache): the bundle is served as plain static files.

A browser's back/forward cache can restore a page exactly as it was, and an
already open page keeps its loaded code until reloaded; no HTTP header changes
that, and none is needed.

## 10. Rollback

Never move, delete, or recreate an old release tag. To recover an earlier
production version, select its immutable tag, for example:

```bash
git show v0.2.0
```

Build/deploy that exact tag from a detached worktree or download its existing
GitHub Release artifact. Do not force `main` backward merely to perform an
operational rollback.

For a source rebuild:

```bash
git worktree add --detach ../met-components-rollback v0.2.0
cd ../met-components-rollback
corepack enable
pnpm install --frozen-lockfile
pnpm run check
```

Deploy that exact plugin using the normal University deployment procedure. Git
history continues to record which release is newest even when production has
been operationally rolled back.

## 11. Plugin manifest authority

`package.json` is the metadata authority, including `author`, `homepage`,
`description`, and the DokuWiki-specific `dokuwiki.base` / `dokuwiki.name`.
The package version is controlled by Changesets; the immutable signed Git tag
identifies released source.

The generator's ordinary check mode preserves historical metadata state:

```bash
pnpm run check:plugin-info
```

A release writes metadata only after Changesets advances the version, using one
explicit UTC date:

```text
node scripts/generate-plugin-info.mjs --write --date YYYY-MM-DD
```

The tracked manifest is part of the release candidate and is therefore covered
by exact-SHA candidate CI and the pre-publication rollback path.

# Release and versioning guide

met-components is a standalone repository; the repository root is the package
root. SPP2115 and RealPEP are independent plugin consumers. Production
publication and University deployment are intentionally separate operations.

The release model is deliberately small:

- `main` is the exact current production release;
- `next` is ongoing development toward the next release;
- previous releases are immutable signed annotated `vMAJOR.MINOR.PATCH` tags;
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

Existing releases already have tags. Do not repeat bootstrap for this
repository. Verify the current release instead:

```bash
version=$(node -p "require('./package.json').version")
test "$(git rev-parse main)" = "$(git rev-parse "v${version}^{commit}")"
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

`node scripts/release.mjs --preflight` performs an equivalent disposable
signing check automatically.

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
blanket merge failure.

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
node scripts/release.mjs --preflight
```

Preflight publishes nothing. It verifies that:

1. the current branch is `next`;
2. the working tree is clean;
3. GitHub CLI is authenticated;
4. the running pnpm version exactly matches `packageManager`;
5. local `next` exactly equals `origin/next`;
6. `origin/main` is an ancestor of `next`;
7. `origin/main` exactly equals the current `v<package.version>` annotated tag;
8. at least one pending non-empty Changeset exists;
9. Changesets can calculate one stable next version;
10. the intended release tag does not already exist;
11. no stale `release/vX.Y.Z` candidate branch exists;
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
4. regenerates and validates `plugin.info.txt` for that version/date;
5. creates a signed `chore(release): vX.Y.Z` commit;
6. verifies the commit signature;
7. requires that release commit to be exactly one commit on top of the
   validated `next` source commit;
8. pushes only that commit to temporary branch `release/vX.Y.Z`;
9. waits for the full GitHub Actions CI workflow for that exact SHA;
10. aborts if any required validation fails.

Until candidate CI succeeds, neither `main`, `next`, nor any release tag is
changed.

### Phase B: publish the validated candidate atomically

After candidate CI succeeds, the release command re-fetches the repository and
refuses publication if `main`, `next`, or the candidate branch moved while CI
was running. It then:

1. creates and verifies the signed annotated `vX.Y.Z` tag on the validated
   candidate commit;
2. atomically pushes that one SHA as `main`, `next`, and `vX.Y.Z`;
3. deletes the temporary `release/vX.Y.Z` branch;
4. moves the ordinary local `main` branch to the release commit when possible.

The atomic push prevents partial publication: there cannot be a new `main` with
an old `next`, or a branch update without its release tag.

If publication fails before the atomic push reaches the remote, the script
deletes any temporary local release tag, deletes the temporary remote candidate
branch, and restores the clean local `next` state from which release began.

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

The CI workflow should run for pull requests, development pushes,
`release/v*` candidate pushes, release tags, and manual dispatch.

The release-candidate path must execute the same real validation used for
release tags before any production ref moves:

- release/branch invariant checks;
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
- the complete syntax/rendering regression suite against pinned real DokuWiki
  Mort and Jack Jackrum installations.

A single aggregate `CI gate` status should succeed only when every required
validation family succeeds. That stable status context can then be required for
`main` in the repository ruleset.

For tag runs, CI packages exactly:

```text
metcomponents-vX.Y.Z.zip
metcomponents-vX.Y.Z.zip.sha256
```

After validation, the release job should extract the Changesets-generated
section from `CHANGELOG.md`, append distribution/deployment notes, create a
draft GitHub Release, upload both assets, and only then publish the immutable
release as latest.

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

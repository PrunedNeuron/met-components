# Release and versioning guide

met-components is a standalone repository; the repository root is the package root. SPP2115 and RealPEP are independent plugin consumers. Optional Docker integration uses `SITE_PATH` to select an external complete local DokuWiki site (see `README.md`).

This repository uses a deliberately small release model:

- `main` is the exact current production release.
- `next` is ongoing development toward the next release.
- previous production releases are immutable annotated Git tags: `vMAJOR.MINOR.PATCH`.
- `package.json` carries the current released version while work continues on `next`.
- Changesets records the semantic impact of unreleased changes and generates the next version and `CHANGELOG.md`.
- GitHub Actions validates code and produces a downloadable complete DokuWiki plugin for release tags. It never deploys to the University DokuWiki server.
- production deployment is a separate, explicit manual operation.

## 1. One-time bootstrap

Existing releases already have tags: do not repeat bootstrap after repository extraction. Verify the current release instead:

```bash
version=$(node -p "require('./package.json').version")
test "$(git rev-parse main)" = "$(git rev-parse "v${version}^{commit}")"
```

The following is a historical first-release example for a repository with no release tag yet. Do this once, while `main` still points at the currently deployed/known-good production commit.

```bash
git switch main
git pull --ff-only origin main
git status --short
```

The status output must be empty.

For this example, assume `package.json` declares version `0.1.0`. If the current `main` commit really is the production version that should be called `0.1.0`, preserve it immediately:

```bash
git tag -a v0.1.0 -m "Release v0.1.0"
git push origin v0.1.0
```

If `v0.1.0` already exists and points at `main`, do not recreate it. Verify instead:

```bash
test "$(git rev-parse main)" = "$(git rev-list -n 1 v0.1.0)"
```

Create the development branch if it does not already exist:

```bash
git switch -c next
git push -u origin next
```

If `next` already exists, use the existing branch and make sure `main` is an ancestor before adopting this workflow:

```bash
git switch next
git pull --ff-only origin next
git merge-base --is-ancestor origin/main HEAD
```

A zero exit status means the ancestry is valid.

## 2. Package manager

pnpm is the only supported package manager for this repository. The authoritative lockfile is `pnpm-lock.yaml` and the exact pnpm line is declared by `packageManager` in `package.json`.

Enable Corepack once if your machine has not already done so:

```bash
corepack enable
```

Then install exactly what the lockfile describes:

```bash
pnpm install --frozen-lockfile
```

Do not run `npm install` in this repository and do not add a `package-lock.json`.

The Changesets CLI is intentionally invoked as the exact version `@changesets/cli@2.31.1` through `pnpm dlx`. That keeps release-only tooling out of the application dependency graph and leaves `pnpm-lock.yaml` unchanged. The first Changesets command on a machine therefore needs registry access; pnpm reuses its store afterward.

## 3. Everyday development

Start from `next`:

```bash
git switch next
git pull --ff-only origin next
```

Work normally. The complete local quality gate is:

```bash
pnpm run check
```

It verifies generated source files, Biome linting, the Vitest suite, both TypeScript configurations, the production Vite build, and bundle-size/isolation budgets.

## 4. Record release-worthy changes

When a change affects the public component API, behavior, compatibility, or otherwise deserves a release note, create a Changeset before committing:

```bash
pnpm run changeset
```

Choose the semantic impact:

- `patch`: backward-compatible bug fix or behavior correction.
- `minor`: backward-compatible public capability/API addition.
- `major`: breaking public API/behavior change.

Write a short user-facing summary. The command creates a file in `.changeset/`. Commit that file with the change it describes.

Example:

```bash
git add -A
git commit -m "feat(figure): add responsive source selection"
git push
```

Not every internal refactor, test-only change, or documentation-only change needs a Changeset. A release requires at least one pending Changeset.

Never edit these by hand during ordinary development:

- `package.json` version
- `CHANGELOG.md` release sections
- release tags

## 5. Release

When `next` is fully tested, reviewed, pushed, and ready to become production, stay on `next` and run exactly one command:

```bash
pnpm run release
```

The script refuses to proceed unless all release invariants hold. It then performs the following transaction:

1. requires the current branch to be `next`;
2. requires a completely clean working tree;
3. fetches/prunes `origin` and tags;
4. requires local `next` to equal `origin/next`;
5. requires `origin/main` to be an ancestor of `next`;
6. requires `origin/main` to equal the current `v<package.version>` tag;
7. asks Changesets for the pending release plan;
8. consumes pending Changesets, calculates the combined SemVer bump, updates `package.json`, and updates/creates `CHANGELOG.md`;
9. derives one UTC `YYYY-MM-DD` release date, generates `plugin.info.txt`, and runs `pnpm run check` against the final versioned source;
10. creates `chore(release): vX.Y.Z`;
11. creates annotated tag `vX.Y.Z` on that exact commit;
12. atomically pushes that one commit as both `main` and `next`, together with the tag;
13. moves the ordinary local `main` branch to the release commit when possible, without checking it out.

The atomic push is the important property: the remote does not end up with a new `main` but an old `next`, or a branch update without its release tag. If validation, committing, tagging, or the remote push fails before publication, the script restores the clean local `next` state it started from.

After a successful release the graph is intentionally:

```text
                       main
                         |
... -- previous -- release-commit
                         |                         | vX.Y.Z
                         |
                       next
```

New development simply continues from `next`.

## 6. GitHub Actions

`.github/workflows/ci.yml` runs for pushes and pull requests involving `main` or `next`, for release tags, and on manual dispatch.

Frontend CI performs:

```text
pnpm install --frozen-lockfile
generated-file drift check
Biome lint
Vitest unit tests
TypeScript checks + Vite production build
bundle-size / code-splitting budgets
branch/release invariant checks
```

Tag pushes additionally upload the complete `dokuwiki-plugin/metcomponents/` directory (PHP integration plus built `dist/`) as a GitHub Actions artifact named after the tag.

PHP CI uses PHP 8.2 (matching the repository's local DokuWiki Docker image) and runs `php -l` against every top-level plugin PHP file. `dokuwiki-plugin/metcomponents/test-syntax.php` is not run by CI yet because it explicitly requires a real DokuWiki installation path; provisioning a real DokuWiki integration job remains Phase 8 work rather than replacing that test with a fake environment.

No GitHub Actions workflow contains SSH credentials, rsync, SCP, or a production deployment step.

## 7. Production deployment

Release creation and production deployment are deliberately separate operations.

A release answers: "what exact source/version is approved?"

Deployment answers: "put that approved release onto the University server."

Continue using the institution-compatible manual SSH replacement procedure for deployment. GitHub Actions must never deploy to either production site.

For maximum reproducibility, deploy the complete `dokuwiki-plugin/metcomponents/` built from the release tag (the tag CI run stores the complete plugin as an Actions artifact), not an arbitrary working-tree build.

## 8. Rollback

Never move or recreate an old release tag. To recover an earlier production version, select the existing immutable tag, for example:

```bash
git show v0.1.0
```

Then build/deploy that exact tag from a temporary worktree or clean checkout rather than moving `main` backward by force:

```bash
git worktree add --detach ../met-components-rollback v0.1.0
cd ../met-components-rollback
corepack enable
pnpm install --frozen-lockfile
pnpm run check
```

Deploy that worktree's complete `dokuwiki-plugin/metcomponents/` using the normal manual server procedure. The Git history remains intact and still records which release is newest even when production has temporarily been rolled back operationally.

## 9. Branch protection

At minimum, configure GitHub so `main` and `next` cannot be force-pushed or deleted accidentally.

Do not enable a rule that unconditionally forbids your release process from fast-forwarding `main`: `pnpm run release` deliberately performs that promotion itself. If repository policy later requires every `main` update to arrive through a pull request with pre-merge status checks, change the release architecture to a release-PR workflow rather than adding bypass flags to this script.

## Plugin manifest authority

`package.json` is the metadata authority, including `author`, `homepage`,
`description`, and the DokuWiki-specific `dokuwiki.base` / `dokuwiki.name`.
The package version is controlled by Changesets; the immutable Git tag identifies
released source. No extra metadata configuration file or plugin version key exists.

The generator's check mode uses the manifest's committed date as historical state:

```bash
pnpm run plugin-info:check
```

A release writes metadata only after Changesets has advanced the version, using
one explicitly supplied UTC date, before full validation and publication:

```text
node scripts/generate-plugin-info.mjs --write --date YYYY-MM-DD
```

For a reviewed static-metadata correction before release, preserve the already
committed date when explicitly regenerating the manifest. Never substitute today's
date during ordinary builds or CI. Invalid dates/configuration, duplicate dates,
unsupported fields, and static/formatting drift fail validation.

The manifest remains tracked. The existing pre-publication rollback resets it
along with package/version/changelog changes to the clean starting commit. A real
release must not be run merely to test this metadata change.

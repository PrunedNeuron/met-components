# Changesets

This directory stores unreleased, human-reviewed release intent.

## When to add a Changeset

Add a Changeset when a change affects anything users or wiki authors can
observe or depend on, including:

- public component APIs;
- custom-element attributes, properties, or events;
- rendered behavior;
- DokuWiki syntax or compatibility;
- runtime configuration;
- backward compatibility;
- bug fixes worth mentioning in release notes.

Run:

```bash
pnpm run changeset
```

Choose the appropriate Semantic Versioning impact:

- `patch` - backward-compatible fix;
- `minor` - backward-compatible capability;
- `major` - breaking API, syntax, compatibility, or behavior change.

Write the summary for users of the component system, not as an implementation
note. Commit the generated `.changeset/*.md` file with the change it describes.

## When not to add one

Documentation-only changes, tests, CI/tooling changes, and internal refactors
normally do not need a Changeset unless they materially affect the distributed
plugin or deserve a release note.

The PR review process should report release impact but intentionally does not
block merges merely because a Changeset is absent. Use
`pnpm run changeset:empty` only when an explicit no-release record is useful;
it is not required to satisfy the advisory status.

## Ownership

Changesets owns:

- release intent;
- the combined Semantic Versioning bump;
- `package.json` version updates;
- `CHANGELOG.md` generation.

Changesets does not own:

- Git tags;
- GitHub Releases;
- production deployment.

Those are handled by `scripts/release.mjs` and GitHub Actions.

Never edit `package.json`'s version or generated `CHANGELOG.md` release sections
by hand.

## Release

Preview the next release with:

```bash
pnpm run release:preflight
```

Publish it with:

```bash
pnpm run release
```

The release command creates one signed release-preparation commit and a
temporary versioned candidate branch. It requires the full GitHub CI suite and
the aggregate `CI gate` to pass for that exact commit, creates and verifies a
signed annotated release tag, then atomically advances `main`, `next`, and the
tag to the validated commit. University deployment remains manual.

See [`docs/RELEASING.md`](../docs/RELEASING.md) for the complete procedure.

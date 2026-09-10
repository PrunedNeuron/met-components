# Changesets

This directory contains unreleased, human-reviewed versioning intent.

For every public/API/behavior change that should appear in a release, run:

```bash
pnpm run changeset
```

Choose `patch`, `minor`, or `major` according to Semantic Versioning and write a
short user-facing summary. Commit the generated `.changeset/*.md` file together
with the change it describes.

Do not edit `package.json`'s version or `CHANGELOG.md` by hand. `pnpm run release`
consumes all pending changesets, computes the combined version bump, updates the
version/changelog, validates the project, creates the release commit and tag, and
atomically promotes that exact commit to `main` and `next`.

See `RELEASING.md` for the complete branch, release, rollback, and bootstrap
procedure.

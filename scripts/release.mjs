#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import process from "node:process";

const RELEASE_BRANCH = "next";
const PRODUCTION_BRANCH = "main";
const REMOTE = "origin";
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function command(commandName, args = [], options = {}) {
  const printable = [commandName, ...args].join(" ");
  console.log(`\n> ${printable}`);
  return execFileSync(commandName, args, {
    cwd: process.cwd(),
    encoding: options.capture ? "utf8" : undefined,
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
  })?.trim();
}

function capture(commandName, args = []) {
  return command(commandName, args, { capture: true });
}

function git(args, options = {}) {
  return command("git", args, options);
}

function gitCapture(args) {
  return capture("git", args);
}

function readPackage() {
  return JSON.parse(readFileSync("package.json", "utf8"));
}

function fail(message) {
  throw new Error(message);
}

function refExists(ref) {
  try {
    execFileSync("git", ["show-ref", "--verify", "--quiet", ref], {
      cwd: process.cwd(),
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function commitForTag(tag) {
  if (!refExists(`refs/tags/${tag}`)) return null;
  return gitCapture(["rev-list", "-n", "1", tag]);
}

function parseStableSemver(version) {
  const match = SEMVER_RE.exec(version);
  if (!match) {
    fail(
      `expected a stable MAJOR.MINOR.PATCH version, got ${JSON.stringify(version)}`,
    );
  }
  return match.slice(1).map(Number);
}

function compareSemver(left, right) {
  const a = parseStableSemver(left);
  const b = parseStableSemver(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return Math.sign(a[index] - b[index]);
  }
  return 0;
}

function verifyCleanWorkingTree() {
  const status = gitCapture([
    "status",
    "--porcelain=v1",
    "--untracked-files=all",
  ]);
  if (status !== "") {
    fail(
      "working tree is not clean; commit or stash every change before releasing",
    );
  }
}

function verifyRemoteBranch(ref) {
  if (!refExists(ref)) fail(`${ref} does not exist after fetching ${REMOTE}`);
}

function isAncestor(ancestor, descendant) {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", ancestor, descendant], {
      cwd: process.cwd(),
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function deleteLocalTagIfCreated(tag, createdTag) {
  if (!createdTag || !tag || !refExists(`refs/tags/${tag}`)) return;

  try {
    git(["tag", "--delete", tag]);
  } catch (error) {
    console.error(
      `Warning: could not delete local tag ${tag} during rollback.`,
    );
    console.error(error instanceof Error ? error.message : String(error));
  }
}

function restoreStartState(startHead, tag, createdTag) {
  console.error(
    "\nRelease did not reach the remote. Restoring the clean pre-release state...",
  );

  deleteLocalTagIfCreated(tag, createdTag);

  try {
    git(["reset", "--hard", startHead]);
    git(["clean", "-fd"]);
  } catch (error) {
    console.error(
      "Automatic rollback failed. Inspect the repository before continuing.",
    );
    console.error(error instanceof Error ? error.message : String(error));
  }
}

function main() {
  const branch = gitCapture(["branch", "--show-current"]);

  if (branch !== RELEASE_BRANCH) {
    fail(
      `release must be run from ${RELEASE_BRANCH}; current branch is ${branch || "detached HEAD"}`,
    );
  }

  verifyCleanWorkingTree();

  const startHead = gitCapture(["rev-parse", "HEAD"]);
  const oldVersion = readPackage().version;

  parseStableSemver(oldVersion);

  let newTag = null;
  let createdTag = false;
  let published = false;

  try {
    git(["fetch", "--prune", "--tags", REMOTE]);

    const remoteNextRef = `refs/remotes/${REMOTE}/${RELEASE_BRANCH}`;
    const remoteMainRef = `refs/remotes/${REMOTE}/${PRODUCTION_BRANCH}`;

    verifyRemoteBranch(remoteNextRef);
    verifyRemoteBranch(remoteMainRef);

    const remoteNext = gitCapture(["rev-parse", remoteNextRef]);

    if (remoteNext !== startHead) {
      fail(
        `${RELEASE_BRANCH} must be fully pushed before release; local HEAD differs from ${REMOTE}/${RELEASE_BRANCH}`,
      );
    }

    if (!isAncestor(remoteMainRef, startHead)) {
      fail(
        `${REMOTE}/${PRODUCTION_BRANCH} is not an ancestor of ${RELEASE_BRANCH}; resolve the divergence first`,
      );
    }

    const expectedCurrentTag = `v${oldVersion}`;
    const currentTagCommit = commitForTag(expectedCurrentTag);
    const remoteMain = gitCapture(["rev-parse", remoteMainRef]);

    if (currentTagCommit !== remoteMain) {
      fail(
        `${REMOTE}/${PRODUCTION_BRANCH} must be exactly tagged ${expectedCurrentTag} before releasing; see RELEASING.md bootstrap instructions`,
      );
    }

    console.log(
      `\nPreparing release from ${RELEASE_BRANCH} (${oldVersion})...`,
    );

    command("pnpm", ["run", "changeset:status"]);
    command("pnpm", ["run", "changeset:version"]);

    const newVersion = readPackage().version;

    parseStableSemver(newVersion);

    if (compareSemver(newVersion, oldVersion) <= 0) {
      fail(
        `Changesets did not produce a newer version (${oldVersion} -> ${newVersion}); add an unreleased changeset first`,
      );
    }

    newTag = `v${newVersion}`;

    if (refExists(`refs/tags/${newTag}`)) {
      fail(`tag ${newTag} already exists`);
    }

    // Determine the UTC release date once, after versioning and before validation.
    // This tracked manifest is covered by restoreStartState's reset on failure.
    const releaseDate = new Date().toISOString().slice(0, 10);

    command("node", [
      "scripts/generate-plugin-info.mjs",
      "--write",
      "--date",
      releaseDate,
    ]);

    console.log(`\nValidating release ${oldVersion} -> ${newVersion}...`);

    command("pnpm", ["run", "check"]);

    git(["add", "--all"]);

    const staged = gitCapture(["diff", "--cached", "--name-only"]);

    if (staged === "") {
      fail("versioning produced no files to commit");
    }

    git(["commit", "--message", `chore(release): ${newTag}`]);

    // Create a signed annotated release tag. This uses Git's configured
    // signing backend and signing key, just like signed commits.
    git(["tag", "--sign", newTag, "--message", `Release ${newTag}`]);
    createdTag = true;

    // Verify the tag signature before anything is published remotely.
    // If verification fails, the normal rollback path deletes the local
    // tag and restores the pre-release state.
    git(["verify-tag", newTag]);

    const releaseCommit = gitCapture(["rev-parse", "HEAD"]);
    const taggedCommit = commitForTag(newTag);

    if (taggedCommit !== releaseCommit) {
      fail(`${newTag} does not resolve to the release commit`);
    }

    console.log(`\nPublishing ${newTag} atomically...`);

    git([
      "push",
      "--atomic",
      REMOTE,
      `HEAD:refs/heads/${PRODUCTION_BRANCH}`,
      `HEAD:refs/heads/${RELEASE_BRANCH}`,
      `refs/tags/${newTag}:refs/tags/${newTag}`,
    ]);

    published = true;

    // Keep the ordinary local main branch useful without ever checking it out.
    // This can fail if main is checked out in another worktree; that is harmless
    // because the remote release has already completed atomically.
    try {
      git(["branch", "--force", PRODUCTION_BRANCH, releaseCommit]);
    } catch {
      console.warn(
        `\nWarning: could not move local ${PRODUCTION_BRANCH}; ${REMOTE}/${PRODUCTION_BRANCH} is correct.`,
      );
    }

    console.log(`\nReleased ${newTag} successfully.`);

    console.log(
      `${PRODUCTION_BRANCH}, ${RELEASE_BRANCH}, and ${newTag} now identify commit ${releaseCommit}.`,
    );

    console.log(
      "GitHub Actions will validate the pushed release; production deployment remains manual.",
    );
  } catch (error) {
    if (!published) {
      restoreStartState(startHead, newTag, createdTag);
    }

    throw error;
  }
}

try {
  main();
} catch (error) {
  console.error(
    `\nRelease aborted: ${error instanceof Error ? error.message : String(error)}`,
  );

  process.exitCode = 1;
}

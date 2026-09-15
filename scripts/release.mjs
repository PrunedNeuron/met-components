#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";

const RELEASE_BRANCH = "next";
const PRODUCTION_BRANCH = "main";
const REMOTE = "origin";
const CI_WORKFLOW = "ci.yml";
const RELEASE_CANDIDATE_PREFIX = "release/";
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const POLL_INTERVAL_MS = 2_000;
const CI_DISCOVERY_TIMEOUT_MS = 6 * 60 * 1_000;

const preflightOnly = process.argv.includes("--preflight");
const unexpectedArgs = process.argv
  .slice(2)
  .filter((arg) => arg !== "--preflight");

if (unexpectedArgs.length > 0) {
  throw new Error(`unknown release arguments: ${unexpectedArgs.join(" ")}`);
}

function printableCommand(commandName, args) {
  return [commandName, ...args]
    .map((part) => (/\s/.test(part) ? JSON.stringify(part) : part))
    .join(" ");
}

function command(commandName, args = [], options = {}) {
  if (!options.quiet) {
    console.log(`\n> ${printableCommand(commandName, args)}`);
  }

  return execFileSync(commandName, args, {
    cwd: process.cwd(),
    encoding: options.capture ? "utf8" : undefined,
    stdio: options.capture ? ["ignore", "pipe", "inherit"] : "inherit",
  })?.trim();
}

function capture(commandName, args = [], options = {}) {
  return command(commandName, args, { ...options, capture: true });
}

function git(args, options = {}) {
  return command("git", args, options);
}

function gitCapture(args) {
  return capture("git", args);
}

function fail(message) {
  throw new Error(message);
}

function readPackage() {
  return JSON.parse(readFileSync("package.json", "utf8"));
}

function parseStableSemver(version) {
  if (!SEMVER_RE.test(version)) {
    fail(
      `expected a stable MAJOR.MINOR.PATCH version, got ${JSON.stringify(version)}`,
    );
  }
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
  if (!refExists(ref)) {
    fail(`${ref} does not exist after fetching ${REMOTE}`);
  }
}

function remoteBranchExists(branch) {
  return (
    capture("git", [
      "ls-remote",
      "--heads",
      REMOTE,
      `refs/heads/${branch}`,
    ]) !== ""
  );
}

function verifyPackageManager(pkg) {
  const expected = pkg.packageManager;

  if (!expected?.startsWith("pnpm@")) {
    fail("package.json must declare an exact pnpm packageManager version");
  }

  const actual = capture("pnpm", ["--version"]);
  const expectedVersion = expected.slice("pnpm@".length);

  if (actual !== expectedVersion) {
    fail(`expected pnpm ${expectedVersion}, found pnpm ${actual}`);
  }
}

function readRemotePackageVersion(ref) {
  const packageText = gitCapture(["show", `${ref}:package.json`]);
  return JSON.parse(packageText).version;
}

function getChangesetsPlan(packageName) {
  const tempDir = mkdtempSync(join(tmpdir(), "met-components-release-"));
  const statusPath = join(tempDir, "changesets-status.json");

  try {
    command("pnpm", [
      "run",
      "changeset:status",
      "--",
      "--output",
      statusPath,
    ]);

    const status = JSON.parse(readFileSync(statusPath, "utf8"));
    const releases = status.releases ?? [];
    const release = releases.find((entry) => entry.name === packageName);

    if (!release) {
      fail(
        `no pending release for ${packageName}; add at least one non-empty Changeset first`,
      );
    }

    if (releases.length !== 1) {
      fail(`expected exactly one package release, got ${releases.length}`);
    }

    parseStableSemver(release.newVersion);

    return {
      type: release.type,
      newVersion: release.newVersion,
      changesetCount: release.changesets?.length ?? status.changesets?.length ?? 0,
    };
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function verifySigning(startHead) {
  const testTag = `release-signing-test-${Date.now()}-${process.pid}`;
  let created = false;

  try {
    git([
      "tag",
      "--sign",
      testTag,
      startHead,
      "--message",
      "Release signing test",
    ]);
    created = true;
    git(["verify-tag", testTag]);
  } finally {
    if (created && refExists(`refs/tags/${testTag}`)) {
      try {
        git(["tag", "--delete", testTag]);
      } catch (error) {
        console.warn(`Warning: could not delete temporary tag ${testTag}.`);
        console.warn(error instanceof Error ? error.message : String(error));
      }
    }
  }
}

function getLatestCiRun({ branch, sha }) {
  const raw = capture("gh", [
    "run",
    "list",
    "--workflow",
    CI_WORKFLOW,
    "--branch",
    branch,
    "--commit",
    sha,
    "--event",
    "push",
    "--limit",
    "10",
    "--json",
    "databaseId,status,conclusion,headSha,url,createdAt",
  ]);

  const runs = JSON.parse(raw || "[]");
  return runs.find((run) => run.headSha === sha) ?? null;
}

function requireSuccessfulCi(branch, sha) {
  let run = getLatestCiRun({ branch, sha });

  if (!run) {
    fail(`no CI push run found for ${branch}@${sha}`);
  }

  if (run.status !== "completed") {
    console.log(`\nWaiting for CI on ${branch}@${sha}...`);
    command("gh", ["run", "watch", String(run.databaseId), "--exit-status"]);
    run = getLatestCiRun({ branch, sha });
  }

  if (!run || run.status !== "completed" || run.conclusion !== "success") {
    fail(
      `CI for ${branch}@${sha} did not succeed${run?.url ? `: ${run.url}` : ""}`,
    );
  }

  return run;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function discoverCandidateCiRun(branch, sha) {
  const deadline = Date.now() + CI_DISCOVERY_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const run = getLatestCiRun({ branch, sha });
    if (run) return run;
    await sleep(POLL_INTERVAL_MS);
  }

  fail(`timed out waiting for GitHub Actions to register CI for ${branch}@${sha}`);
}

function deleteRemoteCandidate(branch) {
  if (!remoteBranchExists(branch)) return;

  try {
    git(["push", REMOTE, "--delete", branch]);
  } catch (error) {
    console.warn(`Warning: could not delete remote candidate branch ${branch}.`);
    console.warn(error instanceof Error ? error.message : String(error));
  }
}

function deleteLocalTagIfCreated(tag, createdTag) {
  if (!createdTag || !tag || !refExists(`refs/tags/${tag}`)) return;

  try {
    git(["tag", "--delete", tag]);
  } catch (error) {
    console.warn(`Warning: could not delete local tag ${tag} during rollback.`);
    console.warn(error instanceof Error ? error.message : String(error));
  }
}

function remoteReleasePublished(tag, releaseCommit) {
  if (!tag || !releaseCommit) return false;

  try {
    git(["fetch", "--prune", "--tags", REMOTE]);

    const main = gitCapture(["rev-parse", `${REMOTE}/${PRODUCTION_BRANCH}`]);
    const next = gitCapture(["rev-parse", `${REMOTE}/${RELEASE_BRANCH}`]);
    const tagged = commitForTag(tag);

    return main === releaseCommit && next === releaseCommit && tagged === releaseCommit;
  } catch {
    return false;
  }
}

function restoreStartState(
  startHead,
  tag,
  createdTag,
  candidateBranch,
  candidatePushed,
) {
  console.error(
    "\nRelease was not published. Restoring the clean pre-release state...",
  );

  deleteLocalTagIfCreated(tag, createdTag);

  if (candidatePushed && candidateBranch) {
    deleteRemoteCandidate(candidateBranch);
  }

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

function preflight({ verifySignature = true } = {}) {
  const branch = gitCapture(["branch", "--show-current"]);

  if (branch !== RELEASE_BRANCH) {
    fail(
      `release must be run from ${RELEASE_BRANCH}; current branch is ${branch || "detached HEAD"}`,
    );
  }

  verifyCleanWorkingTree();
  command("gh", ["auth", "status"]);
  git(["fetch", "--prune", "--tags", REMOTE]);

  const pkg = readPackage();
  verifyPackageManager(pkg);

  const startHead = gitCapture(["rev-parse", "HEAD"]);
  const remoteNextRef = `refs/remotes/${REMOTE}/${RELEASE_BRANCH}`;
  const remoteMainRef = `refs/remotes/${REMOTE}/${PRODUCTION_BRANCH}`;

  verifyRemoteBranch(remoteNextRef);
  verifyRemoteBranch(remoteMainRef);

  const remoteNext = gitCapture(["rev-parse", remoteNextRef]);
  const remoteMain = gitCapture(["rev-parse", remoteMainRef]);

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

  const oldVersion = pkg.version;
  parseStableSemver(oldVersion);

  const mainVersion = readRemotePackageVersion(remoteMainRef);
  if (mainVersion !== oldVersion) {
    fail(
      `${RELEASE_BRANCH} package version ${oldVersion} must equal released ${PRODUCTION_BRANCH} version ${mainVersion}`,
    );
  }

  const currentTag = `v${oldVersion}`;
  if (!refExists(`refs/tags/${currentTag}`)) {
    fail(`current release tag ${currentTag} does not exist`);
  }

  if (gitCapture(["cat-file", "-t", `refs/tags/${currentTag}`]) !== "tag") {
    fail(`${currentTag} must be an annotated tag`);
  }

  if (commitForTag(currentTag) !== remoteMain) {
    fail(`${REMOTE}/${PRODUCTION_BRANCH} must be exactly tagged ${currentTag}`);
  }

  const plan = getChangesetsPlan(pkg.name);
  const newTag = `v${plan.newVersion}`;
  const candidateBranch = `${RELEASE_CANDIDATE_PREFIX}${newTag}`;

  if (refExists(`refs/tags/${newTag}`)) {
    fail(`tag ${newTag} already exists`);
  }

  if (remoteBranchExists(candidateBranch)) {
    fail(
      `remote candidate branch ${candidateBranch} already exists; inspect or delete the stale candidate first`,
    );
  }

  const sourceCi = requireSuccessfulCi(RELEASE_BRANCH, startHead);

  if (verifySignature) {
    verifySigning(startHead);
  }

  console.log("\nRelease preflight passed:");
  console.log(`  source:             ${RELEASE_BRANCH}@${startHead}`);
  console.log(`  current release:    ${currentTag}`);
  console.log(`  pending bump:       ${plan.type}`);
  console.log(`  planned release:    ${newTag}`);
  console.log(`  pending changesets: ${plan.changesetCount}`);
  console.log(`  source CI:          ${sourceCi.url}`);
  console.log(`  candidate branch:   ${candidateBranch}`);

  return {
    oldVersion,
    newVersion: plan.newVersion,
    newTag,
    candidateBranch,
    startHead,
    remoteMain,
  };
}

async function release() {
  const context = preflight();
  let candidatePushed = false;
  let createdTag = false;
  let releaseCommit = null;
  let published = false;

  try {
    console.log(`\nPreparing ${context.newTag} locally...`);
    command("pnpm", ["run", "changeset:version"]);

    const actualVersion = readPackage().version;
    if (actualVersion !== context.newVersion) {
      fail(
        `Changesets produced ${actualVersion}; preflight expected ${context.newVersion}`,
      );
    }

    const releaseDate = new Date().toISOString().slice(0, 10);
    command("node", [
      "scripts/generate-plugin-info.mjs",
      "--write",
      "--date",
      releaseDate,
    ]);
    command("pnpm", ["run", "check:plugin-info"]);

    git(["add", "--all"]);

    const staged = gitCapture(["diff", "--cached", "--name-only"]);
    if (staged === "") {
      fail("release preparation produced no files to commit");
    }

    git([
      "commit",
      "--gpg-sign",
      "--message",
      `chore(release): ${context.newTag}`,
    ]);
    git(["verify-commit", "HEAD"]);

    releaseCommit = gitCapture(["rev-parse", "HEAD"]);
    if (gitCapture(["rev-parse", "HEAD^"]) !== context.startHead) {
      fail(
        "release candidate must be exactly one commit on top of the validated next commit",
      );
    }

    console.log(
      `\nPublishing temporary release candidate ${context.candidateBranch}...`,
    );
    git([
      "push",
      REMOTE,
      `HEAD:refs/heads/${context.candidateBranch}`,
    ]);
    candidatePushed = true;

    const ciRun = await discoverCandidateCiRun(
      context.candidateBranch,
      releaseCommit,
    );

    console.log("\nValidating the exact release candidate in GitHub Actions:");
    console.log(ciRun.url);
    command("gh", ["run", "watch", String(ciRun.databaseId), "--exit-status"]);

    const successfulCandidateRun = getLatestCiRun({
      branch: context.candidateBranch,
      sha: releaseCommit,
    });

    if (
      !successfulCandidateRun ||
      successfulCandidateRun.status !== "completed" ||
      successfulCandidateRun.conclusion !== "success"
    ) {
      fail("release-candidate CI did not finish successfully");
    }

    console.log(
      "\nCandidate CI passed. Re-checking remote state before publication...",
    );
    git(["fetch", "--prune", "--tags", REMOTE]);

    const latestRemoteNext = gitCapture([
      "rev-parse",
      `${REMOTE}/${RELEASE_BRANCH}`,
    ]);
    const latestRemoteMain = gitCapture([
      "rev-parse",
      `${REMOTE}/${PRODUCTION_BRANCH}`,
    ]);
    const remoteCandidate = gitCapture([
      "rev-parse",
      `${REMOTE}/${context.candidateBranch}`,
    ]);

    if (latestRemoteNext !== context.startHead) {
      fail(
        `${REMOTE}/${RELEASE_BRANCH} moved while the candidate was validating; restart from the new tip`,
      );
    }

    if (latestRemoteMain !== context.remoteMain) {
      fail(
        `${REMOTE}/${PRODUCTION_BRANCH} moved while the candidate was validating; restart the release`,
      );
    }

    if (remoteCandidate !== releaseCommit) {
      fail("the remote release-candidate branch moved unexpectedly");
    }

    git([
      "tag",
      "--sign",
      context.newTag,
      "--message",
      `Release ${context.newTag}`,
    ]);
    createdTag = true;
    git(["verify-tag", context.newTag]);

    if (commitForTag(context.newTag) !== releaseCommit) {
      fail(`${context.newTag} does not resolve to the validated release commit`);
    }

    console.log(`\nPublishing ${context.newTag} atomically...`);
    git([
      "push",
      "--atomic",
      REMOTE,
      `HEAD:refs/heads/${PRODUCTION_BRANCH}`,
      `HEAD:refs/heads/${RELEASE_BRANCH}`,
      `refs/tags/${context.newTag}:refs/tags/${context.newTag}`,
    ]);
    published = true;

    deleteRemoteCandidate(context.candidateBranch);

    try {
      git(["branch", "--force", PRODUCTION_BRANCH, releaseCommit]);
    } catch {
      console.warn(
        `\nWarning: could not move local ${PRODUCTION_BRANCH}; the remote release is correct.`,
      );
    }

    console.log(`\nReleased ${context.newTag} successfully.`);
    console.log(
      `${PRODUCTION_BRANCH}, ${RELEASE_BRANCH}, and ${context.newTag} now identify ${releaseCommit}.`,
    );
    console.log(
      "Tag CI will rebuild the distributable and publish the immutable GitHub Release.",
    );
  } catch (error) {
    if (!published && remoteReleasePublished(context.newTag, releaseCommit)) {
      published = true;
      console.error(
        "\nThe client reported an error, but the complete atomic release is present on the remote.",
      );
      deleteRemoteCandidate(context.candidateBranch);
    }

    if (!published) {
      restoreStartState(
        context.startHead,
        context.newTag,
        createdTag,
        context.candidateBranch,
        candidatePushed,
      );
    }

    throw error;
  }
}

try {
  if (preflightOnly) {
    preflight();
  } else {
    await release();
  }
} catch (error) {
  console.error(
    `\nRelease aborted: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}

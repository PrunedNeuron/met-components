#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const RELEASE_BRANCH = "next";
const PRODUCTION_BRANCH = "main";
const REMOTE = "origin";
const CI_WORKFLOW = "ci.yml";
const CI_WORKFLOW_NAME = "CI";
const CI_GATE_NAME = "CI gate";
const RELEASE_CANDIDATE_PREFIX = "release/";
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const POLL_INTERVAL_MS = 2_000;
const CI_DISCOVERY_TIMEOUT_MS = 6 * 60 * 1_000;

/**
 * @param {string} commandName
 * @param {readonly string[]} args
 */
function printableCommand(commandName, args) {
  return [commandName, ...args]
    .map((part) => (/\s/.test(part) ? JSON.stringify(part) : part))
    .join(" ");
}

/**
 * Runs a command, echoing it unless `quiet`. With `capture`, returns its
 * trimmed stdout; otherwise output goes to the terminal.
 * @param {string} commandName
 * @param {readonly string[]} [args]
 * @param {{ quiet?: boolean, capture?: boolean }} [options]
 * @returns {string | undefined}
 */
function command(commandName, args = [], options = {}) {
  if (!options.quiet) {
    console.log(`\n> ${printableCommand(commandName, args)}`);
  }

  // A string when captured (utf8); nothing to read otherwise.
  const output = /** @type {string | null} */ (
    execFileSync(commandName, args, {
      cwd: process.cwd(),
      encoding: options.capture ? "utf8" : undefined,
      stdio: options.capture ? ["ignore", "pipe", "inherit"] : "inherit",
    })
  );
  return output?.trim();
}

/**
 * @param {string} commandName
 * @param {readonly string[]} [args]
 * @param {{ quiet?: boolean }} [options]
 * @returns {string}
 */
function capture(commandName, args = [], options = {}) {
  return command(commandName, args, { ...options, capture: true }) ?? "";
}

/**
 * @param {readonly string[]} args
 * @param {{ quiet?: boolean, capture?: boolean }} [options]
 */
function git(args, options = {}) {
  return command("git", args, options);
}

/** @param {readonly string[]} args */
function gitCapture(args) {
  return capture("git", args);
}

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  throw new Error(message);
}

function readPackage() {
  return JSON.parse(readFileSync("package.json", "utf8"));
}

/**
 * @param {string} version
 * @returns {number[]}
 */
export function parseStableSemver(version) {
  const match = SEMVER_RE.exec(version);
  if (!match) {
    fail(
      `expected a stable MAJOR.MINOR.PATCH version, got ${JSON.stringify(version)}`,
    );
  }
  return match.slice(1).map(Number);
}

/**
 * @param {string} left
 * @param {string} right
 */
export function compareStableSemver(left, right) {
  const leftParts = parseStableSemver(left);
  const rightParts = parseStableSemver(right);

  for (let index = 0; index < leftParts.length; index += 1) {
    if (leftParts[index] !== rightParts[index]) {
      return Math.sign(leftParts[index] - rightParts[index]);
    }
  }

  return 0;
}

/** @param {string} version */
export function candidateBranchForVersion(version) {
  parseStableSemver(version);
  return `${RELEASE_CANDIDATE_PREFIX}v${version}`;
}

/** @param {string} content */
export function normalizeGeneratedChangelog(content) {
  return content.replace(/^[\t ]+(?=\r?$)/gm, "");
}

function normalizeGeneratedChangelogFile() {
  const changelogPath = "CHANGELOG.md";
  const generated = readFileSync(changelogPath, "utf8");
  const normalized = normalizeGeneratedChangelog(generated);

  if (normalized !== generated) {
    writeFileSync(changelogPath, normalized);
  }
}

/** @param {string} ref */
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

/** @param {string} tag */
function commitForTag(tag) {
  if (!refExists(`refs/tags/${tag}`)) return null;
  return gitCapture(["rev-list", "-n", "1", tag]);
}

/**
 * @param {string} ancestor
 * @param {string} descendant
 */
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

/** @param {string} ref */
function verifyRemoteBranch(ref) {
  if (!refExists(ref)) {
    fail(`${ref} does not exist after fetching ${REMOTE}`);
  }
}

/** @param {string} branch */
function remoteBranchExists(branch) {
  return (
    capture("git", ["ls-remote", "--heads", REMOTE, `refs/heads/${branch}`]) !==
    ""
  );
}

/** @param {{ packageManager?: string }} pkg */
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

/** @param {string} ref */
function readRemotePackageVersion(ref) {
  const packageText = gitCapture(["show", `${ref}:package.json`]);
  return JSON.parse(packageText).version;
}

/**
 * @param {any} status parsed `changeset status --output` JSON - validated here
 * @param {string} packageName
 * @param {string} oldVersion
 */
export function parseChangesetsPlan(status, packageName, oldVersion) {
  if (!status || typeof status !== "object" || Array.isArray(status)) {
    fail("Changesets status must be a JSON object");
  }

  const releases = status.releases;
  if (!Array.isArray(releases) || releases.length !== 1) {
    fail(
      `expected exactly one package release, got ${Array.isArray(releases) ? releases.length : 0}`,
    );
  }

  const release = releases[0];
  if (release?.name !== packageName) {
    fail(`Changesets planned a release for an unexpected package`);
  }
  if (!["patch", "minor", "major"].includes(release.type)) {
    fail(`Changesets planned an invalid release type`);
  }
  if (release.oldVersion !== oldVersion) {
    fail(
      `Changesets expected current version ${release.oldVersion}; package.json contains ${oldVersion}`,
    );
  }

  parseStableSemver(oldVersion);
  parseStableSemver(release.newVersion);
  if (compareStableSemver(release.newVersion, oldVersion) <= 0) {
    fail(
      `Changesets must produce a newer version (${oldVersion} -> ${release.newVersion})`,
    );
  }

  if (!Array.isArray(release.changesets) || release.changesets.length === 0) {
    fail(
      `no meaningful pending Changeset produces a release for ${packageName}`,
    );
  }

  const changesets = status.changesets;
  if (!Array.isArray(changesets)) {
    fail("Changesets status is missing its changesets list");
  }

  const changesetsById = new Map();
  for (const changeset of changesets) {
    const id = changeset?.id;
    if (typeof id !== "string" || !/^[a-z0-9-]+$/.test(id)) {
      fail(`pending Changeset has an invalid identifier`);
    }
    if (
      typeof changeset.summary !== "string" ||
      changeset.summary.trim() === ""
    ) {
      fail(`pending Changeset ${JSON.stringify(id)} has no meaningful summary`);
    }
    if (changesetsById.has(id)) {
      fail(`pending Changeset ${JSON.stringify(id)} is duplicated`);
    }
    changesetsById.set(id, changeset);
  }

  /** @type {Record<string, number>} */
  const releaseTypeRank = { patch: 0, minor: 1, major: 2 };
  let highestChangesetType = "patch";
  for (const id of release.changesets) {
    const changeset = changesetsById.get(id);
    const packageRelease = changeset?.releases?.find(
      (/** @type {any} */ entry) => entry?.name === packageName,
    );
    if (
      !packageRelease ||
      !Object.hasOwn(releaseTypeRank, packageRelease.type)
    ) {
      fail(
        `pending Changeset ${JSON.stringify(id)} disagrees with the release plan`,
      );
    }
    if (
      releaseTypeRank[packageRelease.type] >
      releaseTypeRank[highestChangesetType]
    ) {
      highestChangesetType = packageRelease.type;
    }
  }

  if (highestChangesetType !== release.type) {
    fail(`pending Changeset impacts disagree with the combined release type`);
  }

  return {
    type: release.type,
    newVersion: release.newVersion,
    changesetIds: [...changesetsById.keys()],
    changesetCount: changesetsById.size,
  };
}

/**
 * @param {string} packageName
 * @param {string} oldVersion
 */
function getChangesetsPlan(packageName, oldVersion) {
  const tempDir = mkdtempSync(join(tmpdir(), "met-components-release-"));
  const statusPath = join(tempDir, "changesets-status.json");

  try {
    command("pnpm", ["run", "changeset:status", "--output", statusPath]);

    const status = JSON.parse(readFileSync(statusPath, "utf8"));
    return parseChangesetsPlan(status, packageName, oldVersion);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

/** @param {string} startHead */
function verifySigning(startHead) {
  const testTag = `release-signing-test-${Date.now()}-${process.pid}`;

  try {
    git([
      "tag",
      "--sign",
      testTag,
      startHead,
      "--message",
      "Release signing test",
    ]);
    git(["verify-tag", testTag]);
  } finally {
    if (refExists(`refs/tags/${testTag}`)) {
      git(["tag", "--delete", testTag]);
    }
    if (refExists(`refs/tags/${testTag}`)) {
      fail(`temporary signing-test tag ${testTag} could not be removed`);
    }
  }
}

/**
 * A GitHub Actions run as `gh run list/view --json` reports it.
 * @typedef {{ databaseId: number, status?: string, conclusion?: string, event?: string, headBranch?: string, headSha?: string, url?: string, createdAt?: string, workflowName?: string, jobs?: { name: string, status?: string, conclusion?: string }[] }} CiRun
 */

/**
 * @param {unknown} runs
 * @param {{ branch: string, sha: string }} target
 * @returns {CiRun | null}
 */
export function selectCiRun(runs, { branch, sha }) {
  if (!Array.isArray(runs)) {
    fail("GitHub Actions returned an invalid run list");
  }

  return (
    runs
      .filter(
        (/** @type {CiRun} */ run) =>
          run?.event === "push" &&
          run.headBranch === branch &&
          run.headSha === sha &&
          run.workflowName === CI_WORKFLOW_NAME,
      )
      .sort((/** @type {CiRun} */ left, /** @type {CiRun} */ right) => {
        const timeDifference =
          Date.parse(right.createdAt ?? "") - Date.parse(left.createdAt ?? "");
        return timeDifference || right.databaseId - left.databaseId;
      })[0] ?? null
  );
}

/** @param {{ branch: string, sha: string }} target */
function findCiRun({ branch, sha }) {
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
    "databaseId,status,conclusion,event,headBranch,headSha,url,createdAt,workflowName",
  ]);

  const runs = JSON.parse(raw || "[]");
  return selectCiRun(runs, { branch, sha });
}

/**
 * @param {number} runId
 * @returns {CiRun}
 */
function inspectCiRun(runId) {
  const raw = capture("gh", [
    "run",
    "view",
    String(runId),
    "--json",
    "databaseId,status,conclusion,event,headBranch,headSha,url,workflowName,jobs",
  ]);
  return JSON.parse(raw);
}

/**
 * @param {CiRun} run
 * @param {{ branch: string, sha: string, requireGate?: boolean }} target
 */
export function verifySuccessfulCiRun(
  run,
  { branch, sha, requireGate = false },
) {
  if (
    run?.event !== "push" ||
    run.headBranch !== branch ||
    run.headSha !== sha ||
    run.workflowName !== CI_WORKFLOW_NAME
  ) {
    fail(`GitHub Actions run does not identify CI push ${branch}@${sha}`);
  }

  if (run.status !== "completed" || run.conclusion !== "success") {
    fail(
      `CI for ${branch}@${sha} did not succeed${run.url ? `: ${run.url}` : ""}`,
    );
  }

  if (requireGate) {
    const gate = run.jobs?.find((job) => job.name === CI_GATE_NAME);
    if (gate?.status !== "completed" || gate.conclusion !== "success") {
      fail(
        `${CI_GATE_NAME} did not succeed for ${branch}@${sha}${run.url ? `: ${run.url}` : ""}`,
      );
    }
  }

  return run;
}

/**
 * @param {CiRun} discoveredRun
 * @param {{ branch: string, sha: string, requireGate?: boolean }} target
 */
function waitForSuccessfulCiRun(
  discoveredRun,
  { branch, sha, requireGate = false },
) {
  if (discoveredRun.status !== "completed") {
    console.log(`\nWaiting for CI on ${branch}@${sha}...`);
    command("gh", ["run", "watch", String(discoveredRun.databaseId)]);
  }

  const completedRun = inspectCiRun(discoveredRun.databaseId);
  return verifySuccessfulCiRun(completedRun, { branch, sha, requireGate });
}

/**
 * @param {string} branch
 * @param {string} sha
 * @param {{ requireGate?: boolean }} [options]
 */
function requireSuccessfulCi(branch, sha, { requireGate = false } = {}) {
  const discoveredRun = findCiRun({ branch, sha });

  if (!discoveredRun) {
    fail(`no CI push run found for ${branch}@${sha}`);
  }

  return waitForSuccessfulCiRun(discoveredRun, { branch, sha, requireGate });
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @param {string} branch
 * @param {string} sha
 */
async function discoverCandidateCiRun(branch, sha) {
  const deadline = Date.now() + CI_DISCOVERY_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const run = findCiRun({ branch, sha });
    if (run) return run;
    await sleep(POLL_INTERVAL_MS);
  }

  fail(
    `timed out waiting for GitHub Actions to register CI for ${branch}@${sha}`,
  );
}

/** @param {string} branch */
function remoteBranchSha(branch) {
  const ref = `refs/heads/${branch}`;
  const output = capture("git", ["ls-remote", "--heads", REMOTE, ref]);
  if (output === "") return null;

  const [line, ...extraLines] = output.split("\n");
  if (extraLines.length > 0) {
    fail(`remote returned multiple values for ${ref}`);
  }
  const [sha, returnedRef] = line.split(/\s+/);
  if (returnedRef !== ref || !/^[0-9a-f]{40,64}$/.test(sha)) {
    fail(`remote returned an invalid value for ${ref}`);
  }
  return sha;
}

/**
 * @param {string} branch
 * @param {string} expectedSha
 */
function deleteRemoteCandidate(branch, expectedSha) {
  const ref = `refs/heads/${branch}`;

  try {
    const actualSha = remoteBranchSha(branch);
    if (actualSha === null) return;
    if (actualSha !== expectedSha) {
      console.warn(
        `Warning: refusing to delete ${branch}; it moved from ${expectedSha} to ${actualSha}.`,
      );
      return;
    }

    git([
      "push",
      `--force-with-lease=${ref}:${expectedSha}`,
      REMOTE,
      `:${ref}`,
    ]);
  } catch (error) {
    console.warn(
      `Warning: could not safely delete remote candidate branch ${branch}.`,
    );
    console.warn(error instanceof Error ? error.message : String(error));
  }
}

/**
 * @param {string | undefined} tag
 * @param {boolean} tagCreationAttempted
 * @param {string | null} releaseCommit
 */
function deleteLocalTagIfCreated(tag, tagCreationAttempted, releaseCommit) {
  if (
    !tagCreationAttempted ||
    !tag ||
    !releaseCommit ||
    !refExists(`refs/tags/${tag}`)
  ) {
    return;
  }

  if (commitForTag(tag) !== releaseCommit) {
    console.warn(
      `Warning: refusing to delete local ${tag}; it does not identify ${releaseCommit}.`,
    );
    return;
  }

  try {
    git(["tag", "--delete", tag]);
  } catch (error) {
    console.warn(`Warning: could not delete local tag ${tag} during rollback.`);
    console.warn(error instanceof Error ? error.message : String(error));
  }
}

/**
 * @param {string} output
 * @returns {Map<string, string>}
 */
export function parseLsRemote(output) {
  const refs = new Map();
  if (output.trim() === "") return refs;

  for (const line of output.trim().split("\n")) {
    const [sha, ref, ...extra] = line.split(/\s+/);
    if (
      extra.length > 0 ||
      !/^[0-9a-f]{40,64}$/.test(sha) ||
      typeof ref !== "string"
    ) {
      fail("git ls-remote returned invalid output");
    }
    refs.set(ref, sha);
  }

  return refs;
}

/**
 * @param {Map<string, string>} refs
 * @param {{ tag: string, releaseCommit: string | null }} target
 */
export function classifyRemotePublication(refs, { tag, releaseCommit }) {
  const main = refs.get(`refs/heads/${PRODUCTION_BRANCH}`);
  const next = refs.get(`refs/heads/${RELEASE_BRANCH}`);
  const tagRef = `refs/tags/${tag}`;
  const tagObject = refs.get(tagRef);
  const taggedCommit = refs.get(`${tagRef}^{}`);

  if (
    main === releaseCommit &&
    next === releaseCommit &&
    tagObject !== undefined &&
    taggedCommit === releaseCommit
  ) {
    return "published";
  }

  if (
    main !== releaseCommit &&
    next !== releaseCommit &&
    tagObject === undefined
  ) {
    return "not-published";
  }

  return "ambiguous";
}

/**
 * @param {{ newTag: string }} context
 * @param {string | null} releaseCommit
 */
function inspectRemotePublication(context, releaseCommit) {
  const tagRef = `refs/tags/${context.newTag}`;
  const output = capture("git", [
    "ls-remote",
    REMOTE,
    `refs/heads/${PRODUCTION_BRANCH}`,
    `refs/heads/${RELEASE_BRANCH}`,
    tagRef,
    `${tagRef}^{}`,
  ]);

  return classifyRemotePublication(parseLsRemote(output), {
    tag: context.newTag,
    releaseCommit,
  });
}

/**
 * @param {string} startHead
 * @param {string | undefined} tag
 * @param {boolean} tagCreationAttempted
 * @param {string | undefined} candidateBranch
 * @param {boolean} candidatePushAttempted
 * @param {string | null} releaseCommit
 */
function restoreStartState(
  startHead,
  tag,
  tagCreationAttempted,
  candidateBranch,
  candidatePushAttempted,
  releaseCommit,
) {
  console.error(
    "\nRelease was not published. Restoring the clean pre-release state...",
  );

  deleteLocalTagIfCreated(tag, tagCreationAttempted, releaseCommit);

  if (candidatePushAttempted && candidateBranch && releaseCommit) {
    deleteRemoteCandidate(candidateBranch, releaseCommit);
  }

  try {
    git(["reset", "--hard", startHead]);
  } catch (error) {
    console.error(
      "Automatic rollback failed. Inspect the repository before continuing.",
    );
    console.error(error instanceof Error ? error.message : String(error));
  }
}

/** @param {{ changesetIds: string[] }} context */
function verifyReleaseChanges(context) {
  const changesetPaths = context.changesetIds.map(
    (id) => `.changeset/${id}.md`,
  );
  const requiredPaths = new Set([
    "CHANGELOG.md",
    "package.json",
    ...changesetPaths,
  ]);
  const allowedPaths = new Set([
    ...requiredPaths,
    "dokuwiki-plugin/metcomponents/plugin.info.txt",
  ]);
  const changedPaths = gitCapture(["diff", "--name-only", "HEAD"])
    .split("\n")
    .filter(Boolean);
  const untrackedPaths = gitCapture([
    "ls-files",
    "--others",
    "--exclude-standard",
  ])
    .split("\n")
    .filter(Boolean);
  const actualPaths = new Set([...changedPaths, ...untrackedPaths]);

  const missing = [...requiredPaths].filter((path) => !actualPaths.has(path));
  const unexpected = [...actualPaths].filter((path) => !allowedPaths.has(path));

  if (missing.length > 0 || unexpected.length > 0) {
    fail(
      `release preparation changed an unexpected file set` +
        `${missing.length > 0 ? `; missing: ${missing.join(", ")}` : ""}` +
        `${unexpected.length > 0 ? `; unexpected: ${unexpected.join(", ")}` : ""}`,
    );
  }

  git(["diff", "--check"]);
  return [...allowedPaths];
}

function preflight({ verifySignature = true } = {}) {
  const branch = gitCapture(["branch", "--show-current"]);

  if (branch !== RELEASE_BRANCH) {
    fail(
      `release must be run from ${RELEASE_BRANCH}; current branch is ${branch || "detached HEAD"}`,
    );
  }

  verifyCleanWorkingTree();
  command("gh", ["auth", "status", "--hostname", "github.com"]);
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

  const plan = getChangesetsPlan(pkg.name, oldVersion);
  const newTag = `v${plan.newVersion}`;
  const candidateBranch = candidateBranchForVersion(plan.newVersion);

  if (refExists(`refs/tags/${newTag}`)) {
    fail(`tag ${newTag} already exists`);
  }

  if (refExists(`refs/heads/${candidateBranch}`)) {
    fail(`local candidate branch ${candidateBranch} already exists`);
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
    changesetIds: plan.changesetIds,
    startHead,
    remoteMain,
  };
}

async function release() {
  const context = preflight();
  let candidatePushAttempted = false;
  let tagCreationAttempted = false;
  let publicationAttempted = false;
  let releaseCommit = null;
  let published = false;
  let preserveForInspection = false;

  try {
    console.log(`\nPreparing ${context.newTag} locally...`);
    command("pnpm", ["run", "changeset:version"]);
    normalizeGeneratedChangelogFile();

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
    command("pnpm", ["run", "check"]);

    const releasePaths = verifyReleaseChanges(context);
    git(["add", "--", ...releasePaths]);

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
    const candidateRef = `refs/heads/${context.candidateBranch}`;
    candidatePushAttempted = true;
    git([
      "push",
      `--force-with-lease=${candidateRef}:`,
      REMOTE,
      `HEAD:${candidateRef}`,
    ]);

    const ciRun = await discoverCandidateCiRun(
      context.candidateBranch,
      releaseCommit,
    );

    console.log("\nValidating the exact release candidate in GitHub Actions:");
    console.log(ciRun.url);
    waitForSuccessfulCiRun(ciRun, {
      branch: context.candidateBranch,
      sha: releaseCommit,
      requireGate: true,
    });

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

    if (refExists(`refs/tags/${context.newTag}`)) {
      fail(`${context.newTag} appeared while the candidate was validating`);
    }

    tagCreationAttempted = true;
    git([
      "tag",
      "--sign",
      context.newTag,
      "--message",
      `Release ${context.newTag}`,
    ]);
    git(["verify-tag", context.newTag]);

    if (commitForTag(context.newTag) !== releaseCommit) {
      fail(
        `${context.newTag} does not resolve to the validated release commit`,
      );
    }

    console.log(`\nPublishing ${context.newTag} atomically...`);
    publicationAttempted = true;
    git([
      "push",
      "--atomic",
      `--force-with-lease=refs/heads/${PRODUCTION_BRANCH}:${context.remoteMain}`,
      `--force-with-lease=refs/heads/${RELEASE_BRANCH}:${context.startHead}`,
      `--force-with-lease=refs/tags/${context.newTag}:`,
      REMOTE,
      `HEAD:refs/heads/${PRODUCTION_BRANCH}`,
      `HEAD:refs/heads/${RELEASE_BRANCH}`,
      `refs/tags/${context.newTag}:refs/tags/${context.newTag}`,
    ]);
    published = true;

    deleteRemoteCandidate(context.candidateBranch, releaseCommit);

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
    if (!published && publicationAttempted && releaseCommit) {
      try {
        const remoteState = inspectRemotePublication(context, releaseCommit);
        if (remoteState === "published") {
          published = true;
          console.error(
            "\nThe client reported an error, but the complete atomic release is present on the remote.",
          );
          deleteRemoteCandidate(context.candidateBranch, releaseCommit);
        } else if (remoteState === "ambiguous") {
          preserveForInspection = true;
          console.error(
            "\nAtomic publication returned an error and the remote is in an unexpected state.",
          );
        }
      } catch (inspectionError) {
        preserveForInspection = true;
        console.error(
          "\nAtomic publication returned an error and the remote state could not be inspected.",
        );
        console.error(
          inspectionError instanceof Error
            ? inspectionError.message
            : String(inspectionError),
        );
      }
    }

    if (!published && !preserveForInspection) {
      restoreStartState(
        context.startHead,
        context.newTag,
        tagCreationAttempted,
        context.candidateBranch,
        candidatePushAttempted,
        releaseCommit,
      );
    }

    if (preserveForInspection) {
      fail(
        `publication outcome is ambiguous; local release commit, tag, and candidate state were preserved for manual inspection (original error: ${error instanceof Error ? error.message : String(error)})`,
      );
    }

    if (published) {
      console.log(`\nReleased ${context.newTag} successfully.`);
      console.log(
        `${PRODUCTION_BRANCH}, ${RELEASE_BRANCH}, and ${context.newTag} now identify ${releaseCommit}.`,
      );
      return;
    }

    throw error;
  }
}

/**
 * @param {string[]} args
 * @returns {{ preflightOnly: boolean }}
 */
export function parseArgs(args) {
  if (args.length === 0) return { preflightOnly: false };
  if (args.length === 1 && args[0] === "--preflight") {
    return { preflightOnly: true };
  }
  fail(`unknown release arguments: ${args.join(" ")}`);
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  try {
    const { preflightOnly } = parseArgs(process.argv.slice(2));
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
}

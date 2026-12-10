#!/usr/bin/env node
// @ts-check
/**
 * CI planner: decides, before any runner installs anything, which validation
 * suites this run must execute. Node built-ins only, so it runs on the
 * cheap 1-vCPU `ubuntu-slim` runner straight after checkout.
 *
 * Every suite has a content fingerprint: a hash of the exact Git blobs it can
 * read (the whole tree minus that suite's exclusion list - new files are
 * inputs by default). When a suite passes, the CI gate records a tiny
 * `ci-pass-<suite>-<fingerprint>` artifact. Artifacts are repository-wide,
 * so a later run anywhere - the push to `next` after a green pull request,
 * the `main`/`next`/tag pushes of a release, a docs-only change - skips every
 * suite whose inputs already passed, and says so in the gate's summary.
 *
 * Full runs regardless of markers: release candidates (`release/v*`),
 * `workflow_dispatch` with `force`, and the weekly scheduled run (unless
 * `next` has not moved since the last one). Draft pull requests run the
 * fast suites only. See docs/DEVELOPER_GUIDE.md ("Continuous integration").
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Bump to invalidate every pass marker at once. */
export const CACHE_VERSION = "2";

/** Playwright shards; each runs both projects (`--shard=i/N`). */
export const BROWSER_SHARDS = 2;

/** Never inputs of any test or build: prose, editor and repo-hosting files. */
const PROSE = [
  "docs/**",
  "**/*.md",
  "LICENSE",
  ".changeset/**",
  ".github/dependabot.yml",
  ".github/pull_request_template.md",
  ".vscode/**",
  ".editorconfig",
  ".gitignore",
  "docker/apache-dokuwiki.conf",
  "scripts/deploy-university.sh",
  "scripts/benchmark-images.py",
  "lefthook.yml",
  ".rumdl.toml",
  "_typos.toml",
  "biome.json",
  "index.html",
];

/** The DokuWiki plugin's PHP: only the PHP suite (and packaging) reads it. */
const PHP_SOURCES = ["dokuwiki-plugin/**/*.php", "docker/**"];

/** Unit-test-only files. */
const UNIT_ONLY = [
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/*.test.mjs",
  "vitest.config.ts",
  "src/test-setup.ts",
  "tests/helpers/**",
];

/** Browser-test-only files. */
const BROWSER_ONLY = [
  "tests/browser/**/*.spec.ts",
  "tests/browser/**/*-snapshots/**",
  "tests/browser/react-harness/**",
  "tests/browser/rowLayoutTestUtils.ts",
  "tests/storybook/**",
  "playwright.config.ts",
  "tsconfig.playwright.json",
  "scripts/serve-browser-test-fixtures.mjs",
];

/**
 * Suites, in the order the gate reports them. `job` is the workflow job that
 * executes the suite; `draft: false` suites wait for "ready for review".
 * `include` defaults to the whole tree; `exclude` removes paths no step of
 * the suite can read (scripts/ci/plan.test.mjs pins the important cases).
 *
 * @typedef {{ job: "verify" | "browser", draft: boolean, include?: string[], exclude: string[] }} Suite
 * @type {Record<string, Suite>}
 */
export const SUITES = {
  // Biome, rumdl, typos (which also reads the plugin PHP), generated-file
  // freshness, docs examples, Knip.
  lint: {
    job: "verify",
    draft: true,
    exclude: ["LICENSE", "CHANGELOG.md", ".vscode/**", "docker/**"],
  },
  // actionlint + zizmor over the workflows and local actions.
  workflows: {
    job: "verify",
    draft: true,
    include: [
      ".github/workflows/**",
      ".github/actions/**",
      // zizmor's rules and exceptions change its verdict.
      ".github/zizmor.yml",
    ],
    exclude: [],
  },
  // Type-check everything, production build, bundle-size budgets.
  build: { job: "verify", draft: true, exclude: [...PROSE, ...PHP_SOURCES] },
  unit: {
    job: "verify",
    draft: true,
    exclude: [...PROSE, ...PHP_SOURCES, ...BROWSER_ONLY],
  },
  // Real PHP + DokuWiki: syntax, images, docs fixtures, typography tables.
  php: {
    job: "verify",
    draft: false,
    exclude: [
      ...PROSE,
      ...UNIT_ONLY,
      ...BROWSER_ONLY,
      ".storybook/**",
      "**/*.stories.tsx",
      "**/*.mdx",
    ],
  },
  // Playwright: the plugin bundle, the React harness and the built Storybook.
  browser: {
    job: "browser",
    draft: false,
    exclude: [...PROSE, ...PHP_SOURCES, ...UNIT_ONLY],
  },
};

/**
 * Minimal glob matcher: `**` crosses directories, `*` and `?` do not.
 * Patterns without a slash match a basename anywhere only when written
 * as `**\/name`; a bare `name` matches that root path only.
 *
 * @param {string} glob
 * @returns {RegExp}
 */
export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = /** @type {string} */ (glob[i]);
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") {
        i++;
        re += "(?:.*/)?";
      } else {
        re += ".*";
      }
    } else if (c === "*") {
      re += "[^/]*";
    } else if (c === "?") {
      re += "[^/]";
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${re}$`);
}

/**
 * Whether `path` is an input of `suite`. Exclusions are applied in order;
 * a `!pattern` re-includes what an earlier exclusion removed.
 *
 * @param {Suite} suite
 * @param {string} path
 */
export function isInput(suite, path) {
  const include = (suite.include ?? ["**"]).some((g) =>
    globToRegExp(g).test(path),
  );
  if (!include) return false;
  let excluded = false;
  for (const pattern of suite.exclude) {
    if (pattern.startsWith("!")) {
      if (excluded && globToRegExp(pattern.slice(1)).test(path)) {
        excluded = false;
      }
    } else if (!excluded && globToRegExp(pattern).test(path)) {
      excluded = true;
    }
  }
  return !excluded;
}

/**
 * Parses `git ls-tree -r -z HEAD` output into [path, "mode blob"] entries.
 *
 * @param {string} output
 * @returns {Array<[string, string]>}
 */
export function parseTree(output) {
  return output
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf("\t");
      const [mode, , blob] = line.slice(0, tab).split(" ");
      return [line.slice(tab + 1), `${mode} ${blob}`];
    });
}

/**
 * @param {string} name
 * @param {Suite} suite
 * @param {Array<[string, string]>} tree
 */
export function fingerprint(name, suite, tree) {
  const hash = createHash("sha256");
  hash.update(`met-ci/${CACHE_VERSION}/${name}\n`);
  const inputs = tree
    .filter(([path]) => isInput(suite, path))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [path, id] of inputs) hash.update(`${id} ${path}\n`);
  return hash.digest("hex");
}

/** @param {string} suite @param {string} fp */
export const markerName = (suite, fp) => `ci-pass-${suite}-${fp}`;

/**
 * Picks a trusted pass marker from the artifacts API's answer: unexpired,
 * and uploaded by a run of this repository's own code (never a fork's,
 * whose workflow could upload any name).
 *
 * @param {{ artifacts?: Array<{ expired: boolean, workflow_run?: { id: number, repository_id: number, head_repository_id: number } }> }} response
 * @param {number} repositoryId
 */
export function trustedMarker(response, repositoryId) {
  return (response.artifacts ?? []).find(
    (a) =>
      !a.expired &&
      a.workflow_run?.repository_id === repositoryId &&
      a.workflow_run?.head_repository_id === repositoryId,
  );
}

/**
 * The run's mode, from the event alone.
 *
 * @param {{ event: string, refName: string, refType: string, force: boolean, draft: boolean }} ctx
 * @returns {"full" | "scheduled" | "draft" | "cached"}
 */
export function runMode({ event, refName, refType, force, draft }) {
  if (
    event === "push" &&
    refType === "branch" &&
    refName.startsWith("release/v")
  ) {
    return "full";
  }
  if (event === "workflow_dispatch" && force) return "full";
  if (event === "schedule") return "scheduled";
  if (event === "pull_request" && draft) return "draft";
  return "cached";
}

/**
 * The decision for every suite.
 *
 * @param {{
 *   mode: ReturnType<typeof runMode>,
 *   fingerprints: Record<string, string>,
 *   markers: Record<string, number | undefined>,
 *   scheduleUnchangedRun?: number,
 * }} input
 * @returns {Record<string, { run: boolean, reason: string, fingerprint: string }>}
 */
export function decide({ mode, fingerprints, markers, scheduleUnchangedRun }) {
  /** @type {Record<string, { run: boolean, reason: string, fingerprint: string }>} */
  const out = {};
  for (const [name, suite] of Object.entries(SUITES)) {
    const fp = /** @type {string} */ (fingerprints[name]);
    const cachedRun = markers[name];
    let run = true;
    let reason = "inputs changed";
    if (mode === "full") {
      reason = "full run (release candidate or forced)";
    } else if (mode === "scheduled") {
      if (scheduleUnchangedRun) {
        run = false;
        reason = `unchanged since scheduled run ${scheduleUnchangedRun}`;
      } else {
        reason = "weekly full run";
      }
    } else if (cachedRun) {
      run = false;
      reason = `passed with identical inputs in run ${cachedRun}`;
    } else if (mode === "draft" && !suite.draft) {
      run = false;
      reason = "draft pull request";
    }
    out[name] = { run, reason, fingerprint: fp };
  }
  return out;
}

/** @param {string[]} args */
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 << 20 });

/**
 * @param {string} path GitHub REST path
 * @returns {Promise<any>}
 */
async function api(path) {
  const base = process.env.GITHUB_API_URL ?? "https://api.github.com";
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${base}${path}`, {
      headers: {
        authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
      },
    });
    if (res.ok) return res.json();
    if (attempt >= 3 || res.status < 500) {
      throw new Error(`GitHub API ${path}: HTTP ${res.status}`);
    }
    await new Promise((r) => setTimeout(r, attempt * 1000));
  }
}

/** @param {string} key @param {string} value */
function output(key, value) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
  } else {
    console.log(`${key}=${value}`);
  }
}

/** @param {string} markdown */
function summary(markdown) {
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  } else {
    console.log(markdown);
  }
}

/** Advisory Changesets status for pull requests into `next`. */
function changesetStatus() {
  const changed = git("diff", "--name-only", "HEAD^1", "HEAD")
    .split("\n")
    .filter(Boolean);
  const added = changed.filter(
    (p) => /^\.changeset\/[^/]+\.md$/.test(p) && p !== ".changeset/README.md",
  );
  const releaseRelevant = changed.some((p) =>
    /^(src|dokuwiki-plugin)\//.test(p),
  );
  const lines = ["## Changesets", ""];
  if (added.length) {
    lines.push(`This pull request adds ${added.length} Changeset(s):`, "");
    for (const p of added) lines.push(`- \`${p}\``);
  } else if (releaseRelevant) {
    lines.push(
      "No Changeset, and this pull request changes `src/` or `dokuwiki-plugin/`.",
      "If it changes anything a wiki author or a release note would notice, run `pnpm run changeset`.",
    );
  } else {
    lines.push("No Changeset (none looks necessary).");
  }
  lines.push("", "_Advisory only: this never fails the pull request._");
  summary(lines.join("\n"));
}

async function main() {
  const env = process.env;
  const event = env.GITHUB_EVENT_NAME ?? "workflow_dispatch";
  const refName = env.GITHUB_REF_NAME ?? "";
  const refType = env.GITHUB_REF_TYPE ?? "branch";
  const repo = env.GITHUB_REPOSITORY ?? "";
  const repositoryId = Number(env.REPOSITORY_ID);
  const sha = git("rev-parse", "HEAD").trim();
  const payload = env.GITHUB_EVENT_PATH
    ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"))
    : {};
  const draft = Boolean(payload.pull_request?.draft);
  const force = env.FORCE === "true";
  const mode = runMode({ event, refName, refType, force, draft });

  const tree = parseTree(git("ls-tree", "-r", "-z", "HEAD"));
  /** @type {Record<string, string>} */
  const fingerprints = {};
  for (const [name, suite] of Object.entries(SUITES)) {
    fingerprints[name] = fingerprint(name, suite, tree);
  }

  /** @type {Record<string, number | undefined>} */
  const markers = {};
  if (mode === "cached" || mode === "draft") {
    await Promise.all(
      Object.keys(SUITES).map(async (name) => {
        const found = trustedMarker(
          await api(
            `/repos/${repo}/actions/artifacts?per_page=10&name=${markerName(name, /** @type {string} */ (fingerprints[name]))}`,
          ),
          repositoryId,
        );
        markers[name] = found?.workflow_run?.id;
      }),
    );
  }

  let scheduleUnchangedRun;
  if (mode === "scheduled") {
    const runs = await api(
      `/repos/${repo}/actions/workflows/ci.yml/runs?event=schedule&status=success&per_page=1`,
    );
    const last = runs.workflow_runs?.[0];
    if (last && last.head_sha === sha) scheduleUnchangedRun = last.id;
  }

  const suites = decide({ mode, fingerprints, markers, scheduleUnchangedRun });

  // Release packaging. A candidate builds the zip and keeps it; the tag run
  // for the same commit publishes exactly that file instead of a rebuild.
  let pack = false;
  let releaseRunId = "";
  if (mode === "full" && refName.startsWith("release/v")) pack = true;
  if (event === "push" && refType === "tag") {
    const version = refName.replace(/^v/, "");
    const runs = await api(
      `/repos/${repo}/actions/workflows/ci.yml/runs?event=push&branch=release/v${version}&head_sha=${sha}&status=success&per_page=1`,
    );
    const candidate = runs.workflow_runs?.[0];
    if (candidate) {
      const artifacts = await api(
        `/repos/${repo}/actions/runs/${candidate.id}/artifacts?name=release-package-${sha}`,
      );
      if (artifacts.artifacts?.some((/** @type {any} */ a) => !a.expired)) {
        releaseRunId = String(candidate.id);
      }
    }
    if (!releaseRunId) pack = true;
  }
  if (pack) {
    const build = /** @type {{ run: boolean, reason: string }} */ (
      suites.build
    );
    if (!build.run) {
      build.run = true;
      build.reason = "release packaging";
    }
  }

  const coverage =
    mode === "full" || (mode === "scheduled" && !scheduleUnchangedRun);
  const verify = Object.entries(suites).some(
    ([name, s]) => s.run && SUITES[name]?.job === "verify",
  );

  output("suites", JSON.stringify(suites));
  for (const [name, s] of Object.entries(suites)) {
    output(`run_${name}`, String(s.run));
  }
  output("verify", String(verify));
  output(
    "shards",
    JSON.stringify(Array.from({ length: BROWSER_SHARDS }, (_, i) => i + 1)),
  );
  output("package", String(pack));
  output("release_run_id", releaseRunId);
  output("coverage", String(coverage));
  output(
    "trusted",
    String(
      payload.pull_request
        ? payload.pull_request.head?.repo?.id === repositoryId
        : true,
    ),
  );

  summary(
    [
      `## CI plan (${mode})`,
      "",
      "| Suite | Runs | Why |",
      "| --- | --- | --- |",
      ...Object.entries(suites).map(
        ([name, s]) => `| ${name} | ${s.run ? "yes" : "no"} | ${s.reason} |`,
      ),
      "",
      releaseRunId
        ? `Release package: reusing the tested zip from run ${releaseRunId}.`
        : "",
    ].join("\n"),
  );

  if (event === "pull_request" && env.GITHUB_BASE_REF === "next") {
    changesetStatus();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(`::error title=CI plan::${error.message}`);
    process.exit(1);
  });
}

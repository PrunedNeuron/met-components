#!/usr/bin/env node
// Spell check with typos (https://github.com/crate-ci/typos), configured by
// _typos.toml. typos is a single Rust binary that is not published to npm,
// so this runs the first of: a `typos` on PATH, `uvx`, or `pipx run`, at the
// pinned version. Locally, with none of them available, it prints how to
// install one and skips (spelling never blocks a commit on a machine that
// cannot run the checker); in CI a missing checker is a failure.
// Arguments are passed through (file paths, --write-changes, ...).
import { spawnSync } from "node:child_process";

const VERSION = "1.53.0";
const args = process.argv.slice(2);

/** @type {[string, string[]][]} */
const candidates = [
  ["typos", args],
  ["uvx", [`--from=typos==${VERSION}`, "typos", ...args]],
  ["pipx", ["run", `--spec=typos==${VERSION}`, "typos", ...args]],
];

for (const [command, commandArgs] of candidates) {
  const result = spawnSync(command, commandArgs, { stdio: "inherit" });
  const error = /** @type {NodeJS.ErrnoException | undefined} */ (result.error);
  if (error?.code === "ENOENT") continue;
  process.exit(result.status ?? 1);
}

const hint =
  "spellcheck: typos is not installed. Install it with one of:\n" +
  "  brew install typos-cli | cargo install typos-cli | pipx install typos | uv tool install typos";
if (process.env.CI) {
  console.error(hint);
  process.exit(1);
}
console.warn(`${hint}\nSkipping the spell check.`);

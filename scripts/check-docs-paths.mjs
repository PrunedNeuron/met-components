#!/usr/bin/env node
// @ts-check
// Fails when a Markdown file names a repository file or a pnpm script that
// does not exist. Only names in backticks and code blocks are read, and only
// paths that start in a folder of this repository: `figure/Figure.tsx` or
// `conf/local.php` (a wiki's file) are not claims about this repository.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** Folders whose paths the docs write from the repository root. */
const ROOTS =
  "src|scripts|docs|tests|docker|dokuwiki-plugin|\\.github|\\.storybook|\\.vscode";
const PATH = new RegExp(`(?<![\\w./-])(?:${ROOTS})/[\\w./@*<>{},-]*`, "g");
const SCRIPT = /\bpnpm (?:run )?([a-z][\w:-]*)/g;
/** pnpm's own commands. */
const PNPM = new Set(
  "install add remove update exec dlx audit why outdated store config publish pack run".split(
    " ",
  ),
);
/** Written by a build, so not in the checkout. */
const GENERATED = /(?:^|\/)dist(?:\/|$)/;

/**
 * @param {string} text Markdown
 * @param {{ scripts: Set<string>, exists: (path: string) => boolean }} repo
 * @returns {{ line: number, name: string }[]} what does not exist
 */
export function missingNames(text, { scripts, exists }) {
  const missing = [];
  let fenced = false;
  for (const [index, line] of text.split("\n").entries()) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    const code = fenced
      ? [line.replace(/(?:^|\s)#.*/, "")]
      : [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1] ?? "");
    for (const part of code) {
      for (const [match] of part.matchAll(PATH)) {
        if (/[*<{]/.test(match)) continue; // a pattern, not a file
        const path = match.replace(/[.,-]+$/, "");
        if (!GENERATED.test(path) && !exists(path)) {
          missing.push({ line: index + 1, name: path });
        }
      }
      for (const [, script] of part.matchAll(SCRIPT)) {
        if (script && !scripts.has(script) && !PNPM.has(script)) {
          missing.push({ line: index + 1, name: `pnpm ${script}` });
        }
      }
    }
  }
  return missing;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = execFileSync(
    "git",
    ["ls-files", "README.md", "docs/*.md", ".github/*.md"],
    { cwd: ROOT, encoding: "utf8" },
  )
    .split("\n")
    // Audits describe the repository as it was on their date.
    .filter((file) => file && !file.startsWith("docs/audit/"));
  const { scripts } = JSON.parse(
    readFileSync(join(ROOT, "package.json"), "utf8"),
  );
  const repo = {
    scripts: new Set(Object.keys(scripts)),
    exists: (/** @type {string} */ path) => existsSync(join(ROOT, path)),
  };
  let count = 0;
  for (const file of files) {
    const text = readFileSync(join(ROOT, file), "utf8");
    for (const { line, name } of missingNames(text, repo)) {
      console.error(`${file}:${line}: ${name} does not exist`);
      count++;
    }
  }
  if (count) process.exitCode = 1;
  else console.log(`check-docs-paths: ${files.length} files, all names exist.`);
}

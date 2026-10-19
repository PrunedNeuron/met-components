#!/usr/bin/env node
/**
 * Extracts the DokuWiki text-substitution tables the docs layer's
 * browser-side DokuWiki compiler (src/components/docs/model/) needs to
 * reproduce DokuWiki's own typography exactly - entities (`--` -> `–`),
 * acronyms (`HTML` -> `<abbr>`), smiley triggers (only so they can be
 * reported as unsupported, never rendered), external-link schemes, and the
 * English smart-quote characters - from a real DokuWiki checkout's own
 * default configuration files.
 *
 *   node scripts/extract-dokuwiki-text-rules.mjs /path/to/dokuwiki          # write
 *   node scripts/extract-dokuwiki-text-rules.mjs /path/to/dokuwiki --check  # verify
 *
 * The committed JSON is checked against both pinned DokuWiki releases in
 * CI's `php` job (`--check`), so a DokuWiki upgrade that changes these
 * tables fails loudly instead of silently diverging from the docs' HTML
 * output. Only the shipped defaults are read - a wiki's own
 * `*.local.conf` overrides are site configuration, documented as such on
 * the docs pages.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "src/components/docs/model/dokuwikiTextRules.json");

const [dokuwikiPath, flag] = process.argv.slice(2);
if (!dokuwikiPath) {
  console.error(
    "Usage: node scripts/extract-dokuwiki-text-rules.mjs /path/to/dokuwiki [--check]",
  );
  process.exit(1);
}

// Mirrors DokuWiki's own confToHash()/getSchemes() line format: `#` starts
// a comment (unless escaped), blank lines are skipped, and a key/value line
// splits on the first run of whitespace.
/** @param {string} file */
function confLines(file) {
  return readFileSync(resolve(dokuwikiPath, "conf", file), "utf8")
    .split("\n")
    .map((line) => line.replace(/(?<!\\)#.*$/, "").replaceAll("\\#", "#"))
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/**
 * @param {string} file
 * @returns {Record<string, string>}
 */
function confHash(file) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of confLines(file)) {
    const [key, ...rest] = line.split(/\s+/);
    if (key) out[key] = rest.join(" ");
  }
  return out;
}

const lang = readFileSync(
  resolve(dokuwikiPath, "inc/lang/en/lang.php"),
  "utf8",
);
/** @param {string} key */
function langString(key) {
  const m = lang.match(new RegExp(`\\$lang\\['${key}'\\]\\s*=\\s*'([^']*)'`));
  if (!m) throw new Error(`lang key ${key} not found`);
  return m[1];
}

const rules = {
  entities: confHash("entities.conf"),
  acronyms: confHash("acronyms.conf"),
  smileys: Object.keys(confHash("smileys.conf")),
  schemes: confLines("scheme.conf"),
  doubleQuoteOpening: langString("doublequoteopening"),
  doubleQuoteClosing: langString("doublequoteclosing"),
};

const json = `${JSON.stringify(rules, null, 2)}\n`;
if (flag === "--check") {
  const current = readFileSync(OUT, "utf8");
  if (current !== json) {
    console.error(
      `${OUT} is out of date for ${dokuwikiPath} - re-run without --check.`,
    );
    process.exit(1);
  }
  console.log(`dokuwikiTextRules.json matches ${dokuwikiPath}`);
} else {
  writeFileSync(OUT, json);
  console.log(`wrote ${OUT}`);
}

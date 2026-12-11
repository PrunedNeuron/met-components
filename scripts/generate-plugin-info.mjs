#!/usr/bin/env node

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * @param {unknown} value
 * @param {string} field
 * @returns {string}
 */
function text(value, field) {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.trim() !== value ||
    [...value].some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  ) {
    throw new Error(`${field} must be nonempty, trimmed, single-line text`);
  }
  return value;
}

/**
 * @param {unknown} date
 * @returns {string}
 */
export function validateDate(date) {
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    date.startsWith("0000-")
  ) {
    throw new Error("release date must be a real YYYY-MM-DD calendar date");
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new Error("release date must be a real YYYY-MM-DD calendar date");
  }
  return date;
}

/**
 * @param {Record<string, any>} pkg package.json contents - validated here
 * @param {unknown} date
 * @returns {string}
 */
export function generatePluginInfo(pkg, date) {
  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) {
    throw new Error("package metadata must be an object");
  }
  const version = text(pkg.version, "version");
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error("version must be stable MAJOR.MINOR.PATCH");
  }
  const base = text(pkg.dokuwiki?.base, "dokuwiki.base");
  if (!/^[a-z][a-z0-9]*$/.test(base)) {
    throw new Error(
      "dokuwiki.base must be a lowercase alphanumeric plugin identifier",
    );
  }
  const email = text(pkg.author?.email, "author.email");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("author.email must be an email address");
  }
  const homepage = text(pkg.homepage, "homepage");
  const url = new URL(homepage);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error("homepage must be an HTTP(S) URL without credentials");
  }
  const fields = {
    base,
    author: text(pkg.author?.name, "author.name"),
    email,
    date: validateDate(date),
    // DokuWiki identifies a plugin by `base` only; `name` is the title the
    // extension manager and plugin lists show, so the release version goes
    // there, where admins see it at a glance.
    name: `${text(pkg.dokuwiki?.name, "dokuwiki.name")} v${version}`,
    desc: text(pkg.description, "description"),
    url: homepage,
  };
  return Object.entries(fields)
    .map(([key, value]) => `${key.padEnd(7)}${value}\n`)
    .join("");
}

/**
 * @param {Record<string, any>} pkg
 * @param {string} committed
 * @returns {string}
 */
export function checkPluginInfo(pkg, committed) {
  const dates = committed.split("\n").filter((line) => /^date\s/.test(line));
  if (dates.length !== 1) {
    throw new Error("plugin.info.txt must contain exactly one release date");
  }
  const date = dates[0].replace(/^date\s+/, "");
  const expected = generatePluginInfo(pkg, date);
  if (committed !== expected) {
    throw new Error(
      "plugin.info.txt differs from package metadata or canonical formatting; regenerate with --write --date using its existing release date",
    );
  }
  return date;
}

/**
 * @param {string[]} args
 * @returns {{ check: true } | { check: false, date: string }}
 */
export function parseArgs(args) {
  if (args.length === 1 && args[0] === "--check") return { check: true };
  if (args.length === 3 && args[0] === "--write" && args[1] === "--date") {
    return { check: false, date: validateDate(args[2]) };
  }
  throw new Error(
    "usage: generate-plugin-info.mjs --check | --write --date YYYY-MM-DD",
  );
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const packagePath = fileURLToPath(
    new URL("../package.json", import.meta.url),
  );
  const manifestPath = fileURLToPath(
    new URL(
      "../dokuwiki-plugin/metcomponents/plugin.info.txt",
      import.meta.url,
    ),
  );
  const pkg = JSON.parse(readFileSync(packagePath, "utf8"));
  if (options.check) {
    checkPluginInfo(pkg, readFileSync(manifestPath, "utf8"));
    console.log(
      "plugin.info.txt agrees with package metadata and its historical date",
    );
  } else {
    const generated = generatePluginInfo(pkg, options.date);
    writeFileSync(manifestPath, generated);
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

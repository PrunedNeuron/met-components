#!/usr/bin/env node
/**
 * Offline check of the JSON-LD a page emits: the properties Google's
 * crawler checks of a whole graph. Reads HTML files (the page source) or
 * `.json` files and reports, per file:
 *   - every `application/ld+json` block parses,
 *   - every node has an absolute http(s) `@id`, defined once,
 *   - every `{"@id": …}` reference resolves to a node in the graph,
 *   - `url` / `contentUrl` / `item` / `license` values are absolute,
 *   - date properties are ISO 8601, and no value is empty.
 *
 *   node scripts/check-jsonld.mjs page.html [more.html …]
 *
 * Exits 1 if any file has a problem.
 */
import { readFileSync } from "node:fs";

const ABSOLUTE = /^https?:\/\//i;
const ISO_DATE =
  /^\d{4}(-\d{2}(-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?)?)?$/;
const URL_KEYS = [
  "url",
  "contentUrl",
  "item",
  "license",
  "thumbnailUrl",
  "logo",
];
const DATE_KEYS = [
  "datePublished",
  "dateModified",
  "dateCreated",
  "foundingDate",
  "dissolutionDate",
];

/**
 * @param {string} file
 * @param {string} text
 * @returns {string[]}
 */
const blocksOf = (file, text) => {
  if (file.endsWith(".json")) return [text];
  const blocks = [];
  const pattern =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match = pattern.exec(text);
  while (match) {
    blocks.push(match[1]);
    match = pattern.exec(text);
  }
  return blocks;
};

/**
 * @param {unknown} value
 * @param {string} path
 * @param {(value: unknown, path: string) => void} fn
 */
const visit = (value, path, fn) => {
  fn(value, path);
  if (Array.isArray(value)) {
    for (const [i, item] of value.entries()) visit(item, `${path}[${i}]`, fn);
  } else if (value && typeof value === "object")
    for (const [key, item] of Object.entries(value))
      visit(item, `${path}.${key}`, fn);
};

/**
 * @param {Record<string, any>} document
 * @returns {string[]}
 */
export const checkGraph = (document) => {
  /** @type {string[]} */
  const problems = [];
  const nodes = Array.isArray(document["@graph"])
    ? document["@graph"]
    : [document];
  const ids = new Set();
  for (const node of nodes) {
    const id = node?.["@id"];
    if (typeof id !== "string" || !ABSOLUTE.test(id))
      problems.push(
        `node without an absolute @id: ${JSON.stringify(node).slice(0, 80)}`,
      );
    else if (ids.has(id)) problems.push(`duplicate @id ${id}`);
    else ids.add(id);
  }
  visit(nodes, "@graph", (candidate, path) => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate))
      return;
    /** @type {Record<string, any>} */
    const value = candidate;
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === "@id" && !ids.has(value["@id"]))
      problems.push(`dangling reference ${value["@id"]} at ${path}`);
    for (const key of URL_KEYS) {
      if (typeof value[key] === "string" && !ABSOLUTE.test(value[key]))
        problems.push(`${key} is not absolute at ${path}: ${value[key]}`);
    }
    for (const key of DATE_KEYS) {
      if (typeof value[key] === "string" && !ISO_DATE.test(value[key]))
        problems.push(`${key} is not ISO 8601 at ${path}: ${value[key]}`);
    }
    for (const [key, item] of Object.entries(value)) {
      if (
        item === "" ||
        item === null ||
        (Array.isArray(item) && item.length === 0)
      )
        problems.push(`empty ${key} at ${path}`);
    }
  });
  return problems;
};

const main = () => {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error("usage: node scripts/check-jsonld.mjs page.html [more …]");
    process.exit(2);
  }
  let failed = false;
  for (const file of files) {
    const blocks = blocksOf(file, readFileSync(file, "utf8"));
    const problems =
      blocks.length === 0 ? ["no application/ld+json block"] : [];
    for (const block of blocks) {
      try {
        problems.push(...checkGraph(JSON.parse(block)));
      } catch (error) {
        problems.push(
          `JSON-LD does not parse: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
    if (problems.length > 0) failed = true;
    console.log(`${problems.length === 0 ? "ok  " : "FAIL"} ${file}`);
    for (const problem of problems) console.log(`       ${problem}`);
  }
  process.exit(failed ? 1 : 0);
};

if (import.meta.url === `file://${process.argv[1]}`) main();

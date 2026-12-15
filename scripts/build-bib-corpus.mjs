#!/usr/bin/env node
/**
 * Reads `<met reference>` entries (read-only) from the PROM/SPP2115 and
 * RealPEP wiki checkouts and writes the raw evaluation corpus:
 * the authored body as DokuWiki markup and plain text, its link targets,
 * and the hand-authored attributes. Annotation (verified / absent /
 * corrected) lives separately in tests/fixtures/bibliography/corpus.annotations.json
 * so a rebuild never overwrites review work.
 *
 *   node scripts/build-bib-corpus.mjs ../spp2115 ../realpep
 *
 * It also writes the archive corpus (corpus.archive.json): the items of
 * ordinary DokuWiki publication lists outside any `<met bibliography>` -
 * the publication, conference, thesis and dataset archive pages, and the
 * reference lists of project pages (list items under a "References" or
 * "Publications" heading). Left out: ignored (draft) tabs, hidden,
 * testing, backup and old pages, list items without a year (scientific
 * bullets), and anything inside `<met bibliography>` (already in the
 * reference corpus). Each item carries the kind its page or section
 * declares (`expect`), the label the type evaluation is measured against.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const roots = process.argv.slice(2);
if (roots.length === 0) {
  console.error("usage: build-bib-corpus.mjs <wiki checkout>...");
  process.exit(2);
}

/** @param {string} dir @returns {Generator<string>} */
function* pages(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* pages(path);
    else if (name.endsWith(".txt")) yield path;
  }
}

const ATTR = /([\w-]+)="([^"]*)"/g;
const REFERENCE =
  /<met[ -]reference\b((?:[^>"]|"[^"]*")*)>([\s\S]*?)<\/met(?:-reference)?>/g;

/** DokuWiki body markup -> { text, links } (the plain text the renderer reads). */
/** @param {string} markup */
export function wikiToBody(markup) {
  const links = [];
  let text = "";
  let rest = markup;
  const pattern = /\[\[([^|\]]+)(?:\|([^\]]*))?\]\]/;
  for (;;) {
    const match = pattern.exec(rest);
    const chunk = match ? rest.slice(0, match.index) : rest;
    text += chunk;
    if (!match) break;
    const href = match[1].trim();
    const label = (match[2] ?? href).trim();
    const start = [...text].length;
    text += label;
    links.push({ start, end: start + [...label].length, href });
    rest = rest.slice(match.index + match[0].length);
  }
  return { text, links };
}

const entries = [];
for (const root of roots) {
  const base = join(root, "site/data/pages");
  for (const page of pages(base)) {
    const source = readFileSync(page, "utf8");
    // A draft tab on a live page is still useful regression input.
    // Count nested block components until the tab closes. Closing tags
    // need no trailing wiki comment, and inline leaves have no end tag.
    const tags = source.matchAll(
      /\/\*[\s\S]*?\*\/|<met[ -](?!cite\b|xref\b|math\b)([\w-]+)\b(?:[^>"]|"[^"]*")*>|<\/met(?:-[\w-]+)?>/gu,
    );
    let tag = tags.next();
    let ignoredDepth = 0;
    for (const match of source.matchAll(REFERENCE)) {
      while (!tag.done && tag.value.index < match.index) {
        const [text, name] = tag.value;
        if (ignoredDepth && text.startsWith("</")) ignoredDepth--;
        else if (ignoredDepth && name) ignoredDepth++;
        else if (
          name === "tab" &&
          /\signored(?=[\s>])/u.test(text.replace(ATTR, ""))
        )
          ignoredDepth = 1;
        tag = tags.next();
      }
      /** @type {Record<string, string>} */
      const attrs = {};
      for (const [, key, value] of match[1].matchAll(ATTR)) attrs[key] = value;
      // `/* ... */` is a wiki comment: never rendered, so never extracted.
      const markup = match[2].replace(/\/\*[\s\S]*?\*\//g, "").trim();
      entries.push({
        site: root.replace(/\/$/, "").split("/").pop(),
        page: relative(base, page),
        ...(ignoredDepth ? { ignoredTab: true } : {}),
        id: attrs.id ?? "",
        markup,
        attrs,
      });
    }
  }
}
/** Archive pages and the work kind each one lists. */
/** @type {Record<string, string>} */
const ARCHIVES = {
  "conference_contributions.txt": "conference",
  "peer_reviewed_publications.txt": "article",
  "theses.txt": "thesis",
  "datasets.txt": "dataset",
};
const SKIP_PAGE =
  /(?:^|\/)(?:hidden|testing|playground|wiki)\/|bak|backup|(?:^|[_/-])old(?:[_./-]|$)/iu;
const LIST_ITEM = /^(?: {2,}|\t+)[*-] (.*)$/u;
const HEADING = /^(=+)\s*(.*?)\s*=+\s*$/u;
const REFERENCES_HEADING = /reference|publication|literature|bibliograph/iu;

const archive = [];
for (const root of roots) {
  const site = root.replace(/\/$/, "").split("/").pop();
  const base = join(root, "site/data/pages");
  for (const path of pages(base)) {
    const page = relative(base, path);
    if (SKIP_PAGE.test(page)) continue;
    const pageKind = ARCHIVES[page];
    if (!pageKind && !page.startsWith("projects/")) continue;
    const lines = readFileSync(path, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n");
    // Depth inside a <met bibliography>: block components open and close;
    // inline leaves (cite, xref, math) have no closing tag.
    let depth = 0;
    let ignored = false;
    let heading = "";
    for (const [n, line] of lines.entries()) {
      // An ignored tab is a draft until the next tab.
      if (/^<met tab\b/u.test(line)) ignored = /\bignored\b/u.test(line);
      const h = HEADING.exec(line);
      if (h) heading = h[2] ?? "";
      const inside = depth > 0;
      if (depth > 0 || /<met bibliography\b/u.test(line)) {
        depth += (line.match(/<met (?!cite\b|xref\b|math\b)[\w-]+/gu) ?? [])
          .length;
        depth = Math.max(0, depth - (line.match(/<\/met>/gu) ?? []).length);
      }
      if (inside || depth > 0 || ignored) continue;
      const item = LIST_ITEM.exec(line);
      if (!item) continue;
      const markup = (item[1] ?? "").trim();
      if (!/\b(?:19|20)\d\d/u.test(markup)) continue;
      if (!pageKind && !REFERENCES_HEADING.test(heading)) continue;
      archive.push({
        site,
        page,
        line: n + 1,
        section: heading,
        expect: pageKind ?? "cited",
        markup,
      });
    }
  }
}
writeFileSync(
  new URL(
    "../tests/fixtures/bibliography/corpus.archive.json",
    import.meta.url,
  ),
  `${JSON.stringify({ $comment: "Generated by scripts/build-bib-corpus.mjs: publication-list items outside <met bibliography> (read-only source). Do not edit.", entries: archive }, null, 2)}\n`,
);
console.log(`${archive.length} archive list items`);

const out = new URL(
  "../tests/fixtures/bibliography/corpus.json",
  import.meta.url,
);
writeFileSync(
  out,
  `${JSON.stringify({ $comment: "Generated by scripts/build-bib-corpus.mjs from the PROM/SPP2115 and RealPEP wikis (read-only). Do not edit; see corpus.annotations.json.", entries }, null, 2)}\n`,
);
console.log(
  `${entries.length} references, ${entries.filter((e) => e.markup).length} with a body`,
);

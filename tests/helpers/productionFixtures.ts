import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Production regression fixtures: card/grid/section pages copied verbatim
 * from the PROM and RealPEP `current` branches (tests/fixtures/production).
 * `fixtureToHtml` turns the DokuWiki `<met name attrs> ... </met>` syntax
 * into the custom-element markup the plugin's PHP emits, closely enough to
 * exercise real layout (it is not the server renderer, and does not try to
 * reproduce the `met-fallback` slot text).
 */
const ROOT = join(import.meta.dirname, "../fixtures/production");

export const PRODUCTION_FIXTURES = {
  "prom-excursions": "prom/excursions.txt",
  "prom-invited-scientists": "prom/invited_scientists.txt",
  "realpep-projects": "realpep/projects.txt",
  "realpep-excursions": "realpep/testing/excursions.txt",
} as const;
export type ProductionFixtureName = keyof typeof PRODUCTION_FIXTURES;

/** Sample images the fixture server serves (.storybook/public/samples). */
const SAMPLE_IMAGES = ["radar-1.svg", "radar-2.svg", "radar-3.svg"];

export function readFixture(name: ProductionFixtureName): string {
  return readFileSync(join(ROOT, PRODUCTION_FIXTURES[name]), "utf8");
}

const escapeText = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** DokuWiki block text inside a component: paragraphs and `  * ` lists. */
function proseToHtml(text: string): string {
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(`<ul>${list.join("")}</ul>`);
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const item = line.match(/^\s{2,}\*\s+(.*)$/);
    if (item) {
      list.push(`<li>${escapeText(item[1] ?? "")}</li>`);
      continue;
    }
    flush();
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("/*")) continue;
    out.push(`<p>${escapeText(trimmed)}</p>`);
  }
  flush();
  return out.join("");
}

/**
 * Converts the fixture's `<met ...>` component markup. Only the
 * card-family components, `<met text>` and `<met math>` are meaningful.
 */
export function fixtureToHtml(source: string): string {
  const body = source
    .replace(/~~[\s\S]*?~~/g, "")
    .replace(/<\/?WRAP[^>]*>/g, "")
    .replace(/={2,}[^=\n]+={2,}/g, "");
  const openRe = /<met\s+([a-z-]+)((?:[^>"']|"[^"]*"|'[^']*')*)>|<\/met>/g;
  const stack: string[] = [];
  let html = "";
  let last = 0;
  let imageIndex = 0;
  for (const match of body.matchAll(openRe)) {
    const index = match.index ?? 0;
    const text = body.slice(last, index);
    html += stack.some((n) => n === "card-section" || n === "text")
      ? proseToHtml(text)
      : "";
    last = index + match[0].length;
    if (match[0] === "</met>") {
      const name = stack.pop();
      html += name ? `</met-${name}>` : "";
      continue;
    }
    const name = match[1] as string;
    const attrs = (match[2] ?? "")
      // Production images are site-relative or remote; use local samples.
      .replace(
        /\bimage="[^"]*"/,
        () => `image="/samples/${SAMPLE_IMAGES[imageIndex++ % 3]}"`,
      )
      .replace(/\s+/g, " ");
    stack.push(name);
    html += `<met-${name}${attrs}>`;
  }
  return html;
}

/** Full page: plugin core stylesheets + the built bundle. */
export function fixturePage(innerHtml: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>fixture</title>
<link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/fallback.css">
<link rel="stylesheet" href="/card-grid.css"><link rel="stylesheet" href="/card-section.css"></head>
<body style="margin:0"><main id="host" style="max-width:72rem;margin:auto;padding:0 1rem">${innerHtml}</main>
<script type="module" src="/met-components.js"></script></body></html>`;
}

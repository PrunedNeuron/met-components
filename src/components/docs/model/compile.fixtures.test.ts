import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { collectAllFixtureInputs } from "../fixtureRegistry";
import { compile } from "./compile";
import { canonicalize, parseHtmlFragment, printHtml } from "./hast";
import { parseDokuWiki } from "./parse";

/**
 * Differential test: the browser-side compiler against REAL DokuWiki
 * output. The expected HTML is rendered by the actual plugin inside the
 * pinned DokuWiki release production runs, "Mort" (dokuwiki-
 * plugin/metcomponents/test-docs-fixtures.php, verified in CI's `php`
 * job) and committed under
 * tests/fixtures/docs/. Comparison is structural: both sides are parsed
 * into a DOM and canonicalized (see `canonicalize`), so only whitespace
 * that HTML rendering itself ignores is normalized.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const FIXTURES = resolve(ROOT, "tests/fixtures/docs");
const RELEASES = ["mort"] as const;

const committedInputs = JSON.parse(
  readFileSync(resolve(FIXTURES, "inputs.json"), "utf8"),
) as { id: string; markup: string; expect?: string }[];
const expected = Object.fromEntries(
  RELEASES.map((r) => [
    r,
    JSON.parse(
      readFileSync(resolve(FIXTURES, `expected/${r}.json`), "utf8"),
    ) as Record<string, string>,
  ]),
) as Record<(typeof RELEASES)[number], Record<string, string>>;

function canonicalOf(html: string) {
  return canonicalize(parseHtmlFragment(html, document));
}

describe("docs fixtures are complete and current", () => {
  it("inputs.json matches every registered example and edge case", () => {
    expect(committedInputs).toEqual(
      JSON.parse(JSON.stringify(collectAllFixtureInputs())),
    );
  });

  it.each(RELEASES)(
    "every input has a committed %s expected output",
    (release) => {
      const missing = committedInputs
        .filter((input) => !(input.id in expected[release]))
        .map((i) => i.id);
      expect(missing).toEqual([]);
    },
  );
});

describe("homepage server-rendered compiler semantics", () => {
  it("preserves safe wrapper globals and classes", () => {
    const parsed = parseDokuWiki(
      '<met section heading="About" id="programme" ' +
        'aria-label="Programme information" class="intro"></met>',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const html = printHtml(compile(parsed.doc).nodes);
    expect(html).toContain(
      '<section class="met-section intro" data-width="reading" data-spacing="md" data-variant="plain" data-align="start" id="programme" aria-label="Programme information">',
    );
    // A named <section> already is a region landmark.
    expect(html).not.toContain("role=");
    expect(html).not.toContain("aria-labelledby");
  });

  it("nests an unset heading-level one below the enclosing headed section", () => {
    const parsed = parseDokuWiki(
      '<met section heading="Outer">\n<met project-section heading="Inner">\n<met project-section heading="Deep" heading-level="5">\n<met project-section heading="Deeper">\ntext\n</met>\n</met>\n</met>\n</met>\n<met project-section heading="After">\ntext\n</met>',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const html = printHtml(compile(parsed.doc).nodes);
    expect(html).toContain(
      '<h2 data-met-section-heading id="outer">Outer</h2>',
    );
    expect(html).toContain(
      '<h3 data-met-section-heading id="inner">Inner</h3>',
    );
    expect(html).toContain('<h5 data-met-section-heading id="deep">Deep</h5>');
    expect(html).toContain(
      '<h6 data-met-section-heading id="deeper">Deeper</h6>',
    );
    expect(html).toContain(
      '<h3 data-met-section-heading id="after">After</h3>',
    );
  });

  it.each([
    [
      "hero",
      '<met hero title="Methods">\n===== Methods =====\n</met>',
      '<h1 class="met-hero__title" id="methods">Methods</h1>',
    ],
    [
      "section",
      '<met section heading="Methods">\n===== Methods =====\n</met>',
      '<h2 data-met-section-heading id="methods">Methods</h2>',
    ],
  ])(
    "allocates the %s heading ID before nested headings",
    (_kind, markup, outer) => {
      const parsed = parseDokuWiki(markup as string);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      const html = printHtml(compile(parsed.doc).nodes);
      expect(html).toContain(outer as string);
      expect(html).toContain(
        '<h2 class="sectionedit1" id="methods1">Methods</h2>',
      );
    },
  );
});

describe("browser compiler matches real DokuWiki output", () => {
  for (const input of committedInputs) {
    const mode = input.expect ?? "supported";
    it(`${input.id} (${mode})`, () => {
      const parsed = parseDokuWiki(input.markup);
      if (mode === "parse-error") {
        expect(parsed.ok).toBe(false);
        return;
      }
      if (!parsed.ok) {
        throw new Error(
          `parse failed: ${parsed.diagnostics.map((d) => d.message).join("; ")}`,
        );
      }
      const result = compile(parsed.doc);
      if (mode === "unsupported") {
        expect(result.unsupported.length).toBeGreaterThan(0);
        return;
      }
      expect(result.unsupported).toEqual([]);
      const mort = canonicalOf(expected.mort[input.id] as string);
      // Our side goes through the same HTML parser as the PHP side (so the
      // browser's implicit <tbody> etc. apply to both) - which also checks
      // that printHtml's escaping round-trips.
      expect(canonicalOf(printHtml(result.nodes))).toEqual(mort);
    });
  }
});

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
 * output. The expected HTML is rendered by the actual plugin inside both
 * pinned DokuWiki releases (dokuwiki-plugin/metcomponents/test-docs-
 * fixtures.php, verified in CI's `php` job) and committed under
 * tests/fixtures/docs/. Comparison is structural: both sides are parsed
 * into a DOM and canonicalized (see `canonicalize`), so only whitespace
 * that HTML rendering itself ignores is normalized.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const FIXTURES = resolve(ROOT, "tests/fixtures/docs");
const RELEASES = ["mort", "jack"] as const;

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
      // Both DokuWiki releases must agree for anything the port supports.
      const mort = canonicalOf(expected.mort[input.id] as string);
      const jack = canonicalOf(expected.jack[input.id] as string);
      expect(jack).toEqual(mort);
      // Our side goes through the same HTML parser as the PHP side (so the
      // browser's implicit <tbody> etc. apply to both) - which also checks
      // that printHtml's escaping round-trips.
      expect(canonicalOf(printHtml(result.nodes))).toEqual(mort);
    });
  }
});

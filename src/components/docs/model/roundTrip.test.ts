import { describe, expect, it } from "vitest";
import { collectAllFixtureInputs } from "../fixtureRegistry";
import { compile } from "./compile";
import {
  collectRaw,
  type DocDocument,
  documentOf,
  node,
  paragraph,
  text,
} from "./docNode";
import { canonicalHtml } from "./hast";
import { parseDokuWiki } from "./parse";
import { printDokuWiki } from "./printDokuWiki";

/**
 * Round-trip guarantees, one per level of source editing:
 *
 * 1. semantic: `parse(print(doc))` reproduces the model exactly;
 * 2. canonical: `print(parse(source))` is idempotent (printing an already
 *    canonical source changes nothing), and compiles to the same HTML as
 *    the original source;
 * 3. raw text: every segment the browser does not model survives printing
 *    byte for byte.
 */
const inputs = collectAllFixtureInputs().filter(
  (i) => i.expect !== "parse-error",
);

function parsed(source: string): DocDocument {
  const result = parseDokuWiki(source);
  if (!result.ok)
    throw new Error(result.diagnostics.map((d) => d.message).join("; "));
  return result.doc;
}

describe("DokuWiki round trips", () => {
  it.each(inputs.map((i) => [i.id, i.markup] as const))(
    "%s: parse(print(doc)) === doc",
    (_id, markup) => {
      const doc = parsed(markup);
      const printed = printDokuWiki(doc).code;
      expect(parsed(printed)).toEqual(doc);
    },
  );

  it.each(inputs.map((i) => [i.id, i.markup] as const))(
    "%s: printing is idempotent and HTML-preserving",
    (_id, markup) => {
      const doc = parsed(markup);
      const once = printDokuWiki(doc).code;
      const twice = printDokuWiki(parsed(once)).code;
      expect(twice).toBe(once);
      const before = compile(doc);
      const after = compile(parsed(once));
      expect(canonicalHtml(after.nodes)).toBe(canonicalHtml(before.nodes));
    },
  );

  it.each(inputs.map((i) => [i.id, i.markup] as const))(
    "%s: raw segments survive byte for byte",
    (_id, markup) => {
      const doc = parsed(markup);
      const printed = printDokuWiki(doc).code;
      for (const raw of collectRaw(doc)) {
        expect(printed).toContain(raw.text);
      }
    },
  );

  it("a structured model prints the expected canonical source", () => {
    const doc = documentOf(
      node("figure", {
        src: "a.png",
        caption: 'Say "hi"',
        lightbox: "true",
        zoomable: "false",
      }),
      paragraph(text("After.")),
    );
    expect(printDokuWiki(doc).code).toBe(
      `<met figure\n    src="a.png"\n    caption='Say "hi"'\n    lightbox\n    zoomable="false">\n\nAfter.`,
    );
  });

  it("reports a value that DokuWiki attribute syntax cannot express", () => {
    const result = printDokuWiki(node("figure", { caption: `both ' and "` }));
    expect(result.issues).toHaveLength(1);
  });
});

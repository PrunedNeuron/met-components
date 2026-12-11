/**
 * The PHP/TypeScript parity sweep over the real-reference corpus
 * (tests/fixtures/bibliography/corpus.json, read from the PROM/SPP2115
 * and RealPEP wikis by scripts/build-bib-corpus.mjs). For every authored
 * body this records the body model's fingerprint and the extraction;
 * dokuwiki-plugin/metcomponents/test-syntax.php reproduces the same
 * records from the same pieces, so the two extractors cannot drift on
 * any real reference. A deliberate extractor change re-records it:
 *
 *   MET_UPDATE_GOLDEN=1 pnpm vitest run tests/eval/corpusParity.test.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { version } from "../../src/shared/bibliographyProfiles.json";
import {
  bodyFingerprint,
  buildBodyModel,
} from "../../src/shared/referenceBody";
import { extractReference } from "../../src/shared/referenceExtract";
import corpus from "../fixtures/bibliography/corpus.json";
import { wikiPieces } from "./corpusBody";

const PATH = `${process.cwd()}/tests/fixtures/bibliography/corpus.parity.json`;

it("the corpus extraction matches the recorded parity file", () => {
  const records = corpus.entries
    .filter((entry) => entry.markup)
    .map((entry) => {
      const pieces = wikiPieces(entry.markup as string);
      const body = buildBodyModel(pieces);
      const result = extractReference(body);
      return {
        id: `${entry.site}:${entry.page}#${entry.id}`,
        pieces,
        fp: bodyFingerprint(body, version),
        fields: result.fields,
        issues: result.issues,
        residual: result.residual,
      };
    });
  if (process.env.MET_UPDATE_GOLDEN === "1") {
    writeFileSync(PATH, `${JSON.stringify({ version, records })}\n`);
    return;
  }
  const recorded = JSON.parse(readFileSync(PATH, "utf8"));
  expect(recorded.version).toBe(version);
  expect(records).toEqual(recorded.records);
});

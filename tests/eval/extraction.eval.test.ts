/**
 * Corpus evaluation of reference extraction and regeneration, against
 * independent ground truth. Opt-in (it reports, it does not gate):
 *
 *   MET_EVAL=1 pnpm vitest run tests/eval/extraction.eval.test.ts
 *
 * Corpus: every `<met reference>` in the PROM/SPP2115 and RealPEP wikis
 * (tests/fixtures/bibliography/corpus.json, scripts/build-bib-corpus.mjs).
 *
 * Ground truth:
 * - A field is VERIFIED when its hand-authored attribute can be checked
 *   against the body text (the value, normalised, occurs in it; for
 *   authors, every family name occurs in order). Attributes that were
 *   completed or corrected from elsewhere (expanded journal names, full
 *   author lists behind "et al.", fixed typos) are EXTERNAL: the body does
 *   not say them, so they are not scored against extraction.
 * - corpus.annotations.json records hand review: attribute values that are
 *   wrong (`corrected`, which then count as verified ground truth), and a
 *   verdict for every regenerated entry the automatic check could not
 *   confirm.
 *
 * Duplicates (same DOI, or same normalised title and year) are grouped
 * before the split, so one publication is never in both halves: dev is
 * SPP2115, holdout is RealPEP plus a seeded quarter of SPP2115 groups.
 *
 * Regeneration: with extraction on and the default content source, each
 * body is either replaced by a generated entry or kept. A generated entry
 * is CORRECT when it carries exactly the body's bibliographic tokens
 * (words, numbers, identifiers; punctuation, "and" and link syntax
 * aside), or hand review says so; otherwise INCORRECT (the critical
 * number; the target is 0). A kept body is an UNNECESSARY FALLBACK when
 * the extraction alone would have reproduced it.
 */
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalPipeline } from "../../src/shared/referencePipeline.fixture";
import annotations from "../fixtures/bibliography/corpus.annotations.json";
import corpus from "../fixtures/bibliography/corpus.json";
import { wikiPieces } from "./corpusBody";

const ENABLED = process.env.MET_EVAL === "1";
const REPORT = process.env.MET_EVAL_REPORT;

type Entry = (typeof corpus.entries)[number];
type Annotation = {
  corrected?: Record<string, string>;
  regeneration?: "correct" | "incorrect";
  note?: string;
};
const ANNOTATIONS = annotations.entries as Record<string, Annotation>;

const key = (entry: Entry) => `${entry.site}:${entry.page}#${entry.id}`;
const fold = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&quot;/g, '"')
    .replace(/[‐-―]/g, "-")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const FIELDS: Record<string, string> = {
  authors: "authors",
  year: "year",
  title: "publication-title",
  containerTitle: "container-title",
  volume: "volume",
  issue: "issue",
  pages: "pages",
  doi: "doi",
};

const families = (authors: string) =>
  authors
    .split(";")
    .map((name) => fold(name.split(",")[0] ?? ""))
    .filter(Boolean);

/** Whether `value` (an attribute) is checkable in the body text. */
function verifiable(field: string, value: string, body: string): boolean {
  const text = ` ${fold(body)} `;
  if (field === "authors") {
    let at = 0;
    for (const family of families(value)) {
      const found = text.indexOf(` ${family} `, at);
      if (found < 0) return false;
      at = found + family.length;
    }
    return true;
  }
  if (field === "doi") return text.includes(fold(value));
  return text.includes(` ${fold(value)} `);
}

function matches(
  field: string,
  truth: string,
  got: string,
  incomplete: boolean,
): boolean {
  if (field === "authors") {
    const a = families(truth);
    const b = families(got);
    // An "et al." list matches the names it gives.
    return incomplete
      ? b.length > 0 && b.every((name, i) => a[i] === name)
      : a.join() === b.join();
  }
  return fold(truth) === fold(got);
}

/** Dev/holdout, duplicates grouped first (FNV-1a of the group key, seeded). */
function split(entries: Entry[]): Map<string, "dev" | "holdout"> {
  const group = (entry: Entry) => {
    const doi = /10\.\d{4,9}\/[^\s"<>\]]+/iu.exec(
      `${entry.attrs.doi ?? ""} ${entry.markup ?? ""}`,
    )?.[0];
    return doi
      ? `doi:${doi.toLowerCase().replace(/[.,;]+$/u, "")}`
      : `t:${fold(entry.attrs["publication-title"] ?? entry.markup ?? "").slice(0, 80)}:${entry.attrs.year ?? ""}`;
  };
  const hash = (value: string) => {
    let h = 0x811c9dc5 ^ 2115;
    for (const c of value)
      h = Math.imul(h ^ (c.codePointAt(0) as number), 0x01000193) >>> 0;
    return h;
  };
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const g = group(entry);
    groups.set(g, [...(groups.get(g) ?? []), entry]);
  }
  const out = new Map<string, "dev" | "holdout">();
  for (const [g, members] of groups) {
    const holdout =
      members.some((m) => m.site === "realpep") || hash(g) % 4 === 0;
    for (const m of members) out.set(key(m), holdout ? "holdout" : "dev");
  }
  return out;
}

/** The bibliographic tokens of an entry (what a reader would compare). */
const tokens = (text: string) =>
  fold(
    text
      .replace(/https?:\/\/(?:dx\.)?doi\.org\//giu, " ")
      .replace(/\bdoi:\s*/giu, " "),
  )
    .split(" ")
    .filter(
      (t) =>
        t && !["and", "https", "http", "doi", "in", "et", "al"].includes(t),
    )
    .sort()
    .join(" ");

const plain = (segments: unknown[][]) => segments.map((s) => s[1]).join("");

describe.skipIf(!ENABLED)("corpus evaluation", () => {
  it("reports field accuracy, types and regeneration outcomes", () => {
    const entries = corpus.entries.filter((e) => e.markup);
    const halves = split(corpus.entries);
    type Tally = {
      correct: number;
      wrong: number;
      abstained: number;
      spurious: number;
      external: number;
    };
    const fieldTally: Record<string, Record<string, Tally>> = {
      dev: {},
      holdout: {},
    };
    const regen = {
      dev: {
        generated: 0,
        correct: 0,
        incorrect: 0,
        reviewed: 0,
        kept: 0,
        unnecessary: 0,
      },
      holdout: {
        generated: 0,
        correct: 0,
        incorrect: 0,
        reviewed: 0,
        kept: 0,
        unnecessary: 0,
      },
    };
    const types: Record<string, number> = {};
    const blockers: Record<string, number> = {};
    const unreviewed: string[] = [];
    const incorrect: string[] = [];
    const wrongFields: string[] = [];

    for (const entry of entries) {
      const id = key(entry);
      const half = halves.get(id) ?? "dev";
      const annotation = ANNOTATIONS[id] ?? {};
      const pieces = wikiPieces(entry.markup as string);
      const body = pieces.map((p) => p.text).join("");
      // Extraction alone (no authored attributes): what an author who
      // writes only the reference string gets.
      const bare = canonicalPipeline({ id: entry.id }, pieces, {
        extract: "auto",
      });
      const fields = bare.record as Record<string, string> & {
        authorsIncomplete?: boolean;
      };
      for (const [field, attribute] of Object.entries(FIELDS)) {
        fieldTally[half][field] ??= {
          correct: 0,
          wrong: 0,
          abstained: 0,
          spurious: 0,
          external: 0,
        };
        const tally = fieldTally[half][field];
        const corrected = annotation.corrected?.[attribute];
        const authored = entry.attrs[attribute as keyof typeof entry.attrs] as
          | string
          | undefined;
        const truth =
          corrected ??
          (authored && verifiable(field, authored, body)
            ? authored
            : undefined);
        const got = fields[field];
        if (truth === undefined) {
          if (authored) tally.external += 1;
          else if (got) tally.spurious += 1;
          continue;
        }
        if (!got) tally.abstained += 1;
        else if (matches(field, truth, got, Boolean(fields.authorsIncomplete)))
          tally.correct += 1;
        else {
          tally.wrong += 1;
          wrongFields.push(
            `${id} ${field}: ${JSON.stringify(truth)} -> ${JSON.stringify(got)}`,
          );
        }
      }
      const typeKey = `${entry.attrs.type ?? "-"} -> ${fields.type ?? "-"}`;
      types[typeKey] = (types[typeKey] ?? 0) + 1;

      // Regeneration from the body alone (extraction on, default source):
      // the case where an incorrect entry would be the extractor's fault.
      // (On the real pages, explicit attributes - expanded journal names,
      // completed author lists - win by design and are not judged here.)
      const r = regen[half];
      if (bare.content === "generated") {
        r.generated += 1;
        const same = tokens(plain(bare.segments)) === tokens(body);
        const verdict = same ? "correct" : annotation.regeneration;
        if (!same) r.reviewed += 1;
        if (verdict === "correct") r.correct += 1;
        else if (verdict === "incorrect") {
          r.incorrect += 1;
          incorrect.push(id);
        } else
          unreviewed.push(
            `${id}\n    body: ${body}\n    gen:  ${plain(bare.segments)}`,
          );
      } else {
        r.kept += 1;
        for (const b of bare.blockers) {
          const k = b.replace(/:.*$/u, "");
          blockers[k] = (blockers[k] ?? 0) + 1;
        }
        // Unnecessary: what extraction found would have reproduced the body.
        if (tokens(plain(bare.segments)) === tokens(body)) r.unnecessary += 1;
      }
    }

    const report = {
      fields: fieldTally,
      regeneration: regen,
      types,
      blockers,
      incorrect,
      unreviewed,
      wrongFields,
    };
    if (REPORT) writeFileSync(REPORT, JSON.stringify(report, null, 2));
    console.table(
      Object.fromEntries(
        Object.entries(fieldTally.dev).map(([k, v]) => [`dev ${k}`, v]),
      ),
    );
    console.table(
      Object.fromEntries(
        Object.entries(fieldTally.holdout).map(([k, v]) => [`holdout ${k}`, v]),
      ),
    );
    console.table(regen);
    console.log(JSON.stringify({ blockers, types }, null, 1));
    // Every regeneration the token check cannot confirm has a hand verdict.
    expect(unreviewed).toEqual([]);
    expect(regen.dev.incorrect + regen.holdout.incorrect).toBe(0);
  });
});

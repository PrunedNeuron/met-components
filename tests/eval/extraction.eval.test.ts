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
 * is CORRECT only when (1) every field it shows equals ground truth,
 * compared field by field (authors as an ordered family-name list),
 * (2) those fields appear in the entry in display order, and (3) it
 * drops or adds no bibliographic token of the body, apart from a
 * difference recorded exactly in review (`tokenDiff`). A shown field
 * without ground truth fails the run until it is reviewed (`verified`).
 * Reviewed errors (`known`) are reported as INCORRECT, never as correct,
 * and a new one fails the run. A kept body is an UNNECESSARY FALLBACK
 * when the extraction alone would have reproduced it.
 *
 * Limitations (read the numbers with them):
 * - The holdout is not independent: the rules were tuned while looking at
 *   the whole corpus, so holdout figures are optimistic.
 * - Ground truth is author-written attributes, partly copied from the same
 *   text, plus review by the rule author; nobody else checked it.
 * - The corpus is narrow: two wikis of one research programme, mostly
 *   AMS / department style, a few hundred entries.
 */
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type ReferenceMetadata,
  referenceCoverage,
} from "../../src/shared/referenceMetadata";
import { canonicalPipeline } from "../../src/shared/referencePipeline.fixture";
import annotations from "../fixtures/bibliography/corpus.annotations.json";
import archiveAnnotations from "../fixtures/bibliography/corpus.archive.annotations.json";
import archiveCorpus from "../fixtures/bibliography/corpus.archive.json";
import corpus from "../fixtures/bibliography/corpus.json";
import { wikiPieces } from "./corpusBody";

const ENABLED = process.env.MET_EVAL === "1";
const REPORT = process.env.MET_EVAL_REPORT;

type Entry = (typeof corpus.entries)[number];
type Annotation = {
  corrected?: Record<string, string>;
  verified?: Record<string, string>;
  tokenDiff?: { dropped: string[]; added: string[] };
  known?: string;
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

/** Body tokens the entry drops and entry tokens the body lacks (multisets). */
function tokenDiff(body: string, generated: string) {
  const count = (text: string) => {
    const counts = new Map<string, number>();
    for (const t of tokens(text).split(" ").filter(Boolean))
      counts.set(t, (counts.get(t) ?? 0) + 1);
    return counts;
  };
  const a = count(body);
  const b = count(generated);
  const less = (x: Map<string, number>, y: Map<string, number>) =>
    [...x].flatMap(([t, n]) => Array(Math.max(0, n - (y.get(t) ?? 0))).fill(t));
  return { dropped: less(a, b), added: less(b, a) };
}

/**
 * The archive's loss measure. Words are compared after the formatting a
 * generated entry legitimately applies: locator labels ("Volume128",
 * "pp."), digit grouping (an ISBN's hyphens) and initials written
 * together ("Bringi VN" -> "V. N. Bringi"). `dropped`: a word of the
 * authored text absent from the entry (information loss). `added`: a
 * word the entry states more often than the text (duplication).
 */
/** Words of the body the output drops, and words it adds. `linked` is
 * the DOI link targets the body carries: a DOI written out from its own
 * link is in the source, any other new word is not. */
function archiveDiff(body: string, generated: string, linked = "") {
  const LABELS = new Set([
    "pp",
    "p",
    "vol",
    "volume",
    "no",
    "issue",
    "eds",
    "ed",
    // "Editors:" is the same label as "(Eds.)", spelled out.
    "editors",
    "editor",
  ]);
  const words = (text: string) =>
    fold(
      text
        .replace(/https?:\/\/(?:dx\.)?doi\.org\//giu, " ")
        .replace(/\bdoi:\s*/giu, " ")
        .replace(
          /\bISBN(?:-1[03])?\s*:?\s*([\dXx][\dXx\s\u2010-\u2015-]{8,})/gu,
          (_, n: string) => `isbn ${n.replace(/[^\dXx]/gu, "")}`,
        )
        .replace(/\b([A-Za-z]+)(\d+)\b/gu, "$1 $2")
        .replace(/\b([A-Z])\.?\s*([A-Z])\.?(?=[\s,;]|$)/gu, "$1$2"),
    )
      .split(" ")
      .filter(
        (t) =>
          t &&
          !LABELS.has(t) &&
          !["and", "https", "http", "doi", "in", "et", "al", "to"].includes(t),
      );
  const a = words(body);
  const b = words(generated);
  const inB = new Set(b);
  const count = (list: string[]) => {
    const m = new Map<string, number>();
    for (const t of list) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  };
  const ca = count([...a, ...words(linked)]);
  const dropped = [...new Set(a)].filter((t) => !inB.has(t));
  const added = [...count(b)]
    .filter(([t, n]) => n > (ca.get(t) ?? 0))
    .map(([t]) => t);
  return { dropped, added };
}

const plain = (segments: unknown[][]) => segments.map((s) => s[1]).join("");

/** Resolved field -> the attribute that gives it explicitly. */
const ATTRIBUTE_OF: Record<string, string> = {
  authors: "authors",
  year: "year",
  yearSuffix: "year-suffix",
  status: "status",
  title: "publication-title",
  containerTitle: "container-title",
  volume: "volume",
  issue: "issue",
  pages: "pages",
  doi: "doi",
  url: "url",
  type: "type",
  publisher: "publisher",
  editor: "editor",
  number: "number",
  date: "date",
  arxiv: "arxiv",
  isbn: "isbn",
  issn: "issn",
  pmid: "pmid",
  genre: "genre",
  version: "version",
  processingLevel: "processing-level",
  eventDate: "event-date",
  eventPlace: "event-place",
  presentation: "presentation",
};

/** The display order of fields in a generated entry. */
const ORDER = [
  "authors",
  "year",
  "title",
  "containerTitle",
  "volume",
  "issue",
  "pages",
  "doi",
] as const;

/** Every field a generated entry can show and is judged on. */
const JUDGED = [
  ...ORDER,
  "status",
  "date",
  "number",
  "publisher",
  "editor",
  "url",
  "arxiv",
  "isbn",
  "issn",
  "pmid",
] as const;

/** One spelling of an address (a DOI in any written form as `doi:`). */
const address = (href: string) => {
  const doi = /\b(10\.\d{4,9}\/\S+|10\/[a-z0-9]+)$/iu.exec(
    decodeURIComponent(href).replace(/[.,;]+$/u, ""),
  )?.[1];
  if (doi && /doi/iu.test(href)) return `doi:${doi.toLowerCase()}`;
  return href
    .toLowerCase()
    .replace(/^https?:\/\//u, "")
    .replace(/^www\./u, "")
    .replace(/[/.,;]+$/u, "");
};

/**
 * What of the body's markup and links the entry lost: a subscript,
 * superscript or code span not carried onto the same text, a link whose
 * destination the entry does not lead to.
 */
function lostMarkupOrLinks(
  pieces: ReturnType<typeof wikiPieces>,
  segments: unknown[][],
): string[] {
  const lost: string[] = [];
  // Each sub/sup/code stretch, with the letters and digits around it: the
  // entry must hold exactly the body's stretches, each in its own place.
  const stretches = (
    parts: Array<{ text: string; kind?: string }>,
  ): Map<string, number> => {
    const counts = new Map<string, number>();
    const all = parts.map((part) => part.text).join("");
    let offset = 0;
    for (const part of parts) {
      const at = offset;
      offset += part.text.length;
      if (!part.kind) continue;
      const before = /[\p{L}\p{N}]*$/u.exec(all.slice(0, at))?.[0] ?? "";
      const after = /^[\p{L}\p{N}]*/u.exec(all.slice(offset))?.[0] ?? "";
      const key = `${part.kind} ${JSON.stringify([before, part.text.trim(), after])}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };
  const NOTATION = new Set(["sub", "sup", "code"]);
  const body = stretches(
    pieces.map((piece) => ({
      text: piece.text,
      kind: (piece.kinds ?? []).find((kind) => NOTATION.has(kind)),
    })),
  );
  const entry = stretches(
    segments.map((segment) => ({
      text: String(segment[1]),
      kind: NOTATION.has(String(segment[0])) ? String(segment[0]) : undefined,
    })),
  );
  for (const key of new Set([...body.keys(), ...entry.keys()]))
    if ((body.get(key) ?? 0) !== (entry.get(key) ?? 0))
      lost.push(
        `markup ${key} body×${body.get(key) ?? 0} entry×${entry.get(key) ?? 0}`,
      );
  // Every body link is in the entry; a link on wording sits on the same
  // wording the body linked.
  const hrefs = new Map<string, number>();
  for (const segment of segments.filter((s) => s[0] === "a")) {
    const href = address(String(segment[2]));
    hrefs.set(href, (hrefs.get(href) ?? 0) + 1);
    const label = String(segment[1]).trim();
    // Labels the formatter writes (addresses, arXiv and PMID ids).
    if (/^(?:https?:\/\/|www\.|doi:|10\.\d|arxiv:|pmid:)/iu.test(label))
      continue;
    if (
      !pieces.some(
        (piece) =>
          piece.href &&
          address(piece.href) === href &&
          piece.text.trim() === label,
      )
    )
      lost.push(`link label ${JSON.stringify(label)} on ${href}`);
  }
  for (const piece of pieces)
    if (piece.href && !hrefs.has(address(piece.href)))
      lost.push(`link ${piece.href}`);
  return lost;
}

/** The ground truth for a field: hand review, else a checkable attribute. */
function truthOf(
  field: string,
  entry: Entry,
  annotation: Annotation,
  body: string,
): string | undefined {
  const attribute = FIELDS[field] ?? field;
  const reviewed =
    annotation.verified?.[field] ?? annotation.corrected?.[attribute];
  if (reviewed !== undefined) return reviewed;
  const authored = entry.attrs[attribute as keyof typeof entry.attrs] as
    | string
    | undefined;
  return authored && verifiable(field, authored, body) ? authored : undefined;
}

type Verdict = { kind: "correct" | "incorrect" | "review"; why: string };

/**
 * A generated entry is CORRECT only when (1) every field it shows equals
 * reviewed ground truth, compared field by field (authors as an ordered
 * family-name list), (2) those fields appear in the entry in display
 * order, each where its value is, and (3) it neither drops nor adds a
 * bibliographic token of the body. A shown field without ground truth
 * is REVIEW, not correct.
 */
function judge(
  entry: Entry,
  annotation: Annotation,
  body: string,
  bare: ReturnType<typeof canonicalPipeline>,
  pieces: ReturnType<typeof wikiPieces>,
): Verdict {
  const record = bare.record as Record<string, string> & {
    authorsIncomplete?: boolean;
  };
  const { shown } = referenceCoverage(record as ReferenceMetadata, {});
  const missing: string[] = [];
  for (const field of JUDGED) {
    if (!shown.has(field) || !record[field]) continue;
    const truth = truthOf(field, entry, annotation, body);
    if (truth === undefined) {
      missing.push(field);
      continue;
    }
    if (
      !matches(field, truth, record[field], Boolean(record.authorsIncomplete))
    )
      return {
        kind: "incorrect",
        why: `${field} ${JSON.stringify(record[field])} != ${JSON.stringify(truth)}`,
      };
  }
  const text = ` ${fold(plain(bare.segments))} `;
  let at = 0;
  for (const field of ORDER) {
    if (!shown.has(field) || !record[field]) continue;
    const probe =
      field === "authors"
        ? families(record[field])[0]
        : fold(
            field === "year"
              ? `${record.year}${record.yearSuffix ?? ""}`
              : record[field],
          );
    const found = probe ? text.indexOf(` ${probe} `, at) : -1;
    if (found < 0)
      return { kind: "incorrect", why: `${field} out of order or absent` };
    at = found + 1;
  }
  // (4) The body's subscripts, superscripts, code and links are carried.
  const lost = lostMarkupOrLinks(pieces, bare.segments as unknown[][]);
  if (lost.length > 0)
    return { kind: "incorrect", why: `lost ${lost.join(", ")}` };
  const diff = tokenDiff(body, plain(bare.segments));
  if (diff.dropped.length + diff.added.length > 0) {
    const reviewed = annotation.tokenDiff;
    if (!reviewed) missing.push(`tokens ${JSON.stringify(diff)}`);
    else if (JSON.stringify(reviewed) !== JSON.stringify(diff))
      return { kind: "incorrect", why: `tokens ${JSON.stringify(diff)}` };
  } else if (annotation.tokenDiff) {
    // A reviewed difference the entry no longer has: the review is stale.
    return {
      kind: "incorrect",
      why: "stale tokenDiff: the entry now keeps every token",
    };
  }
  return missing.length
    ? { kind: "review", why: `no ground truth: ${missing.join(", ")}` }
    : { kind: "correct", why: "" };
}

describe.skipIf(!ENABLED)("corpus evaluation", () => {
  it("reports field accuracy, types and regeneration outcomes", () => {
    const entries = corpus.entries.filter((e) => e.markup);
    // The verdict depends only on an entry's markup and attributes, so a
    // review of one entry holds for every byte-identical copy of it (the
    // same reference repeated on a hidden or testing copy of a page).
    // Two different reviews of identical input are a contradiction.
    const reviewOf = new Map<string, Annotation>();
    for (const entry of entries) {
      const annotation = ANNOTATIONS[key(entry)];
      if (!annotation) continue;
      const signature = JSON.stringify([entry.markup, entry.attrs]);
      const other = reviewOf.get(signature);
      if (other && JSON.stringify(other) !== JSON.stringify(annotation))
        throw new Error(
          `conflicting reviews of identical input: ${key(entry)}`,
        );
      reviewOf.set(signature, annotation);
    }
    const halves = split(corpus.entries);
    // Production: what visitors read. Hidden, testing, backup, ignored and
    // playground pages, and byte-identical copies of an earlier production
    // entry, are non-production - still judged and gated (regression
    // coverage), reported apart so they do not inflate the numbers.
    const NON_PRODUCTION =
      /(?:^|\/)(?:hidden|testing|backup|ignore[^/]*|playground)(?:\/|$)/iu;
    const productionSignatures = new Set<string>();
    const scope = (entry: (typeof entries)[number]) => {
      const signature = JSON.stringify([entry.markup, entry.attrs]);
      if ("ignoredTab" in entry && entry.ignoredTab) return "ignoredTab";
      if (NON_PRODUCTION.test(entry.page)) return "nonProduction";
      if (productionSignatures.has(signature)) return "nonProduction";
      productionSignatures.add(signature);
      return "production";
    };
    const byScope = {
      production: { entries: 0, correct: 0, incorrect: 0, review: 0, kept: 0 },
      ignoredTab: { entries: 0, correct: 0, incorrect: 0, review: 0, kept: 0 },
      nonProduction: {
        entries: 0,
        correct: 0,
        incorrect: 0,
        review: 0,
        kept: 0,
      },
    };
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
        review: 0,
        kept: 0,
        enhanced: 0,
        omitted: 0,
        withLeftovers: 0,
        unnecessary: 0,
      },
      holdout: {
        generated: 0,
        correct: 0,
        incorrect: 0,
        review: 0,
        kept: 0,
        enhanced: 0,
        omitted: 0,
        withLeftovers: 0,
        unnecessary: 0,
      },
    };
    const types: Record<string, number> = {};
    const blockers: Record<string, number> = {};
    const unreviewed: string[] = [];
    const unexpected: string[] = [];
    const fixedKnown: string[] = [];
    const incorrect: string[] = [];
    const wrongFields: string[] = [];
    const inequivalent: string[] = [];

    for (const entry of entries) {
      const id = key(entry);
      const half = halves.get(id) ?? "dev";
      const s = byScope[scope(entry)];
      s.entries += 1;
      const annotation =
        ANNOTATIONS[id] ??
        reviewOf.get(JSON.stringify([entry.markup, entry.attrs])) ??
        {};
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
      // A kept body shown styled in place still carries its blockers: it
      // is kept, not regenerated.
      // Every constructed entry is judged, with or without text appended.
      if (bare.content === "generated") {
        r.generated += 1;
        if ((bare.notes ?? []).some((n) => n.startsWith("residual:")))
          r.withLeftovers += 1;
        // Text an explicit `generated` left out (noted, never silent).
        if ((bare.notes ?? []).some((n) => n.startsWith("omitted:")))
          r.omitted += 1;
        const judged = judge(entry, annotation, body, bare, pieces);
        // A reviewed error stays an error; a fixed one must drop its note.
        const verdict: Verdict = annotation.known
          ? { kind: "incorrect", why: `known: ${annotation.known}` }
          : judged;
        if (annotation.known && judged.kind === "correct") fixedKnown.push(id);
        s[verdict.kind] += 1;
        if (verdict.kind === "correct") {
          r.correct += 1;
          // Same fields, same entry: the fields read from the text, given
          // as attributes instead, render exactly the structured part of
          // what the text rendered (text no field holds, and markup on it,
          // have no attribute to carry them).
          const attrs: Record<string, string> = { id: entry.id };
          for (const [field, value] of Object.entries(bare.record))
            if (typeof value === "string" && ATTRIBUTE_OF[field])
              attrs[ATTRIBUTE_OF[field]] = value;
          // An incomplete list is written "...; others" as an attribute.
          if (bare.record.authorsIncomplete && attrs.authors)
            attrs.authors += "; others";
          const fromAttributes = canonicalPipeline(attrs, [], {});
          const structured = referenceCoverage(
            bare.record as ReferenceMetadata,
            {},
          ).segments.map((segment) =>
            segment.kind === "text"
              ? ["text", segment.value]
              : segment.kind === "emphasis"
                ? [segment.tag, segment.value]
                : ["a", segment.value, segment.href],
          );
          if (
            JSON.stringify(fromAttributes.segments) !==
            JSON.stringify(structured)
          )
            inequivalent.push(id);
        } else if (verdict.kind === "incorrect") {
          r.incorrect += 1;
          incorrect.push(`${id}: ${verdict.why}`);
          if (!annotation.known) unexpected.push(`${id}: ${verdict.why}`);
        } else {
          r.review += 1;
          unreviewed.push(
            `${id} (${verdict.why})\n    body: ${body}\n    gen:  ${plain(bare.segments)}\n    fields: ${JSON.stringify(bare.record)}`,
          );
        }
      } else {
        s.kept += 1;
        r.kept += 1;
        // Kept wording, recognised fields formatted in place (a safe
        // fallback, never counted as a regeneration).
        if (bare.content === "enhanced") r.enhanced += 1;
        for (const b of bare.blockers) {
          const k = b.replace(/:.*$/u, "");
          blockers[k] = (blockers[k] ?? 0) + 1;
        }
        // Unnecessary: what extraction found would have reproduced the body.
        const formatted = referenceCoverage(
          bare.record as ReferenceMetadata,
        ).segments.map((segment) => segment.value);
        if (tokens(formatted.join("")) === tokens(body)) r.unnecessary += 1;
      }
    }

    const report = {
      fields: fieldTally,
      regeneration: regen,
      scope: byScope,
      types,
      blockers,
      incorrect,
      unexpected,
      fixedKnown,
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
    console.table(byScope);
    console.log(JSON.stringify({ blockers, types }, null, 1));
    // Every shown field of every regeneration has reviewed ground truth,
    // and the only incorrect regenerations are the reviewed, reported ones
    // (corpus.annotations.json `known`), so a new error fails here.
    expect(unreviewed).toEqual([]);
    expect(unexpected).toEqual([]);
    expect(inequivalent).toEqual([]);
    expect(fixedKnown).toEqual([]);
  });

  // The archive: ordinary publication lists outside <met bibliography>
  // (corpus.archive.json), evaluated on their own. Structural checks
  // and human review of individual fields are independent.
  it("reports the publication archive separately", () => {
    const ACCEPT: Record<string, readonly string[]> = {
      conference: ["inproceedings", "conference", "presentation", "poster"],
      article: ["article"],
      thesis: ["phdthesis", "mastersthesis", "thesis"],
      dataset: ["dataset"],
    };
    // A page's heading is a prior, not ground truth: a "peer-reviewed
    // publications" list also holds preprints, proceedings papers and
    // chapters. Those types are plausible there - counted apart, never as
    // correct and never as wrong. Only a reviewed type (`fields.type`)
    // is ground truth.
    const PLAUSIBLE: Record<string, readonly string[]> = {
      article: ["preprint", "inproceedings", "incollection"],
    };
    const known = archiveAnnotations.entries as Record<
      string,
      { known?: string; fields?: Record<string, string>; note?: string }
    >;
    // Include enhanced records in the coverage report, independently of
    // the generated-only structural and verification counts.
    const missingFields: string[] = [];
    const fieldMisses: string[] = [];
    const groups: Record<string, Record<string, number>> = {};
    const lossy: { key: string; dropped: string[]; added: string[] }[] = [];
    const typeMisses: { key: string; expect: string; got: string }[] = [];
    const contents: Record<string, string> = {};
    for (const entry of archiveCorpus.entries) {
      const id = `${entry.site}:${entry.page}:${entry.line}`;
      const group = `${entry.site} ${entry.expect}`;
      groups[group] ??= {
        items: 0,
        generated: 0,
        enhanced: 0,
        manual: 0,
        incorrect: 0,
        structural: 0,
        verified: 0,
        partial: 0,
        missingFields: 0,
        needsReview: 0,
        typeCorrect: 0,
        typePlausible: 0,
        typeWrong: 0,
        typeMissing: 0,
        typeAbstained: 0,
      };
      const g = groups[group] as Record<string, number>;
      g.items += 1;
      const pieces = wikiPieces(entry.markup);
      const body = pieces.map((p) => p.text).join("");
      const result = canonicalPipeline({ id: "a" }, pieces, {
        extract: "auto",
      });
      g[result.content] = (g[result.content] ?? 0) + 1;
      contents[id] = result.content;
      const record = result.record as Record<string, unknown>;
      const reviewed = Object.entries(known[id]?.fields ?? {});
      let missing = 0;
      let wrong = false;
      for (const [field, value] of reviewed) {
        const got = record[field];
        if (got == null || got === "") {
          missing++;
          g.missingFields += 1;
          missingFields.push(`${id} ${field}: ${JSON.stringify(value)}`);
        } else if (got !== value) {
          wrong = true;
          fieldMisses.push(
            `${id} ${field}: ${JSON.stringify(value)} -> ${JSON.stringify(got)}`,
          );
        }
      }
      if (result.content === "generated") {
        const linked = pieces
          .flatMap((p) =>
            p.href && /^https?:\/\/(?:dx\.)?doi\.org\//iu.test(p.href)
              ? [p.href]
              : [],
          )
          .join(" ");
        const { dropped, added } = archiveDiff(
          body,
          plain(result.segments),
          linked,
        );
        if (dropped.length > 0 || added.length > 0) {
          g.incorrect += 1;
          if (!known[id]?.known) lossy.push({ key: id, dropped, added });
        } else {
          // Every word kept (structurally preserved); verified when a
          // person has checked its fields, else it still needs review.
          g.structural += 1;
          if (wrong || missing === reviewed.length) g.needsReview += 1;
          else if (missing > 0) g.partial += 1;
          else g.verified += 1;
        }
      }
      const reviewedType = known[id]?.fields?.type;
      const accept = reviewedType ? [reviewedType] : ACCEPT[entry.expect];
      if (accept) {
        const got = String(record.type ?? "");
        if (!got && reviewedType) g.typeMissing += 1;
        else if (!got) g.typeAbstained += 1;
        else if (accept.includes(got)) g.typeCorrect += 1;
        else if (!reviewedType && PLAUSIBLE[entry.expect]?.includes(got))
          g.typePlausible += 1;
        else {
          g.typeWrong += 1;
          typeMisses.push({ key: id, expect: entry.expect, got });
        }
      }
    }
    const report = {
      groups,
      lossy,
      typeMisses,
      fieldMisses,
      missingFields,
      contents,
    };
    const out = process.env.MET_EVAL_ARCHIVE_REPORT;
    if (out) writeFileSync(out, JSON.stringify(report, null, 2));
    console.table(groups);
    if (missingFields.length)
      console.log("Missing reviewed fields", missingFields);
    // Losing or repeating the author's words is never acceptable.
    expect(lossy).toEqual([]);
    // A reviewed field the extraction now reads differently is a regression.
    expect(fieldMisses).toEqual([]);
  });
});

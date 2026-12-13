/**
 * The resolution half of the bibliography pipeline:
 *
 *   authored body + explicit attributes
 *     -> extraction (referenceExtract.ts, lazily loaded)
 *     -> field-level resolution (here: explicit > extracted)
 *     -> reliability and completeness (here: issues, profiles)
 *     -> one resolved record every consumer reads (entry, citations,
 *        preview, exports, structured data)
 *
 * Kept free of the extractor so that reading a reference never loads the
 * parser. MIRRORED by dokuwiki-plugin/metcomponents/inc/bibresolve.php;
 * both are held to tests/fixtures/bibliography/pipeline.json.
 */

import { required as REQUIRED } from "./bibliographyProfiles.json";
import { normalizeDoi } from "./doi";
import type { BodySpan } from "./referenceBody";
import type { ExtractedFields, ExtractionResult } from "./referenceExtract";

/** The resolved fields that extraction can supply, in attribute order. */
export const RESOLVED_FIELDS = [
  "authors",
  "year",
  "yearSuffix",
  "date",
  "status",
  "title",
  "containerTitle",
  "volume",
  "issue",
  "pages",
  "number",
  "publisher",
  "editor",
  "doi",
  "url",
  "arxiv",
  "isbn",
  "issn",
  "pmid",
  "type",
] as const;
export type ResolvedField = (typeof RESOLVED_FIELDS)[number];

/**
 * One finding about a reference. `resolved` issues are kept for
 * diagnostics (an explicit attribute settled them) but never block
 * anything; `unresolved` ones block only the consumers that use `field`.
 */
export type ReferenceIssue = {
  code: string;
  field?: ResolvedField;
  resolved: boolean;
  detail?: string;
};

/** What the extractor contributed, kept for reconstruction decisions. */
export type ReferenceAnalysis = {
  /** Body content no field represents. */
  residual: string[];
  /** Fields the body itself held (whatever the attributes say). */
  bodyFields?: ResolvedField[];
  /** Semantic markup in the authored body, with the letters and digits
   * directly around it (where it sits in a word: "CO" + "2"). */
  spans: Array<
    BodySpan & {
      text: string;
      before?: string;
      after?: string;
      occurrences?: number;
    }
  >;
  /** The authored body's links, with their labels located the same way. */
  links?: Array<{
    href: string;
    text: string;
    before?: string;
    after?: string;
    occurrences?: number;
  }>;
  /** Why the type was inferred, if it was. */
  typeBasis?: string;
};

/** The fields `resolveFields` reads and writes. */
export type ResolvableRecord = Partial<Record<ResolvedField, string>> & {
  authorsIncomplete?: boolean;
  undated?: boolean;
  provenance?: Partial<Record<ResolvedField, "extracted">>;
  issues?: ReferenceIssue[];
  analysis?: ReferenceAnalysis;
};

/** Extraction issue code -> the field it is about. */
function issueField(code: string): ResolvedField | undefined {
  if (code.startsWith("ambiguous:"))
    return code.slice("ambiguous:".length) as ResolvedField;
  if (code === "authors-ambiguous" || code === "authors-incomplete")
    return "authors";
  if (code === "year-not-found") return "year";
  if (code === "title-ambiguous") return "title";
  if (code === "editors-ambiguous") return "editor";
  return undefined;
}

export const fold = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐-―-]/gu, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, " ")
    .trim();

/** "J. Atmos. Sci." abbreviates "Journal of the Atmospheric Sciences". */
export function abbreviates(short: string, long: string): boolean {
  const functionWords = new Set([
    "of",
    "the",
    "and",
    "for",
    "in",
    "on",
    "de",
    "und",
    "&",
  ]);
  const shortWords = fold(short)
    .split(" ")
    .filter((w) => !functionWords.has(w));
  const longWords = fold(long)
    .split(" ")
    .filter((w) => !functionWords.has(w));
  let j = 0;
  for (const word of shortWords) {
    while (
      j < longWords.length &&
      !(longWords[j] as string).startsWith(
        word.slice(0, Math.max(1, word.length)),
      )
    )
      j += 1;
    if (j >= longWords.length) return false;
    j += 1;
  }
  return shortWords.length > 0;
}

const familyNames = (authors: string) =>
  authors
    .split(";")
    .map((name) => fold(name.split(",")[0] ?? ""))
    .filter(Boolean);

/** Whether an explicit value and an extracted one name different things. */
function fieldsConflict(
  field: ResolvedField,
  explicit: string,
  extracted: string,
): boolean {
  switch (field) {
    case "doi":
      return (
        normalizeDoi(explicit)?.toLowerCase() !==
        normalizeDoi(extracted)?.toLowerCase()
      );
    case "pages":
      return (
        fold(explicit).replace(/\s/gu, "") !==
        fold(extracted).replace(/\s/gu, "")
      );
    case "title":
    case "containerTitle":
    case "publisher": {
      const a = fold(explicit);
      const b = fold(extracted);
      return !(
        a === b ||
        a.includes(b) ||
        b.includes(a) ||
        abbreviates(extracted, explicit) ||
        abbreviates(explicit, extracted)
      );
    }
    case "authors": {
      // Initials may be expanded by hand; the family names may not differ.
      const a = familyNames(explicit);
      const b = familyNames(extracted);
      return a[0] !== b[0];
    }
    case "type":
      return false;
    default:
      return fold(explicit) !== fold(extracted);
  }
}

/**
 * Explicit metadata always wins; extraction fills the gaps. A
 * disagreement is recorded as a resolved `conflict` (the explicit value
 * is the correction); an extraction finding about a field the author set
 * explicitly is resolved by it, others stay unresolved.
 */
export function resolveFields<T extends ResolvableRecord>(
  explicit: T,
  extraction: ExtractionResult | undefined,
): T {
  if (!extraction) return explicit;
  const merged: T = { ...explicit };
  const provenance: Partial<Record<ResolvedField, "extracted">> = {};
  const issues: ReferenceIssue[] = [];
  const fields = extraction.fields as ExtractedFields & Record<string, unknown>;
  for (const field of RESOLVED_FIELDS) {
    const value = fields[field];
    if (typeof value !== "string" || value === "") continue;
    const current = explicit[field];
    if (!current) {
      (merged as ResolvableRecord)[field] =
        field === "doi" ? normalizeDoi(value) : value;
      provenance[field] = "extracted";
    } else if (fieldsConflict(field, current, value)) {
      issues.push({ code: "conflict", field, resolved: true, detail: value });
    }
  }
  if (provenance.authors && fields.authorsIncomplete)
    merged.authorsIncomplete = true;
  resolveDependentDates(
    merged,
    explicit,
    typeof fields.year === "string" ? fields.year : undefined,
    provenance,
    issues,
  );
  if (!explicit.year && !explicit.status && !explicit.date && fields.undated)
    merged.undated = true;
  for (const code of extraction.issues) {
    const field = issueField(code);
    // An `et al.` list is a fact about the text, not a problem - unless
    // the author completed the list explicitly.
    if (code === "authors-incomplete" && !provenance.authors) continue;
    issues.push({
      code: field && code.startsWith("ambiguous:") ? "ambiguous" : code,
      ...(field ? { field } : {}),
      resolved: Boolean(field && explicit[field]),
    });
  }
  if (Object.keys(provenance).length > 0) merged.provenance = provenance;
  if (issues.length > 0) merged.issues = issues;
  return merged;
}

/**
 * Year, date and year suffix describe one fact: an explicit correction of
 * one never leaves an extracted value that contradicts it.
 * - explicit year, extracted date of another year: the date is dropped;
 * - explicit date, no explicit year: the year is the date's;
 * - an extracted suffix belongs to the extracted year only.
 * (Status is independent: "2021, in press" is a valid pair.)
 */
function resolveDependentDates(
  merged: ResolvableRecord,
  explicit: ResolvableRecord,
  extractedYear: string | undefined,
  provenance: Partial<Record<ResolvedField, "extracted">>,
  issues: ReferenceIssue[],
): void {
  const yearOf = (date: string | undefined) => /^\d{4}/u.exec(date ?? "")?.[0];
  if (
    explicit.year &&
    provenance.date &&
    yearOf(merged.date) !== explicit.year
  ) {
    issues.push({
      code: "dependent",
      field: "date",
      resolved: true,
      detail: merged.date,
    });
    delete merged.date;
    delete provenance.date;
  }
  const dateYear = yearOf(explicit.date);
  if (!explicit.year && dateYear && merged.year !== dateYear) {
    if (merged.year)
      issues.push({
        code: "conflict",
        field: "year",
        resolved: true,
        detail: merged.year,
      });
    merged.year = dateYear;
    delete provenance.year;
  }
  if (provenance.yearSuffix && merged.year !== extractedYear) {
    issues.push({
      code: "dependent",
      field: "yearSuffix",
      resolved: true,
      detail: merged.yearSuffix,
    });
    delete merged.yearSuffix;
    delete provenance.yearSuffix;
  }
}

// ------------------------------------------------------------ completeness

/** Required fields of a type's generated entry (bibliographyRules.json). */
type Profile = { all: string[]; anyOf?: string[] };
const PROFILES = REQUIRED as unknown as Record<string, Profile>;

/** The type a generated entry and the exports use: authored, else inferred. */
export function profileType(type: string | undefined): string {
  const name = (type ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/gu, "-");
  const aliases: Record<string, string> = {
    "article-journal": "article",
    journal: "article",
    "paper-conference": "inproceedings",
    conference: "inproceedings",
    chapter: "incollection",
    inbook: "incollection",
    "report-technical": "techreport",
    report: "techreport",
    mastersthesis: "thesis",
    data: "dataset",
    unpublished: "preprint",
    manuscript: "preprint",
  };
  const resolved = aliases[name] ?? name;
  return PROFILES[resolved] ? resolved : "misc";
}

const present = (record: ResolvableRecord, key: string) =>
  key
    .split("|")
    .some((alternative) =>
      alternative === "authors"
        ? Boolean(record.authors)
        : Boolean(record[alternative as ResolvedField]),
    );

/** Missing required fields of the type's profile (empty when complete). */
export function missingRequired(record: ResolvableRecord): string[] {
  const profile = PROFILES[profileType(record.type)] as Profile;
  const missing = profile.all.filter((key) => !present(record, key));
  if (profile.anyOf && !profile.anyOf.some((key) => present(record, key)))
    missing.push(profile.anyOf.join("|"));
  return missing;
}

/** Unresolved issues about a field, or about the reference as a whole. */
const unresolvedIssues = (record: ResolvableRecord) =>
  (record.issues ?? []).filter((issue) => !issue.resolved);

/** One spelling of an address: without protocol, `www.` or trailing
 * punctuation, a DOI in any of its written forms as `doi:<doi>`. */
function addressOf(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//u, "")
    .replace(/^www\./u, "")
    .replace(/^(?:dx\.)?doi\.org\//u, "doi:")
    .replace(/^doi:\s*/u, "doi:")
    .replace(/^(10\.\d)/u, "doi:$1")
    .replace(/[/.,;]+$/u, "");
}

/**
 * The explicit metadata that informs extraction (referenceExtract.ts
 * constrainedByHints()): the title and container, as authored. Part of
 * the extraction's fingerprint (extractionContext()), so changing either
 * re-reads the body while purely presentational changes never do.
 * MIRRORED by bibresolve.php extractionHints().
 */
export function extractionHints(record: {
  title?: string;
  containerTitle?: string;
}): { title?: string; containerTitle?: string } {
  const title = record.title?.replace(/\s+/gu, " ").trim();
  const containerTitle = record.containerTitle?.replace(/\s+/gu, " ").trim();
  return {
    ...(title ? { title } : {}),
    ...(containerTitle ? { containerTitle } : {}),
  };
}

export const extractionContext = (hints: {
  title?: string;
  containerTitle?: string;
}): string =>
  hints.title || hints.containerTitle
    ? `t=${hints.title ?? ""}\u0002c=${hints.containerTitle ?? ""}`
    : "";

/** Words that carry no bibliographic content of their own. */
const FILLER = new Set([
  "a",
  "an",
  "and",
  "at",
  "by",
  "de",
  "for",
  "from",
  "in",
  "of",
  "on",
  "the",
  "to",
  "und",
  "with",
  "vol",
  "no",
  "pp",
  "p",
]);

/** What a piece of body text no field took stands for, measured against
 * the resolved fields (explicit or extracted):
 * - `represented`: every content word is a field's word, a prefix of one
 *   (an abbreviation: "J. Hydrometeor." for "Journal of Hydrometeorology")
 *   or one of its numbers - a variant of what the entry already states
 *   (an obsolete abbreviated journal, the title as first written). The
 *   entry states it once, so it is not carried over.
 * - `unresolved`: it partly restates fields and partly says something
 *   else, or is too long to be a note - the entry could not state it
 *   faithfully either way, so it is never appended (and never dropped:
 *   the body is kept).
 * - `supplementary`: a short note no field holds ("Berlin, Germany",
 *   "[preprint]"), carried over as written.
 * Shared by reconstructionBlockers() and referenceEntry(); MIRRORED by
 * bibresolve.php residualRole(). */
export type ResidualRole = "represented" | "supplementary" | "unresolved";

export function residualVocabulary(record: ResolvableRecord): string[] {
  const words = new Set<string>();
  for (const field of RESOLVED_FIELDS) {
    if (field === "type" || field === "url" || field === "doi") continue;
    const value = record[field];
    if (typeof value !== "string") continue;
    // Single letters (initials) are no field's word: a bare "c" in the
    // text is a label, not a restated initial.
    for (const word of fold(value).split(/[\s-]+/u))
      if (word.length > 1 || /^\p{N}$/u.test(word)) words.add(word);
  }
  return [...words];
}

export function residualRole(
  part: string,
  vocabulary: readonly string[],
): ResidualRole {
  const words = new Set(vocabulary);
  const tokens = fold(part)
    .split(/[\s-]+/u)
    .filter((token) => token && !FILLER.has(token));
  // Only punctuation restates nothing; a lone word ("a", "and" - a link
  // label, a list marker) is still the author's text.
  if (tokens.length === 0)
    return /[\p{L}\p{N}]/u.test(part) ? "supplementary" : "represented";
  const abbreviated = new Set(
    Array.from(part.matchAll(/(?<![\p{L}\p{N}])(\p{L})\./gu), (m) =>
      fold(m[1] as string),
    ),
  );
  let accounted = 0;
  for (const token of tokens) {
    if (words.has(token)) accounted += 1;
    else if (/^\p{N}+$/u.test(token)) {
      // A number belongs to a field only when it is one of its numbers
      // (pages "14 072" written with a thin space are two of them).
      if (
        vocabulary.some(
          (word) => word.includes(token) && /^\p{N}+$/u.test(word),
        )
      )
        accounted += 1;
    } else if (
      // An abbreviation: a prefix of a field's word, written with its
      // point when it is a single letter ("J." - never a bare "a", a
      // link label or list marker).
      (token.length > 1 || abbreviated.has(token)) &&
      vocabulary.some(
        (word) => word.length > token.length && word.startsWith(token),
      )
    )
      accounted += 1;
  }
  const rest = tokens.length - accounted;
  if (rest === 0) return "represented";
  if (rest > 12 || (accounted >= 2 && accounted / tokens.length >= 0.5))
    return "unresolved";
  return "supplementary";
}

/**
 * Why a generated entry would not faithfully stand for the authored body,
 * and what it carries over instead. Only meaningful when the body was
 * analysed.
 * - `blockers` keep the body: a required field is missing, an unresolved
 *   ambiguity or conflict touches a field (the entry could state it
 *   wrongly), a field the body held has no place in the entry, or markup
 *   could not be located in the text the entry shows (`unplaced`, from
 *   referenceEntry()).
 * - `notes` are recoverable: text no field holds, appended to the entry
 *   as written (`residual:*`).
 */
export function reconstructionBlockers(
  record: ResolvableRecord,
  shown: ReadonlySet<string>,
  unplaced: readonly string[] = [],
): { blockers: string[]; notes: string[] } {
  const analysis = record.analysis;
  if (!analysis) return { blockers: ["not-analysed"], notes: [] };
  const blockers: string[] = [];
  for (const missing of missingRequired(record))
    blockers.push(`missing:${missing}`);
  for (const issue of unresolvedIssues(record)) {
    if (issue.code === "authors-incomplete") continue;
    blockers.push(issue.field ? `${issue.code}:${issue.field}` : issue.code);
  }
  // Every field the body held is in the entry the formatter writes
  // (referenceCoverage()); `type` is never printed, only implied.
  // A field an explicit attribute superseded (an extracted date of
  // another year than the explicit one) is corrected, not lost.
  const superseded = new Set(
    (record.issues ?? [])
      .filter((issue) => issue.resolved && issue.field)
      .map((issue) => issue.field),
  );
  for (const field of analysis.bodyFields ?? []) {
    if (field === "type" || shown.has(field)) continue;
    if (!record[field] && superseded.has(field)) continue;
    blockers.push(`unshown:${field}`);
  }
  // A link whose label is an address naming somewhere else ("https://
  // doi.org/10.1/x" linked to another page): which one is meant is the
  // author's call, never the entry's.
  for (const link of analysis.links ?? []) {
    const label = link.text.trim();
    if (
      /^(?:https?:\/\/|www\.|doi:\s*10\.|10\.\d)/iu.test(label) &&
      addressOf(label) !== addressOf(link.href)
    )
      blockers.push("link-mismatch");
  }
  blockers.push(...unplaced);
  // Text no field holds is carried over only when it adds something the
  // entry does not state (residualRole()); a restatement is left out, and
  // text the entry could not place faithfully keeps the body.
  const vocabulary = residualVocabulary(record);
  const notes: string[] = [];
  for (const part of analysis.residual) {
    if (part.trim() === "") continue;
    if (/^(?:link|url|doi):/u.test(part)) {
      notes.push(`residual:${part}`);
      continue;
    }
    const role = residualRole(part, vocabulary);
    if (role === "supplementary") notes.push(`residual:${part}`);
    else if (role === "represented") notes.push(`represented:${part}`);
    else blockers.push(`unresolved:${part.replace(/\s+/gu, " ").trim()}`);
  }
  return { blockers, notes };
}

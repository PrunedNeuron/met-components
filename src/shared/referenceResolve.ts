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
import type { BodyModel, BodySpan } from "./referenceBody";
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
  /** Semantic markup in the authored body. */
  spans: Array<BodySpan & { text: string }>;
  /** Why the type was inferred, if it was. */
  typeBasis?: string;
  /** The body model itself: a kept body is styled in place from it. */
  body?: BodyModel;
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

const fold = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐-―-]/gu, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, " ")
    .trim();

/** "J. Atmos. Sci." abbreviates "Journal of the Atmospheric Sciences". */
function abbreviates(short: string, long: string): boolean {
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

/**
 * Why a generated entry would not faithfully stand for the authored body
 * (empty when it would). Only meaningful when the body was analysed.
 */
export function reconstructionBlockers(
  record: ResolvableRecord,
  shown: ReadonlySet<string>,
): string[] {
  const blockers: string[] = [];
  const analysis = record.analysis;
  if (!analysis) return ["not-analysed"];
  for (const missing of missingRequired(record))
    blockers.push(`missing:${missing}`);
  for (const issue of unresolvedIssues(record)) {
    if (issue.code === "authors-incomplete") continue;
    blockers.push(issue.field ? `${issue.code}:${issue.field}` : issue.code);
  }
  for (const part of analysis.residual) blockers.push(`residual:${part}`);
  // Every field the body held must be in the entry the formatter writes
  // (referenceCoverage()); `type` is never printed, only implied.
  for (const field of analysis.bodyFields ?? []) {
    if (field !== "type" && !shown.has(field))
      blockers.push(`unshown:${field}`);
  }
  for (const span of analysis.spans) {
    if (span.kind === "i" || span.kind === "b") {
      // Emphasis the generated entry reproduces: the container's (or a
      // book's title) and a bold volume.
      const text = fold(span.text);
      const container = fold(record.containerTitle ?? "");
      const title = fold(record.title ?? "");
      if (
        text &&
        // The whole container: emphasis on part of it would be lost.
        (container === text ||
          text === fold(record.volume ?? "") ||
          (title === text && !record.containerTitle))
      )
        continue;
    }
    blockers.push(`markup:${span.kind}`);
  }
  return blockers;
}

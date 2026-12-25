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
import { mergeRelated } from "./referenceRelated";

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
  "genre",
  "version",
  "processingLevel",
  "related",
  "eventDate",
  "eventPlace",
  "presentation",
  "editor",
  "doi",
  "url",
  "arxiv",
  "isbn",
  "issn",
  "pmid",
  "type",
] as const;
type ResolvedField = (typeof RESOLVED_FIELDS)[number];
export type ReferenceProvenance = Partial<
  Record<Exclude<ResolvedField, "related">, "extracted">
> & { related?: "extracted" | "mixed" };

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
  /** What a citation calls an entry whose authors or year no rule reads. */
  openingName?: string;
  openingYear?: string;
  explicitRelated?: string;
  provenance?: ReferenceProvenance;
  issues?: ReferenceIssue[];
  analysis?: ReferenceAnalysis;
};

/** Extraction issue code -> the field it is about. */
function issueField(code: string): ResolvedField | undefined {
  if (code.startsWith("ambiguous:"))
    return code.slice("ambiguous:".length) as ResolvedField;
  if (/^authors-(?:ambiguous|irregular|incomplete)$/u.test(code))
    return "authors";
  if (code === "year-not-found" || code === "year-irregular") return "year";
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
  if (!extraction && !explicit.related) return explicit;
  const merged: T = { ...explicit };
  const provenance: ReferenceProvenance = {};
  const issues: ReferenceIssue[] = [];
  const authored = explicit.related;
  const inferred = extraction?.fields.related;
  if (authored || inferred) {
    const { related, conflicts } = mergeRelated(authored, inferred);
    merged.related = related;
    if (inferred && related !== authored) {
      provenance.related = authored ? "mixed" : "extracted";
      if (authored)
        merged.explicitRelated = mergeRelated(authored, undefined).related;
    }
    for (const detail of conflicts)
      issues.push({
        code: "related-conflict",
        field: "related",
        resolved: false,
        detail,
      });
  }
  if (!extraction) {
    if (issues.length) merged.issues = issues;
    return merged;
  }
  const fields = extraction.fields as ExtractedFields & Record<string, unknown>;
  for (const field of RESOLVED_FIELDS) {
    const value = fields[field];
    if (typeof value !== "string" || value === "" || field === "related")
      continue;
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
  const { openingName, openingYear } = extraction.evidence;
  if (openingName) merged.openingName = openingName;
  if (openingYear) merged.openingYear = openingYear;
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
  provenance: ReferenceProvenance,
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
export function extractionHints(
  record: { title?: string; containerTitle?: string },
  typeHint?: string,
): { title?: string; containerTitle?: string; type?: string } {
  const title = record.title?.replace(/\s+/gu, " ").trim();
  const containerTitle = record.containerTitle?.replace(/\s+/gu, " ").trim();
  const type = resolveTypeHint(typeHint);
  return {
    ...(title ? { title } : {}),
    ...(containerTitle ? { containerTitle } : {}),
    ...(type ? { type } : {}),
  };
}

/** The entry types a `type-hint` may name (the required-field profiles). */
export function resolveTypeHint(value: string | null | undefined) {
  const hint = value?.trim().toLowerCase();
  return hint && hint !== "$comment" && Object.hasOwn(REQUIRED, hint)
    ? hint
    : undefined;
}

/** What, besides the body and the rules, an extraction read - and so what
 * its fingerprint covers. */
export const extractionContext = (hints: {
  title?: string;
  containerTitle?: string;
  type?: string;
}): string =>
  (hints.title || hints.containerTitle
    ? `t=${hints.title ?? ""}\u0002c=${hints.containerTitle ?? ""}`
    : "") + (hints.type ? `\u0002y=${hints.type}` : "");

/** Words an abbreviated name may leave out ("J. of Hydrometeor."). */
const NAME_FILLER = new Set([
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

/** What a piece of body text no field took stands for, decided by
 * source correspondence with one specific field - never by shared
 * vocabulary (a country in a title is not the conference's country).
 * The part is read in segments (split at commas and semicolons); a
 * segment corresponds to a field only when it is:
 * - that field's value (folded);
 * - the journal, series or publisher abbreviated: the same first word,
 *   every other word equal or cut short and written with its point;
 * - a contiguous run of four or more of the title's words, or the title;
 * - a locator restatement: only digits and punctuation (with `vol`,
 *   `no`, `pp` labels), every number exactly one of the record's volume,
 *   issue, number, year or page numbers.
 * Then:
 * - `represented`: every segment corresponds - the entry states it once.
 * - `unresolved`: some segments correspond and others do not, or it is
 *   too long to be a note: the entry cannot state it faithfully, so it
 *   blocks generation (the body is shown).
 * - `supplementary`: no segment corresponds and it is short (a place, a
 *   date range, "[preprint]"): carried over as written.
 * Shared by reconstructionBlockers() and referenceEntry(); MIRRORED by
 * bibresolve.php residualRole(). */
export type ResidualRole = "represented" | "supplementary" | "unresolved";

const TEXT_FIELDS = [
  "title",
  "containerTitle",
  "publisher",
  "genre",
  "version",
  "processingLevel",
  "eventDate",
  "eventPlace",
  "presentation",
  "authors",
  "editor",
  "volume",
  "issue",
  "pages",
  "number",
  "year",
  "date",
  "isbn",
  "issn",
  "arxiv",
  "pmid",
] as const;

/** Words of a text, folded: split at anything not a letter or digit. */
const wordsOf = (text: string): string[] =>
  fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

function abbreviatesName(segment: string, name: string): boolean {
  const short = Array.from(segment.matchAll(/([\p{L}\p{N}]+)(\.?)/gu), (m) => ({
    word: fold(m[1] as string),
    dotted: m[2] === ".",
  })).filter((t) => !NAME_FILLER.has(t.word));
  const long = wordsOf(name).filter((w) => !NAME_FILLER.has(w));
  if (short.length === 0 || long.length === 0) return false;
  if (!short.some((t) => t.dotted)) return false;
  let j = 0;
  for (const [k, t] of short.entries()) {
    // Equal, cut short with its point, or inflected ("observation" for
    // "observations": the same stem, at most two letters more).
    const fits = (w: string) =>
      w === t.word ||
      (t.dotted && w.length > t.word.length && w.startsWith(t.word)) ||
      (t.word.length >= 4 &&
        w.startsWith(t.word) &&
        w.length - t.word.length <= 2);
    if (k === 0) {
      // The first word may be cut without its point ("IEE J. Select.")
      // only when the dotted words after it line up too.
      const first = long[0] as string;
      if (
        !fits(first) &&
        !(t.word.length >= 3 && first.startsWith(t.word) && short.length > 2)
      )
        return false;
      j = 1;
      continue;
    }
    while (j < long.length && !fits(long[j] as string)) j += 1;
    if (j >= long.length) return false;
    j += 1;
  }
  return true;
}

/** A run of two or more of a name's content words, in order ("and Remote
 * Sensing" of "... Earth Observations and Remote Sensing"). */
function continuesName(segment: string, name: string): boolean {
  const seg = wordsOf(segment).filter((w) => !NAME_FILLER.has(w));
  if (seg.length < 2) return false;
  const full = ` ${wordsOf(name)
    .filter((w) => !NAME_FILLER.has(w))
    .join(" ")} `;
  return full.includes(` ${seg.join(" ")} `);
}

function restatesTitle(segment: string, title: string): boolean {
  const words = wordsOf(segment);
  const full = wordsOf(title);
  if (words.length === 0) return false;
  if (words.join(" ") === full.join(" ")) return true;
  if (words.length < 4) return false;
  return ` ${full.join(" ")} `.includes(` ${words.join(" ")} `);
}

function restatesLocators(segment: string, record: ResolvableRecord): boolean {
  const bare = fold(segment).replace(/\b(?:vol|no|pp|p)\b/gu, " ");
  if (/\p{L}/u.test(bare)) return false;
  const numbers = bare.match(/\p{N}+/gu);
  if (!numbers) return false;
  const known = new Set<string>();
  for (const field of ["volume", "issue", "number", "year", "pages"] as const) {
    const value = record[field];
    if (typeof value === "string")
      for (const n of value.match(/\p{N}+/gu) ?? []) known.add(n);
  }
  return numbers.every((n) => known.has(n));
}

/** Whether a segment restates exactly one specific field. */
function correspondsToOne(segment: string, record: ResolvableRecord): boolean {
  const folded = wordsOf(segment).join(" ");
  if (folded === "") return false;
  for (const field of TEXT_FIELDS) {
    const value = record[field];
    if (
      typeof value === "string" &&
      value &&
      wordsOf(value).join(" ") === folded
    )
      return true;
  }
  for (const field of ["containerTitle", "publisher"] as const) {
    const value = record[field];
    if (
      typeof value === "string" &&
      value &&
      (abbreviatesName(segment, value) || continuesName(segment, value))
    )
      return true;
  }
  if (typeof record.title === "string" && restatesTitle(segment, record.title))
    return true;
  return (
    restatesLocators(segment, record) ||
    labelsOwnLink(folded, record) ||
    restatesLeadAuthor(segment, record)
  );
}

/** "read the paper" linked to the record's own DOI or URL: the label of
 * a link the entry writes, not text of its own. */
function labelsOwnLink(folded: string, record: ResolvableRecord): boolean {
  const doi = record.doi?.toLowerCase();
  const url = record.url;
  return (record.analysis?.links ?? []).some((link) => {
    if (wordsOf(link.text).join(" ") !== folded) return false;
    if (url && link.href === url) return true;
    const m = /^https?:\/\/(?:dx\.)?doi\.org\/(.+)$/iu.exec(link.href);
    if (!doi || !m) return false;
    let target = m[1] as string;
    try {
      target = decodeURIComponent(target);
    } catch {
      // A malformed escape is compared as written.
    }
    return target.toLowerCase() === doi;
  });
}

/** "Chen and colleagues", "Chen et al.": the first author and the rest. */
function restatesLeadAuthor(
  segment: string,
  record: ResolvableRecord,
): boolean {
  const m =
    /^(\p{L}[\p{L}'’-]*)\s+(?:et\s+al\.?|and\s+(?:colleagues|co-?authors|others))$/iu.exec(
      segment.trim(),
    );
  const family = record.authors?.split(";")[0]?.split(",")[0]?.trim();
  return Boolean(m && family && fold(m[1] as string) === fold(family));
}

/** Whether one segment of left-over text restates one field, or two in
 * a row ("Part 1: Model description Meteorol. Atmos. Phys.": the
 * title's end, then the journal abbreviated). */
function segmentCorresponds(
  segment: string,
  record: ResolvableRecord,
): boolean {
  if (correspondsToOne(segment, record)) return true;
  for (const m of segment.matchAll(/\s+/gu)) {
    const at = m.index ?? 0;
    if (
      correspondsToOne(segment.slice(0, at), record) &&
      correspondsToOne(segment.slice(at), record)
    )
      return true;
  }
  return false;
}

/** A variant of the title (three or more of its words in a row) that
 * does not restate it: a conflicting reading, never a note. */
function variesTitle(segment: string, record: ResolvableRecord): boolean {
  if (typeof record.title !== "string") return false;
  const seg = wordsOf(segment);
  const full = ` ${wordsOf(record.title).join(" ")} `;
  for (let i = 0; i + 3 <= seg.length; i++)
    if (full.includes(` ${seg.slice(i, i + 3).join(" ")} `)) return true;
  return false;
}

export function residualRole(
  part: string,
  record: ResolvableRecord,
): ResidualRole {
  // Only punctuation restates nothing.
  if (!/[\p{L}\p{N}]/u.test(part)) return "represented";
  const segments = part
    .split(/[,;]/u)
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
  const fits = segments.filter((s) => segmentCorresponds(s, record));
  if (fits.length === segments.length) return "represented";
  if (
    fits.length > 0 ||
    segments.some((s) => !fits.includes(s) && variesTitle(s, record))
  )
    return "unresolved";
  const words = wordsOf(part).length;
  return words > 16 ? "unresolved" : "supplementary";
}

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
  const notes: string[] = [];
  for (const part of analysis.residual) {
    if (part.trim() === "") continue;
    if (/^(?:link|url|doi):/u.test(part)) {
      notes.push(`residual:${part}`);
      continue;
    }
    const role = residualRole(part, record);
    if (role === "supplementary") notes.push(`residual:${part}`);
    else if (role === "represented") notes.push(`represented:${part}`);
    else blockers.push(`unresolved:${part.replace(/\s+/gu, " ").trim()}`);
  }
  return { blockers, notes };
}

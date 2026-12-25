/**
 * Deterministic, offline extraction of bibliographic metadata from an
 * authored reference ("Chen, J.-Y., S. Trömel, ..., 2021: Title, Journal,
 * 22(10), 2617-2631, https://doi.org/...").
 *
 * The architecture follows the field-segmentation view of reference parsers
 * such as GROBID, AnyStyle and CERMINE (a reference is a sequence of fields
 * separated by punctuation), without their statistical models:
 *
 *   1. identifiers (DOI, URL, arXiv, ISBN, ISSN, PMID) are lifted from the
 *      text AND from hyperlink destinations of the body model;
 *   2. date anchors (`, 2021:`, `(2021a).`, `, in press:`) split the author
 *      run from the rest; a Vancouver tail (`2020;12(3):45-67`) is the
 *      fallback convention;
 *   3. the author run is parsed by a small grammar (natural or inverted
 *      order, mixed, initials with or without periods, particles, suffixes,
 *      institutions, `et al.`); a run with two different complete parses is
 *      ambiguous and abstained;
 *   4. the rest is cut into punctuation-delimited parts and EVERY
 *      (title | container | details) segmentation is scored by explainable
 *      integer evidence (shared rules, bibliographyRules.json). Candidates
 *      within the ambiguity margin of the best are competitors: a field
 *      they disagree on is abstained (`ambiguous:<field>`), never guessed;
 *   5. the publication type is inferred from combined evidence.
 *
 * Every unparsed part is returned as `residual`, so a consumer can tell a
 * fully understood reference from a partially understood one. Nothing is
 * fabricated: an `et al.` list stays marked incomplete.
 *
 * Bounded by construction: at most `maxLength` code points, `maxAnchors`
 * anchors, `maxParts` tail parts (so at most maxParts^2/2 candidates) and
 * a linear-time author DP keeping two parses per position.
 *
 * MIRRORED by dokuwiki-plugin/metcomponents/inc/bibextract.php; both are
 * held to tests/fixtures/bibliography/{extract,pipeline}.json.
 */

import rules from "./bibliographyRules.json";
import { normalizeDoi, trimIdentifier } from "./doi";
import { type BodyModel, bodyModelFromText } from "./referenceBody";
import { abbreviates, fold } from "./referenceResolve";

export type { BodyModel, BodyPiece } from "./referenceBody";

export type ExtractedFields = {
  authors?: string;
  /** The author list ends in `et al.`: `authors` holds only the names given. */
  authorsIncomplete?: true;
  year?: string;
  yearSuffix?: string;
  /** `YYYY-MM-DD` / `YYYY-MM` when the anchor gave more than a year. */
  date?: string;
  /** Publication status in place of a year: `in press`, `forthcoming`, ... */
  status?: string;
  /** `n.d.`: the reference says it has no date. */
  undated?: true;
  title?: string;
  containerTitle?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  number?: string;
  publisher?: string;
  editor?: string;
  doi?: string;
  url?: string;
  arxiv?: string;
  isbn?: string;
  issn?: string;
  genre?: string;
  /** "Version 1.2", "v3.0": the release of a dataset or software. */
  version?: string;
  /** "Level 2", "L1B": how far a dataset has been processed. */
  processingLevel?: string;
  /** Related addresses, one per line: `role\tlabel as written\turl`
   * ("Data: https://..." -> `data\tData\thttps://...`). */
  related?: string;
  /** When an event took place ("4–9 September 2022"). */
  eventDate?: string;
  /** Where it took place ("Bonn, Germany", "online"). */
  eventPlace?: string;
  /** How the work was given there ("oral presentation", "poster"). */
  presentation?: string;
  pmid?: string;
  type?: string;
};

export type ExtractionResult = {
  fields: ExtractedFields;
  /** Stage-level findings ("authors-ambiguous", "ambiguous:title", ...). */
  issues: string[];
  /** Body content no field represents (unparsed parts, extra links). */
  residual: string[];
  /** Which convention anchored the parse, and why the type was chosen. */
  evidence: {
    convention?: string;
    typeBasis?: string;
    /** The name and year an entry opens with, when its authors or year
     * cannot be read: what a citation calls it, never part of the entry. */
    openingName?: string;
    openingYear?: string;
    /** With `{ explain: true }`: the best segmentations and their scores. */
    candidates?: Array<{
      score: number;
      cut?: [number, number];
      fields: ExtractedFields;
    }>;
    /** With `{ explain: true }`: units of work done (name-rule tries and
     * scored segmentations), for the complexity tests. */
    steps?: number;
  };
};

// ------------------------------------------------------------------ helpers

const pattern = (key: keyof typeof rules.patterns, flags = "u") =>
  new RegExp(rules.patterns[key], flags);

const DOI = pattern("doi");
const DOI_HREF = pattern("doiHref", "iu");
const URL_PATTERN = pattern("url", "iu");
const ARXIV = pattern("arxiv", "iu");
const ISBN = pattern("isbn", "iu");
const ISSN = pattern("issn", "iu");
const PMID = pattern("pmid", "u");
const IDENTIFIER_LABEL = pattern("identifierLabel", "giu");
const VANCOUVER = pattern("vancouverTail");
const ANCHOR_IRREGULAR = pattern("anchorIrregular");
/** A year standing on its own: not in a date, a number or a range. */
const OPENING_YEAR =
  /(?<![\d./\u2010-\u2015-])((?:1[5-9]|20)\d{2}[a-z]?)(?![\p{L}\d/\u2010-\u2015-]|\.\d)/u;
const INITIALS = pattern("initials");
const COMPACT_INITIALS = pattern("compactInitials");
const FAMILY_WORD = pattern("familyWord");
const GIVEN_WORD = pattern("givenWord");
const VOLUME_ISSUE = pattern("volumeIssue");
const VOLUME_LABEL = pattern("volumeLabel");
const ISSUE_LABEL = pattern("issueLabel", "iu");
const PAGES_LABELLED = pattern("pagesLabelled");
const PAGES_RANGE = pattern("pagesRange");
const ARTICLE_NUMBER = pattern("articleNumber");
const BARE_NUMBER = pattern("bareNumber");
const REPORT_NUMBER = pattern("reportNumber");
const REPORT_CODE = pattern("reportCode");
const THESIS = pattern("thesis");

/**
 * The thesis type its own words name ("Bachelor's thesis", "B.Sc.
 * thesis", "Masterarbeit", "PhD dissertation"), whatever their case. Only
 * the degree words attached to the thesis phrase count, never a "Master"
 * elsewhere in the entry. A bachelor's thesis has no BibTeX type of its
 * own: it is the generic `thesis` (its words stay in `genre`).
 * MIRRORED by bibextract.php thesisType().
 */
function thesisType(phrase: string): string {
  if (/\b(?:bachelor|b\.?\s?sc\b|b\.?\s?a\.)/iu.test(phrase)) return "thesis";
  if (/\b(?:master|m\.?\s?sc\b|diplom)/iu.test(phrase)) return "mastersthesis";
  if (/\b(?:ph\.?\s?d|doctoral|doktor)|^dissertation/iu.test(phrase))
    return "phdthesis";
  return "thesis";
}
const CHAPTER_IN = pattern("chapterIn");
const DATASET = pattern("dataset", "iu");
const SOFTWARE = pattern("software");
const PREPRINT = pattern("preprint");
const CONFERENCE = pattern("conference");
const BRACKET_NOTE = pattern("bracketNote");
const SHORT_NAME = /^\p{Lu}[\p{L}-]*(?: \p{Lu}[\p{L}-]*){0,2}\.?$/u;
/** A part that only states a degree ("Dissertation", "Ph.D. thesis"). */
const isThesisStatement = (text: string) =>
  THESIS.test(text) && text.replace(THESIS, "").trim() === "";
const REPORT_KIND =
  /^(?:(?:technical|scientific|internal|final|project)\s+)?report$/iu;

const PARTICLES = new Set(rules.particles);
const SUFFIXES = new Set(rules.suffixes);
const INSTITUTION_WORDS = new Set(rules.institutionWords);
const CONTAINER_WORDS = new Set(rules.containerWords);
const PUBLISHER_WORDS = rules.publisherWords;
const PLACES = new Set(rules.places);
/** A city or region named before a country: one to three capitalised words. */
const PLACE_NAME =
  /^\p{Lu}[\p{L}.'’-]*(?:\s+\p{Lu}[\p{L}.'’-]*){0,2}(?:\s+\([^()]+\))?$/u;
const PREPRINT_CONTAINERS = rules.preprintContainers;
const EVIDENCE = rules.evidence;
const LIMITS = rules.limits;
/** Lowercase words a title-case name may contain. */
const FUNCTION_WORDS = new Set([
  "of",
  "the",
  "and",
  "for",
  "in",
  "on",
  "at",
  "to",
  "a",
  "an",
  "de",
  "der",
  "des",
  "du",
  "für",
  "und",
  "&",
  "la",
  "le",
  "et",
  "y",
  "e",
  "di",
  "del",
]);

const clean = (value: string) => value.replace(/\s+/gu, " ").trim();
const codePoints = (value: string) => Array.from(value);

/** ISBN-10/13 checksum. */
function validIsbn(raw: string): string | undefined {
  const digits = raw.replace(/[- ]/gu, "").toUpperCase();
  if (digits.length === 10) {
    let sum = 0;
    for (let i = 0; i < 10; i += 1) {
      const c = digits[i] as string;
      const v = c === "X" && i === 9 ? 10 : Number(c);
      if (Number.isNaN(v)) return undefined;
      sum += v * (10 - i);
    }
    return sum % 11 === 0 ? digits : undefined;
  }
  if (digits.length === 13 && /^\d{13}$/u.test(digits)) {
    let sum = 0;
    for (let i = 0; i < 13; i += 1) sum += Number(digits[i]) * (i % 2 ? 3 : 1);
    return sum % 10 === 0 ? digits : undefined;
  }
  return undefined;
}

function validIssn(raw: string): string | undefined {
  const digits = raw.replace("-", "").toUpperCase();
  let sum = 0;
  for (let i = 0; i < 7; i += 1) sum += Number(digits[i]) * (8 - i);
  const check = (11 - (sum % 11)) % 11;
  const last = digits[7] === "X" ? 10 : Number(digits[7]);
  return check === last
    ? `${digits.slice(0, 4)}-${digits.slice(4)}`
    : undefined;
}

// ------------------------------------------------------------------ authors

/** "J.-Y.", "W. W.", "P.R." -> "P. R.", "L" -> "L.", "JA" -> "J. A." */
function normalizeInitials(value: string): string {
  const text = clean(value);
  if (COMPACT_INITIALS.test(text)) {
    return codePoints(text)
      .map((c) => `${c}.`)
      .join(" ");
  }
  return text
    .replace(/\s*-\s*/gu, "-")
    .replace(/(^|[\s-])(\p{Lu})(?=\s|-|$)/gu, "$1$2.")
    .replace(/\.(?=\p{Lu})/gu, ". ");
}

/** One initials word: "J.", "Ch.", "J.-Y.", "P.R.", or a lone "L". */
const INITIAL_WORD =
  /^(?:(?:\p{Lu}\p{Ll}?\.)+(?:-(?:\p{Lu}\p{Ll}?\.)+)*|\p{Lu})$/u;

const isInitials = (token: string) =>
  COMPACT_INITIALS.test(token) ||
  (INITIALS.test(token) &&
    token.split(" ").every((word) => INITIAL_WORD.test(word)));

/** "Trömel", "von Terzi", "El Kassar", "Figueras i Ventura", "d'Alembert" */
function isFamily(token: string): boolean {
  const words = token.split(" ");
  const last = words[words.length - 1] ?? "";
  if (!FAMILY_WORD.test(last.replace(/^(?:d|l|dell)['’]/u, ""))) return false;
  // A bare initial is never a family name ("Doe A" is Vancouver's "Doe, A.").
  if (INITIAL_WORD.test(last)) return false;
  // Nor are compact initials ("Doe AB" is Vancouver's "Doe, A. B.").
  if (COMPACT_INITIALS.test(last)) return false;
  return words.every(
    (word) =>
      PARTICLES.has(word) ||
      FAMILY_WORD.test(word.replace(/^(?:d|l|dell)['’]/u, "")),
  );
}

const hasInstitutionWord = (token: string) =>
  token
    .replace(/[(),.-]/gu, " ")
    .split(" ")
    .some((word) => INSTITUTION_WORDS.has(word));

type NameRule = (tokens: string[], i: number) => [string, number] | undefined;

/** "S. Trömel", "J.-Y. Chen", "L Glawion", "L. von Terzi" */
const naturalInitials: NameRule = (tokens, i) => {
  const words = (tokens[i] as string).split(" ");
  let k = 0;
  while (k < words.length && INITIAL_WORD.test(words[k] as string)) k += 1;
  if (k === 0 || k === words.length) return undefined;
  const family = words.slice(k).join(" ");
  if (!isFamily(family)) return undefined;
  return [`${family}, ${normalizeInitials(words.slice(0, k).join(" "))}`, 1];
};

/** "Chen", "J.-Y." */
const invertedInitials: NameRule = (tokens, i) => {
  const family = tokens[i] as string;
  const given = tokens[i + 1];
  if (given === undefined || !isFamily(family) || !isInitials(given))
    return undefined;
  if (hasInstitutionWord(family)) return undefined;
  return [`${family}, ${normalizeInitials(given)}`, 2];
};

/** "Smith", "Jane" / "Smith", "Jane A." */
const invertedFull: NameRule = (tokens, i) => {
  const family = tokens[i] as string;
  const given = tokens[i + 1];
  if (given === undefined || !isFamily(family)) return undefined;
  const words = given.split(" ");
  if (!GIVEN_WORD.test(words[0] as string)) return undefined;
  if (!words.every((w) => GIVEN_WORD.test(w) || INITIAL_WORD.test(w)))
    return undefined;
  // "Philip R. A. Brown" is a whole name, not a given name: given names
  // never continue with a full word after an initial.
  const firstInitial = words.findIndex((w) => INITIAL_WORD.test(w));
  if (
    firstInitial >= 0 &&
    words.slice(firstInitial).some((w) => !INITIAL_WORD.test(w))
  )
    return undefined;
  if (hasInstitutionWord(family) || hasInstitutionWord(given)) return undefined;
  return [`${family}, ${normalizeInitials(given)}`, 2];
};

/** "Pei J.", "Tseng V.S.", "Smith JA" (Vancouver, no comma) */
const compactInverted: NameRule = (tokens, i) => {
  const words = (tokens[i] as string).split(" ");
  let k = words.length;
  while (k > 1 && INITIAL_WORD.test(words[k - 1] as string)) k -= 1;
  if (
    k === words.length &&
    k > 1 &&
    COMPACT_INITIALS.test(words[k - 1] as string)
  )
    k -= 1;
  if (k === words.length || k === 0) return undefined;
  const family = words.slice(0, k).join(" ");
  if (!isFamily(family) || words.slice(0, k).some((w) => INITIAL_WORD.test(w)))
    return undefined;
  return [`${family}, ${normalizeInitials(words.slice(k).join(" "))}`, 1];
};

/** "Pavlos Kollias", "Jane A. Smith": given name(s), then the family name. */
const naturalFull: NameRule = (tokens, i) => {
  const token = tokens[i] as string;
  if (hasInstitutionWord(token)) return undefined;
  const words = token.split(" ");
  if (words.length < 2 || !GIVEN_WORD.test(words[0] as string))
    return undefined;
  let end = words.length - 1;
  while (end > 1 && PARTICLES.has(words[end - 1] as string)) end -= 1;
  const given = words.slice(0, end);
  const family = words.slice(end).join(" ");
  if (!given.every((w) => GIVEN_WORD.test(w) || INITIAL_WORD.test(w)))
    return undefined;
  // A bare initial is never a family name ("Doe A" is Vancouver's "Doe, A.").
  if (!isFamily(family) || INITIAL_WORD.test(family)) return undefined;
  return [`${family}, ${given.join(" ")}`, 1];
};

/** "{WMO}" or a name with an institution word ("Deutscher Wetterdienst"). */
const institution: NameRule = (tokens, i) => {
  const token = tokens[i] as string;
  const braced = /^\{(.+)\}$/u.exec(token);
  if (braced) return [`{${braced[1]}}`, 1];
  return hasInstitutionWord(token) ? [`{${token}}`, 1] : undefined;
};

/** Work counter for `explain` (complexity tests); never affects results. */
let steps = 0;

const NAME_RULES: NameRule[] = [
  institution,
  naturalInitials,
  invertedInitials,
  compactInverted,
  invertedFull,
  naturalFull,
];

type AuthorParse =
  { names: string[]; incomplete: boolean } | { ambiguous: true } | undefined;

/**
 * `Family, Given; ...` records for an author run. Every complete parse is
 * found (two kept per position): one distinct parse is the answer, two
 * mean the run is ambiguous, none means it is not an author run.
 */
/** "B. Poe, …, and Z. Zoe": names left out in the middle of a list. */
const AUTHOR_GAP =
  /\s*[,;]?\s*(?:\[(?:\.\.\.|\u2026)\]|\.\.\.|\u2026)\s*[,;]?\s*(?:(?:and|&|und)\s+)?/u;

export function parseAuthorRun(run: string, tolerant = false): AuthorParse {
  // Names left out between named ones: each side is a list of its own,
  // and the gap keeps its place ("…") so no name moves.
  const gap = AUTHOR_GAP.exec(run);
  if (gap) {
    const left = run.slice(0, gap.index);
    const right = run.slice(gap.index + gap[0].length);
    if (/\p{L}/u.test(left) && /\p{L}{2}/u.test(right)) {
      const before = parseAuthorRun(left, tolerant);
      const after = parseAuthorRun(right, tolerant);
      if (!before || !after) return undefined;
      if ("ambiguous" in before || "ambiguous" in after)
        return { ambiguous: true };
      return {
        names: [...before.names, "\u2026", ...after.names],
        incomplete: true,
      };
    }
  }
  let text = clean(run)
    .replace(/[,;:]\s*$/u, "")
    // "F. E.Scarsi": a missing space after an initial.
    .replace(/(\p{Lu}\.)(?=\p{Lu}\p{Ll})/gu, "$1 ");
  let incomplete = false;
  const etAl =
    /[,;]?\s*(?:et\s+al\.?|and\s+others|u\.\s?a\.|et\s+alii)\s*$/iu.exec(text);
  if (etAl) {
    incomplete = true;
    text = text.slice(0, etAl.index);
  }
  const tokens: string[] = [];
  for (const raw of text.split(/\s*[,;]\s*|\s+(?:and|&|und)\s+/u)) {
    const token = clean(raw)
      .replace(/^(?:and|&|und)\s+/u, "")
      // "William D. Hall." - a sentence period after a family name.
      .replace(/(\p{Ll}{2,})\.$/u, "$1")
      // "Grabowski WW.": a sentence period after Vancouver initials.
      .replace(/(\s\p{Lu}{2,3})\.$/u, "$1");
    // "Trömel, S., ..., M. Frech": an elided list is an incomplete one.
    if (token === "..." || token === "\u2026") {
      incomplete = true;
      continue;
    }
    if (token) tokens.push(token);
  }
  if (tokens.length === 0 || tokens.length > LIMITS.maxAuthorTokens)
    return undefined;
  // A whole run that is one acronym ("ITU", "WMO") names an institution.
  if (tokens.length === 1 && /^\p{Lu}{2,6}$/u.test(tokens[0] as string))
    return { names: [`{${tokens[0]}}`], incomplete };
  // parses[i]: up to two distinct complete parses of tokens[i..].
  const parses: string[][][] = Array.from(
    { length: tokens.length + 1 },
    () => [],
  );
  parses[tokens.length] = [[]];
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const found = parses[i] as string[][];
    const seen = new Set<string>();
    for (const rule of NAME_RULES) {
      steps += 1;
      const match = rule(tokens, i);
      if (!match) continue;
      let [name, used] = match;
      // A suffix token ("Jr.") right after a name belongs to it.
      let next = tokens[i + used];
      if (next !== undefined && SUFFIXES.has(next) && !name.startsWith("{")) {
        name = `${name}, ${next}`;
        used += 1;
        next = tokens[i + used];
      }
      // "J. Bühl, J., and M. Radenz": initials written twice.
      if (
        tolerant &&
        rule === naturalInitials &&
        next !== undefined &&
        isInitials(next)
      )
        used += 1;
      for (const rest of parses[i + used] as string[][]) {
        const parse = [name, ...rest];
        const key = parse.join("; ");
        if (seen.has(key)) continue;
        seen.add(key);
        if (found.length < 2) found.push(parse);
      }
      if (found.length >= 2) break;
    }
    // "Myagkov, P. Seifert, ...": the first author's initials are missing.
    const first = tokens[0] as string;
    if (
      tolerant &&
      i === 0 &&
      found.length === 0 &&
      isFamily(first) &&
      !isInitials(first) &&
      (tokens.length > 1 || incomplete || !first.includes(" "))
    )
      for (const rest of parses[1] as string[][]) found.push([first, ...rest]);
  }
  const complete = parses[0] as string[][];
  if (complete.length === 0) return undefined;
  if (complete.length > 1) return { ambiguous: true };
  return { names: complete[0] as string[], incomplete };
}

/**
 * An author list with a slip in it: missing or repeated initials, "and
 * co-authors", a group's name after "et al.". Undefined when even that has
 * no single reading.
 */
function tolerantAuthorRun(
  run: string,
): { names: string[]; incomplete: boolean } | undefined {
  const text = clean(run)
    // "S., ..., M. Frech" has lost its commas by now ("S....,").
    .replace(/\s*\.{3}(?!\.)\s*,?\s*/gu, ", \u2026, ")
    .replace(/\bet\s+al\.?,?\s+[\p{L}\d].*$/u, "et al.")
    .replace(
      /[,;]?\s*(?:and|&|und)\s+(?:co-?authors?|co-?workers|colleagues)\s*[,;.]?$/iu,
      " et al.",
    )
    // "J. -N. Wells", "A-C. Roux".
    .replace(/(?<!\p{L})(\p{Lu})\.?\s*-\s*(?=\p{Lu}\.)/gu, "$1.-");
  const parsed = parseAuthorRun(text, true);
  return parsed && "names" in parsed ? parsed : undefined;
}

/**
 * What an entry whose authors cannot be read is cited by: the name it opens
 * with ("Kuffour et al.", "Scattering database").
 */
function openingName(source: string): string {
  const match = /^[^\p{L}\p{N}]*(\p{L}[^,;:.()[\]@/]*)(.*)$/su.exec(
    source.replace(/^(?:\[\d+\]|\d+[.)])\s*/u, ""),
  );
  if (!match || match[2]?.startsWith("@")) return "";
  let name = (match[1] as string).trim();
  let others = false;
  const etAl = /^(.+?)\s+et\s+al$/u.exec(name);
  if (etAl) {
    name = etAl[1] as string;
    others = true;
  } else {
    const rest = /^[,.]\s*\p{Lu}{1,2}(?:[.\s,-]|$)(.*)$/su.exec(match[2] ?? "");
    others = Boolean(
      rest && /\p{Lu}\p{Ll}|\b(?:and|und|et\s+al)\b|&/u.test(rest[1] ?? ""),
    );
  }
  const characters = codePoints(name);
  if (characters.length > 60)
    name = `${characters
      .slice(0, 60)
      .join("")
      .replace(/\s+\S*$/u, "")}\u2026`;
  return others ? `${name} et al.` : name;
}

// ------------------------------------------------------------------ anchors

type Anchor = {
  index: number;
  length: number;
  convention: "meteo" | "apa" | "status";
  year?: string;
  suffix?: string;
  date?: string;
  status?: string;
  undated?: true;
};

function monthNumber(word: string): number | undefined {
  const months = rules.months as Record<string, number>;
  return months[word.toLowerCase().replace(/\.$/u, "")];
}

/** "March 3", "3 March", "Mar." -> `YYYY-MM[-DD]` */
function anchorDate(
  year: string,
  detail: string | undefined,
): string | undefined {
  if (!detail) return undefined;
  const words = detail.replace(/,/gu, " ").split(" ").filter(Boolean);
  let month: number | undefined;
  let day: number | undefined;
  for (const word of words) {
    const m = monthNumber(word);
    if (m) month = m;
    else if (/^\d{1,2}\.?$/u.test(word)) day = Number.parseInt(word, 10);
    else return undefined;
  }
  if (!month) return undefined;
  const mm = String(month).padStart(2, "0");
  return day && day <= 31
    ? `${year}-${mm}-${String(day).padStart(2, "0")}`
    : `${year}-${mm}`;
}

function findAnchors(text: string): Anchor[] {
  const anchors: Anchor[] = [];
  const add = (key: "anchorMeteo" | "anchorApa" | "anchorStatus") => {
    const re = pattern(key, "gu");
    for (const match of text.matchAll(re)) {
      if (anchors.length >= LIMITS.maxAnchors * 3) break;
      const index = match.index ?? 0;
      if (key === "anchorStatus") {
        const word = (match[1] ?? "").toLowerCase();
        const anchor: Anchor = {
          index,
          length: match[0].length,
          convention: "status",
        };
        if (/^n\.\s?d\.$/u.test(word)) anchor.undated = true;
        else
          anchor.status =
            (rules.statuses as Record<string, string>)[word] ?? word;
        anchors.push(anchor);
        continue;
      }
      const anchor: Anchor = {
        index,
        length: match[0].length,
        convention: key === "anchorApa" ? "apa" : "meteo",
        year: match[1],
      };
      if (match[2]) anchor.suffix = match[2];
      const date =
        key === "anchorApa" ? anchorDate(match[1] ?? "", match[3]) : undefined;
      if (key === "anchorApa" && match[3] && !date) continue;
      if (date) anchor.date = date;
      anchors.push(anchor);
    }
  };
  add("anchorMeteo");
  add("anchorApa");
  add("anchorStatus");
  // An anchor needs an author run before it.
  return anchors
    .filter((a) => a.index > 0)
    .sort((a, b) => a.index - b.index || b.length - a.length)
    .slice(0, LIMITS.maxAnchors);
}

// --------------------------------------------------------------------- tail

type Part = { text: string; sep: "," | "." | "" };

/** Abbreviated words that end a "." without ending a sentence. */
const isAbbreviation = (word: string) =>
  /^\p{Lu}\p{Ll}{0,8}\.$/u.test(word) &&
  (CONTAINER_WORDS.has(word) || /^\p{Lu}\.$/u.test(word));

/** Comma and sentence parts outside brackets and quotes. */
function splitParts(text: string): Part[] {
  const parts: Part[] = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  let sep: Part["sep"] = "";
  const chars = codePoints(text);
  // An unpaired straight quote (a typo) must not swallow the rest.
  const straightPaired = chars.filter((c) => c === '"').length % 2 === 0;
  for (let i = 0; i < chars.length; i += 1) {
    const c = chars[i] as string;
    if ("([{".includes(c)) depth += 1;
    else if (")]}".includes(c)) depth = Math.max(0, depth - 1);
    else if (c === "“") quoted = true;
    else if (c === "”") quoted = false;
    else if (c === '"' && straightPaired) quoted = !quoted;
    const boundary =
      depth === 0 &&
      !quoted &&
      chars[i + 1] === " " &&
      (c === "," || c === ";" || c === "." || c === "?" || c === "!");
    if (boundary) {
      const lastWord = `${current}${c}`.split(" ").pop() ?? "";
      const nextWord =
        chars
          .slice(i + 2, i + 14)
          .join("")
          .split(" ")[0] ?? "";
      const previousWord = current.split(" ").slice(-2, -1)[0] ?? "";
      // Initials and abbreviated names ("J. Adv. Model. Earth Syst.") do
      // not end a part at their periods while the name continues.
      const inAbbreviatedName =
        /^\p{Lu}\p{Ll}{0,7}\.$/u.test(lastWord) &&
        (isAbbreviation(lastWord) ||
          /^\p{Lu}\p{Ll}{0,7}\.$/u.test(previousWord)) &&
        // "Proc. SPIE": an acronym continues the name too.
        /^\p{Lu}[\p{Lu}\p{Ll}]*\.?$/u.test(nextWord);
      const locatorLabel =
        /^(?:pp?|Vol|vol|No|no|Nr|Bd|Art|S|ed|eds|Eds|Ed)\.$/u.test(lastWord);
      // "Ph.D. thesis", "e.g. rain": a dotted abbreviation before a
      // lowercase word ends no sentence.
      const dottedAbbreviation =
        /\p{L}\.\p{L}/u.test(lastWord) && /^\p{Ll}/u.test(nextWord);
      if (
        c === "." &&
        (/^\p{Lu}\.$/u.test(lastWord) ||
          inAbbreviatedName ||
          locatorLabel ||
          dottedAbbreviation)
      ) {
        current += c;
        continue;
      }
      // A part keeps its own final period: "Sci." is part of the name.
      if (c !== "," && c !== ";") current += c;
      parts.push({ text: clean(current), sep });
      sep = c === "," || c === ";" ? "," : ".";
      current = "";
      i += 1; // the space
      continue;
    }
    current += c;
  }
  if (clean(current)) parts.push({ text: clean(current), sep });
  return parts.filter((p) => p.text !== "");
}

const joinParts = (parts: readonly Part[]) =>
  parts
    .map((p, i) =>
      i === 0 ? p.text : `${p.sep === "," ? ", " : " "}${p.text}`,
    )
    .join("");

/** A title or note without its closing sentence period. */
const stripPeriod = (value: string) =>
  isAbbreviation(value.split(" ").pop() ?? "")
    ? value
    : value.replace(/\.$/u, "");

/** A container keeps the period of a final abbreviation ("J. Atmos. Sci."). */
function containerName(value: string): string {
  const words = value.split(" ");
  const last = words[words.length - 1] ?? "";
  // "J. Hydrometeor.": a long final abbreviation counts too once an
  // earlier word of the name is abbreviated.
  const abbreviated =
    isAbbreviation(last) ||
    (/^\p{Lu}\p{Ll}{0,12}\.$/u.test(last) &&
      words.slice(0, -1).some((w) => /^\p{Lu}\p{Ll}{0,8}\.$/u.test(w)));
  return abbreviated ? value : value.replace(/\.$/u, "");
}

/** "124: 14072-14101", "124(24): 14072-14101". */
const VOLUME_PAGES = /^(\d{1,4})(?:\s*\(([\w–-]+)\))?:\s*(.+)$/u;
/** "[preprint]", "[submitted]", "(in press)" standing alone. */
const BRACKET_STATUS =
  /^[[(](preprint|in press|submitted|accepted|in review|under review)[\])]$/iu;

/** "[preprint]" says less than "Submitted to Tellus": the more specific
 * status wins, whichever the text states first. */
const moreSpecificStatus = (current: string | undefined, next: string) =>
  !current || current === "preprint" ? next : current;

const statusName = (word: string) =>
  (rules.statuses as Record<string, string>)[word.toLowerCase()] ??
  word.toLowerCase();

/** "(accepted)", "submitted to X", "in press" in the tail. */
const STATUS_NOTE =
  /^(?:\(?(in press|im Druck|forthcoming|accepted|submitted|in review|under review|in preparation)\)?)(?:\s+(?:to|in|for|at)\s+(.+))?$/iu;

type DetailResult = {
  fields: ExtractedFields;
  recognised: number;
  unrecognised: number;
  residual: string[];
  cues: string[];
  firstIsLocator: boolean;
};

/** Pages "2617-2631": both ends numeric and ascending (abbreviated ends too). */
function pagesRange(raw: string): string | undefined {
  // "14 072–14 101": thousands grouped with a (thin) space.
  const text = raw.replace(/(?<=\d)[ \u2009\u202f](?=\d{3}(?!\d))/gu, "");
  const m = PAGES_RANGE.exec(text);
  if (!m) return undefined;
  const start = m[2] as string;
  let end = m[5] as string;
  if (end.length < start.length)
    end = start.slice(0, start.length - end.length) + end;
  if (Number(end) < Number(start)) return undefined;
  return text.replace(/\s+/gu, "");
}

const escapeRegExp = (value: string) =>
  value.replace(/[\\^$.*+?()[\]{}|]/gu, "\\$&");

const RELATED_ROLES = Object.entries(rules.relatedRoles).filter(
  (entry): entry is [string, string[]] => Array.isArray(entry[1]),
);
/** A role phrase ending right before an address: "..., Data: " or
 * "..., data are available at ". Without the verb a colon is required. */
const RELATED_BEFORE = new RegExp(
  `(^|[\\s,.;(])((${RELATED_ROLES.flatMap(([, words]) => words)
    .sort((a, b) => b.length - a.length)
    .map((word) => escapeRegExp(word).replace(/ /gu, "\\s+"))
    .join(
      "|",
    )})((?:\\s+(?:is|are))?\\s+(?:available|accessible|archived|deposited)\\s+(?:at|from|on|in|via))?)(\\s*:)?\\s*$`,
  "iu",
);

/** The role a phrase right before an address names, with where it starts. */
function relatedRoleBefore(
  chars: readonly string[],
  at: number,
): { role: string; label: string; start: number } | undefined {
  const from = Math.max(0, at - 60);
  const before = chars.slice(from, at).join("");
  const m = RELATED_BEFORE.exec(before);
  if (!m || (!m[4] && !m[5])) return undefined;
  const folded = (m[3] as string).toLowerCase().replace(/\s+/gu, " ");
  const role = RELATED_ROLES.find(([, words]) => words.includes(folded))?.[0];
  if (!role) return undefined;
  const offset = codePoints(
    before.slice(0, m.index + (m[1] as string).length),
  ).length;
  return { role, label: m[2] as string, start: from + offset };
}

function publisherLike(text: string): boolean {
  return PUBLISHER_WORDS.some((word) =>
    new RegExp(`(?:^|\\s)${escapeRegExp(word)}(?:$|\\s|,)`, "u").test(text),
  );
}

/** Reads the parts after a container: locators, publisher, report number. */
/** "11 - 13 September 2023", "Jun. 2019", "14 – 19 July 2024". */
const EVENT_DATE = new RegExp(
  `^(?:\\d{1,2}\\.?\\s*(?:[-–]\\s*\\d{1,2}\\.?\\s*)?)?(?:${Object.keys(rules.months).join("|")})\\.?(?:\\s+\\d{1,2})?(?:\\s*[-–]\\s*\\d{1,2}\\.?(?:\\s+\\p{L}+)?)?,?\\s+\\d{4}$`,
  "iu",
);
const PRESENTATION =
  /^(?:online\s+)?(?:(?:oral|poster|invited|keynote)(?:\s+(?:presentation|talk|contribution))?|talk|presentation|abstract)$/iu;
/** "Version 1.2", "ver. 3", "v2.0.1" standing alone among the details. */
const VERSION = /^(?:version|ver\.?|v)\s?\d+(?:\.\d+)*[a-z]?$/iu;
/** "Level 2", "processing level 1B", "L1B" standing alone. */
const PROCESSING_LEVEL =
  /^(?:(?:processing\s+)?level[-\s]?\d[a-z]?|L[0-4][a-c]?)(?:\s+data)?$/iu;
/** "Level 0 data for: ...": a dataset title led by its processing level. */
const TITLE_LEVEL = /^(level[-\s]?\d[a-z]?)\s+data\s+(?:for|of)\b/iu;
/** "online", "virtual", "hybrid": where an event took place. */
const ONLINE =
  /^(?:online|virtual|hybrid)(?:\s+(?:event|meeting|conference))?$/iu;

function classifyDetails(
  details: readonly Part[],
  year?: string,
): DetailResult {
  const fields: ExtractedFields = {};
  const result: DetailResult = {
    fields,
    recognised: 0,
    unrecognised: 0,
    residual: [],
    cues: [],
    firstIsLocator: false,
  };
  // Places are the event's once the details date an event; otherwise
  // (a publisher's city) they stay as written.
  const places: string[] = [];
  details.forEach((part, index) => {
    const text = part.text.replace(/\.$/u, "");
    const nextText = details[index + 1]?.text.replace(/\.$/u, "");
    // "Ulm, Germany", "Oak Ridge, TN, United States", "online": where an
    // event or publisher is.
    if (
      PLACES.has(text) ||
      ONLINE.test(text) ||
      (nextText !== undefined && PLACES.has(nextText) && PLACE_NAME.test(text))
    ) {
      result.recognised += 1;
      places.push(part.text);
      result.residual.push(part.text);
      return;
    }
    let locator = false;
    let kept = true;
    let m = null as RegExpExecArray | null;
    const hit = (pattern: RegExp) => {
      m = pattern.exec(text);
      return m;
    };
    if (hit(VOLUME_LABEL) && !fields.volume) {
      fields.volume = m?.[1];
      locator = true;
    } else if (hit(ISSUE_LABEL) && !fields.issue) {
      fields.issue = m?.[1];
      locator = true;
    } else if (hit(PAGES_LABELLED) && !fields.pages) {
      fields.pages = (m?.[1] ?? "").replace(/\s+/gu, "");
      locator = true;
    } else if (hit(VOLUME_ISSUE) && m?.[2] !== undefined && !fields.volume) {
      fields.volume = m?.[1];
      fields.issue = m?.[2];
      locator = true;
    } else if (pagesRange(text) && !fields.pages) {
      fields.pages = pagesRange(text);
      locator = true;
    } else if (
      hit(VOLUME_PAGES) &&
      pagesRange(m?.[3] as string) &&
      !fields.volume &&
      !fields.pages
    ) {
      // "124: 14072– 14101" (Vancouver: volume, issue, colon, pages).
      fields.volume = m?.[1];
      if (m?.[2]) fields.issue = m?.[2];
      fields.pages = pagesRange(m?.[3] as string);
      locator = true;
    } else if (hit(BRACKET_STATUS) && !fields.status) {
      // "EGUsphere [preprint]": a status, not a note. The marker stays
      // with the residual text: it is a restatement while the status
      // holds (residualRole()), and kept as written once a more specific
      // one ("Submitted to Tellus") replaces it.
      fields.status = statusName(m?.[1] as string);
      locator = true;
      kept = false;
    } else if (/^\d{4}$/u.test(text) && text === year) {
      // The year repeated among the locators ("..., 2019; 124: 14072-14101",
      // "Atmos. Meas. Tech. 15, 2022"): never pages or a volume.
    } else if (/\blicen[cs]e\b/iu.test(text)) {
      // "MIT license": how software is licensed, not where it appeared.
      kept = false;
    } else if (
      BARE_NUMBER.test(text) &&
      text.length <= 4 &&
      !fields.volume &&
      !fields.pages
    ) {
      // Volumes run to four digits; "889002" is an article number.
      fields.volume = text;
      locator = true;
    } else if (
      (BARE_NUMBER.test(text) || ARTICLE_NUMBER.test(text)) &&
      !fields.pages
    ) {
      fields.pages = ARTICLE_NUMBER.exec(text)?.[1] ?? text;
      locator = true;
    } else if (hit(REPORT_NUMBER) && !fields.number) {
      fields.number = m?.[2];
      if (m?.[1]) fields.containerTitle = clean(m?.[1]);
      result.cues.push("report");
    } else if (REPORT_CODE.test(text) && !fields.number) {
      fields.number = text;
      result.cues.push("report");
    } else if (VERSION.test(text) && !fields.version) {
      fields.version = text;
    } else if (PROCESSING_LEVEL.test(text) && !fields.processingLevel) {
      fields.processingLevel = text;
      result.cues.push("dataset");
    } else if (EVENT_DATE.test(text) && !fields.eventDate) {
      fields.eventDate = text;
      result.cues.push("event");
    } else if (PRESENTATION.test(text) && !fields.presentation) {
      fields.presentation = text;
      result.cues.push("event");
    } else if (
      hit(STATUS_NOTE) &&
      (!fields.status || fields.status === "preprint")
    ) {
      fields.status = statusName(m?.[1] as string);
      // "Atmos. Chem. Phys., in press": a bare status stands where the
      // locators would, so it ends the container as they do ("submitted
      // to Tellus" names the container itself).
      locator = !m?.[2];
      if (m?.[2] && !fields.containerTitle)
        fields.containerTitle = containerName(clean(m?.[2]));
    } else if (THESIS.test(text)) {
      result.cues.push("thesis");
      // "Dissertation", "Ph.D. thesis": the kind of degree, a field; a
      // longer sentence naming one stays as written.
      if (!fields.genre && isThesisStatement(stripPeriod(text)))
        fields.genre = stripPeriod(text);
      else kept = false;
    } else if (BRACKET_NOTE.test(text)) {
      result.cues.push("note");
      kept = false;
    } else if (
      publisherLike(text) &&
      !fields.publisher &&
      // "102nd AMS Annual Meeting": an event a society holds, not who
      // published the work.
      !CONFERENCE.test(text) &&
      // "2018 IEEE": the year and society of a conference's name, not
      // who published it.
      !/^(?:19|20)\d\d\s/u.test(text)
    ) {
      fields.publisher = text;
    } else {
      result.unrecognised += 1;
      result.residual.push(part.text);
      return;
    }
    result.recognised += 1;
    if (!kept) result.residual.push(part.text);
    if (index === 0) result.firstIsLocator = locator;
  });
  if (places.length > 0 && fields.eventDate) {
    // Places written together ("Bonn, Germany") are one place.
    fields.eventPlace = places.map((p) => p.replace(/\.$/u, "")).join(", ");
    for (const place of places)
      result.residual.splice(result.residual.indexOf(place), 1);
  }
  // A thesis names its school ("Ph.D. thesis, University of Bonn").
  if (result.cues.includes("thesis") && !fields.publisher) {
    const school = result.residual.findIndex((part) =>
      hasInstitutionWord(part),
    );
    if (school >= 0) {
      fields.publisher = (result.residual[school] as string).replace(
        /\.$/u,
        "",
      );
      result.residual.splice(school, 1);
      result.unrecognised -= 1;
      result.recognised += 1;
    }
  }
  return result;
}

/** Whether a name holds a container word ("Journal", "Proc.", "Review"). */
const containerWordsIn = (name: string) =>
  name
    .replace(/[,:;]/gu, " ")
    .split(" ")
    .some(
      (w) =>
        CONTAINER_WORDS.has(w) || CONTAINER_WORDS.has(w.replace(/\.$/u, "")),
    );

/** Evidence that a span of parts names a container (journal, proceedings). */
function containerEvidence(container: string): number {
  const words = container.replace(/[,:;]/gu, " ").split(" ").filter(Boolean);
  let score = 0;
  if (
    words.some(
      (w) =>
        CONTAINER_WORDS.has(w) || CONTAINER_WORDS.has(w.replace(/\.$/u, "")),
    )
  )
    score += EVIDENCE.containerLexicon;
  const content = words.filter((w) => !FUNCTION_WORDS.has(w));
  if (
    content.length >= 2 &&
    content.every((w) => /^[\p{Lu}\d]/u.test(w)) &&
    content.some((w) => /^\p{Lu}\p{Ll}{0,7}\.$/u.test(w))
  )
    score += EVIDENCE.containerAbbreviated;
  if (content.length > 0 && content.every((w) => /^[\p{Lu}\d(]/u.test(w)))
    score += EVIDENCE.containerTitleCase;
  return score;
}

/** A standards or governing body named as issuer ("... Union"). */
const ISSUING_BODY =
  /\b(?:Union|Organi[sz]ation|Agency|Commission|Association|Administration|Council)$/u;

type Candidate = {
  score: number;
  /** Where the title and container end (part indices), for `explain`. */
  cut?: [number, number];
  fields: ExtractedFields;
  residual: string[];
  cues: string[];
};

/** Scores one (title | container | details) segmentation. */
function scoreCandidate(
  parts: readonly Part[],
  titleEnd: number,
  containerEnd: number,
  convention: string,
  year?: string,
): Candidate | undefined {
  steps += 1;
  const titleParts = parts.slice(0, titleEnd + 1);
  const containerParts = parts.slice(titleEnd + 1, containerEnd + 1);
  // "..., Atmospheres, 2019; 124: ...": the year repeated among the
  // locators is never part of a container's name.
  if (year && containerParts.some((p) => p.text.replace(/\.$/u, "") === year))
    return undefined;
  const details = classifyDetails(parts.slice(containerEnd + 1), year);
  const lastTitleWord = (titleParts[titleParts.length - 1]?.text ?? "")
    .split(" ")
    .pop();
  let score =
    details.recognised * EVIDENCE.detailRecognised +
    details.unrecognised * EVIDENCE.detailUnrecognised;
  // A title does not run over locators ("..., 53, 1820–1843").
  for (const part of titleParts.slice(1)) {
    if (classifyDetails([part]).firstIsLocator || THESIS.test(part.text))
      score += EVIDENCE.titleAbsorbsLocator;
    // "Rain Physics. Springer" | "Berlin": a publisher sentence ends the
    // work's title, it does not continue it.
    if (publisherLike(part.text)) score += EVIDENCE.titleAbsorbsPublisher;
    // "... Applications. LMU Munich": a short proper name as its own
    // sentence names who published the work, not more of its title.
    if (
      part.sep === "." &&
      SHORT_NAME.test(part.text) &&
      (/\p{Lu}{2,}/u.test(part.text) || hasInstitutionWord(part.text))
    )
      score += EVIDENCE.titleAbsorbsPublisher;
    // "..., 23rd COSMO General Meeting": an ordinal event name ends the
    // title - it names where the work was presented.
    if (EVENT_OPENING.test(part.text)) score += EVIDENCE.titleAbsorbsPublisher;
    // "... Scans. In 12th European conference ...": a sentence opening
    // with "In" names where the work appeared.
    if (part.sep === "." && /^In:?\s+\S/u.test(part.text))
      score += EVIDENCE.titleAbsorbsPublisher;
  }
  const fields: ExtractedFields = { ...details.fields };
  fields.title = stripPeriod(joinParts(titleParts));
  const residual = [...details.residual];
  // A trailing bracketed note ("[Data set]") describes the work; it is
  // not part of its title.
  // So does a trailing note on where it comes from ("(following Gergely
  // et al. 2022)").
  const titleNote =
    /^(.*\S)\s+(\[[^[\]]+\]|\((?:following|see|cf\.|based on|after)\s[^()]*\))$/iu.exec(
      fields.title,
    );
  if (titleNote) {
    fields.title = titleNote[1] as string;
    residual.push(titleNote[2] as string);
    details.cues.push("note");
  }
  if (containerParts.length > 0) {
    let container = joinParts(containerParts);
    // A trailing bracketed note ("[preprint, in review]") is not the name.
    // So is a review note ("EGUsph. (rev. TC)").
    const note =
      /^(.*\S)\s+(\[[^[\]]+\]|\((?:rev|subm|acc)\.\s[^()]+\))$/u.exec(
        container,
      );
    if (note) {
      container = note[1] as string;
      residual.push(note[2] as string);
      details.cues.push("note");
    }
    const status =
      /^(.*\S)\s+\((in press|forthcoming|accepted|submitted|in review|under review)(\s+(?:to|for|in)\s+[^()]+)?\)$/iu.exec(
        container,
      );
    if (status) {
      container = status[1] as string;
      fields.status = moreSpecificStatus(
        fields.status,
        statusName(status[2] as string),
      );
      // "(submitted to ACP)": where it goes next is not this container;
      // the status is a field, the destination ("to ACP") is left over -
      // never both, so nothing is written twice.
      if (status[3]) residual.push((status[3] as string).trim());
    }
    const statusNote = STATUS_NOTE.exec(container);
    if (statusNote?.[2]) {
      fields.status = moreSpecificStatus(
        fields.status,
        statusName(statusNote[1] as string),
      );
      container = statusNote[2];
    }
    // "(pp. 1-10)" written inside a proceedings name.
    const pagesNote = /^(.*\S)\s+\(pp?\.\s*([\d–-]+)\)$/u.exec(container);
    if (pagesNote && !fields.pages) {
      container = pagesNote[1] as string;
      fields.pages = pagesNote[2];
    }
    // "In Journal of ...": a container introduced by "In" - a book's
    // title ("In Radar polarimetry for weather observations") unless it
    // names a journal or proceedings.
    const introduced = /^In:?\s/u.test(container);
    container = containerName(container.replace(/^In:?\s+/u, ""));
    // "Journal of Applied Meteorology 60 (8)", "Nature 597", "Geosci.
    // Model Dev. 15.1": the locators after the name (never a year).
    // "Atmos. Meas. Tech. 18.19 (2025)": the year repeated after them.
    if (year)
      container = container.replace(new RegExp(`\\s*\\(${year}\\)$`, "u"), "");
    const trailing =
      /^(.*\D)\s+(\d{1,4})(?:\s*\(([\w-]+)\)|\.(\d{1,3}(?:[–-]\d{1,3})?))?$/u.exec(
        container,
      );
    if (
      trailing &&
      !fields.volume &&
      !/^(?:19|20)\d\d$/u.test(trailing[2] as string)
    ) {
      container = trailing[1] as string;
      fields.volume = trailing[2];
      const issue = trailing[3] ?? trailing[4];
      if (issue) fields.issue = issue;
    }
    // Authored italics over exactly the container are evidence that it is
    // one (a journal set in italics) - evidence, not proof: italics also
    // mark book titles and species names.
    if (
      italics.has(container.replace(/[.,;:]$/u, "")) ||
      italics.has(container)
    )
      score += EVIDENCE.containerItalic;
    if (introduced && !containerWordsIn(container))
      details.cues.push("chapter");
    // A thesis statement is never the name of a container, nor is a
    // licence, a bare parenthetical ("(rev. TC)") or a span holding a
    // full date ("SAIL campaign (15.11.2022 - 05.06.2023)").
    if (
      THESIS.test(container) ||
      /\blicen[cs]e\b/iu.test(container) ||
      /^\([^()]*\)$/u.test(container) ||
      /\b\d{1,2}\.\d{1,2}\.\d{4}\b/u.test(container)
    )
      return undefined;
    // "EGU21-13134": an abstract or report code, not a name - left over
    // as written rather than shown as the container.
    if (/^\p{Lu}{2,}\d*[-–]\d+$/u.test(container)) {
      residual.push(container);
      if (!fields.title) return undefined;
      return {
        score: score + EVIDENCE.titleEmptyContainer,
        fields,
        residual,
        cues: details.cues,
      };
    }
    // "International Telecommunication Union" with no locators: the body
    // that issued the work, not a container it appeared in.
    if (
      ISSUING_BODY.test(container) &&
      !containerWordsIn(container) &&
      !fields.volume &&
      !fields.issue &&
      !fields.pages &&
      !fields.publisher &&
      !introduced &&
      !details.cues.includes("report")
    ) {
      fields.publisher = container;
      if (!fields.title) return undefined;
      return { score, fields, residual, cues: details.cues };
    }
    score += containerEvidence(container);
    // "Cambridge University Press" names a publisher, not a container.
    if (publisherLike(container)) score += EVIDENCE.containerPublisherLexicon;
    // "WG1 Radar Data Session": a session is part of an event, not where
    // the work appeared.
    if (/\b[Ss]ession$/u.test(container))
      score += EVIDENCE.containerPublisherLexicon;
    // "Citta Universitaria Sapienza University of Rome": an institution
    // (with no journal or proceedings words) hosts or publishes, it does
    // not hold the work.
    // (Only where the tail names an event: a report's institution is
    // where it appeared.)
    const eventTail = parts.some(
      (p) => EVENT_OPENING.test(p.text) || CONFERENCE.test(p.text),
    );
    if (
      eventTail &&
      hasInstitutionWord(container) &&
      !containerWordsIn(container)
    )
      score += EVIDENCE.containerPublisherLexicon;
    // ..., nor does a container run on into one ("Book of Abstracts,
    // Sapienza University of Rome").
    for (const part of eventTail ? containerParts.slice(1) : [])
      if (hasInstitutionWord(part.text) && !containerWordsIn(part.text))
        score += EVIDENCE.containerPublisherLexicon;
    // "and Cloud Properties. Bulletin ...": a cut inside a coordinated
    // phrase - a name does not open with a lowercase function word.
    if (FUNCTION_WORDS.has(container.split(" ")[0] ?? ""))
      score += EVIDENCE.containerOpensWithFunctionWord;
    // A name spans neither a comma nor a sentence break.
    score += EVIDENCE.containerSpansComma * (containerParts.length - 1);
    if (details.firstIsLocator) score += EVIDENCE.containerBeforeDetails;
    const sep = containerParts[0]?.sep;
    if (convention === "apa" ? sep === "." : sep === "." || sep === ",")
      score += EVIDENCE.conventionLayout;
    // Cutting a title inside an abbreviated name ("... J. Atmos." |
    // "Sci.") is a speculative cut.
    if (
      lastTitleWord &&
      isAbbreviation(lastTitleWord) &&
      containerParts[0]?.sep === "."
    )
      score -= EVIDENCE.containerLexicon;
    if (fields.containerTitle) {
      // A report series read from a detail competes with the container.
      residual.push(fields.containerTitle);
    }
    fields.containerTitle = container;
  } else {
    score += EVIDENCE.titleEmptyContainer;
  }
  if (!fields.title) return undefined;
  return { score, fields, residual, cues: details.cues };
}

const SEGMENT_FIELDS: ReadonlyArray<keyof ExtractedFields> = [
  "title",
  "containerTitle",
  "volume",
  "issue",
  "pages",
  "number",
  "publisher",
];

type TailResult = {
  /** The best-scored candidates, best first (`explain` only). */
  ranked?: Candidate[];
  fields: ExtractedFields;
  residual: string[];
  issues: string[];
  cues: string[];
};

/** "12th European Conference on ... (ERAD 2024)": a part opening with an
 * ordinal and naming a kind of event is the event's name. */
const EVENT_OPENING =
  /^\d{1,3}(?:st|nd|rd|th)\s+\S.*\b(?:[Cc]onference|[Ww]orkshop|[Mm]eeting|[Aa]ssembly|[Ss]ymposium|[Cc]ongress|[Cc]olloquium|[Cc]onvention|[Ss]chool)\b/u;

/** "(ERAD 2024). Book of Extended Abstracts": the book an event's
 * contributions appeared in is named after the event - one container. */
function joinEventBooks(parts: Part[]): Part[] {
  const out: Part[] = [];
  for (const part of parts) {
    const previous = out[out.length - 1];
    if (
      previous &&
      part.sep === "." &&
      // "In <event>" keeps its existing handling: only a bare event name
      // followed by its book is joined.
      !/^In\b/u.test(previous.text) &&
      /^(?:Book|Volume) of (?:Extended |Short )?Abstracts\b|^Proceedings\b/u.test(
        part.text,
      ) &&
      (EVENT_OPENING.test(previous.text) || CONFERENCE.test(previous.text))
    ) {
      out[out.length - 1] = {
        text: `${previous.text.replace(/\.$/u, "")}. ${part.text}`,
        sep: previous.sep,
      };
      continue;
    }
    out.push(part);
  }
  return out;
}

/** "..., Editors: Baldini, L., M. Montopoli, and N. Pierdicca, ...": a
 * labelled editor list inside a conference entry's tail. */
const EDITORS_LABEL = /(?:^|[,.;]\s+)(?:Editors?|Eds?\.)\s*:\s*/u;

/**
 * Lifts a labelled editor list out of the tail: the longest run after the
 * label that reads completely as names (ending on a name) is the editor
 * list; what follows (a publisher, a place) stays in the tail. A label
 * whose names cannot be read raises `editors-ambiguous`.
 * MIRRORED by bibextract.php liftEditors().
 */
function liftEditors(rest: string): {
  rest: string;
  editor?: string;
  issues: string[];
} {
  const label = EDITORS_LABEL.exec(rest);
  if (!label) return { rest, issues: [] };
  const start = label.index + label[0].length;
  const after = rest.slice(start);
  const cuts = [...after.matchAll(/,\s+/gu)].map((m) => m.index as number);
  cuts.push(after.replace(/\.$/u, "").length);
  for (const cut of cuts.reverse()) {
    const run = after.slice(0, cut);
    if (!/\p{Lu}[\p{Ll}-]*\.?$/u.test(run)) continue;
    const names = parseAuthorRun(run);
    // An institution read as a braced organisation is the publisher
    // that follows the list, not one of its editors.
    if (
      names &&
      "names" in names &&
      !names.incomplete &&
      !names.names.some((name) => name.startsWith("{"))
    )
      return {
        rest: rest.slice(0, label.index) + after.slice(cut),
        editor: names.names.join("; "),
        issues: [],
      };
  }
  return { rest, issues: ["editors-ambiguous"] };
}

/** Every segmentation of the tail, scored; competitors' disagreements
 * abstained - after a labelled editor list is lifted out. */
function parseTail(
  rest: string,
  convention: string,
  year?: string,
): TailResult {
  const lifted = liftEditors(rest);
  const tail = segmentTail(lifted.rest, convention, year);
  if (lifted.editor && !tail.fields.editor)
    tail.fields = { ...tail.fields, editor: lifted.editor };
  tail.issues = [...tail.issues, ...lifted.issues];
  return tail;
}

function segmentTail(
  rest: string,
  convention: string,
  year?: string,
): TailResult {
  const parts = joinEventBooks(splitParts(rest));
  if (parts.length === 0)
    return { fields: {}, residual: [], issues: [], cues: [] };
  if (parts.length > LIMITS.maxParts) {
    return {
      fields: {},
      residual: [rest],
      issues: ["tail-too-long"],
      cues: [],
    };
  }
  // A chapter: "Title. In: Editors (eds): Book, ...".
  // A chapter: "Title. In: Editors (eds): Book, ..." - only with editors;
  // "In Journal of X" is a container written with "In".
  const inIndex = parts.findIndex(
    (p, i) =>
      i > 0 &&
      /^In:?\s/u.test(p.text) &&
      CHAPTER_IN.test(joinParts(parts.slice(i))),
  );
  if (inIndex > 0) return parseChapter(parts, inIndex, convention);

  // "Title. Dissertation, University, Faculty of Physics, doi": a thesis
  // statement written as its own sentence ends the title; what follows
  // describes the degree (school, faculty, identifiers), never a container.
  const thesisIndex = parts.findIndex(
    (p, i) =>
      i > 0 && p.sep === "." && isThesisStatement(p.text.replace(/\.$/u, "")),
  );
  if (thesisIndex > 0) {
    const details = classifyDetails(parts.slice(thesisIndex), year);
    return {
      fields: {
        ...details.fields,
        title: stripPeriod(joinParts(parts.slice(0, thesisIndex))),
      },
      residual: details.residual,
      issues: [],
      cues: details.cues,
    };
  }

  // "Title. Technical report, Institution": the kind of work, written as
  // its own sentence - neither the title's end nor a container.
  const kind: string[] = [];
  const segmented = parts.filter((part, index) => {
    if (index === 0 || !REPORT_KIND.test(part.text.replace(/\.$/u, "")))
      return true;
    kind.push(part.text);
    return false;
  });
  const candidates: Candidate[] = [];
  for (let t = 0; t < segmented.length; t += 1) {
    for (let c = t; c < segmented.length; c += 1) {
      const candidate = scoreCandidate(segmented, t, c, convention, year);
      if (candidate) candidates.push({ ...candidate, cut: [t, c] });
    }
  }
  const result = decide(constrainedByHints(candidates));
  if (kind.length === 0) return result;
  return {
    ...result,
    residual: [...kind, ...result.residual],
    cues: [...result.cues, "report"],
  };
}

/** Whether an extracted segment and an explicit value name the same
 * thing: equal, or one abbreviates the other ("Front. Water"). */
function corresponds(
  explicit: string | undefined,
  value: string | undefined,
  key: "title" | "containerTitle",
) {
  if (!explicit) return true;
  if (!value) return false;
  const a = fold(explicit);
  const b = fold(value);
  if (a === b) return true;
  if (key === "title") return false;
  // An abbreviation starts where the name starts ("Front. Water", never
  // "Water" alone, for "Frontiers in Water").
  const first = (v: string) => v.split(" ")[0] ?? "";
  const sameStart =
    first(a).startsWith(first(b)) || first(b).startsWith(first(a));
  return (
    sameStart && (abbreviates(value, explicit) || abbreviates(explicit, value))
  );
}

/** Explicit metadata constrains segmentation: only the readings whose
 * title and container correspond to the explicit ones compete - when
 * the body shows such a reading at all. An explicit value the body does
 * not contain (a correction, an expansion) constrains nothing. */
function constrainedByHints(candidates: Candidate[]): Candidate[] {
  if (!hints.title && !hints.containerTitle) return candidates;
  const fitting = candidates.filter(
    (c) =>
      corresponds(hints.title, c.fields.title, "title") &&
      corresponds(
        hints.containerTitle,
        c.fields.containerTitle,
        "containerTitle",
      ),
  );
  if (fitting.length > 0) return fitting;
  // One of the two may still be evidenced on its own.
  for (const key of ["containerTitle", "title"] as const) {
    if (!hints[key]) continue;
    const one = candidates.filter((c) =>
      corresponds(hints[key], c.fields[key], key),
    );
    if (one.length > 0) return one;
  }
  return candidates;
}

function decide(candidates: Candidate[]): TailResult {
  if (candidates.length === 0)
    return { fields: {}, residual: [], issues: ["title-ambiguous"], cues: [] };
  const best = Math.max(...candidates.map((c) => c.score));
  const competitors = candidates.filter(
    (c) => best - c.score < EVIDENCE.ambiguityMargin,
  );
  const winner = competitors.find((c) => c.score === best) as Candidate;
  const fields: ExtractedFields = { ...winner.fields };
  const issues: string[] = [];
  const residual = [...winner.residual];
  // "..., Front. Water, 5:1183642": a container is named, so one with no
  // letter is a locator, and the split that produced it is wrong - the
  // title and the container are both abstained.
  const unnamed =
    winner.fields.containerTitle !== undefined &&
    !/\p{L}/u.test(winner.fields.containerTitle);
  // "Dataset available online from the NASA ... DAAC": a phrase saying
  // where the work can be had is not the name of what holds it, and who
  // holds it (publisher? archive?) is not the text's to say - abstained.
  const leadIn =
    winner.fields.containerTitle !== undefined &&
    /\bavailable (?:online |electronically )?(?:from|at|via)\b/u.test(
      winner.fields.containerTitle,
    );
  for (const key of SEGMENT_FIELDS) {
    const values = new Set(competitors.map((c) => c.fields[key] ?? ""));
    if (
      values.size > 1 ||
      (unnamed && (key === "title" || key === "containerTitle")) ||
      (leadIn && key === "containerTitle")
    ) {
      // The field is left unset, but its text stays on the page.
      const text = winner.fields[key];
      if (typeof text === "string" && text !== "") residual.push(text);
      delete fields[key];
      issues.push(`ambiguous:${key}`);
    }
  }
  return {
    ranked: [...candidates].sort((a, b) => b.score - a.score).slice(0, 5),
    fields,
    residual,
    issues,
    cues: winner.cues,
  };
}

/** "Clouds and Climate, A. Roe": a title of several words, no initials,
 * then the editors from their first initial. */
const BOOK_BEFORE_EDITORS =
  /^((?:(?!\b\p{Lu}\.)[^,])+?\s[^,]+?),\s+(\p{Lu}\.(?:\s?-?\p{Lu}\.)*\s+\p{Lu}.*)$/u;

function parseChapter(
  parts: readonly Part[],
  inIndex: number,
  convention: string,
): TailResult {
  const title = stripPeriod(joinParts(parts.slice(0, inIndex)));
  const after = joinParts(parts.slice(inIndex));
  const fields: ExtractedFields = { title };
  const issues: string[] = [];
  const residual: string[] = [];
  const m = CHAPTER_IN.exec(after);
  let book: string;
  if (m) {
    // "In: Clouds and Climate, A. Roe (Ed.), Springer": the book's title
    // leads, its editors follow - a lead of several words with no
    // initials is no name.
    const lead = BOOK_BEFORE_EDITORS.exec(m[1] as string);
    const run = lead ? (lead[2] as string) : (m[1] as string);
    const editors = parseAuthorRun(run);
    if (editors && "names" in editors && !editors.incomplete)
      fields.editor = editors.names.join("; ");
    else {
      issues.push("editors-ambiguous");
      residual.push(run);
    }
    book = lead ? `${lead[1]}, ${m[2]}` : (m[2] as string);
  } else {
    book = after.replace(/^In:?\s+/u, "");
  }
  const bookParts = splitParts(book);
  const first = bookParts[0];
  if (!first)
    return {
      fields,
      residual,
      issues: [...issues, "ambiguous:containerTitle"],
      cues: ["chapter"],
    };
  fields.containerTitle = containerName(first.text);
  const details = classifyDetails(bookParts.slice(1), undefined);
  Object.assign(fields, details.fields, {
    containerTitle: fields.containerTitle,
  });
  residual.push(...details.residual);
  void convention;
  return { fields, residual, issues, cues: ["chapter", ...details.cues] };
}

// ---------------------------------------------------------------- inference

function inferType(
  fields: ExtractedFields,
  cues: readonly string[],
  text: string,
): { type?: string; basis?: string; weak?: boolean } {
  const container = fields.containerTitle ?? "";
  const has = (cue: string) => cues.includes(cue);
  const tests: Record<string, () => string | undefined> = {
    incollection: () =>
      has("chapter")
        ? CONFERENCE.test(container)
          ? "inproceedings"
          : "incollection"
        : undefined,
    phdthesis: () => {
      if (!has("thesis") && !THESIS.test(text)) return undefined;
      return thesisType(THESIS.exec(text)?.[0] ?? "");
    },
    techreport: () =>
      has("report") ||
      /\b(?:Technical Report|Tech\. Rep\.|Technical Note)\b/u.test(text)
        ? "techreport"
        : undefined,
    dataset: () =>
      DATASET.test(text) || has("dataset") ? "dataset" : undefined,
    software: () => (SOFTWARE.test(text) ? "software" : undefined),
    "preprint-cue": () =>
      PREPRINT.test(text) ||
      PREPRINT_CONTAINERS.some((name) => container.startsWith(name))
        ? "preprint"
        : undefined,
    // A repository DOI (Zenodo, PANGAEA, ...) with no volume or pages: no
    // journal article. A version or processing level makes it a dataset;
    // with neither the kind is not the text's to say ("" abstains).
    repository: () => {
      const prefix = fields.doi?.split("/")[0];
      if (
        !prefix ||
        !rules.repositoryDoiPrefixes.prefixes.includes(prefix) ||
        fields.volume ||
        fields.pages
      )
        return undefined;
      return fields.version || fields.processingLevel ? "dataset" : "";
    },
    inproceedings: () =>
      container &&
      (CONFERENCE.test(container) || (fields.eventDate && !fields.volume))
        ? "inproceedings"
        : undefined,
    article: () =>
      container && (fields.volume || fields.pages || fields.doi)
        ? "article"
        : undefined,
    "preprint-identifier": () =>
      fields.arxiv && !container ? "preprint" : undefined,
    // An event date: a talk or a proceedings paper, not a book.
    book: () =>
      !container && !fields.eventDate && (fields.isbn || fields.publisher)
        ? "book"
        : undefined,
  };
  for (const basis of rules.types.order) {
    const type = tests[basis]?.();
    if (type === "") return {};
    // A container with only a DOI, or a bare publisher: generic evidence.
    const weak =
      (basis === "article" && !fields.volume && !fields.pages) ||
      (basis === "book" && !fields.isbn);
    if (type) return { type, basis, ...(weak ? { weak } : {}) };
  }
  return {};
}

// -------------------------------------------------------------------- main

type Range = [number, number];

function removeRanges(chars: string[], ranges: Range[]): string {
  const drop = new Array<boolean>(chars.length).fill(false);
  for (const [start, end] of ranges)
    for (let i = start; i < end && i < chars.length; i += 1) drop[i] = true;
  return chars.filter((_, i) => !drop[i]).join("");
}

/** One spelling of an address: the DOI it names, else the URL without
 * protocol, `www.` or trailing punctuation. A short DOI ("doi:10/g9vgvc")
 * and its doi.org address are one spelling. */
function addressKey(value: string): string {
  const doi = DOI.exec(value)?.[1];
  if (doi) return `doi:${normalizeDoi(trimIdentifier(doi))?.toLowerCase()}`;
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//u, "")
    .replace(/^www\./u, "")
    .replace(/^(?:dx\.)?doi\.org\//u, "doi:")
    .replace(/^doi:\s*/u, "doi:")
    .replace(/[/.,;]+$/u, "");
}

/** Lifts identifiers from link destinations and from the text. */
/** What may lead into an address and say nothing more: "doi", "URL",
 * "available at", "retrieved from", "see". */
const ADDRESS_LEAD_IN =
  /(?:^|[\s(])(?:doi|url|online|see|available(?:\s+online)?\s+(?:at|from|via)|(?:retrieved|accessed|abgerufen)(?:\s+(?:online|on|am))?(?:\s+[\p{L}\d.]+,?){0,4}?\s+(?:from|at|via|von))\s*$/iu;

function liftIdentifiers(
  body: BodyModel,
  fields: ExtractedFields,
  residual: string[],
  issues: string[] = [],
): string {
  let chars = codePoints(body.text);
  const ranges: Range[] = [];
  for (const link of body.links) {
    const label = chars.slice(link.start, link.end).join("");
    const href = link.href;
    const doi = DOI_HREF.exec(href);
    const arxiv = ARXIV.exec(href);
    // The label adds nothing to the destination: generic ("DOI", "link",
    // "PDF"), or the same address written out. An address label naming
    // somewhere else stays in the text (and the link is left over).
    const labelIsAddress =
      /^(?:doi|link|here|online|pdf|full ?text|url|web(?:site)?)$/iu.test(
        clean(label),
      ) ||
      label === href ||
      (/^(?:https?:\/\/|www\.|doi:|10\.\d)/iu.test(label) &&
        addressKey(label) === addressKey(href));
    // "Data: https://...": an address the text says holds something
    // besides the work itself - a related link, its words kept.
    const related = labelIsAddress
      ? relatedRoleBefore(chars, link.start)
      : undefined;
    // "..., code [[https://...]]": words run straight into the address
    // and introduce it; what they say of it is not the entry's to guess.
    if (!related && labelIsAddress) {
      const before = chars
        .slice(Math.max(0, link.start - 40), link.start)
        .join("");
      if (/\p{L}\s*$/u.test(before) && !ADDRESS_LEAD_IN.test(before))
        issues.push("address-introduced");
    }
    if (related && /^https?:\/\//iu.test(href)) {
      const line = `${related.role}\t${related.label}\t${trimIdentifier(href)}`;
      fields.related = fields.related ? `${fields.related}\n${line}` : line;
      ranges.push([related.start, link.end]);
      continue;
    }
    if (doi) {
      const value = normalizeDoi(trimIdentifier(doi[1] as string));
      if (!fields.doi) fields.doi = value;
      else if (fields.doi.toLowerCase() !== value?.toLowerCase())
        residual.push(`link:${href}`);
    } else if (arxiv) {
      if (!fields.arxiv) fields.arxiv = arxiv[1];
    } else if (/^https?:\/\//iu.test(href)) {
      if (!fields.url && labelIsAddress) fields.url = trimIdentifier(href);
      else residual.push(`link:${href}`);
    } else {
      residual.push(`link:${href}`);
      continue;
    }
    // A descriptive label ("A study of rain" linked to its DOI) stays in the
    // text: it is the title, not an identifier.
    if (labelIsAddress) ranges.push([link.start, link.end]);
  }
  // "10.1007/s00703- 005- 0112- 4": a DOI broken at its hyphens by line
  // wrapping is one identifier.
  let text = removeRanges(chars, ranges);
  let joined = text;
  do {
    text = joined;
    joined = text.replace(/(\b10\.\d{4,9}\/\S*-)\s+(?=\d)/u, "$1");
  } while (joined !== text);
  const lift = (re: RegExp, take: (m: RegExpExecArray) => boolean) => {
    const m = re.exec(text);
    if (m && take(m)) {
      text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`;
    }
  };
  lift(DOI, (m) => {
    const value = normalizeDoi(trimIdentifier(m[1] as string));
    if (fields.doi && fields.doi.toLowerCase() !== value?.toLowerCase()) {
      residual.push(`doi:${value}`);
    }
    fields.doi ??= value;
    // The trailing punctuation trimIdentifier() dropped stays in the text.
    const raw = m[0];
    const kept = trimIdentifier(m[1] as string);
    const tail = raw.slice(raw.indexOf(m[1] as string) + kept.length);
    m[0] = raw.slice(0, raw.length - tail.length);
    return true;
  });
  lift(ARXIV, (m) => {
    fields.arxiv ??= m[1];
    return true;
  });
  lift(URL_PATTERN, (m) => {
    const url = trimIdentifier(m[0]);
    if (/(?:dx\.|www\.)?doi\.org\//iu.test(url)) return false;
    // A landing page next to a DOI is kept as the URL (the entry decides
    // whether it can show it); a further one is content no field holds.
    if (!fields.url) fields.url = url;
    else if (fields.url !== url) residual.push(`url:${url}`);
    m[0] = url;
    return true;
  });
  lift(ISBN, (m) => {
    const isbn = validIsbn(m[1] as string);
    if (isbn) fields.isbn = isbn;
    return Boolean(isbn);
  });
  lift(ISSN, (m) => {
    const issn = validIssn(m[1] as string);
    if (issn) fields.issn = issn;
    return Boolean(issn);
  });
  lift(PMID, (m) => {
    fields.pmid = m[1];
    return true;
  });
  chars = [];
  return clean(
    text
      .replace(IDENTIFIER_LABEL, "")
      .replace(/\[\s*\]|\(\s*\)/gu, "")
      .replace(/\s+([,.;:])/gu, "$1")
      .replace(/([,;:])(?:\s*[,;:])+/gu, "$1")
      .replace(/,\s*\./gu, "."),
  ).replace(/[\s,;:.]+$/u, "");
}

/** Explicit metadata that informs segmentation (see constrainedByHints()). */
export type ExtractionHints = {
  title?: string;
  containerTitle?: string;
  /** The collection's kind of work, used only when nothing types the entry. */
  type?: string;
};
let hints: ExtractionHints = {};
/** The texts the authored body sets in italics (container evidence). */
let italics = new Set<string>();

export function extractReference(
  input: string | BodyModel,
  options: { explain?: boolean; hints?: ExtractionHints } = {},
): ExtractionResult {
  hints = options.hints ?? {};
  const body = typeof input === "string" ? bodyModelFromText(input) : input;
  const chars = codePoints(body.text);
  italics = new Set(
    body.spans
      .filter((span) => span.kind === "i")
      .map((span) => clean(chars.slice(span.start, span.end).join(""))),
  );
  const fields: ExtractedFields = {};
  const issues: string[] = [];
  const residual: string[] = [];
  const evidence: ExtractionResult["evidence"] = {};
  steps = 0;
  if (!body.text) return { fields, issues: ["empty"], residual, evidence };
  if (codePoints(body.text).length > LIMITS.maxLength)
    return { fields, issues: ["too-long"], residual: [body.text], evidence };

  const text = liftIdentifiers(body, fields, residual, issues);
  const done = (tail: TailResult | undefined) => {
    if (options.explain) evidence.steps = steps;
    if (options.explain && tail?.ranked)
      evidence.candidates = tail.ranked.map(({ score, cut, fields: f }) => ({
        score,
        cut,
        fields: f,
      }));
    // "..., 51, 3 (2012): 655-671, accessed Mar 31, 2021": a year in
    // parentheses among the locators that differs from the one read after
    // the authors - which one dates the work is not the text's to say.
    if (fields.year && fields.title && text.includes(fields.title)) {
      const after = text.slice(
        text.indexOf(fields.title) + fields.title.length,
      );
      const other = /\((1[6-9]\d\d|20\d\d)\)/u.exec(after)?.[1];
      if (other && other !== fields.year) issues.push("ambiguous:year");
    }
    // "..., 2020: Title part, 2025: rest of title": a second year written
    // as the author-year separator inside the title - the text dates the
    // work twice, and which date is right is not the text's to say.
    if (fields.year && fields.title) {
      const inTitle = /, (1[6-9]\d\d|20\d\d)[a-z]?: /u.exec(fields.title)?.[1];
      if (inTitle && inTitle !== fields.year) issues.push("ambiguous:year");
    }
    // Type cue words count outside the title only: "A dataset of ..." or
    // "... of a preprint" names the subject, not the kind of work.
    // "submitted to //J. Atmos. Sci.//": the entry's closing period took
    // the abbreviation's; the authored italics show it belongs to the name.
    if (
      fields.containerTitle &&
      !fields.containerTitle.endsWith(".") &&
      italics.has(`${fields.containerTitle}.`)
    )
      fields.containerTitle = `${fields.containerTitle}.`;
    const cueText = fields.title ? text.replace(fields.title, " ") : text;
    const cues = [...(tail?.cues ?? [])];
    // "Level 0 data for: A Microwave Scattering Database ...": the title
    // names the product's processing level; it stays in the title.
    const level = TITLE_LEVEL.exec(fields.title ?? "")?.[1];
    if (level && !fields.processingLevel) {
      fields.processingLevel = level;
      cues.push("dataset");
    }
    // Precedence: specific evidence in the entry, then the collection's
    // hint, then weak generic evidence (a container with only a DOI is not
    // enough to call a work a journal article), then abstention. (An
    // explicit `type` attribute outranks all of these in resolveFields().)
    const type = inferType(fields, cues, cueText);
    if (type.type && type.weak && hints.type) {
      fields.type = hints.type;
      evidence.typeBasis = "hint";
    } else if (type.type) {
      fields.type = type.type;
      evidence.typeBasis = type.basis;
    } else if (hints.type) {
      // The collection says what it holds; the entry says nothing else.
      fields.type = hints.type;
      evidence.typeBasis = "hint";
    }
    // "..., University of Leipzig": a thesis's institution is its school,
    // not a container it appeared in.
    if (
      /thesis$/u.test(fields.type ?? "") &&
      !fields.publisher &&
      fields.containerTitle &&
      hasInstitutionWord(fields.containerTitle) &&
      !fields.volume &&
      !fields.pages
    ) {
      fields.publisher = fields.containerTitle;
      delete fields.containerTitle;
    }
    return { fields, issues, residual, evidence };
  };

  // Anchors: the earliest whose preceding run parses as authors.
  const anchors = findAnchors(text);
  let anchor: Anchor | undefined;
  let authors: AuthorParse;
  for (const candidate of anchors) {
    const parsed = parseAuthorRun(text.slice(0, candidate.index));
    if (parsed && "names" in parsed) {
      anchor = candidate;
      authors = parsed;
      break;
    }
    if (!anchor) {
      anchor = candidate;
      authors = parsed;
    }
  }

  if (!(authors && "names" in authors)) {
    // "Authors: Title, ..." with no date: the first colon after a run
    // that parses as authors.
    for (const match of text.matchAll(/:\s/gu)) {
      const run = parseAuthorRun(text.slice(0, match.index));
      if (run && "names" in run) {
        anchor = {
          index: match.index ?? 0,
          length: 2,
          convention: "meteo",
        };
        authors = run;
        break;
      }
      break;
    }
  }
  if (!anchor || !(authors && "names" in authors)) {
    // Vancouver: "Smith J, Doe AB. Title. Journal. 2020;12(3):45-67."
    const vancouver = VANCOUVER.exec(text);
    if (vancouver) {
      const head = vancouver[1] as string;
      for (const match of head.matchAll(/\.\s/gu)) {
        const cut = (match.index ?? 0) + 1;
        const run = parseAuthorRun(head.slice(0, cut));
        if (!run || !("names" in run)) continue;
        evidence.convention = "vancouver";
        setAuthors(fields, issues, run);
        fields.year = vancouver[2];
        const tail = parseTail(
          `${head.slice(cut + 1)}, ${vancouver[3]}${vancouver[4] ? `(${vancouver[4]})` : ""}, ${vancouver[5]}`,
          "apa",
        );
        Object.assign(fields, tail.fields);
        issues.push(...tail.issues);
        residual.push(...tail.residual);
        return done(tail);
      }
    }
  }
  // Slips no convention allows: read, but reported, so the entry keeps its
  // own wording.
  let irregular = false;
  if (!(authors && "names" in authors)) {
    for (const candidate of anchors) {
      const parsed = tolerantAuthorRun(text.slice(0, candidate.index));
      if (!parsed) continue;
      anchor = candidate;
      authors = parsed;
      irregular = true;
      break;
    }
  }
  if (!anchor) {
    const match = ANCHOR_IRREGULAR.exec(text);
    const run = match && parseAuthorRun(text.slice(0, match.index));
    if (match && run && "names" in run) {
      anchor = {
        index: match.index,
        length: match[0].length,
        convention: "meteo",
        year: match[1],
        ...(match[2] ? { suffix: match[2] } : {}),
      };
      authors = run;
      issues.push("year-irregular");
    }
  }
  if (!anchor) {
    issues.push("year-not-found");
    residual.push(text);
    const year = OPENING_YEAR.exec(text);
    if (year) evidence.openingYear = year[1];
    const name = openingName(text.slice(0, year?.index));
    if (name) evidence.openingName = name;
    return done(undefined);
  }
  evidence.convention = anchor.convention;
  if (anchor.year) fields.year = anchor.year;
  if (anchor.suffix) fields.yearSuffix = anchor.suffix;
  if (anchor.date) fields.date = anchor.date;
  if (anchor.status) fields.status = anchor.status;
  if (anchor.undated) fields.undated = true;
  if (authors && "names" in authors) {
    setAuthors(fields, issues, authors);
    if (irregular) issues.push("authors-irregular");
  } else {
    // The run is represented by `authors` once the author supplies it;
    // until then the unresolved issue blocks regeneration.
    issues.push("authors-ambiguous");
    const name = openingName(text.slice(0, anchor.index));
    if (name) evidence.openingName = name;
  }
  const tail = parseTail(
    text.slice(anchor.index + anchor.length).replace(/\.$/u, ""),
    anchor.convention,
    anchor.year,
  );
  Object.assign(fields, tail.fields);
  issues.push(...tail.issues);
  residual.push(...tail.residual);
  return done(tail);
}

function setAuthors(
  fields: ExtractedFields,
  issues: string[],
  authors: { names: string[]; incomplete: boolean },
): void {
  fields.authors = authors.names.join("; ");
  if (authors.incomplete) {
    fields.authorsIncomplete = true;
    issues.push("authors-incomplete");
  }
}

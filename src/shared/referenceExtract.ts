/**
 * Conservative, deterministic extraction of bibliographic metadata from a
 * hand-written reference ("Chen, J.-Y., S. Trömel, ..., 2021: Title,
 * Journal, 22(10), 2617-2631, https://doi.org/...").
 *
 * Small staged passes instead of one monolithic regex:
 *   1. identifiers (DOI, URL, arXiv) are lifted out of the text;
 *   2. a year anchor splits authors from the rest - the department's
 *      `Authors, YEAR: Title` convention, or APA-like `Authors (YEAR). Title`;
 *   3. the author run is tokenised into `Family, Given` records;
 *   4. the remainder is read from the right: pages, volume(issue),
 *      container, and everything before that is the title.
 *
 * A field is only returned when its stage is unambiguous; anything
 * uncertain is left unset and reported as an issue - never guessed.
 *
 * MIRRORED by dokuwiki-plugin/metcomponents/inc/bibextract.php. Both are
 * held to tests/fixtures/bibliography/extract.json.
 */

export type ExtractedFields = {
  authors?: string;
  authorShort?: string;
  year?: string;
  yearSuffix?: string;
  title?: string;
  containerTitle?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  arxiv?: string;
};

export type ExtractionResult = {
  fields: ExtractedFields;
  /** Stage-level problems ("authors-ambiguous", ...). Not errors by themselves. */
  issues: string[];
};

const DOI_PATTERN =
  /(?:https?:\/\/(?:dx\.)?doi\.org\/|\bdoi:\s*)?\b(10\.\d{4,9}\/[^\s"]+)/iu;
const URL_PATTERN = /\bhttps?:\/\/[^\s"<>]+/iu;
const ARXIV_PATTERN = /\barXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?)/iu;

/** Drops sentence punctuation after an identifier, and a closing bracket
 * with no opening partner (`(..., doi:10.1/x)`), but keeps legitimate DOI
 * punctuation such as `10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2`. */
export function trimIdentifier(value: string): string {
  let out = value;
  for (;;) {
    const before = out;
    out = out.replace(/[.,;:]+$/u, "");
    for (const [open, close] of [
      ["(", ")"],
      ["[", "]"],
      ["<", ">"],
    ] as const) {
      if (
        out.endsWith(close) &&
        out.split(open).length < out.split(close).length
      ) {
        out = out.slice(0, -1);
      }
    }
    if (out === before) return out;
  }
}

/** One given-name run made only of initials: "J.-Y.", "W. W.", "Ch.", "A.B." */
const INITIALS = /^(?:\p{Lu}\p{Ll}?\.(?:\s*-\s*|\s+)?)+$/u;
/** "S. Trömel", "J.-Y. Chen", "L. von Terzi" */
const NATURAL_NAME =
  /^((?:\p{Lu}\p{Ll}?\.(?:\s*-\s*|\s*))+)\s*((?:(?:\p{Ll}+|d'|D')\s+)*[\p{Lu}\p{Lt}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*)*)$/u;
/** "Trömel", "von Terzi", "Kalesse-Los", "O'Neill", "van den Heuvel" */
const FAMILY =
  /^(?:(?:\p{Ll}+|d'|D')\s+)*[\p{Lu}\p{Lt}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*)?$/u;

const clean = (value: string) => value.replace(/\s+/gu, " ").trim();

function normalizeInitials(value: string): string {
  return clean(value)
    .replace(/\s*-\s*/gu, "-")
    .replace(/\.(?=\p{Lu})/gu, ". ");
}

type ParsedAuthors = { names: string[]; etAl: boolean } | undefined;

/** `Family, Given; ...` records, or undefined when the run is ambiguous. */
function parseAuthorRun(run: string): ParsedAuthors {
  let text = clean(run).replace(/[,;]\s*$/u, "");
  let etAl = false;
  const etAlMatch = /,?\s*(?:et\s+al\.?|and\s+others)$/iu.exec(text);
  if (etAlMatch) {
    etAl = true;
    text = text.slice(0, etAlMatch.index);
  }
  const tokens = text
    .split(/\s*,\s*|\s*;\s*|\s+(?:and|&|und)\s+/u)
    .map((token) => clean(token).replace(/^(?:and|&|und)\s+/u, ""))
    .filter(Boolean);
  if (tokens.length === 0) return undefined;
  const names: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i] as string;
    const next = tokens[i + 1];
    const natural = NATURAL_NAME.exec(token);
    if (natural && !INITIALS.test(token)) {
      names.push(
        `${clean(natural[2] ?? "")}, ${normalizeInitials(natural[1] ?? "")}`,
      );
      continue;
    }
    if (FAMILY.test(token) && next !== undefined && INITIALS.test(next)) {
      names.push(`${token}, ${normalizeInitials(next)}`);
      i += 1;
      continue;
    }
    // A single institutional author ("{WMO}" or "World Meteorological
    // Organization") - only when it is the whole run.
    if (
      tokens.length === 1 &&
      /^\{.+\}$|^\p{Lu}[\p{L}\s&()-]{3,}$/u.test(token)
    ) {
      names.push(`{${token.replace(/^\{|\}$/gu, "")}}`);
      continue;
    }
    return undefined;
  }
  return { names, etAl };
}

const familyOf = (name: string) =>
  name.startsWith("{") ? name.slice(1, -1) : (name.split(",")[0] ?? name);

/** The year anchor: `, 2021:` / `, 2021a.` (meteorological) or `(2021).` (APA). */
const ANCHORS: ReadonlyArray<{ pattern: RegExp; apa: boolean }> = [
  { pattern: /,\s*((?:1[6-9]|20)\d{2})([a-z])?\s*[:.]\s+/u, apa: false },
  { pattern: /\s*\(((?:1[6-9]|20)\d{2})([a-z])?\)[.,:]?\s+/u, apa: true },
];

const PAGES =
  /^(?:pp?\.\s*)?(\p{L}{0,2}\d+\p{L}{0,2}(?:\s*[-–—]\s*\p{L}{0,2}\d+\p{L}{0,2})?)$/u;
const ARTICLE_NUMBER =
  /^(?:Art\.\s*(?:No\.\s*)?)?([A-Za-z]{0,3}\d{3,}[A-Za-z0-9]*)$/u;
const VOLUME_ISSUE = /^(?:Vol\.\s*)?(\d+[A-Za-z]?)\s*(?:\(([^()]+)\))?$/u;

/** Longest body text read (code points). Mirrored in bibextract.php. */
const MAX_REFERENCE_LENGTH = 2000;

export function extractReference(input: string): ExtractionResult {
  const issues: string[] = [];
  const fields: ExtractedFields = {};
  let text = clean(input);
  if (!text) return { fields, issues: ["empty"] };
  // A reference is a sentence or two; anything longer is not one, and is
  // not worth a dozen regex passes.
  if ([...text].length > MAX_REFERENCE_LENGTH)
    return { fields, issues: ["too-long"] };

  // 1. Identifiers.
  const doi = DOI_PATTERN.exec(text);
  if (doi) {
    fields.doi = trimIdentifier(doi[1] ?? "");
    const end = doi.index + doi[0].length;
    text = `${text.slice(0, doi.index)}${text.slice(end)}`;
  } else {
    const url = URL_PATTERN.exec(text);
    if (url) {
      fields.url = trimIdentifier(url[0]);
      text = `${text.slice(0, url.index)}${text.slice(url.index + url[0].length)}`;
    }
  }
  const arxiv = ARXIV_PATTERN.exec(text);
  if (arxiv) {
    fields.arxiv = arxiv[1];
    text = `${text.slice(0, arxiv.index)}${text.slice(arxiv.index + arxiv[0].length)}`;
  }
  // Leftover identifier labels and dangling separators.
  text = clean(
    text
      .replace(/\b(?:DOI|URL|Available at|Online)\s*:?\s*(?=[,.\]]|$)/giu, "")
      .replace(/\[\s*\]|\(\s*\)/gu, ""),
  ).replace(/[\s,;:.]+$/u, "");

  // 2. Year anchor.
  let anchor:
    | {
        index: number;
        length: number;
        year: string;
        suffix?: string;
        apa: boolean;
      }
    | undefined;
  for (const { pattern, apa } of ANCHORS) {
    const match = pattern.exec(text);
    if (match && (!anchor || match.index < anchor.index)) {
      anchor = {
        index: match.index,
        length: match[0].length,
        year: match[1] ?? "",
        suffix: match[2],
        apa,
      };
    }
  }
  if (!anchor) {
    issues.push("year-not-found");
    return { fields, issues };
  }
  fields.year = anchor.year;
  if (anchor.suffix) fields.yearSuffix = anchor.suffix;

  // 3. Authors.
  const authors = parseAuthorRun(text.slice(0, anchor.index));
  if (!authors) {
    issues.push("authors-ambiguous");
  } else if (authors.etAl) {
    // An incomplete list is not a complete `authors` value: only the
    // short label is certain.
    const first = authors.names[0];
    if (first) fields.authorShort = `${familyOf(first)} et al.`;
    issues.push("authors-incomplete");
  } else {
    fields.authors = authors.names.join("; ");
  }

  // 4. Title, container, volume(issue), pages - read from the right.
  const rest = text.slice(anchor.index + anchor.length).replace(/\.$/u, "");
  const parts = rest.split(/,\s+/u).map(clean).filter(Boolean);
  let volumeIndex = -1;
  for (let i = parts.length - 1; i >= 1; i -= 1) {
    if (VOLUME_ISSUE.test(parts[i] as string)) {
      volumeIndex = i;
      break;
    }
  }
  // "…, Atmospheric Research, 245, 105120": a trailing bare number after
  // another volume-like part is the page or article number, not the volume.
  if (
    volumeIndex === parts.length - 1 &&
    volumeIndex >= 2 &&
    /^\d+$/u.test(parts[volumeIndex] as string) &&
    VOLUME_ISSUE.test(parts[volumeIndex - 1] as string)
  ) {
    volumeIndex -= 1;
  }
  if (volumeIndex >= 1) {
    const tail = parts.slice(volumeIndex + 1);
    const pagePart = tail[0];
    const pages = pagePart
      ? (PAGES.exec(pagePart) ?? ARTICLE_NUMBER.exec(pagePart))
      : null;
    if (tail.length <= 1 && (!pagePart || pages)) {
      const volume = VOLUME_ISSUE.exec(parts[volumeIndex] as string);
      fields.volume = volume?.[1];
      if (volume?.[2]) fields.issue = volume[2];
      if (pages?.[1]) fields.pages = pages[1].replace(/\s+/gu, "");
      const head = parts.slice(0, volumeIndex);
      const split = splitTitleContainer(head, anchor.apa);
      if (split) {
        fields.title = split.title;
        fields.containerTitle = split.container;
      } else {
        issues.push("title-ambiguous");
      }
    } else {
      issues.push("details-ambiguous");
    }
  } else if (parts.length === 1 && parts[0]) {
    // A title alone (a report, a thesis): only when nothing else follows.
    fields.title = parts[0].replace(/\.$/u, "");
  } else if (parts.length > 0) {
    issues.push("title-ambiguous");
  }
  return { fields, issues };
}

/** A journal-like name: capitalised (or abbreviated) words joined by the
 * usual lowercase function words - "Journal of the Atmospheric Sciences",
 * "J. Atmos. Sci.", "Q. J. R. Meteorol. Soc.". */
const CONTAINER_NAME =
  /^\p{Lu}[\p{L}'’-]*\.?(?:\s+(?:of|the|and|for|in|on|de|der|des|du|für|und|&|\p{Lu}[\p{L}'’-]*\.?))*$/u;

/** "Title. Container" inside one comma-part: the leftmost sentence break
 * whose remainder reads as a journal name, and whose left side is real
 * title text (a lowercase word, or at least three words - never just the
 * "J." of an abbreviated journal). */
function sentenceSplit(
  value: string,
): { left: string; container: string } | undefined {
  const breaks = value.matchAll(/[.?!]\s+/gu);
  for (const match of breaks) {
    const end = (match.index ?? 0) + 1;
    const left = clean(value.slice(0, end));
    const right = clean(value.slice(end));
    const words = left.split(" ");
    const titleLike =
      words.some((word) => /^\p{Ll}/u.test(word)) || words.length >= 3;
    if (titleLike && CONTAINER_NAME.test(right)) {
      return { left: left.replace(/\.$/u, ""), container: right };
    }
  }
  return undefined;
}

function splitTitleContainer(
  head: string[],
  apa: boolean,
): { title: string; container: string } | undefined {
  const last = head[head.length - 1];
  if (last === undefined) return undefined;
  const sentence = sentenceSplit(last);
  if (sentence) {
    return {
      title: [...head.slice(0, -1), sentence.left].join(", "),
      container: sentence.container,
    };
  }
  // The department's convention: "Title, Container, Volume(Issue), Pages".
  // A title may itself contain commas, so the container is the LAST part.
  if (apa || head.length < 2) return undefined;
  return {
    title: head.slice(0, -1).join(", ").replace(/\.$/u, ""),
    container: last,
  };
}

/** bibextract.php ATTRIBUTES: extractor field -> reference attribute. */
const EXTRACTED_ATTRIBUTES: Readonly<Record<keyof ExtractedFields, string>> = {
  authors: "authors",
  authorShort: "author-short",
  year: "year",
  yearSuffix: "year-suffix",
  title: "publication-title",
  containerTitle: "container-title",
  volume: "volume",
  issue: "issue",
  pages: "pages",
  doi: "doi",
  url: "url",
  arxiv: "arxiv",
};

/** bibextract.php conflicts(): only identity-bearing fields are compared. */
function conflicts(attribute: string, explicit: string, extracted: string) {
  if (attribute === "year" || attribute === "volume")
    return explicit !== extracted;
  if (attribute === "doi") {
    const normalize = (doi: string) =>
      doi
        .replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/i, "")
        .toLowerCase();
    return normalize(explicit) !== normalize(extracted);
  }
  return false;
}

/**
 * bibextract.php supplement(): extraction over a reference's authored
 * attributes - only fields with no authored value are kept, and an
 * identity-bearing disagreement is reported as `conflict:<attribute>`.
 */
export function supplementExtracted(
  attrs: Readonly<Record<string, string>>,
  body: string,
): ExtractionResult {
  const result = extractReference(body);
  const fields: ExtractedFields = {};
  const issues = [...result.issues];
  for (const [key, value] of Object.entries(result.fields) as [
    keyof ExtractedFields,
    string,
  ][]) {
    const attribute = EXTRACTED_ATTRIBUTES[key];
    const explicit = (attrs[attribute] ?? "").trim();
    if (explicit === "") fields[key] = value;
    else if (conflicts(attribute, explicit, value))
      issues.push(`conflict:${attribute}`);
  }
  return { fields, issues };
}

/**
 * DOI and link text helpers, shared by the generated entry, the preview, the
 * extractor and the exports. The PHP mirror is inc/doi.php
 * (metcomponents_doi); both are held to tests/fixtures/bibliography/doi.json.
 *
 * A DOI is stored decoded (`10.1175/1520-0426(1985)002<0357:DRSLIC>2.0.CO;2`):
 * readers see it as written, and only the link `href` is percent-encoded.
 */

/** Characters never shown decoded: controls, format/bidi marks, whitespace. */
const UNSAFE_TEXT = /[\p{C}\p{Z}\s]/u;
/** Reserved URL delimiters a displayed URL keeps encoded, so it still reads as the same address. */
const URL_DELIMITERS = /[%/?#&=+;:@$,[\]]/u;

const reencode = (char: string) =>
  Array.from(
    new TextEncoder().encode(char),
    (byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`,
  ).join("");

/**
 * Decodes each run of `%XX` escapes that forms valid UTF-8; within it, a
 * character that is unsafe to show (or matches `keep`) stays escaped. An
 * invalid run stays exactly as written, so malformed or deceptive escapes
 * are never hidden.
 */
function decodeEscapes(value: string, keep?: RegExp): string {
  return value.replace(/(?:%[0-9A-Fa-f]{2})+/gu, (run) => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(run);
    } catch {
      return run;
    }
    return Array.from(decoded, (char) =>
      UNSAFE_TEXT.test(char) || keep?.test(char) ? reencode(char) : char,
    ).join("");
  });
}

/**
 * The bare DOI from a DOI, a `doi:` / `DOI` form or a doi.org URL (any
 * scheme, `dx.` or `www.`), percent-escapes decoded; undefined when empty.
 */
export function normalizeDoi(
  value: string | null | undefined,
): string | undefined {
  const collapsed = (value ?? "").replace(/\s+/gu, " ").trim();
  const bare = collapsed
    .replace(/^(?:urn:)?doi\s*:\s*/iu, "")
    .replace(/^(?:https?:\/\/)?(?:dx\.|www\.)?doi\.org\//iu, "")
    .trim();
  // `%` itself stays `%25`: a decoded `%` before hex digits would read as a
  // new escape next time, so stored DOIs could change on every pass.
  return decodeEscapes(bare, /%/u) || undefined;
}

/**
 * The doi.org link for a bare DOI: RFC 3986 encoding, exactly PHP's
 * rawurlencode(), per segment. An escape normalizeDoi() kept (a control
 * character or space it would not show) is already encoded, so it is passed
 * through rather than encoded twice; a lone `%` is encoded.
 */
export function doiUrl(doi: string): string {
  const encode = (text: string) =>
    encodeURIComponent(text).replace(
      /[!'()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  const segment = (part: string) =>
    part
      .split(/(%[0-9A-Fa-f]{2})/u)
      .map((piece, index) => (index % 2 === 1 ? piece : encode(piece)))
      .join("");
  return `https://doi.org/${doi.split("/").map(segment).join("/")}`;
}

/** The doi.org address as a reader should see it: the DOI unencoded. */
export function doiDisplayUrl(doi: string): string {
  return `https://doi.org/${doi}`;
}

/**
 * A URL as link text: escapes of ordinary characters decoded (`%20`, `%C3%A9`),
 * delimiters and anything unsafe left encoded. The `href` stays as authored.
 */
export function displayUrl(url: string): string {
  return decodeEscapes(url, URL_DELIMITERS);
}

/** Drops sentence punctuation after an identifier, and a closing bracket
 * with no opening partner (`(..., doi:10.1/x)`), but keeps legitimate DOI
 * punctuation such as `10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2`. */
/* MIRRORED by inc/doi.php metcomponents_doi::trimIdentifier(); shared by
 * the extractor and the enhancement of bare DOIs. */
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

/**
 * A client-side, browser-only re-implementation of
 * `dokuwiki-plugin/metcomponents/syntax.php`'s own tag/attribute parsing -
 * built specifically for the Storybook "Playground" (`Playground.tsx`), so
 * a reader can type real `<met ...>`/`<wc ...>` wiki markup and see exactly
 * what the real PHP plugin would turn it into, with no server involved.
 *
 * This deliberately mirrors syntax.php's own two regexes as closely as
 * possible (see that file's own extensive comments for the reasoning
 * behind each detail - quote-aware tag matching, DOTALL for multi-line
 * attribute values, bare boolean attributes defaulting to the string
 * `"true"`) rather than reinventing a parser with different edge-case
 * behavior. It is NOT the authoritative parser - the real one is PHP,
 * runs server-side, and is the only one that actually matters for
 * production wiki pages. Treat any difference between this and the real
 * plugin's behavior as a bug in THIS file, not a spec.
 */

import { componentContracts } from "../../contracts/registry";

// Names whose DokuWiki content model is "rich" (currently just
// carousel-slide) - these ALWAYS require an explicit `</met>`, even with
// an empty body (`<met carousel-slide src="a.png"></met>`), unlike a
// leaf-form child (e.g. `<met figure>` nested in a figure-grid), which is
// legitimately self-closing with no close tag at all - see
// `syntax/rich.php`'s own header comment. `parseChildren` below needs to
// tell these apart to correctly reject markup missing a rich child's
// close, rather than silently reinterpreting it as a valid, bodyless leaf.
const RICH_CONTENT_NAMES = new Set(
  componentContracts
    .filter((c) => c.dokuwiki?.content === "rich")
    .map((c) => c.name),
);

export type ParsedWikiTag = {
  /** The bare component name, e.g. "figure", "figure-grid", "math". */
  name: string;
  /** Raw attribute name (kebab-case, exactly as written) → raw string value. */
  attrs: Record<string, string>;
  /**
   * Trimmed body text captured between this tag's own open `>` and its
   * closing `</met>`, for the "rich" content model (e.g. `carousel-slide`'s
   * caption body) - present only when this node used the open/close form
   * AND that body contained no nested `<met .../>` children of its own.
   * Mirrors `rich.php`'s own capture; never emitted as live HTML by
   * anything that reads it here (see `Playground.tsx`, which folds it into
   * the same `caption` attribute the real PHP `render()` does).
   */
  body?: string;
  /**
   * Nested `<met .../>` child tags found in this node's body, for the
   * "components" content model (e.g. `carousel`'s `carousel-slide`
   * children, mirroring `container.php`). Each child is parsed one level
   * deep only (self-closing, or open/close with its own `body` per the
   * "rich" grammar) - sufficient for every content model this library
   * actually has today; a genuinely recursive container-of-containers
   * isn't needed (see `container.php`'s own comment on why a rich body
   * itself never nests a met-component).
   */
  children?: ParsedWikiTag[];
};

export type ParseResult =
  | { ok: true; tag: ParsedWikiTag }
  | { ok: false; error: string };

// Mirrors syntax.php's connectTo() Lexer pattern: `<(?:met|wc)\s+...>`,
// quote-aware so a `>` inside a quoted attribute value (e.g. an embedded
// `<br>` in a caption) isn't mistaken for the tag's own close.
const OPEN_TAG_SOURCE =
  "<(met|wc)\\s+([a-zA-Z][a-zA-Z0-9-]*)\\s*((?:[^'\">]|\"[^\"]*\"|'[^']*')*)>";

// Leaf form (syntax/leaf.php): one self-closing tag, nothing else.
// Anchored to the whole (trimmed) input - most Playground edits are still
// exactly one leaf tag, not a page of surrounding wiki text.
const LEAF_PATTERN = new RegExp(`^${OPEN_TAG_SOURCE}$`);

// Open/close form (syntax/container.php's "components" content model AND
// syntax/rich.php's "rich" content model share the same outer shape - a
// component tag whose content is everything up to the LAST `</met>` in the
// input). Greedy `[\s\S]*` naturally grabs up to the final `</met>`, which
// is exactly "the outermost tag's own close" for a nested container.
const OPEN_CLOSE_PATTERN = new RegExp(
  `^${OPEN_TAG_SOURCE}([\\s\\S]*)</met>\\s*$`,
);

// Mirrors parseAttrs() exactly: name, optional ="value"/='value' (DOTALL via
// [\s\S] instead of PHP's /s flag), bare token → the literal string "true".
const ATTR_PATTERN = /([a-zA-Z][a-zA-Z0-9-]*)(?:\s*=\s*(["'])([\s\S]*?)\2)?/g;

function parseAttrs(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const m of raw.matchAll(ATTR_PATTERN)) {
    const name = m[1]?.toLowerCase();
    if (!name) continue;
    result[name] = m[3] ?? "true";
  }
  return result;
}

function findOpenTag(
  raw: string,
  from: number,
): { start: number; end: number; name: string; attrsRaw: string } | null {
  const re = new RegExp(OPEN_TAG_SOURCE, "g");
  re.lastIndex = from;
  const m = re.exec(raw);
  if (!m?.[2]) return null;
  return {
    start: m.index,
    end: re.lastIndex,
    name: m[2],
    attrsRaw: m[3] ?? "",
  };
}

/**
 * Scans a container's raw body for its nested `<met .../>` children -
 * mirrors `rich.php`/`container.php` together: each child is either a
 * self-closing leaf (no body) or, if its own first `</met>` appears before
 * the NEXT sibling's open tag, an open/close "rich" child whose body is
 * everything in between (non-greedy, same as `rich.php`'s `.*?</met>`).
 * Plain whitespace/text between children (design.md's "insignificant
 * whitespace") is simply skipped, same as `container.php`'s own handle().
 */
type ParseChildrenResult =
  | { ok: true; children: ParsedWikiTag[] }
  | { ok: false; error: string };

function parseChildren(raw: string): ParseChildrenResult {
  const children: ParsedWikiTag[] = [];
  let pos = 0;
  for (;;) {
    const open = findOpenTag(raw, pos);
    if (!open) break;
    const name = open.name.toLowerCase();
    const closeIdx = raw.indexOf("</met>", open.end);
    const sibling = findOpenTag(raw, open.end);
    const hasOwnClose =
      closeIdx !== -1 && (!sibling || closeIdx < sibling.start);
    if (hasOwnClose) {
      const child: ParsedWikiTag = { name, attrs: parseAttrs(open.attrsRaw) };
      const body = raw.slice(open.end, closeIdx).trim();
      if (body) child.body = body;
      children.push(child);
      pos = closeIdx + "</met>".length;
      continue;
    }
    // No closing </met> found before either the next sibling or the end of
    // this container's own body. Valid ONLY for a leaf-content child (e.g.
    // <met figure> nested in a figure-grid, which is self-closing by
    // design) - a "rich"-content child (e.g. carousel-slide) always
    // requires an explicit close, even an empty one, so treating it as a
    // bodyless leaf here would silently accept markup the real PHP plugin
    // rejects (and would actually leave unclosed on a real page, likely
    // swallowing whatever content follows).
    if (RICH_CONTENT_NAMES.has(name)) {
      return {
        ok: false,
        error: `<met ${name} ...> is missing its closing </met> - this component's body is a "rich" caption, which always needs an explicit close, even with no caption text (e.g. <met ${name} ...></met>).`,
      };
    }
    children.push({ name, attrs: parseAttrs(open.attrsRaw) });
    pos = open.end;
  }
  return { ok: true, children };
}

export function parseWikiMarkup(source: string): ParseResult {
  const trimmed = source.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Nothing to render yet — start typing a <met ...> tag.",
    };
  }

  const leaf = trimmed.match(LEAF_PATTERN);
  if (leaf) {
    const [, , name, attrsRaw] = leaf;
    if (!name) {
      return { ok: false, error: "Missing component name after <met." };
    }
    return {
      ok: true,
      tag: { name: name.toLowerCase(), attrs: parseAttrs(attrsRaw ?? "") },
    };
  }

  const openClose = trimmed.match(OPEN_CLOSE_PATTERN);
  if (openClose) {
    const [, , name, attrsRaw, bodyRaw] = openClose;
    if (!name) {
      return { ok: false, error: "Missing component name after <met." };
    }
    const tag: ParsedWikiTag = {
      name: name.toLowerCase(),
      attrs: parseAttrs(attrsRaw ?? ""),
    };
    const childrenResult = parseChildren(bodyRaw ?? "");
    if (!childrenResult.ok) {
      return { ok: false, error: childrenResult.error };
    }
    if (childrenResult.children.length > 0) {
      tag.children = childrenResult.children;
    } else {
      const body = (bodyRaw ?? "").trim();
      if (body) tag.body = body;
    }
    return { ok: true, tag };
  }

  return {
    ok: false,
    error:
      "Couldn't parse this as a <met NAME ...> leaf tag or a <met NAME ...>...</met> block. " +
      "Check that it starts with <met (or <wc), names a component, and every open tag it contains has a matching closing >/</met>.",
  };
}

<?php

use dokuwiki\Extension\SyntaxPlugin;

// Polyfill for str_starts_with() to ensure compatibility with PHP 7.x.
// This prevents a fatal error on older server environments since the
// native str_starts_with() function was only introduced in PHP 8.0.
if (!function_exists('str_starts_with')) {
    function str_starts_with($haystack, $needle) {
        // We use strncmp to safely and quickly compare the first N characters
        // (where N is the length of the needle) of the haystack.
        // A return value of 0 means the beginning of the haystack exactly matches the needle.
        return (string)$needle !== '' && strncmp($haystack, $needle, strlen($needle)) === 0;
    }
}

/**
 * Wiki-native shorthand for the component library. Instead of:
 *
 *   <html><met-figure src="img.png" caption="A cool figure" width="600"></met-figure></html>
 *
 * authors write:
 *
 *   <met figure src="img.png" caption="A cool figure" width="600">
 *
 * which this plugin expands server-side into the real custom element tag.
 * No <html> block, no htmlok dependency for this specific use case.
 *
 * BACKWARD COMPATIBILITY: the original shorthand was `<wc ...>`, expanding
 * to `<wiki-figure>`-style tags, before the project's `met-` naming
 * migration (see PROJECT_PLAN.md §5 Phase 1). `<wc ...>` is still accepted
 * here, indefinitely - not just through a deprecation window - so every
 * already-published wiki page using it keeps rendering correctly with zero
 * edits. Both forms parse identically and both now emit the NEW `met-*`
 * output tag (the JS side keeps `wiki-*` registered too, as a permanent
 * alias, purely to cover any RAW `<wiki-figure>`-style HTML that might
 * exist via the DokuWiki HTML plugin, bypassing this shorthand entirely -
 * see Figure.element.ts's defineElementWithAliases usage).
 *
 * IMPORTANT: this is intentionally GENERIC. It does not know about "figure"
 * or "figure-grid" specifically - it takes whatever name follows `<met `
 * (or `<wc `), prefixes it with "met-", and passes every attribute
 * straight through. That means adding a new component on the JS side (a
 * new *.element.ts file, see the components repo) requires ZERO changes
 * here. This file is the only PHP you should ever need to touch for this
 * whole system, and realistically, never again after today.
 */
class syntax_plugin_metcomponents extends SyntaxPlugin
{
    public function getType(): string
    {
        return 'substition';
    }

    public function getPType(): string
    {
        return 'block';
    }

    public function getSort(): int
    {
        return 158;
    }

    public function connectTo($mode): void
    {
        // Quote-aware: matches ordinary tag content OR a complete
        // '...'/"..."-quoted span as a single unit, so a '>' character
        // INSIDE a quoted attribute value (e.g. caption="...<br>...", or
        // any other embedded HTML tag) does not get mistaken for the
        // tag's own closing '>'. An earlier pattern with no concept of
        // quoting at all matched up to the very FIRST '>' anywhere in the
        // text, which happened to be the '>' inside an embedded <br> long
        // before the tag's real end, truncating everything after it (the
        // rest of the caption, every attribute after it, and the tag's
        // actual closing '>') into leftover text that DokuWiki then tried
        // to render as ordinary wiki syntax - confirmed via DokuWiki's own
        // real parsing pipeline, not assumed: the truncated remainder's
        // leading whitespace was even being picked up by DokuWiki's OWN
        // preformatted/code-block syntax, exactly matching the reported
        // "doesn't work" symptom.
        //
        // (?:met|wc) accepts both the canonical and legacy authoring
        // prefixes as one pattern - see this file's class-level comment.
        $this->Lexer->addSpecialPattern(
            '<(?:met|wc)\s+(?:[^\'">]|"[^"]*"|\'[^\']*\')*>',
            $mode,
            'plugin_metcomponents',
        );
    }

    public function handle($match, $state, $pos, Doku_Handler $handler)
    {
        // $match looks like: <met figure src="img.png" caption="...">
        // or the legacy <wc figure ...> form - both accepted, see the
        // class-level comment. Strip whichever leading "<met "/"<wc "
        // prefix actually matched (a regex substitution, not a fixed
        // substr offset, since the two prefixes have different lengths)
        // and the trailing ">".
        $inner = trim(preg_replace('/^<(?:met|wc)\s+/', '', substr($match, 0, -1)));
        [$name, $attrs] = array_pad(preg_split('/\s+/', $inner, 2), 2, '');
        return ['name' => $name, 'attrs' => $attrs];
    }

    /**
     * Parses a raw "name1=\"value1\" name2='value2'" attribute string into
     * a name => value map. (["\'])(.*?)\2 - a captured quote character
     * with a backreference to the SAME character at the end, rather than
     * two separate alternatives - correctly handles a value containing
     * the OTHER quote type unescaped (e.g. caption="isn't this great"),
     * since the lazy .*? only stops at the matching quote, not the first
     * quote character of either kind.
     *
     * The trailing `s` modifier (PCRE_DOTALL) is required, not cosmetic:
     * without it, `.` never matches a literal newline, so any attribute
     * value that itself spans multiple lines (a rich, multi-paragraph
     * `caption="..."`, written across several lines for readability - a
     * completely normal, expected way to author one) fails to match AT
     * ALL, since the lazy `.*?` cannot cross the first `\n` it hits to
     * reach the real closing quote several lines later. The attribute is
     * then silently absent from the result (not an empty string - simply
     * never added to $result), with no error anywhere in the pipeline.
     * Confirmed as the actual root cause of a real reported bug via a
     * standalone reproduction (not assumed from reading the regex): a
     * `<wc figure ... title="Figure 1" caption="<multi-line rich text>">`
     * rendered with a caption showing only "Figure 1" and nothing else,
     * because `caption` never made it into $result at all - and the
     * regex engine's next match attempt, resuming partway through the
     * abandoned caption value, picked up an embedded `style='...'` from
     * inside the caption text itself as if it were a stray top-level
     * attribute, which is what a caption containing an inline
     * `<span style='...'>` (a real, common case for rich captions)
     * additionally surfaces as a symptom of the same root cause.
     *
     * Attribute NAMES are restricted to [a-zA-Z][a-zA-Z0-9-]* - standard
     * HTML/custom-element attribute syntax - so anything malformed in the
     * name position is simply never captured at all (fails closed, not
     * open) rather than needing a separate rejection step.
     *
     * BARE (valueless) attributes - `<met figure zoom-pan>` rather than
     * `zoom-pan="true"` - are treated as `="true"`, giving boolean props
     * real HTML boolean-attribute semantics for wiki authors. The
     * optional `(?:\s*=\s*(["\'])(.*?)\2)?` group tries the normal
     * `name="value"` form FIRST (its inner `\s*=\s*...` is greedy, so it
     * only falls back to "not matched" when no `=` actually follows) -
     * this is what keeps a real `name="value"` pair from ever being
     * mistaken for a bare token, and what makes the two forms safely
     * coexist in one pass rather than needing a second regex. Deliberately
     * NOT done at the JS/Custom-Element layer instead: confirmed by
     * reading @r2wc/core's actual source that its constructor only ever
     * assigns a prop when `(value || type === "method")` - a bare
     * attribute's `getAttribute()` value is `""`, which is falsy, so the
     * parser for ANY prop type (not just boolean) is never even called in
     * that case. Fixing that would mean forking r2wc's core gating logic,
     * not just its boolean transform - real, but not worth the ongoing
     * fork-maintenance cost for a purely client-side-authored-HTML case
     * that doesn't actually occur here (every real page goes through this
     * PHP layer). PREG_UNMATCHED_AS_NULL makes an unmatched optional
     * group's captures `null` rather than an ambiguous empty string, so
     * `$m[3] ?? 'true'` cleanly distinguishes "no value given" from "value
     * was the empty string" (`caption=""`, a real, if unusual, case).
     */
    private function parseAttrs(string $attrs): array
    {
        $result = [];
        if (preg_match_all(
            '/([a-zA-Z][a-zA-Z0-9-]*)(?:\s*=\s*(["\'])(.*?)\2)?/s',
            $attrs,
            $matches,
            PREG_SET_ORDER | PREG_UNMATCHED_AS_NULL,
        )) {
            foreach ($matches as $m) {
                $result[strtolower($m[1])] = $m[3] ?? 'true';
            }
        }
        return $result;
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        if ($format !== 'xhtml') {
            return false;
        }

        $tag = 'met-' . preg_replace('/[^a-z0-9-]/', '', strtolower($data['name']));

        // Escapes the value's quote AND < > & characters via
        // htmlspecialchars(), rather than only the quote character as an
        // earlier version of this fix did. That earlier version's own
        // reasoning - "htmlspecialchars() would also escape < and >,
        // which would break literal embedded HTML in captions" - was
        // confirmed WRONG via a real-browser test, not merely revised on
        // suspicion: browsers decode HTML entity references in
        // ATTRIBUTE VALUES during parsing, before any JavaScript ever
        // reads them, so `caption="&lt;br&gt;"` and `caption="<br>"`
        // produce the IDENTICAL string once `element.caption` or
        // `getAttribute('caption')` reads it back - entities are a
        // serialization detail of the HTML source text, not a
        // permanent transformation of the value itself. Proper escaping
        // is strictly MORE correct, not a tradeoff: it also closes a
        // real, previously-unverified gap where a caption containing a
        // bare `&` immediately followed by certain words (`&copy`,
        // `&amp`, `&reg`, and the ~106 other HTML5 legacy
        // semicolon-optional named entities) was silently corrupted by
        // the browser's own parser (`&copy` silently becoming `©`) -
        // confirmed with a real reproduction, not hypothesized.
        //
        // Dropping any attribute NAME starting with "on" (case-
        // insensitively; parseAttrs already lowercases names) closes the
        // separate `onclick="..."`-style DOM-event-handler gap - the
        // browser fires on* attributes on ANY element, custom or not,
        // purely from HTML parsing, independent of anything the
        // component's own JS does.
        //
        // isSafeUrl() below closes a third, distinct gap: `src`/
        // `full-src`/`href` were passed through completely unvalidated,
        // so a `javascript:`-scheme value would reach the DOM as a real,
        // clickable `<a href="javascript:...">` (caption-embedded links
        // are already sanitized separately by DOMPurify, but a
        // top-level `href`/`src`/`full-src` attribute never went through
        // that pipeline at all - a genuinely different code path).
        //
        // Deliberately does NOT require a fixed per-component attribute
        // whitelist beyond the URL/on* checks above - this stays as
        // generic as the tag-name handling above (adding a new
        // component needs zero PHP changes), appropriate given the
        // current trust model (edit access is restricted to fully
        // trusted individuals) - if that ever changes, a per-component
        // allowlist (validating e.g. width is a positive integer) would
        // be the natural next layer to add here.
        $urlAttributes = ['src' => true, 'full-src' => true, 'href' => false];
        // `srcset` is a LIST of URLs (one per responsive candidate), not a
        // single one - conceptually the same kind of value as `src` (an
        // image-fetch target, never a navigation target), so it gets the
        // same scheme allowlist via isSafeSrcset() below rather than a
        // separate, looser rule for what's really the same risk category.
        $srcsetAttributes = ['srcset' => true];
        $parsed = $this->parseAttrs($data['attrs']);
        $safeAttrs = '';
        foreach ($parsed as $name => $value) {
            if (str_starts_with($name, 'on')) {
                continue;
            }
            if (
                array_key_exists($name, $urlAttributes)
                && !$this->isSafeUrl($value, $urlAttributes[$name])
            ) {
                continue;
            }
            if (
                array_key_exists($name, $srcsetAttributes)
                && !$this->isSafeSrcset($value)
            ) {
                continue;
            }
            $safeAttrs .= ' ' . $name . '="' . htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"';
        }

        $renderer->doc .= '<' . $tag . $safeAttrs . '></' . $tag . '>';
        return true;
    }

    /**
     * A relative URL (no scheme at all - "foo.png", "/foo.png",
     * "//host/foo.png") is always safe: the browser resolves it against
     * the current page's own origin exactly like any other relative
     * link or image src already on the page - there is no scheme for a
     * `javascript:`-style attack to hide in. An explicit scheme is only
     * accepted from a fixed allowlist. `data:` is allowed for
     * `src`/`full-src` (small inline images are a real, legitimate use
     * case) but deliberately NOT for `href` - a data: URL used as a
     * clickable link's destination (rather than an image source) is a
     * meaningfully different, higher-risk case (e.g. `data:text/html`)
     * that this project has no real need to support.
     */
    private function isSafeUrl(string $value, bool $allowData): bool
    {
        $scheme = parse_url($value, PHP_URL_SCHEME);
        if ($scheme === null || $scheme === '') {
            return true;
        }
        $scheme = strtolower($scheme);
        $allowed = ['http', 'https', 'mailto'];
        if ($allowData) {
            $allowed[] = 'data';
        }
        return in_array($scheme, $allowed, true);
    }

    /**
     * Validates every URL candidate inside a `srcset` attribute value - a
     * comma-separated list of "url descriptor" pairs
     * (`"a.jpg 480w, b.jpg 900w"` or `"a.jpg 1x, b.jpg 2x"`). Rejects the
     * WHOLE attribute if any single candidate fails, matching isSafeUrl's
     * own "drop entirely, don't try to partially sanitize" behavior for
     * src/full-src/href above - a srcset with one bad candidate is not
     * meaningfully safer than one with several.
     *
     * `data:` is allowed (same as `src`/`full-src` - see isSafeUrl) since
     * a small inline image is exactly as legitimate as a srcset candidate
     * as it is as a plain src.
     */
    private function isSafeSrcset(string $value): bool
    {
        foreach (explode(',', $value) as $candidate) {
            $candidate = trim($candidate);
            if ($candidate === '') {
                continue;
            }
            $url = preg_split('/\s+/', $candidate, 2)[0];
            if (!$this->isSafeUrl($url, true)) {
                return false;
            }
        }
        return true;
    }
}

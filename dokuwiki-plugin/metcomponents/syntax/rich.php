<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * The rich-body-caption sibling of syntax/leaf.php's own single-shot leaf
 * matching - matches every manifest-declared component whose authoring
 * content model is "rich" (currently just CarouselSlide) as ONE atomic
 * token, open tag through its own `</met>`, capturing whatever body text
 * a wiki author wrote in between:
 *
 *   <met carousel-slide src="a.png" title="A">
 *       A caption with <strong>real HTML</strong>.
 *   </met>
 *
 * Renamed from an earlier "flow" content model (syntax/flow.php) - "flow"
 * historically means genuine DokuWiki flow content (ordinary prose freely
 * interleaved with nested block-level components), which this never
 * actually was: the match below is one non-greedy regex token with no
 * nested-component support at all (see this file's own header comment
 * further down). "rich" names what this actually is - an atomic rich-
 * text/HTML body - without implying a capability (genuine nested-component
 * flow content) this deliberately doesn't have.
 *
 * SECURITY, the reason render() below never emits the captured body as
 * live HTML: a raw `<script>`/`<img onerror=...>`/`<style>`/resource-
 * loading element inside a captured body would be real, parseable markup
 * the BROWSER'S OWN HTML PARSER sees and can act on the moment the page's
 * raw HTML response reaches it - well before `<met-carousel-slide>` ever
 * upgrades, and well before `sanitizeRichText()`/DOMPurify (shared/
 * RichCaption.tsx) ever gets a chance to look at it. That's a real,
 * exploitable gap for ANY wiki author (not just a template author who
 * already has full page-HTML authoring capability), so render() below
 * compiles the captured body into the SAME canonical `caption="..."`
 * attribute slot a compact/legacy caption already uses, through the
 * exact same buildSafeAttrString() escaping - never as page HTML the
 * browser's parser would treat as live markup. The browser only ever
 * decodes an HTML attribute value into a plain JS string
 * (`getAttribute('caption')`), never re-parses it as markup - DOMPurify
 * inside sanitizeRichText() remains the first and only place this
 * content is ever turned into live DOM, for both the compact-attribute
 * and body-content authoring forms alike, with zero duplicated
 * sanitization logic in PHP.
 *
 * ARCHITECTURAL NOTE, confirmed empirically (not assumed) while building
 * this: a genuine ENTER/UNMATCHED/EXIT "container" (syntax/container.php's
 * own mechanism) CANNOT be made to skip DokuWiki's automatic paragraph-
 * wrapping around its own captured body text, no matter what getPType()
 * returns. Traced directly through inc/Parsing/Handler/Block.php's own
 * process(): it only special-cases a plugin call's block/stack open-close
 * behavior when that call's own $state is DOKU_LEXER_ENTER/EXIT/SPECIAL
 * (Block::process()'s own $plugin_open/$plugin_close checks) - a
 * DOKU_LEXER_UNMATCHED call (exactly what container.php's own handle()
 * would receive for body text between its entry and exit) never matches
 * any of those checks and falls through to ordinary paragraph-wrapped
 * content, regardless of getPType(). Confirmed directly: an earlier,
 * container-based version of this file produced `<p>\n\nBODY\n\n</p>`
 * around the captured text even with getPType() === 'stack' (the
 * docs/ARCHITECTURE.md's own original, never-implemented guess at how
 * this would work) - see test-syntax.php's own dedicated regression test
 * for exactly this.
 *
 * The fix is the SAME one DokuWiki's own literal-content plugins already
 * use (code/file/nowiki-shaped syntax): capture the WHOLE thing - open
 * tag, body, and its own `</met>` - as ONE non-greedy addSpecialPattern()
 * match (DOKU_LEXER_SPECIAL, which Block::process() DOES correctly treat
 * as an atomic, non-paragraph-wrapped unit), exactly like
 * syntax/leaf.php's own single-shot tag match, just with a `.*?</met>`
 * suffix added. getType()/getPType() below are therefore 'substition'/
 * 'block' - matching leaf.php's own choice for the same underlying
 * mechanism - not 'container'/'stack'. Capturing the body atomically like
 * this is still necessary even though it's compiled into an attribute
 * rather than emitted raw - it's the only way this class ever sees the
 * body text at all, raw or otherwise.
 *
 * A real, deliberate LIMITATION this simpler mechanism accepts: since the
 * whole match (including its body) is ONE non-greedy regex token, a
 * rich-content component's body can never contain a nested met-component
 * of its own (the first literal `</met>` anywhere inside ends the match).
 * CarouselSlide never needs that - its body is rich text/HTML only, never
 * nested met-components (its contract declares no `allowedChildren`) -
 * and this is the smallest mechanism that correctly solves what it
 * actually needs, rather than a more general (and, per the paragraph
 * above, considerably more complex to get right) container that
 * genuinely interleaves nested components with prose. A future component
 * that DOES need that would need a different, more involved
 * implementation - deliberately not built here ahead of an actual need.
 *
 * No entry/exit stack tracking is needed here at all (unlike
 * container.php) - the non-greedy `.*?</met>` boundary means this class
 * only ever consumes up through the FIRST `</met>` after its own entry,
 * automatically leaving everything after that point (including an outer
 * container's own subsequent `</met>`) untouched - which is exactly the
 * "first `</met>` closes carousel-slide, the next closes carousel"
 * behavior required, without this class needing to know anything about
 * whatever container it's nested inside.
 */
class syntax_plugin_metcomponents_rich extends SyntaxPlugin
{
    /** This class's own DokuWiki mode name - see
     * inc/component.php's modeNameForAuthoring(), which must return this
     * exact string for the ('rich', 'block') shape. */
    private const OWN_MODE = 'plugin_metcomponents_rich';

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
        // Higher (lower-priority) than syntax/leaf.php's own single-shot
        // pattern (158) and syntax/container.php's (159) - not load-
        // bearing for correctness today (no other class's connectTo()
        // will ever also match a "rich"-content component name, since
        // each component declares exactly one content model), but kept
        // consistent with the established ascending-priority sequence.
        return 160;
    }

    public function connectTo($mode): void
    {
        // Quote-aware token grammar for the OPENING tag portion, same as
        // syntax/leaf.php/container.php - see parseAttrs()'s own docblock
        // in inc/component.php for why plain `[^>]*` truncates on any `>`
        // embedded in a quoted attribute value. `.*?</met>` (non-greedy -
        // see this class's own header comment) then consumes the body up
        // through this component's own closing tag; `.` already matches
        // newlines here (DokuWiki's Lexer compiles every pattern with the
        // `s` modifier - confirmed directly against inc/Parsing/Lexer/
        // ParallelRegex.php's own getPerlMatchingFlags()), so a genuinely
        // multi-line/multi-paragraph caption body is captured whole.
        $token = metcomponents_component_manifest::TAG_TOKEN;

        foreach (metcomponents_component_manifest::componentsByAuthoring('rich', 'block') as $name => $entry) {
            $quotedName = preg_quote($name, '/');
            $discriminators = $entry['authoring']['legacyLeafWhenAttributes'] ?? [];

            $exclusions = '';
            foreach ($discriminators as $attr) {
                $exclusions .= '(?!' . $token . '*\b' . preg_quote($attr, '/') . '\s*=)';
            }

            $this->Lexer->addSpecialPattern(
                '<(?:met|wc)\s+(?=' . $quotedName . '(?:\s|>))' . $exclusions . $token . '*>.*?</met>',
                $mode,
                self::OWN_MODE,
            );
        }
    }

    public function handle($match, $state, $pos, Doku_Handler $handler)
    {
        // $match looks like:
        //   <met carousel-slide src="a.png" title="T">rich <strong>text</strong> body</met>
        // Splits the quote-aware OPENING TAG (same grammar as
        // syntax/leaf.php's own handle()) from the raw BODY between it
        // and this match's own trailing `</met>` (whose length, 6, is
        // fixed and known - substr()'s negative-length form trims it off
        // the end). Still captured RAW here, unescaped - render() below
        // is the one place that decides what happens to it next (compiled
        // into an escaped attribute, per this file's own header comment
        // on why), not this method.
        preg_match('/^<(?:met|wc)\s+' . '(?:[^\'">]|"[^"]*"|\'[^\']*\')*>/', $match, $openTagMatch);
        $openTag = $openTagMatch[0];
        $body = substr($match, strlen($openTag), -strlen('</met>'));

        [$name, $attrs] = metcomponents_component_manifest::splitTag($openTag);
        // Per-specific-open-container check - see syntax/leaf.php's own
        // handle()/isChildAllowed() comment for the full reasoning. A rich
        // component is atomic (no body/EXIT of its own to push onto the
        // combined open-scope stack), so this is the only check it needs.
        $valid = metcomponents_component_manifest::isChildAllowed($handler, $name);
        return ['name' => $name, 'attrs' => $attrs, 'body' => $body, 'valid' => $valid];
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        if ($format === 'metadata') {
            metcomponents_component_manifest::recordComponent($renderer, $data);
            return true;
        }
        if ($format !== 'xhtml') {
            return false;
        }

        // Not a legal child of its own genuinely nearest-enclosing
        // container - see container.php's/leaf.php's own render() comment
        // on the identical check for the full reasoning. A rich component
        // has no children of its own to preserve, so this simply drops it
        // entirely rather than emitting a component the manifest never
        // sanctioned for this specific nesting.
        // Legacy-cached-instruction compatibility - see syntax/leaf.php's
        // own render() comment on the identical default: a missing
        // 'valid' key (an instruction cached before handle() ever
        // returned it) means "valid", not "invalid".
        if (($data['valid'] ?? true) === false) {
            return true;
        }

        $attrs = metcomponents_component_manifest::parseAttrs($data['attrs']);

        // Body content (the preferred authoring form) wins over an
        // authored caption="..." attribute, same priority rule the
        // browser-side fallback (useCarouselSlides.ts's readDescriptor)
        // applies for direct custom-element authoring - compiled into
        // that SAME canonical attribute slot here rather than ever
        // emitted as live page HTML. buildSafeAttrString() below then
        // escapes it through the exact same path an authored
        // caption="..." attribute already goes through - no separate
        // sanitizer, no live markup either form ever reaches the page as.
        $body = trim($data['body']);
        if ($body !== '') {
            $attrs['caption'] = $body;
        }

        if ($data['name'] === 'carousel-slide') {
            // A slide spans the content column: a phone gets a resized
            // copy of a large local image, not the original (LCP).
            $attrs = metcomponents_component_manifest::withAutoSrcset($attrs, '(min-width: 75rem) 70rem, 100vw');
        }

        $tag = metcomponents_component_manifest::outputTag($data['name']);
        $safeAttrs = metcomponents_component_manifest::buildSafeAttrString($data['name'], $attrs);

        // A carousel slide's image, shown before the carousel upgrades
        // (fallback.css shows the first slide's only), and its title,
        // caption and link as page HTML (fallbackText()).
        $fallback = $data['name'] === 'carousel-slide'
            ? metcomponents_component_manifest::fallbackImageAndText('carousel-slide', $attrs)
            : '';
        $renderer->doc .= '<' . $tag . $safeAttrs . '>' . $fallback . '</' . $tag . '>';
        return true;
    }
}

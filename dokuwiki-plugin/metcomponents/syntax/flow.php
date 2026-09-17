<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * The rich-body-content sibling of syntax/leaf.php's own single-shot leaf
 * matching - matches every manifest-declared component whose authoring
 * content model is "flow" (currently just CarouselSlide) as ONE atomic
 * token, open tag through its own `</met>`, capturing whatever body text
 * a wiki author wrote in between as real content instead of discarding
 * it:
 *
 *   <met carousel-slide src="a.png" title="A">
 *       A caption with <strong>real HTML</strong>.
 *   </met>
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
 * mechanism - not 'container'/'stack'.
 *
 * A real, deliberate LIMITATION this simpler mechanism accepts: since the
 * whole match (including its body) is ONE non-greedy regex token, a
 * flow-content component's body can never contain a nested met-component
 * of its own (the first literal `</met>` anywhere inside ends the match).
 * CarouselSlide never needs that - its body is rich text/HTML only, never
 * nested met-components (its contract declares no `allowedChildren`) -
 * and this is the smallest mechanism that correctly solves what it
 * actually needs, rather than a more general (and, per the paragraph
 * above, considerably more complex to get right) container that
 * genuinely interleaves nested components with prose. A future flow
 * component that DOES need that would need a different, more involved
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
class syntax_plugin_metcomponents_flow extends SyntaxPlugin
{
    /** This class's own DokuWiki mode name - see
     * inc/component.php's modeNameForAuthoring(), which must return this
     * exact string for the ('flow', 'block') shape. */
    private const OWN_MODE = 'plugin_metcomponents_flow';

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
        // will ever also match a "flow"-content component name, since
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
        $token = '(?:[^\'">]|"[^"]*"|\'[^\']*\')';

        foreach (metcomponents_component_manifest::componentsByAuthoring('flow', 'block') as $name => $entry) {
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
        // the end).
        preg_match('/^<(?:met|wc)\s+' . '(?:[^\'">]|"[^"]*"|\'[^\']*\')*>/', $match, $openTagMatch);
        $openTag = $openTagMatch[0];
        $body = substr($match, strlen($openTag), -strlen('</met>'));

        $inner = trim(preg_replace('/^<(?:met|wc)\s+/', '', substr($openTag, 0, -1)));
        [$name, $attrs] = array_pad(preg_split('/\s+/', $inner, 2), 2, '');
        return ['name' => $name, 'attrs' => $attrs, 'body' => $body];
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        if ($format !== 'xhtml') {
            return false;
        }

        $tag = metcomponents_component_manifest::outputTag($data['name']);
        $safeAttrs = metcomponents_component_manifest::buildSafeAttrString(
            $data['name'],
            metcomponents_component_manifest::parseAttrs($data['attrs']),
        );

        // Raw, unescaped body passthrough - see this class's own header
        // comment on why this matches the plugin's already-established
        // trust model for `security: "rich-text"` attribute content
        // (inc/component.php's own buildSafeAttrString() never sanitizes
        // that category's CONTENT, only escapes it as an attribute
        // value - DOMPurify on the browser side, via
        // shared/RichCaption.ts's sanitizeRichText(), is the only real
        // content boundary either form ever gets).
        $renderer->doc .= '<' . $tag . $safeAttrs . '>' . $data['body'] . '</' . $tag . '>';
        return true;
    }
}

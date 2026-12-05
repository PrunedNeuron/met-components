<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * The FIGURE-BODY-CAPTION sibling of syntax/rich.php's own atomic
 * tag+body+`</met>` capture mechanism (see that file's own extensive
 * header comment for why an atomic, non-greedy special pattern - not a
 * genuine container.php/flow.php ENTER/EXIT scope - is the mechanism
 * that actually avoids DokuWiki's automatic paragraph-wrapping around
 * captured body text). Lets a figure's caption contain real DokuWiki/
 * component content instead of only a flat `caption="..."` attribute:
 *
 *   <met figure src="a.png" title="Figure 1">
 *       A caption with a citation <met cite ref="ref-1" text="(Doe, 2020)">
 *       and a <a href="https://example.com">link</a>.
 *   </met>
 *
 * Deliberately its OWN small class, not a new bucket inside
 * componentsByAuthoring()'s generic ('rich','block') loop - Figure keeps
 * its EXISTING ('leaf','block') manifest declaration completely
 * unchanged (syntax/leaf.php's own unconditional self-closing pattern
 * for `<met figure ...>` with no body at all keeps matching exactly as
 * before, for every already-published page - see this class's own
 * getSort() comment for how the two patterns are told apart), and this
 * class's render() below does something rich.php's own render()
 * deliberately does NOT do: emit the captured body as REAL LIGHT-DOM
 * CHILD MARKUP (compiled through
 * metcomponents_component_manifest::compileInlineCaptionBody()'s small
 * fixed allowlist - see that method's own header comment on why this is
 * the one place this content's real security boundary lives - never
 * stuffed into a `caption="..."` attribute string). A nested
 * `<met cite>`/`<met xref>` inside a figure's caption body therefore
 * stays a REAL `<met-cite>`/`<met-xref>` element with its own live
 * hover/focus preview, click navigation, and highlight behavior, which a
 * compiled-into-an-attribute string could never give it.
 *
 * Emitted as a light-DOM child targeting Figure's own named `caption`
 * slot (`<span slot="caption">...</span>` - see Figure.tsx/FigureCore.tsx
 * and shared/useFigureCaptionBody.ts on the JS side), never as raw
 * unslotted markup - this is what lets Figure tell "a real body-caption
 * was authored" apart from "no caption at all" without inspecting text
 * content, and what lets the browser's own native slot projection do the
 * actual rendering (no React string diffing, no dangerouslySetInnerHTML).
 *
 * TWO REAL, DELIBERATE LIMITATIONS this mechanism accepts:
 *
 *   1. Like rich.php's own atomic capture, the whole match (open tag,
 *      body, closing tag) is ONE non-greedy token - the first literal
 *      `</met>` anywhere inside ends it. A stray, REDUNDANT closing tag
 *      on a citation (`<met cite ref="x"></met>` rather than the
 *      standard, always-self-closing `<met cite ref="x" text="...">`)
 *      would therefore end the FIGURE's own match early. Every real
 *      cite/xref usage in this codebase (see test-syntax.php) is already
 *      self-closing with no `</met>` at all, so this never actually
 *      bites in practice - but it means an author must use that same
 *      standard self-closing form inside a body-caption too, never add a
 *      redundant closing tag.
 *
 *   2. This class's own getSort() comment below explains the OTHER half
 *      of the same non-greedy-capture risk: without the extra
 *      "not-another-component" guard connectTo() builds into the body
 *      pattern itself, this mechanism would just as readily match past
 *      an unrelated ENCLOSING container's own `</met>` - e.g. two plain,
 *      self-closed `<met figure>` siblings inside one
 *      `<met figure-grid>...</met>` (test-syntax.php's own nested-figure-
 *      grid test) would otherwise have the FIRST figure's pattern greedily
 *      swallow the second figure AND the figure-grid's own closing tag.
 *      The guard - permitting only cite/xref/math (the manifest's
 *      "leaf"/"normal" bucket) to appear as a nested `<met .../>`-shaped
 *      token inside the scanned body, and failing the whole match
 *      otherwise - is what keeps this mechanism scoped to genuine
 *      phrasing-content captions and provably non-regressing for every
 *      other existing nested-component authoring pattern.
 */
class syntax_plugin_metcomponents_figurecaption extends SyntaxPlugin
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
        // LOWER than syntax/leaf.php's own unconditional figure pattern
        // (158 - see that file's own getSort() comment on same-position
        // tie-breaking, and inc/component.php's modeNameForAuthoring()
        // docblock for the full registration-order list): both patterns
        // can match starting at the exact same `<met figure ...>`
        // position, but only THIS class's own trailing `.*?</met>`
        // literal suffix makes its match CONDITIONAL on a genuine closing
        // tag actually following somewhere in the document. DokuWiki's
        // Lexer combines every registered pattern into one big regex
        // alternation and tries earlier-registered (lower getSort())
        // alternatives first (confirmed by syntax/container.php's own
        // identical tie-break reasoning against syntax/leaf.php): when a
        // real `</met>` follows, THIS pattern succeeds and is tried
        // first, so it wins; when none ever does (every already-published
        // self-closing figure), this pattern's own match attempt fails
        // outright and syntax/leaf.php's unconditional pattern (158)
        // matches next, exactly as it always has - zero behavior change
        // for any existing page.
        return 157;
    }

    public function connectTo($mode): void
    {
        $token = metcomponents_component_manifest::TAG_TOKEN;

        // The body between this figure's own opening tag and its closing
        // `</met>` is only ever allowed to contain: plain text, real HTML
        // formatting (handled later by compileInlineCaptionBody()), and
        // `<met .../>`-shaped shorthand for the manifest's "leaf"/"normal"
        // bucket (cite, xref, math - the only met-components ever authored
        // self-closing, inline, with no `</met>` of their own). Any OTHER
        // `<met `/`<wc ` tag start (figure, figure-grid, tabs, ...)
        // immediately fails this whole match - see this class's own
        // header comment, limitation 2, for why: without this guard, two
        // plain sibling `<met figure>`s inside one
        // `<met figure-grid>...</met>` would have the first one's pattern
        // swallow the second AND the figure-grid's own closing tag. A
        // blank line (paragraph break) also fails the match outright - no
        // real caption body ever spans one.
        $inlineNames = array_keys(
            metcomponents_component_manifest::componentsByAuthoring('leaf', 'normal'),
        );
        $quotedInline = implode('|', array_map(
            static fn($n) => preg_quote($n, '/'),
            $inlineNames,
        ));
        $notAnotherComponent = $inlineNames === []
            ? '(?!<(?:met|wc)\s+)'
            : '(?!<(?:met|wc)\s+(?!(?:' . $quotedInline . ')(?:\s|>)))';

        // Inside a component, the body is empty (`<met figure ...></met>`)
        // or holds some text: a self-closing figure followed only by
        // whitespace and the enclosing component's own `</met>` (the last
        // figure of a figure-grid or a tab) is not a body caption and
        // leaves that `</met>` to its component. At the top of a page no
        // such `</met>` exists, so a whitespace-only body still closes the
        // figure there, as it always has.
        $guard = $notAnotherComponent . '(?!\n[ \t]*\n)';
        $body = $mode === 'base'
            ? '(?:' . $guard . '[\s\S])*?'
            : '(?:(?:' . $guard . '\s)*?' . $guard . '(?!</met>)\S(?:' . $guard . '[\s\S])*?)?';
        $this->Lexer->addSpecialPattern(
            '<(?:met|wc)\s+(?=figure(?:\s|>))' . $token . '*>' . $body . '</met>',
            $mode,
            'plugin_metcomponents_figurecaption',
        );
    }

    public function handle($match, $state, $pos, Doku_Handler $handler)
    {
        // Identical extraction to syntax/rich.php::handle() - see that
        // method's own comment.
        preg_match(
            '/^<(?:met|wc)\s+(?:[^\'">]|"[^"]*"|\'[^\']*\')*>/',
            $match,
            $openTagMatch,
        );
        $openTag = $openTagMatch[0];
        $body = substr($match, strlen($openTag), -strlen('</met>'));

        [$name, $attrs] = metcomponents_component_manifest::splitTag($openTag);
        // The same per-container check as the self-closing form
        // (syntax/leaf.php): a figure is only legal where its nearest
        // open container allows it.
        $valid = metcomponents_component_manifest::isChildAllowed($handler, $name);
        return ['name' => $name, 'attrs' => $attrs, 'body' => $body, 'valid' => $valid];
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        // Cached instructions from before 'valid' existed count as valid.
        if (($data['valid'] ?? true) === false) {
            return true;
        }
        $convertMath = $this->mathScope() !== 'off';
        if ($format === 'metadata') {
            metcomponents_component_manifest::recordComponent($renderer, $data);
            // Delimited math in the caption body becomes <met-math> (see
            // compileInlineCaptionBody()), so the page needs the engine.
            if ($convertMath && metcomponents_component_manifest::hasDelimitedMath((string) $data['body'])) {
                metcomponents_component_manifest::recordComponent($renderer, ['name' => 'math', 'attrs' => '']);
            }
            return true;
        }
        if ($format !== 'xhtml') {
            return false;
        }

        $tag = metcomponents_component_manifest::outputTag($data['name']);
        $parsedAttrs = metcomponents_component_manifest::parseAttrs($data['attrs']);
        if ($data['name'] === 'figure') {
            $parsedAttrs = metcomponents_component_manifest::withLocalImageSize($parsedAttrs);
        }
        $safeAttrs = metcomponents_component_manifest::buildSafeAttrString($data['name'], $parsedAttrs);

        $body = trim($data['body']);
        $renderer->doc .= '<' . $tag . $safeAttrs . '>';
        if ($data['name'] === 'figure') {
            $renderer->doc .= metcomponents_component_manifest::fallbackImageAndText(
                'figure',
                $parsedAttrs,
                'src',
                true,
                $body !== '',
            );
        }
        if ($body !== '') {
            $renderer->doc .= '<span slot="caption">'
                . metcomponents_component_manifest::compileInlineCaptionBody($body, $convertMath)
                . '</span>';
        }
        $renderer->doc .= '</' . $tag . '>';
        return true;
    }

    /** The plugin's `math_delimiters` setting, as syntax/mathdelim.php reads it. */
    private function mathScope(): string
    {
        $scope = (string) $this->getConf('math_delimiters');
        return in_array($scope, ['off', 'components', 'everywhere'], true) ? $scope : 'components';
    }
}

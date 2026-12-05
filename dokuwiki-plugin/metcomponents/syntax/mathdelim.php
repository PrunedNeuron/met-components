<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * Delimited math - `$…$`, `$$…$$`, `\(…\)`, `\[…\]` and display
 * environments - written in ordinary wiki text.
 *
 * Inside met-component content (a card section, a tab, a text block, a
 * table cell...) each expression becomes the same `<met-math>` element,
 * with the same pre-rendered MathML fallback, that `<met math tex="...">`
 * produces: rendered server-side for readers without JavaScript and for
 * crawlers, numbered and cross-referenced like any other equation, and
 * typeset by the page's one math engine. The patterns are
 * metcomponents_component_manifest::MATH_DELIMITERS, shared with the
 * client (src/shared/mathDelimiters.mjs): `$` follows pandoc's rule, so
 * "costs $5 and $10" stays text.
 *
 * Outside met-component content the match is written back escaped and
 * otherwise untouched - byte for byte what a site-wide math plugin such
 * as `katex` (whose protect mode this one outranks: sort 64 < 65) does,
 * so that plugin's client-side renderer keeps working there. The
 * `math_delimiters` setting chooses: `components` (default), `everywhere`
 * (every page's delimited math becomes <met-math>, letting a site drop a
 * second math engine), or `off` (this mode is not registered at all).
 */
class syntax_plugin_metcomponents_mathdelim extends SyntaxPlugin
{
    public function getType(): string
    {
        return 'protected';
    }

    public function getPType(): string
    {
        return 'normal';
    }

    public function getSort(): int
    {
        return 64;
    }

    public function connectTo($mode): void
    {
        if ($this->scope() === 'off') {
            return;
        }
        foreach (metcomponents_component_manifest::MATH_DELIMITERS as [$pattern]) {
            $this->Lexer->addSpecialPattern($pattern, $mode, 'plugin_metcomponents_mathdelim');
        }
    }

    public function handle($match, $state, $pos, Doku_Handler $handler)
    {
        return ['match' => $match];
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        $match = (string) ($data['match'] ?? '');
        $math = metcomponents_component_manifest::delimitedMath($match);
        $asComponent = $math !== null
            && ($this->scope() === 'everywhere'
                || metcomponents_component_manifest::inComponentContent($renderer));

        if ($format === 'metadata') {
            if ($asComponent) {
                metcomponents_component_manifest::recordComponent($renderer, ['name' => 'math', 'attrs' => '']);
            }
            $renderer->cdata($match);
            return true;
        }
        if ($format !== 'xhtml') {
            $renderer->cdata($match);
            return true;
        }
        $renderer->doc .= $asComponent
            ? metcomponents_component_manifest::delimitedMathHtml($math['tex'], $math['display'])
            : $renderer->_xmlEntities($match);
        return true;
    }

    private function scope(): string
    {
        $scope = (string) $this->getConf('math_delimiters');
        return in_array($scope, ['off', 'components', 'everywhere'], true) ? $scope : 'components';
    }
}

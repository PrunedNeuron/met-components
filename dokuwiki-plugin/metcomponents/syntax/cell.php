<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * The inline-content container for `<met table-cell>` - the one manifest
 * shape (`phrasing` content, `block` paragraph) no other syntax class
 * covers:
 *
 *   <met table-cell header scope="col" colspan="2">
 *       $Q_{\mathrm{peak}}$ (m<sup>3</sup>/s)
 *   </met>
 *
 * It opens a real DokuWiki scope closed by `</met>` (like container.php),
 * but - unlike container.php - sub-parses its body, because a cell holds
 * ordinary inline content: text, formatting, links, `$LaTeX$` and inline
 * `<met math>`. It compiles to a native `<th>`/`<td>`.
 *
 * `getPType()` is 'block' for the same Block::process() reason container.php
 * documents: ENTER closes the surrounding paragraph and opens none after
 * itself, so no `<p>` is ever generated around or inside a cell. The mode
 * deliberately does NOT accept the `eol`/`paragraphs` category, so line
 * breaks inside a cell stay plain whitespace and a blank line can never
 * open a paragraph; it also accepts no lists, headings, tables, code
 * blocks, or other met-components - block content in a cell is out of
 * scope, and anything it does not accept simply stays literal text. The
 * same goes for DokuWiki's typography substitutions ((c) -> (c), curly
 * quotes, 3x4 -> multiplication sign, smileys): a scientific table must
 * keep "(c)" and an apostrophe inside `$f'(x)$` exactly as typed. A
 * DokuWiki line break (`\\` followed by whitespace) is still a line break,
 * which also means a LaTeX `\\` row separator inside a cell must be
 * written as `\cr` or kept in a `<met math tex="...">` attribute.
 *
 * Whether a cell is legal where it appears (only directly inside
 * `<met table-row>`) is decided by the manifest's `allowedParents` through
 * isChildAllowed(), exactly like every other component. An illegal cell is
 * entered and closed normally - so its `</met>` still pairs up and the
 * rest of the page is unaffected - but its entire subtree is discarded at
 * render time (see the contract's `onInvalid: "suppress"`).
 */
class syntax_plugin_metcomponents_cell extends SyntaxPlugin
{
    /** Per-parse status-bag key for the open-cell stack (the cell's tag
     * is needed again at EXIT). Own key, distinct from container.php's and
     * flow.php's. */
    private const STACK_STATUS_KEY = 'metcomponents_cell_stack';

    private const OWN_MODE = 'plugin_metcomponents_cell';

    /** DokuWiki typography modes a cell does not apply - see
     * acceptedModes(). */
    private const LITERAL_TEXT_MODES = ['entity', 'multiplyentity', 'quotes', 'smiley'];

    private static ?array $acceptedModesCache = null;

    /**
     * Inline modes only: the `formatting` and `substition` categories
     * (bold/italic/sub/sup, links, media, typography, inline plugins),
     * minus every met-component mode except the inline one (`<met math>`,
     * cite, xref). Read from `$PARSER_MODES` for the same
     * version-portability reason syntax/flow.php documents.
     */
    private static function acceptedModes(): array
    {
        if (self::$acceptedModesCache !== null) {
            return self::$acceptedModesCache;
        }

        global $PARSER_MODES;

        $modes = [];
        foreach (['formatting', 'substition'] as $category) {
            foreach ($PARSER_MODES[$category] ?? [] as $mode) {
                if (strpos($mode, 'plugin_metcomponents_') === 0 && $mode !== 'plugin_metcomponents_inline') {
                    continue;
                }
                // DokuWiki's typography substitutions rewrite cell text:
                // `(c)` becomes (c), `3x4` becomes a multiplication sign,
                // a lone apostrophe or a pair of quotes becomes curly
                // quotes, `8-)` becomes a smiley. In a scientific table
                // that corrupts panel labels like "(c)" and apostrophes
                // inside `$f'(x)$` LaTeX before the math engine ever sees
                // them, so cell text is kept literal.
                if (in_array($mode, self::LITERAL_TEXT_MODES, true)) {
                    continue;
                }
                $modes[] = $mode;
            }
        }
        // Delimited math (`$f'(x)$`) becomes <met-math> server-side - see
        // syntax/mathdelim.php. Its own 'protected' category is not
        // admitted (no code blocks in a cell), only this one mode.
        $modes[] = 'plugin_metcomponents_mathdelim';

        self::$acceptedModesCache = array_values(array_unique($modes));
        return self::$acceptedModesCache;
    }

    public function getType(): string
    {
        return 'container';
    }

    public function getPType(): string
    {
        return 'block';
    }

    public function getSort(): int
    {
        return 162;
    }

    public function accepts($mode): bool
    {
        return in_array($mode, self::acceptedModes(), true);
    }

    public function connectTo($mode): void
    {
        $token = metcomponents_component_manifest::TAG_TOKEN;

        foreach (metcomponents_component_manifest::componentsByAuthoring('phrasing', 'block') as $name => $_entry) {
            $this->Lexer->addEntryPattern(
                '<(?:met|wc)\s+(?=' . preg_quote($name, '/') . '(?:\s|>))' . $token . '*>',
                $mode,
                self::OWN_MODE,
            );
        }
    }

    public function postConnect(): void
    {
        $this->Lexer->addExitPattern('</met>', self::OWN_MODE);
    }

    public function handle($match, $state, $pos, Doku_Handler $handler)
    {
        switch ($state) {
            case DOKU_LEXER_ENTER:
                [$name, $attrs] = metcomponents_component_manifest::splitTag($match);
                $valid = metcomponents_component_manifest::isChildAllowed($handler, $name);
                $suppressionStartedHere = metcomponents_component_manifest::pushOpenScope($handler, $name, 'phrasing', $valid);

                $cell = metcomponents_component_manifest::buildCellMarkup(
                    metcomponents_component_manifest::parseAttrs($attrs),
                );
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                $stack[] = ['name' => $name, 'tag' => $cell['tag'], 'valid' => $valid, 'suppressionStartedHere' => $suppressionStartedHere];
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);

                return [
                    'state' => $state,
                    'name' => $name,
                    'valid' => $valid,
                    'suppressionStartedHere' => $suppressionStartedHere,
                    'tag' => $cell['tag'],
                    'attrs' => $cell['attrs'],
                    'diagnostics' => $cell['diagnostics'],
                ];

            case DOKU_LEXER_EXIT:
                metcomponents_component_manifest::popOpenScope($handler);
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                $frame = array_pop($stack) ?? ['name' => '', 'tag' => 'td', 'valid' => true, 'suppressionStartedHere' => false];
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);
                return [
                    'state' => $state,
                    'name' => $frame['name'],
                    'valid' => $frame['valid'],
                    'suppressionStartedHere' => $frame['suppressionStartedHere'],
                    'tag' => $frame['tag'],
                ];
        }

        // DOKU_LEXER_UNMATCHED: the cell's own text. Emitted as genuine
        // cdata (like syntax/flow.php) so it goes through DokuWiki's
        // ordinary text handling; dropped when the cell itself is an
        // illegal wrapper about to be discarded.
        if (!metcomponents_component_manifest::isCurrentScopeValid($handler)) {
            return false;
        }
        $handler->addCall('cdata', [$match], $pos);
        return false;
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        // Delimited math inside this content renders as <met-math> - see
        // syntax/mathdelim.php.
        metcomponents_component_manifest::trackComponentContent($renderer, $data['state'] ?? null);
        if ($format !== 'xhtml') {
            return false;
        }

        $valid = (bool) ($data['valid'] ?? true);
        $startedHere = (bool) ($data['suppressionStartedHere'] ?? false);

        if ($data['state'] === DOKU_LEXER_ENTER) {
            metcomponents_component_manifest::beginRenderSuppression($renderer, $startedHere);
            if (!$valid) {
                return true;
            }
            $tag = $data['tag'] === 'th' ? 'th' : 'td';
            $renderer->doc .= '<' . $tag . ($data['attrs'] ?? '') . '>';
            foreach ($data['diagnostics'] ?? [] as $note) {
                $renderer->doc .= metcomponents_component_manifest::diagnostic('table-cell: ' . $note . '.');
            }
            return true;
        }

        if ($data['state'] === DOKU_LEXER_EXIT) {
            if ($valid) {
                $renderer->doc .= '</' . ($data['tag'] === 'th' ? 'th' : 'td') . '>';
                return true;
            }
            metcomponents_component_manifest::endRenderSuppression($renderer, $startedHere);
            if ($startedHere) {
                $renderer->doc .= metcomponents_component_manifest::diagnostic(
                    metcomponents_component_manifest::invalidReason($data['name']),
                );
            }
        }

        return true;
    }
}

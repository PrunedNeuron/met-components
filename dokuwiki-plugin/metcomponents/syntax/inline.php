<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * The INLINE/phrasing-content sibling of syntax/leaf.php's block-leaf parser -
 * matches every manifest-declared component whose authoring content model
 * is "leaf" and paragraph model is "normal" (currently just Math).
 *
 * This exists specifically to fix the architectural problem the original
 * single-class syntax.php had: one plugin-wide `getPType()` applied to
 * EVERY component, including Math, which is authored inline within
 * ordinary paragraph text (`the ideal gas law, <met math tex="pV=nRT">,
 * relates...`) and must not force a paragraph break around itself the way
 * `getPType() = 'block'` does. `getType() = 'substition'` (DokuWiki's own
 * historically misspelled category name, kept verbatim - it is the real
 * API's spelling) with `getPType() = 'normal'` is DokuWiki's own
 * "phrasing content, no paragraph interruption" combination - see
 * docs/ARCHITECTURE.md's DokuWiki grammar section for the full
 * syntax-group table design.md §5 lays out.
 *
 * A component's `display`/similar visual-mode props never change which
 * class handles it: `<met-math>` is valid inline HTML/phrasing content
 * per the HTML Living Standard even when `display` renders it as a
 * visually centered block - see design.md §5 - so this class's
 * membership is fixed by the manifest's authoring.paragraph value alone,
 * never by any runtime attribute value. That also means a
 * runtime-configurable default (a future Math `display` default, say)
 * can never retroactively change how already-published wiki markup
 * parses.
 */
class syntax_plugin_metcomponents_inline extends SyntaxPlugin
{
    public function getType(): string
    {
        return 'substition';
    }

    public function getPType(): string
    {
        return 'normal';
    }

    public function getSort(): int
    {
        return 158;
    }

    public function connectTo($mode): void
    {
        $token = metcomponents_component_manifest::TAG_TOKEN;

        $names = [];
        foreach (metcomponents_component_manifest::componentsByAuthoring('leaf', 'normal') as $name => $_entry) {
            $names[] = preg_quote($name, '/');
        }
        if ($names === []) {
            return;
        }

        // See syntax/leaf.php::connectTo()'s identical pattern shape/comment -
        // the name lookahead restricts this to manifest-known
        // normal-paragraph leaf components only.
        $this->Lexer->addSpecialPattern(
            '<(?:met|wc)\s+(?=(?:' . implode('|', $names) . ')(?:\s|>))' . $token . '*>',
            $mode,
            'plugin_metcomponents_inline',
        );
    }

    public function handle($match, $state, $pos, Doku_Handler $handler)
    {
        // Identical extraction to syntax/leaf.php::handle() - see that
        // method's own comment. Not shared via inheritance from that
        // class on purpose: each met-components syntax class is an
        // independent DokuWiki extension in its own right (its own
        // getType/getPType/getSort/connectTo contract), sharing only the
        // stateless logic in inc/component.php, not a PHP class
        // hierarchy between the syntax components themselves - keeping
        // each one's DokuWiki-facing behavior fully self-contained and
        // readable from its own file alone.
        [$name, $attrs] = metcomponents_component_manifest::splitTag($match);
        // Per-specific-open-container check - see
        // syntax/container.php's own handle()/isChildAllowed() comment
        // for the full reasoning (leaf.php's identical check applies it
        // to the block-leaf case). Today's manifest happens to already
        // exclude every "leaf"/"normal" component from every container's
        // `allowedChildren` (Math never appears in any of them), so this
        // is a no-op change in practice, but keeps this class correct
        // against a future manifest that changes that.
        $valid = metcomponents_component_manifest::isChildAllowed($handler, $name);
        return ['name' => $name, 'attrs' => $attrs, 'valid' => $valid];
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        // Citations in captions, reported together (inc/citation.php).
        if (($data['name'] ?? '') === 'cite-notes') {
            if ($format === 'xhtml') {
                $renderer->doc .= metcomponents_citation::problemHtml($data['problems'] ?? [], true);
            }
            return true;
        }
        if ($format === 'metadata') {
            metcomponents_component_manifest::recordComponent($renderer, $data);
            return true;
        }
        if ($format !== 'xhtml') {
            return false;
        }

        // Legacy-cached-instruction compatibility - see syntax/leaf.php's
        // own render() comment on the identical default: a missing
        // 'valid' key (an instruction cached before handle() ever
        // returned it) means "valid", not "invalid".
        if (($data['valid'] ?? true) === false) {
            return true;
        }

        $tag = metcomponents_component_manifest::outputTag($data['name']);
        $attrs = metcomponents_component_manifest::parseAttrs($data['attrs']);
        $safeAttrs = metcomponents_component_manifest::buildSafeAttrString($data['name'], $attrs);

        // Readable fallback text inside the element (a citation's link, a
        // formula's TeX) - see component.php inlineFallback().
        $renderer->doc .= '<' . $tag . $safeAttrs . '>'
            . metcomponents_component_manifest::inlineFallback($data['name'], $attrs, $data['cited'] ?? [], $data['label'] ?? '')
            . '</' . $tag . '>';
        $renderer->doc .= metcomponents_citation::problemHtml($data['problems'] ?? []);
        return true;
    }
}

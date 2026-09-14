<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * The nested-container sibling of syntax.php's block-leaf parser -
 * matches every manifest-declared component whose authoring content
 * model is "components" (currently just FigureGrid), opening a real
 * DokuWiki container scope closed by `</met>` rather than being complete
 * at its own closing `>` the way a leaf is (design.md §4.2's grammar):
 *
 *   <met figure-grid columns="3">
 *       <met figure src="a.png">
 *       <met figure src="b.png">
 *   </met>
 *
 * Deliberately does NOT match when a manifest-declared
 * `legacyLeafWhenAttributes` discriminator is present (FigureGrid's
 * `images` attribute) - that form is a complete, self-contained leaf,
 * matched instead by syntax.php's own higher-priority pattern for it
 * (lower getSort() - see that file and self::getSort() below) - design.md
 * §7/§17's legacy/data compatibility path. `images`-bearing FigureGrid
 * markup is therefore never even offered to this class's entry pattern;
 * the two forms cannot both match the same tag.
 *
 * The innermost currently-open met-components container is what a bare
 * `</met>` closes - tracked via a small stack kept in the Handler's own
 * per-parse status bag ($handler->setStatus()/getStatus(), scoped to one
 * parse, never a static/instance property on this class that could leak
 * state across unrelated parses/requests within one long-lived PHP
 * worker), pushed on DOKU_LEXER_ENTER and popped on DOKU_LEXER_EXIT
 * during handle() - which runs once, in document order, building the
 * instruction list - so by the time render() walks that list, each EXIT
 * instruction already carries the exact component name it closes,
 * without render() needing any stack of its own at all.
 */
class syntax_plugin_metcomponents_container extends SyntaxPlugin
{
    /** Per-parse status-bag key for the open-container name stack - see
     * this class's own header comment. */
    private const STACK_STATUS_KEY = 'metcomponents_container_stack';

    /** This class's own DokuWiki mode name (`plugin_` + the part after
     * the last underscore-separated segment DokuWiki derives from this
     * file's location - `syntax/container.php` under a plugin named
     * "metcomponents" becomes `plugin_metcomponents_container`). Spelled
     * out as a literal, not derived reflectively, because it is exactly
     * the string DokuWiki itself uses as this mode's registry key - see
     * accepts() below, which must recognize it exactly. */
    private const OWN_MODE = 'plugin_metcomponents_container';

    /** The other met-components modes a container may nest - the
     * block-leaf class (Figure) and itself (design.md §31's explicit
     * self-nesting requirement, for compatibility across DokuWiki
     * versions/parser implementations - see accepts() below). Math
     * (syntax/inline.php) is a phrasing-content leaf, meaningless as a
     * FigureGrid item, and deliberately excluded. */
    private const NESTABLE_MODES = ['plugin_metcomponents', self::OWN_MODE];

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
        // Higher (lower-priority) than syntax.php's block-leaf class
        // (158) - see this class's own header comment on why an
        // images-bearing FigureGrid must never reach this class's entry
        // pattern at all. DokuWiki's ModeRegistry sorts ascending by
        // getSort() and registers/connects modes in that order (see
        // ModeRegistry::sortModes()), and patterns registered earlier
        // win a same-position match tie in the underlying regex
        // alternation - verified directly against a real DokuWiki
        // "Mort" checkout, not assumed from reading the sort comparator
        // alone.
        return 159;
    }

    /**
     * Explicitly overrides the default `accepts()` (itself built from
     * `getAllowedTypes()`/category resolution - see
     * inc/Extension/SyntaxPlugin.php's own filterAllowedModes(), which
     * EXCLUDES a plugin's own mode by default, precisely the behavior
     * this method exists to opt back into) rather than using the
     * category mechanism, per design.md §31: "explicitly override
     * public accepts($mode) in the container syntax classes... this
     * works across older parser implementations and DokuWiki Mort" - a
     * direct mode-name check is portable to whatever `accepts()`
     * resolution a given DokuWiki version implements internally, where
     * relying on today's specific category-registry mechanics would not
     * necessarily be. Also deliberately narrower than the built-in
     * 'substition'/'container' categories would allow (which pull in
     * every built-in mode of those types, e.g. smileys, tables): a
     * "components" content model means "nested met-components and
     * insignificant whitespace only" (design.md §6), not arbitrary wiki
     * markup - real semantic child-type validation (e.g. FigureGrid
     * only meaningfully containing Figure) stays contract-driven at the
     * browser/component level per design.md §29, but the PARSER's own
     * accepted-mode set should still match its authoring grammar as
     * closely as the API allows.
     */
    public function accepts($mode): bool
    {
        return in_array($mode, self::NESTABLE_MODES, true);
    }

    public function connectTo($mode): void
    {
        $token = '(?:[^\'">]|"[^"]*"|\'[^\']*\')';

        foreach (metcomponents_component_manifest::componentsByAuthoring('components', 'block') as $name => $entry) {
            $quotedName = preg_quote($name, '/');
            $discriminators = $entry['authoring']['legacyLeafWhenAttributes'] ?? [];

            // Belt-and-suspenders alongside getSort()'s priority
            // ordering above (see this class's own header comment): a
            // negative lookahead excluding any legacy-leaf discriminator
            // attribute from matching here too, so this pattern is
            // provably non-overlapping with syntax.php's own
            // discriminator pattern rather than depending solely on
            // cross-mode tie-breaking to keep them from both claiming
            // the same text.
            $exclusions = '';
            foreach ($discriminators as $attr) {
                $exclusions .= '(?!' . $token . '*\b' . preg_quote($attr, '/') . '\s*=)';
            }

            $this->Lexer->addEntryPattern(
                '<(?:met|wc)\s+(?=' . $quotedName . '(?:\s|>))' . $exclusions . $token . '*>',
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
                $inner = trim(preg_replace('/^<(?:met|wc)\s+/', '', substr($match, 0, -1)));
                [$name, $attrs] = array_pad(preg_split('/\s+/', $inner, 2), 2, '');
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                $stack[] = $name;
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);
                return ['state' => $state, 'name' => $name, 'attrs' => $attrs];

            case DOKU_LEXER_EXIT:
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                $name = array_pop($stack) ?? '';
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);
                return ['state' => $state, 'name' => $name];
        }

        // DOKU_LEXER_UNMATCHED: whitespace between an entry and its
        // children/exit (design.md §6's "insignificant whitespace") or,
        // rarely, stray non-whitespace text a wiki author placed
        // directly inside a component container - neither has anywhere
        // meaningful to render in the light-DOM composition model
        // (design.md §10), so this returns false (no instruction added
        // at all) rather than emitting an empty/no-op call for every
        // whitespace run between nested Figures.
        return false;
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        if ($format !== 'xhtml') {
            return false;
        }

        $tag = metcomponents_component_manifest::outputTag($data['name']);

        if ($data['state'] === DOKU_LEXER_ENTER) {
            $safeAttrs = metcomponents_component_manifest::buildSafeAttrString(
                $data['name'],
                metcomponents_component_manifest::parseAttrs($data['attrs']),
            );
            $renderer->doc .= '<' . $tag . $safeAttrs . '>';
        } elseif ($data['state'] === DOKU_LEXER_EXIT) {
            $renderer->doc .= '</' . $tag . '>';
        }

        return true;
    }
}

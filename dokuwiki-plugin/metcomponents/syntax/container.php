<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * The nested-container sibling of syntax/leaf.php's block-leaf parser -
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
 * matched instead by syntax/leaf.php's own higher-priority pattern for it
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

    /** Cache for nestableModes() below - computed once per request
     * (however many times accepts() is called during parsing), same
     * "load/derive once, reuse" pattern the manifest class's own load()
     * already follows. */
    private static ?array $nestableModesCache = null;

    /**
     * The DokuWiki modes a container may nest - derived from the
     * manifest's own `authoring.allowedChildren` (every
     * "components"/"block" entry's own list, unioned and resolved to
     * mode names via `metcomponents_component_manifest::nestableModesFor()`)
     * rather than a hardcoded component list, so a future component
     * changing its `allowedChildren` (figure-grid.contract.ts) needs no
     * matching PHP edit here - design.md §50's "adding a future component
     * normally requires no PHP code change" invariant, applied to nesting
     * rules specifically, not just attribute security. Self-nesting
     * (`self::OWN_MODE`) is unconditionally included regardless of what
     * the manifest says - design.md §31's explicit requirement, for
     * compatibility across DokuWiki versions/parser implementations, is a
     * structural property of the container MECHANISM itself, not
     * something any single component's own `allowedChildren` declares
     * (figure-grid's own list is just `["figure"]`, never itself). Math
     * (`syntax/inline.php`'s phrasing-content leaf) is naturally excluded
     * simply by never appearing in any component's `allowedChildren` -
     * nothing here needs to special-case excluding it.
     */
    private static function nestableModes(): array
    {
        if (self::$nestableModesCache !== null) {
            return self::$nestableModesCache;
        }
        $childNames = [];
        foreach (metcomponents_component_manifest::componentsByAuthoring('components', 'block') as $entry) {
            foreach ($entry['authoring']['allowedChildren'] ?? [] as $childName) {
                $childNames[] = $childName;
            }
        }
        $modes = metcomponents_component_manifest::nestableModesFor($childNames);
        if (!in_array(self::OWN_MODE, $modes, true)) {
            $modes[] = self::OWN_MODE;
        }
        self::$nestableModesCache = $modes;
        return $modes;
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
        // Higher (lower-priority) than syntax/leaf.php's block-leaf class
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
     * markup. `nestableModes()` (above) is genuinely manifest-derived -
     * FigureGrid only meaningfully containing Figure is
     * `figure-grid.contract.ts`'s own `allowedChildren`, read through to
     * the parser here, not a second, independent PHP-side restatement of
     * the same fact.
     */
    public function accepts($mode): bool
    {
        return in_array($mode, self::nestableModes(), true);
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
            // provably non-overlapping with syntax/leaf.php's own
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
                // Per-specific-open-container check (design.md/the P2
                // finding this fixes): nestableModes()/accepts() above
                // only gate whether $name's MODE is nestable inside
                // SOME container at all - the global union across every
                // manifest container, since they all share this one
                // mode. Whether it is actually a legal child of the
                // container that is genuinely, nearest-enclosing THIS
                // specific instance is a separate, per-instance question
                // isChildAllowed() answers from the combined open-scope
                // stack - called before this instance's own frame is
                // pushed, so it still only sees its parent's frame.
                $valid = metcomponents_component_manifest::isChildAllowed($handler, $name);
                metcomponents_component_manifest::pushOpenScope($handler, $name, 'components', $valid);
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                $stack[] = ['name' => $name, 'valid' => $valid];
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);
                return ['state' => $state, 'name' => $name, 'attrs' => $attrs, 'valid' => $valid];

            case DOKU_LEXER_EXIT:
                metcomponents_component_manifest::popOpenScope($handler);
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                $frame = array_pop($stack) ?? ['name' => '', 'valid' => true];
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);
                return ['state' => $state, 'name' => $frame['name'], 'valid' => $frame['valid']];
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

        // Not a legal child of its own genuinely nearest-enclosing
        // container (see handle()'s own comment on isChildAllowed()) -
        // fail safe by dropping only THIS wrapper tag, never its inner
        // content: whatever this instance contains still renders,
        // unwrapped, exactly as literal top-level content would, rather
        // than either silently accepting an illegal nesting relationship
        // the manifest never sanctioned or discarding real authored
        // content outright.
        // Legacy-cached-instruction compatibility - see syntax/leaf.php's
        // own render() comment on the identical default: a missing
        // 'valid' key (an instruction cached before handle() ever
        // returned it) means "valid", not "invalid".
        if (($data['valid'] ?? true) === false) {
            return true;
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

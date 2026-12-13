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
    /** One entry per open `<met-card-grid>` being rendered: its server
     * sort (metcomponents_component_manifest::cardGridServerSort()), or
     * null when its cards are emitted as they come. */
    private static array $cardGridSorts = [];

    /** @var list<array<string, string>> the attributes of each open `slider` (a stack: sliders do not nest, but a render may be re-entered) */
    private static array $sliderAttrs = [];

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
        // DokuWiki lists, for a bibliography's list ingestion. Accepted by
        // the shared container mode, so a list inside any other container
        // is taken out again once the page is parsed, where it was dropped
        // as stray text before (component.php ingestBibliographyLists()).
        $modes[] = 'listblock';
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
        $token = metcomponents_component_manifest::TAG_TOKEN;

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

        // A "flow" component's second, composed authoring form (`<met
        // table>` whose first child is a table part): selected by a
        // lookahead on what follows the opening tag, mirrored as a
        // negative lookahead in syntax/flow.php's own pattern so exactly
        // one of the two ever matches. The composed form is a
        // components-only container (parts only, no prose or native
        // DokuWiki constructs), which is how mixing it with the legacy
        // form is ruled out.
        foreach (metcomponents_component_manifest::composedComponents() as $name => $_entry) {
            $this->Lexer->addEntryPattern(
                '<(?:met|wc)\s+(?=' . preg_quote($name, '/') . '(?:\s|>))' . $token . '*>'
                    . '(?=\s*<(?:met|wc)\s+(?:' . metcomponents_component_manifest::composedFirstChildAlternation($name) . ')(?:\s|>))',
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
                $suppressionStartedHere = metcomponents_component_manifest::pushOpenScope($handler, $name, 'components', $valid, metcomponents_component_manifest::suppressesWhenInvalid($name));
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                // Record which children each container has actually seen
                // (a valid one only), for `requiredChildren` - checked at
                // this container's own EXIT.
                if ($valid && $stack !== []) {
                    $stack[count($stack) - 1]['seen'][$name] = true;
                }
                $stack[] = ['name' => $name, 'valid' => $valid, 'suppressionStartedHere' => $suppressionStartedHere, 'seen' => []];
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);
                return [
                    'state' => $state,
                    'name' => $name,
                    'attrs' => $attrs,
                    'valid' => $valid,
                    'suppressionStartedHere' => $suppressionStartedHere,
                ];

            case DOKU_LEXER_EXIT:
                metcomponents_component_manifest::popOpenScope($handler);
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                $frame = array_pop($stack) ?? ['name' => '', 'valid' => true, 'suppressionStartedHere' => false, 'seen' => []];
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);
                $complete = metcomponents_component_manifest::hasRequiredChildren($frame['name'], $frame['seen']);
                return [
                    'state' => $state,
                    'name' => $frame['name'],
                    'valid' => $frame['valid'],
                    'suppressionStartedHere' => $frame['suppressionStartedHere'] ?? false,
                    'complete' => $complete,
                    'stray' => $frame['stray'] ?? false,
                ];
        }

        // DOKU_LEXER_UNMATCHED: whitespace between an entry and its
        // children/exit (design.md §6's "insignificant whitespace") or,
        // rarely, stray non-whitespace text a wiki author placed
        // directly inside a component container - neither has anywhere
        // meaningful to render in the light-DOM composition model
        // (design.md §10), so this returns false (no instruction added
        // at all) rather than emitting an empty/no-op call for every
        // whitespace run between nested Figures.
        //
        // The one exception is a strictly structural container (a table
        // part, or a composed table): stray non-whitespace text there is
        // still dropped, but reported as a developer comment so a
        // mistyped tag is not silently swallowed.
        //
        // Recorded on the open container's frame and reported once, by its
        // EXIT instruction - an instruction emitted at the text's own
        // position would be wrapped in a stray <p> by Block::process()
        // (the surrounding block-close reopens a paragraph).
        if (trim($match) !== '') {
            $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
            $top = $stack === [] ? null : $stack[count($stack) - 1];
            if ($top !== null && metcomponents_component_manifest::isStrictContainer($top['name'])) {
                $stack[count($stack) - 1]['stray'] = true;
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);
            }
        }
        return false;
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        // Delimited math inside this content renders as <met-math> - see
        // syntax/mathdelim.php.
        metcomponents_component_manifest::trackComponentContent($renderer, $data['state'] ?? null);
        if ($format === 'metadata') {
            metcomponents_component_manifest::recordComponent($renderer, $data);
            if (($data['name'] ?? '') === 'slider') {
                metcomponents_component_manifest::recordSliderBoundary($renderer, $data);
            }
            if (($data['name'] ?? '') === 'card-grid') {
                metcomponents_component_manifest::recordCardGridBoundary($renderer, $data);
            }
            if (($data['name'] ?? '') === 'card') {
                metcomponents_component_manifest::recordCardBoundary($renderer, $data);
            }
            if (($data['name'] ?? '') === 'figure-grid') {
                metcomponents_component_manifest::recordFigureGridBoundary($renderer, $data);
            }
            if (($data['name'] ?? '') === 'bibliography') {
                metcomponents_component_manifest::recordBibliographyBoundary($renderer, $data);
                // The bibliography's reference settings (extraction) apply
                // to the structured data its references record, too.
                if ($data['state'] === DOKU_LEXER_ENTER) {
                    metcomponents_component_manifest::pushBibliographyPresentation(
                        $renderer,
                        metcomponents_component_manifest::parseAttrs($data['attrs']),
                    );
                } elseif ($data['state'] === DOKU_LEXER_EXIT) {
                    metcomponents_component_manifest::popBibliographyPresentation($renderer);
                }
            }
            return true;
        }
        if ($format !== 'xhtml') {
            return false;
        }

        $name = $data['name'] ?? '';

        $suppress = metcomponents_component_manifest::suppressesWhenInvalid($name);
        $startedHere = $suppress && ($data['suppressionStartedHere'] ?? false);

        // A strictly structural container discards an illegal instance's
        // WHOLE subtree (its content is only valid inside it, so
        // "unwrapping" would emit e.g. a stray <td> outside any table) and
        // says why. Swapped for the entire ENTER..EXIT span, exactly like
        // syntax/flow.php's own invalid-wrapper suppression.
        if ($data['state'] === DOKU_LEXER_ENTER) {
            metcomponents_component_manifest::beginRenderSuppression($renderer, $startedHere);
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
            if ($suppress && $data['state'] === DOKU_LEXER_EXIT) {
                metcomponents_component_manifest::endRenderSuppression($renderer, $startedHere);
                if ($startedHere) {
                    $renderer->doc .= metcomponents_component_manifest::diagnostic(
                        metcomponents_component_manifest::invalidReason($name),
                    );
                }
            }
            return true;
        }

        $composedHost = !empty(metcomponents_component_manifest::entry($name)['authoring']['composedWhenFirstChild']);
        $native = metcomponents_component_manifest::nativeElement($name);
        $tag = metcomponents_component_manifest::outputTag($name);

        if ($data['state'] === DOKU_LEXER_ENTER) {
            if ($name === 'bibliography') {
                metcomponents_component_manifest::pushBibliographyPresentation(
                    $renderer,
                    metcomponents_component_manifest::parseAttrs($data['attrs']),
                );
            }
            if ($native !== null) {
                // A native-element component: a table part (a bare
                // element - it has no props, so nothing authored passes
                // through) or a labelled `<ul>` logo grid.
                $parsed = metcomponents_component_manifest::parseAttrs($data['attrs']);
                $renderer->doc .= '<' . $native . metcomponents_component_manifest::nativeElementAttrs(
                    $name,
                    $parsed,
                    metcomponents_component_manifest::nativeGeneratedAttrs($name, $parsed),
                ) . '>';
                return true;
            }
            $safeAttrs = metcomponents_component_manifest::buildSafeAttrString(
                $name,
                metcomponents_component_manifest::parseAttrs($data['attrs']),
            );
            if ($name === 'slider') {
                // The phone preset and the authored radius and colors,
                // resolved once so the first paint already shows them.
                $safeAttrs .= metcomponents_component_manifest::sliderHostAttrs(
                    metcomponents_component_manifest::parseAttrs($data['attrs']),
                );
            }
            if ($composedHost) {
                // The composed table is held back until its closing tag:
                // a table without its required body is replaced by a
                // diagnostic rather than emitted half-built.
                metcomponents_component_manifest::beginBuffer($renderer);
                $renderer->doc .= '<' . $tag . $safeAttrs . '><div class="table"><table class="inline">';
                return true;
            }
            if (!empty($data['preview']) && is_array($data['preview'])) {
                // `<met-tabs>`'s pre-upgrade strip - see
                // annotateTabsPreviews() and tabs.css.
                $tabsAttrs = metcomponents_component_manifest::parseAttrs($data['attrs']);
                $orientation = metcomponents_component_manifest::tabsPreviewLayout($tabsAttrs)['orientation'];
                $renderer->doc .= '<' . $tag . $safeAttrs . ' data-met-preview data-met-orientation="' . $orientation . '">'
                    . metcomponents_component_manifest::tabsPreviewHtml(
                        $data['preview'],
                        $tabsAttrs['label'] ?? '',
                        $tabsAttrs,
                    );
                return true;
            }
            $renderer->doc .= '<' . $tag . $safeAttrs . '>';
            if ($name === 'slider') {
                // Held back until the closing tag: the initial slide and its
                // image are only known once every slide is rendered.
                self::$sliderAttrs[] = metcomponents_component_manifest::parseAttrs($data['attrs']);
                metcomponents_component_manifest::beginBuffer($renderer);
            }
            if ($name === 'card-grid') {
                // A sorted grid's cards are held back until its closing
                // tag and emitted in their sorted order - see
                // sortCardGridChildren().
                $sort = metcomponents_component_manifest::cardGridServerSort(
                    metcomponents_component_manifest::parseAttrs($data['attrs']),
                );
                self::$cardGridSorts[] = $sort;
                if ($sort !== null) {
                    metcomponents_component_manifest::beginBuffer($renderer);
                }
            }
            if ($name === 'card') {
                // The card's image, shown before the card upgrades, and
                // its heading/link as page HTML - see
                // metcomponents_component_manifest::fallbackImage() and
                // fallbackText().
                $renderer->doc .= metcomponents_component_manifest::fallbackImageAndText(
                    'card',
                    metcomponents_component_manifest::parseAttrs($data['attrs']),
                    'image',
                    false,
                );
            }
        } elseif ($data['state'] === DOKU_LEXER_EXIT) {
            if (!empty($data['stray'])) {
                $renderer->doc .= metcomponents_component_manifest::diagnostic(
                    'text ignored directly inside "met ' . preg_replace('/[^a-z0-9-]/', '', strtolower($name))
                        . '" (only nested met components are allowed here).',
                );
            }
            if ($native !== null) {
                $renderer->doc .= '</' . $native . '>';
                return true;
            }
            if ($composedHost) {
                $renderer->doc .= '</table></div></' . $tag . '>';
                metcomponents_component_manifest::endBuffer(
                    $renderer,
                    ($data['complete'] ?? true) === true,
                    '"met ' . preg_replace('/[^a-z0-9-]/', '', strtolower($name)) . '" ignored: it needs at least one "met table-body".',
                );
                return true;
            }
            if ($name === 'slider') {
                $sliderAttrs = array_pop(self::$sliderAttrs) ?? [];
                metcomponents_component_manifest::endBufferWith(
                    $renderer,
                    static fn(string $slides): string => metcomponents_component_manifest::finishSlider($slides, $sliderAttrs),
                );
            }
            if ($name === 'card-grid') {
                $sort = array_pop(self::$cardGridSorts);
                if ($sort !== null) {
                    metcomponents_component_manifest::endBufferWith(
                        $renderer,
                        static fn(string $cards): string => metcomponents_component_manifest::sortCardGridChildren($cards, $sort),
                    );
                }
            }
            $renderer->doc .= '</' . $tag . '>';
            if ($name === 'bibliography') {
                metcomponents_component_manifest::popBibliographyPresentation($renderer);
            }
        }

        return true;
    }
}

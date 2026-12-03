<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * The genuine-nested-flow sibling of syntax/container.php's own
 * components-only container - matches every manifest-declared component
 * whose authoring content model is "flow" (currently just `<met-tab>`),
 * opening a real DokuWiki container scope, closed by `</met>`, but -
 * unlike container.php - one that admits ordinary DokuWiki document flow
 * (paragraphs, line breaks, headings, lists, links, tables, inline
 * formatting, existing math syntax) FREELY INTERLEAVED with nested
 * met-components, not just nested met-components alone:
 *
 *   <met tab id="abstract" label="Abstract">
 *       Snowfall plays an important role ...
 *
 *       <met figure src="..." title="Figure 1">
 *
 *       More prose after the figure.
 *   </met>
 *
 * TWO DISTINCT MECHANISMS, DO NOT CONFLATE (see docs/ARCHITECTURE.md's own
 * DokuWiki grammar section for the third, syntax/rich.php's atomic
 * capture): container.php's own ENTER/UNMATCHED/EXIT stack is already a
 * proven, working mechanism for genuine document-flow nesting - what
 * makes THIS file different is not the entry/exit tracking itself (copied
 * verbatim below) but two deliberate departures from container.php:
 *
 *   1. getPType() below is 'stack', not 'block' - confirmed empirically by
 *      tracing dokuwiki\Parsing\Handler\Block::process() directly (both
 *      the current namespaced copy AND the pre-refactor
 *      inc/Parsing/Handler/Block.php carry BYTE-IDENTICAL logic here, so
 *      this holds across every DokuWiki version this plugin supports): a
 *      'block'-ptype plugin's own ENTER call (container.php's own choice)
 *      closes any paragraph open BEFORE it but never reopens one AFTER
 *      itself ($blockOpen is checked, matched, and simply stored with no
 *      openParagraph() call) - correct for container.php, which never has
 *      literal prose directly following its own opening tag (a
 *      "components" scope holds only nested met-components + insignificant
 *      whitespace). A 'stack'-ptype plugin's ENTER *and* EXIT BOTH reopen
 *      a paragraph immediately after themselves ($stackOpen/$stackClose
 *      are handled identically, and BOTH branches end in openParagraph())
 *      - the exact semantic genuine flow content needs, since real prose
 *      can legitimately appear immediately after `<met-tab ...>` and
 *      immediately after `</met-tab>` alike. This is also the documented,
 *      real DokuWiki convention for a plugin that "wraps other paragraphs"
 *      (SyntaxPlugin::getPType()'s own docblock) - the same choice the
 *      well-known third-party "wrap" plugin makes for exactly this kind of
 *      container.
 *
 *      IMPORTANT: this is NOT the same "stack" that syntax/rich.php's own
 *      header comment describes as an EARLIER, FAILED prototype (which
 *      produced a stray `<p>BODY</p>` around a CarouselSlide-style
 *      caption's entire captured body "despite getPType() === 'stack'" -
 *      see test-syntax.php's own dedicated regression test and rich.php's
 *      header comment for the full trace). That failure was never actually
 *      about block vs. stack: it was that the prototype's own accepts()
 *      (mechanism 2 below) stayed as narrow as container.php's own
 *      met-components-only allow-list, so between ENTER and EXIT NOTHING
 *      was ever sub-parsed - the entire multi-line body arrived as ONE
 *      single opaque UNMATCHED run, which got wrapped in exactly one `<p>`
 *      regardless of ptype (`<p>ENTIRE BODY</p>`, singular - not "one `<p>`
 *      per real paragraph"). That is precisely wrong for an inline-style
 *      caption meant to compile into an attribute (rich.php's actual fix:
 *      capture it as one atomic non-parsed token instead), but it is
 *      EXACTLY the correct, intended DokuWiki behavior for genuine flow
 *      body content, which explicitly wants one real `<p>` per
 *      blank-line-separated block of authored prose.
 *
 *   2. accepts() below is WIDENED, not narrowed - the opposite of
 *      container.php's own deliberately restrictive override. Genuine flow
 *      content needs real DokuWiki paragraph/heading/list/table/link/
 *      formatting/math modes to be able to match INSIDE this container's
 *      scope, not just other met-components. See acceptedModes() below for
 *      exactly which built-in categories are admitted and why.
 *
 * UNMATCHED HANDLING (the other half of what makes real paragraphs work):
 * a run of text between ENTER/EXIT (or between two accepted-mode matches)
 * that no accepted mode's own pattern claims is real, literal page prose -
 * NOT insignificant whitespace to discard the way container.php's own
 * UNMATCHED case does. handle() below emits it as a genuine 'cdata'
 * instruction directly (Doku_Handler::addCall('cdata', ...), never
 * returned as this plugin's own data) specifically so it participates in
 * Block::process()'s ordinary paragraph mechanics exactly like top-level
 * page text: Block::process() only ever special-cases a *plugin* call's
 * own ENTER/EXIT/SPECIAL states (see the $plugin_open/$plugin_close
 * checks) - a plugin call in ANY other state (UNMATCHED included) falls
 * straight through to the generic "normal" path regardless of whether it
 * arrived as a real 'cdata' call or as an UNMATCHED-state 'plugin' call,
 * so emitting genuine cdata here is a deliberate simplification (correct,
 * literal text handling, with the same consecutive-cdata-run coalescing
 * every other page paragraph gets) rather than a functional requirement of
 * the mechanism itself.
 */
class syntax_plugin_metcomponents_flow extends SyntaxPlugin
{
    /** Per-parse status-bag key for the open-container name stack - own
     * key (distinct from container.php's own STACK_STATUS_KEY) since a
     * "components" container and a "flow" container may nest inside each
     * other (a `<met-tabs>` holding `<met-tab>` flow regions, one of which
     * holds a nested `<met-figure-grid>` components region) and each
     * needs its own independent stack. */
    private const STACK_STATUS_KEY = 'metcomponents_flow_stack';

    /** This class's own DokuWiki mode name - see container.php's own
     * OWN_MODE comment for why this is a literal, not derived
     * reflectively. */
    private const OWN_MODE = 'plugin_metcomponents_flow';

    /** Cache for acceptedModes() below - computed once per request, same
     * "load/derive once, reuse" pattern the manifest class's own load()
     * and container.php's own nestableModes() already follow. */
    private static ?array $acceptedModesCache = null;

    /**
     * Open `<met reference>` bodies during rendering: where each started
     * in the output and its attributes (render()).
     *
     * @var list<array{0: int, 1: array<string, string>}>
     */
    private static array $referenceBodies = [];

    /**
     * Open `<met text>` elements that render as a semantic element: the
     * offset their content starts at, the element and their attributes
     * (null for one kept as authored). A stack, since they nest.
     *
     * @var list<array{0: int, 1: string, 2: array<string, string>}|null>
     */
    private static array $textBodies = [];

    /**
     * The full set of DokuWiki mode names genuine flow content admits -
     * every manifest-declared met-component (not a curated per-consumer
     * `allowedChildren` list - see this class's own header comment and
     * component.php's own "flow doesn't use allowedChildren" note: a tab
     * panel may nest `<met figure>`, `<met figure-grid>`, inline
     * `<met math>`, even another `<met tabs>` - basic self-nesting working
     * naturally is fine; a whole dedicated nested-tabs subsystem is
     * explicitly out of scope), plus the real built-in DokuWiki categories
     * that make up "ordinary flow content": paragraph breaks (paragraphs -
     * `eol`, required for genuine multi-paragraph text to actually split
     * into separate `<p>` elements at all), headings (baseonly), lists and
     * tables (container), inline formatting like bold/italic/footnotes
     * (formatting), links/media/line breaks/typography substitutions
     * (substition), and code/file/preformatted blocks (protected).
     * Deliberately EXCLUDES the `disabled` category (`unformatted`'s
     * raw/unparsed-passthrough semantics are not "ordinary flow content" -
     * brief's own "permit only the normal safe flow modes actually
     * needed" caution).
     *
     * Read from the global `$PARSER_MODES` array rather than hand-listing
     * mode name strings, or reaching for either version's own *current*
     * category-resolution API directly (the pre-refactor global-array
     * mechanism vs. the namespaced dokuwiki\Parsing\ModeRegistry class
     * this plugin must run under both of - see docs/COMPATIBILITY.md's
     * DokuWiki version matrix). `$PARSER_MODES` is populated identically,
     * under the exact same category-name keys ('container', 'baseonly',
     * 'formatting', 'substition', 'protected', 'paragraphs' - the
     * historical 'substition' typo included on both), on EVERY supported
     * DokuWiki version: it is the pre-refactor mechanism's own native,
     * primary source on the older release, and it is deliberately kept in
     * sync on the newer one too (dokuwiki\Parsing\ModeRegistry::
     * loadPluginModes() populates it explicitly, its own comment stating
     * this mirror exists "for third-party plugins that read the array
     * directly") - reading it here is therefore the single, genuinely
     * version-portable way to ask "which modes exist in category X" (the
     * newer ModeRegistry instance itself isn't even reachable from a
     * SyntaxPlugin the way this file's own accepts() override needs), and
     * it automatically adapts to whichever syntax flavour (DokuWiki,
     * Markdown, or mixed) a given installation actually runs, and to
     * future DokuWiki mode additions, with zero changes here.
     */
    private static function acceptedModes(): array
    {
        if (self::$acceptedModesCache !== null) {
            return self::$acceptedModesCache;
        }

        global $PARSER_MODES;

        $categories = ['container', 'baseonly', 'formatting', 'substition', 'protected', 'paragraphs'];
        $modes = [];
        foreach ($categories as $category) {
            foreach ($PARSER_MODES[$category] ?? [] as $mode) {
                $modes[] = $mode;
            }
        }

        $componentNames = array_keys(metcomponents_component_manifest::load()['components']);
        foreach (metcomponents_component_manifest::nestableModesFor($componentNames) as $mode) {
            $modes[] = $mode;
        }

        $modes[] = self::OWN_MODE;

        self::$acceptedModesCache = array_values(array_unique($modes));
        return self::$acceptedModesCache;
    }

    public function getType(): string
    {
        return 'container';
    }

    public function getPType(): string
    {
        // See this file's own header comment, section 1, for why this is
        // 'stack' and not 'block'.
        return 'stack';
    }

    public function getSort(): int
    {
        // After syntax/leaf.php (158), syntax/container.php (159), and
        // syntax/rich.php (160) - see those files' own getSort() comments
        // on registration/tie-break ordering. No actual tie-break concern
        // exists between "flow" and the other three content models today
        // (each manifest component has exactly one content model, so their
        // entry patterns never compete for the same tag name), but keeping
        // the numbering contiguous and ascending documents the real
        // registration order regardless.
        return 161;
    }

    /**
     * Explicitly overrides the default accepts() resolution, exactly as
     * container.php does and for the identical portability reason (see
     * that file's own comment) - but WIDENED rather than narrowed. See
     * acceptedModes() above for the full accepted set and why.
     */
    public function accepts($mode): bool
    {
        return in_array($mode, self::acceptedModes(), true);
    }

    public function connectTo($mode): void
    {
        $token = metcomponents_component_manifest::TAG_TOKEN;

        foreach (metcomponents_component_manifest::componentsByAuthoring('flow', 'stack') as $name => $entry) {
            $quotedName = preg_quote($name, '/');

            // A component with a composed authoring form (`table`)
            // yields to syntax/container.php's pattern when its first
            // child is one of the composed parts - the exact complement
            // of that pattern's lookahead.
            $composedFirst = metcomponents_component_manifest::composedFirstChildAlternation($name);
            $notComposed = $composedFirst === ''
                ? ''
                : '(?!\s*<(?:met|wc)\s+(?:' . $composedFirst . ')(?:\s|>))';

            $this->Lexer->addEntryPattern(
                '<(?:met|wc)\s+(?=' . $quotedName . '(?:\s|>))' . $token . '*>' . $notComposed,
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

                // Real DokuWiki headings are admitted inside flow content
                // (acceptedModes() includes the `baseonly` category) -
                // \dokuwiki\Parsing\ParserMode\Header::handle() tracks
                // "is a section currently open" as ONE PAGE-WIDE flag on
                // the shared Handler ($handler->getStatus('section')/
                // setStatus('section', ...)), closed only by a LATER
                // heading anywhere in the ENTIRE document or by
                // Handler::finalize() at the very end of the WHOLE
                // parse - it has no concept of "this container's own
                // scope" at all. Left alone, a heading inside a
                // `<met-tab>` panel opens a `section_open`/`<div
                // class="levelN">` that only gets closed by whatever
                // heading or EOF happens to come next ANYWHERE ELSE in
                // the page - confirmed empirically to leak the closing
                // `</div>` past this container's own `</met-tab>` when
                // nothing else closes it first (see this file's own
                // regression test in test-syntax.php for the exact
                // reproduction). Saving the outer flag, resetting it to
                // false on ENTER, force-closing whatever OUR OWN content
                // opened on EXIT, and restoring the saved outer value
                // afterward isolates this container's own heading/section
                // bookkeeping completely from the surrounding page's -
                // exactly as if this container's content were its own
                // self-contained mini-document - without needing a
                // second, separate sub-parse/call-writer-swap mechanism
                // (dokuwiki\Parsing\Handler\Nest, the mechanism footnotes
                // use for similar isolation) at all: Block::process()
                // resolves 'section_open'/'section_close' purely from the
                // calls actually present in the stream, with no external
                // state of its own, so injecting one extra, correctly
                // positioned 'section_close' call right before our own
                // EXIT is sufficient.
                // Per-specific-open-container check - see
                // container.php's own handle()/isChildAllowed() comment
                // for the full reasoning; this container's own combined
                // open-scope frame is pushed as kind 'flow' - when THIS
                // frame is itself valid, any further-nested leaf/
                // container instance checked against isChildAllowed()
                // while inside it comes back unrestricted, matching this
                // class's own deliberate "flow doesn't use
                // allowedChildren" design. When it's NOT valid (e.g. a
                // `<met tabs>` opened directly under a `<met card>`,
                // which only allows card-section), isChildAllowed()'s own
                // walk skips straight past this frame to find the real
                // nearest-VALID ancestor instead - never trusting an
                // about-to-be-dropped wrapper as anyone's effective
                // parent, in either direction (components or flow).
                $valid = metcomponents_component_manifest::isChildAllowed($handler, $name);
                $suppressionStartedHere = metcomponents_component_manifest::pushOpenScope($handler, $name, 'flow', $valid);
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                $sectionWasOpen = (bool) $handler->getStatus('section');
                $handler->setStatus('section', false);
                // `<met tab ... ignored>`: decided once here and carried on
                // the frame, since EXIT has no attributes of its own.
                $ignored = $name === 'tab'
                    && metcomponents_component_manifest::isIgnoredTab(
                        metcomponents_component_manifest::parseAttrs((string) $attrs),
                    );
                $stack[] = [
                    'name' => $name,
                    'sectionWasOpen' => $sectionWasOpen,
                    'valid' => $valid,
                    'suppressionStartedHere' => $suppressionStartedHere,
                    'ignored' => $ignored,
                    // Where this component's own instructions start, so
                    // its EXIT can read what was authored inside it.
                    'callStart' => count($handler->calls),
                ];
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);
                return [
                    'state' => $state,
                    'name' => $name,
                    'attrs' => $attrs,
                    'valid' => $valid,
                    'suppressionStartedHere' => $suppressionStartedHere,
                    'ignored' => $ignored,
                ];

            case DOKU_LEXER_EXIT:
                metcomponents_component_manifest::popOpenScope($handler);
                $stack = $handler->getStatus(self::STACK_STATUS_KEY) ?? [];
                $frame = array_pop($stack) ?? [
                    'name' => '',
                    'sectionWasOpen' => false,
                    'valid' => true,
                    'suppressionStartedHere' => false,
                    'ignored' => false,
                ];
                $handler->setStatus(self::STACK_STATUS_KEY, $stack);

                // Close whatever section OUR OWN content opened (if any)
                // before we ourselves close, then restore the outer
                // document's own flag exactly as it was before this
                // container's ENTER - see that case's own comment above.
                if ($handler->getStatus('section')) {
                    $handler->addCall('section_close', [], $pos);
                }
                $handler->setStatus('section', $frame['sectionWasOpen']);

                $exit = [
                    'state' => $state,
                    'name' => $frame['name'],
                    'valid' => $frame['valid'],
                    'suppressionStartedHere' => $frame['suppressionStartedHere'],
                    'ignored' => (bool) ($frame['ignored'] ?? false),
                ];
                // A project header's title and people, read from its own
                // parsed instructions, for the page's structured data
                // (recorded by the metadata render of this EXIT).
                if ($frame['name'] === 'project-header' && $frame['valid']) {
                    $exit['projectHeader'] = metcomponents_component_manifest::projectHeaderFromCalls(
                        array_slice($handler->calls, (int) ($frame['callStart'] ?? 0)),
                    );
                }
                return $exit;
        }

        // DOKU_LEXER_UNMATCHED: real prose text no accepted nested mode's
        // own pattern claimed - see this file's own header comment,
        // "UNMATCHED HANDLING", for why this is emitted as a genuine
        // 'cdata' instruction (not returned as this plugin's own data,
        // unlike container.php's own UNMATCHED case, which has no literal
        // prose to preserve at all and returns false to add nothing).
        //
        // ...unless the scope this text would land in is itself an
        // invalid wrapper about to be dropped entirely from the rendered
        // output (see isCurrentScopeValid()'s own comment) - flattening
        // loose prose directly into whatever that wrapper's own
        // components-only ancestor turns out to be once it disappears is
        // exactly as structurally wrong as a stray nested component
        // would be there, so this drops it the same fail-safe way
        // container.php's own UNMATCHED case drops insignificant content.
        if (!metcomponents_component_manifest::isCurrentScopeValid($handler)) {
            return false;
        }
        $handler->addCall('cdata', [$match], $pos);
        return false;
    }

    /**
     * For `<met project-section>` and its presets (`project-body`,
     * `project-references`): the opening tag's extra attributes (`role`,
     * `aria-labelledby`/`aria-label`) and its server-rendered heading.
     * A `heading` becomes a real `<hN data-met-section-heading>` with a
     * unique DokuWiki section id and a table-of-contents entry, like a
     * wiki heading; a references section is a `doc-bibliography`
     * landmark, any other named section a `region`. Unnamed sections get
     * no role at all (an anonymous region is noise to a screen reader).
     *
     * @return array{attrs: string, html: string}
     */
    private static function sectionSemantics(Doku_Renderer $renderer, string $name, array $attrs): array
    {
        $none = ['attrs' => '', 'html' => ''];
        if (!in_array($name, ['section', 'project-section', 'project-body', 'project-references'], true)) {
            return $none;
        }
        $esc = static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $kind = $attrs['kind'] ?? ($name === 'project-references' ? 'references' : 'prose');
        $heading = trim($attrs['heading'] ?? '');
        $label = trim($attrs['label'] ?? '');
        $defaultLevel = $name === 'section' ? 2 : 3;
        $level = in_array($attrs['heading-level'] ?? '', ['2', '3', '4', '5', '6'], true) ? (int) $attrs['heading-level'] : $defaultLevel;
        $role = $kind === 'references' ? 'doc-bibliography' : (($heading !== '' || $label !== '') ? 'region' : '');
        $out = $none;
        if ($heading !== '') {
            $id = method_exists($renderer, '_headerToLink')
                ? $renderer->_headerToLink($heading, true)
                : 'section-' . substr(md5($heading), 0, 8);
            if (method_exists($renderer, 'toc_additem')) {
                $renderer->toc_additem($id, $heading, $level);
            }
            $out['html'] = '<h' . $level . ' data-met-section-heading id="' . $esc($id) . '">' . $esc($heading) . '</h' . $level . '>';
        }
        // An authored role or accessible name wins: emitting ours too would
        // duplicate the attribute (a parse error where the first one wins).
        $authoredName = isset($attrs['aria-label']) || isset($attrs['aria-labelledby']);
        if (!$authoredName) {
            if ($heading !== '') {
                $out['attrs'] .= ' aria-labelledby="' . $esc($id) . '"';
            } elseif ($label !== '') {
                $out['attrs'] .= ' aria-label="' . $esc($label) . '"';
            }
        }
        if ($role !== '' && !isset($attrs['role'])) {
            $out['attrs'] = ' role="' . $role . '"' . $out['attrs'];
        }
        return $out;
    }

    /** Native page wrapper for components whose authoring tags are not sent
     * to the browser. Kept in one place so ENTER and EXIT cannot diverge. */
    private static function outputElement(string $name): string
    {
        if ($name === 'hero') return 'header';
        if ($name === 'logo-grid') return 'div';
        if ($name === 'section') return 'section';
        return metcomponents_component_manifest::outputTag($name);
    }

    /** Preserve safe HTML globals on native homepage wrappers without
     * allowing event handlers or component props to leak onto the element. */
    private static function homepageWrapperAttrs(string $name, array $attrs): string
    {
        $classes = ['met-' . $name];
        $authorClass = trim($attrs['class'] ?? '');
        if ($authorClass !== '') $classes[] = $authorClass;
        $safe = ' class="' . htmlspecialchars(implode(' ', $classes), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"';
        $globalNames = ['id', 'title', 'lang', 'dir', 'role', 'tabindex', 'hidden', 'accesskey', 'contenteditable', 'draggable', 'spellcheck', 'translate'];
        $reservedData = [
            'hero' => ['data-align', 'data-width'],
            'logo-grid' => ['data-columns'],
            'section' => ['data-width', 'data-spacing', 'data-surface'],
        ][$name] ?? [];
        foreach ($attrs as $key => $value) {
            if ($key === 'class' || in_array($key, $reservedData, true)) continue;
            if ($name === 'hero' && $key === 'title') continue;
            if (!in_array($key, $globalNames, true)
                && preg_match('/^(?:aria|data)-[a-z0-9-]+$/', $key) !== 1) continue;
            $safe .= ' ' . $key . '="' . htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"';
        }
        return $safe;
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

        // Legacy-cached-instruction compatibility: an upgraded DokuWiki
        // install can still hold render instructions compiled by an
        // OLDER build of this plugin, before 'valid'/
        // 'suppressionStartedHere' existed in handle()'s own returned
        // data - DokuWiki never recompiles a page's cached instructions
        // just because the plugin changed. Normalized here, once, into
        // local values used consistently for the rest of this method
        // (rather than repeatedly re-deriving the same fallback at each
        // use site) so a missing key never reaches
        // beginRenderSuppression()/endRenderSuppression() (both strictly
        // typed `bool` - see their own docblocks) as `null`, which is a
        // TypeError, not a warning. Compatibility semantics: missing
        // 'valid' => true (an old instruction predates isChildAllowed()
        // ever being able to say otherwise, so it was always considered
        // valid), missing 'suppressionStartedHere' => false (an old
        // instruction predates render-suppression existing at all, so it
        // never started one).
        $valid = (bool) ($data['valid'] ?? true);
        $suppressionStartedHere = (bool) ($data['suppressionStartedHere'] ?? false);

        // Not a legal child of its own genuinely nearest-enclosing
        // container. Unlike container.php's own identical-looking check
        // (whose "components"-only content is ALREADY exhaustively
        // self-validated per nested met-component, since accepts()
        // admits no other content type there), genuine flow content can
        // also carry arbitrary interleaved prose/formatting/lists/
        // headings/links that are NOT individually checked against
        // isChildAllowed() at all - so dropping only this wrapper's own
        // tag and letting that content "render unwrapped" would flatten
        // it straight into whatever more-distant valid ancestor
        // isChildAllowed()'s own walk finds, exactly the reach-through
        // bug this round's review found. Instead, beginRenderSuppression()/
        // endRenderSuppression() below buffer-swap $renderer->doc for the
        // ENTER..EXIT span the very first invalid frame in a (possibly
        // multi-level) chain opens, discarding this wrapper's ENTIRE
        // subtree - see pushOpenScope()'s and beginRenderSuppression()'s
        // own comments in inc/component.php for the full mechanism.
        if ($data['state'] === DOKU_LEXER_ENTER) {
            metcomponents_component_manifest::beginRenderSuppression($renderer, $suppressionStartedHere);
        }

        if ($valid === false) {
            if ($data['state'] === DOKU_LEXER_EXIT) {
                metcomponents_component_manifest::endRenderSuppression($renderer, $suppressionStartedHere);
            }
            return true;
        }

        // `<met tab ... ignored>` renders nothing at all - no tag, no
        // fallback heading, no content - as if it had not been written.
        // Its whole subtree is discarded with the same nestable
        // buffer-swap an invalid wrapper uses above (independent stack
        // entries, so the two never interfere).
        // Cached instructions from an older build carry no 'ignored' key:
        // treated as not ignored, exactly how they rendered then.
        if (!empty($data['ignored'])) {
            if ($data['state'] === DOKU_LEXER_ENTER) {
                metcomponents_component_manifest::beginRenderSuppression($renderer, true);
            } elseif ($data['state'] === DOKU_LEXER_EXIT) {
                metcomponents_component_manifest::endRenderSuppression($renderer, true);
            }
            return true;
        }

        if ($data['state'] === DOKU_LEXER_ENTER) {
            $tag = self::outputElement($data['name']);
            $parsedAttrs = metcomponents_component_manifest::expandPreset(
                $data['name'],
                metcomponents_component_manifest::parseAttrs($data['attrs']),
            );
            $safeAttrs = in_array($data['name'], ['hero', 'logo-grid', 'section'], true)
                ? self::homepageWrapperAttrs($data['name'], $parsedAttrs)
                : metcomponents_component_manifest::buildSafeAttrString($data['name'], $parsedAttrs);
            if ($data['name'] === 'hero') {
                $safeAttrs .= ' data-align="' . (in_array($parsedAttrs['align'] ?? '', ['start', 'center'], true) ? $parsedAttrs['align'] : 'center')
                    . '" data-width="' . (in_array($parsedAttrs['width'] ?? '', ['reading', 'wide', 'full'], true) ? $parsedAttrs['width'] : 'wide') . '"';
            } elseif ($data['name'] === 'logo-grid') {
                $columns = in_array($parsedAttrs['columns'] ?? '', ['2', '3', '4', '5'], true) ? $parsedAttrs['columns'] : '3';
                $label = trim($parsedAttrs['label'] ?? 'Partner and funder logos');
                $safeAttrs .= ' data-columns="' . $columns . '"';
                if (!isset($parsedAttrs['role'])) $safeAttrs .= ' role="group"';
                if (!isset($parsedAttrs['aria-label']) && !isset($parsedAttrs['aria-labelledby'])) {
                    $safeAttrs .= ' aria-label="' . htmlspecialchars($label, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"';
                }
            } elseif ($data['name'] === 'section') {
                $safeAttrs .= ' data-width="' . (in_array($parsedAttrs['width'] ?? '', ['reading', 'wide', 'full'], true) ? $parsedAttrs['width'] : 'reading')
                    . '" data-spacing="' . (in_array($parsedAttrs['spacing'] ?? '', ['none', 'sm', 'md', 'lg'], true) ? $parsedAttrs['spacing'] : 'md')
                    . '" data-surface="' . (in_array($parsedAttrs['surface'] ?? '', ['none', 'subtle', 'rule'], true) ? $parsedAttrs['surface'] : 'none') . '"';
            }
            // The tab its `<met-tabs>` opens first, shown alone before the
            // upgrade - see annotateTabsPreviews().
            $initial = !empty($data['initial']) ? ' data-met-initial' : '';
            // A project section's heading and landmark semantics, in the
            // server HTML so crawlers, the table of contents and
            // assistive technology get them without any script.
            $section = self::sectionSemantics($renderer, $data['name'], $parsedAttrs);
            $renderer->doc .= '<' . $tag . $safeAttrs . $initial . $section['attrs'] . '>' . $section['html'];
            if ($data['name'] === 'hero') {
                $title = trim($parsedAttrs['title'] ?? '');
                if ($title === '') {
                    global $ID;
                    $title = is_string($ID ?? null) && function_exists('p_get_metadata')
                        ? trim((string) (p_get_metadata($ID, 'title') ?? ''))
                        : '';
                    if ($title === '' && is_string($ID ?? null) && function_exists('noNS')) {
                        $title = trim((string) noNS($ID));
                    }
                }
                if ($title !== '') {
                    $id = method_exists($renderer, '_headerToLink') ? $renderer->_headerToLink($title, true) : 'met-home-title';
                    if (method_exists($renderer, 'toc_additem')) $renderer->toc_additem($id, $title, 1);
                    $renderer->doc .= '<h1 class="met-hero__title" id="' . htmlspecialchars($id, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '">' . htmlspecialchars($title, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</h1>';
                    $summary = trim($parsedAttrs['summary'] ?? '');
                    if ($summary !== '') $renderer->doc .= '<p data-met-hero-summary>' . htmlspecialchars($summary, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</p>';
                }
            }
            if ($data['name'] === 'project-header') {
                $eyebrow = trim($parsedAttrs['eyebrow'] ?? '');
                if ($eyebrow !== '') {
                    $renderer->doc .= '<p data-met-header-eyebrow>'
                        . htmlspecialchars($eyebrow, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')
                        . '</p>';
                }
            }
            if ($data['name'] === 'reference') {
                // Where this reference's body starts, to tell at EXIT
                // whether anything was authored - see referenceFallbackHtml().
                self::$referenceBodies[] = [strlen($renderer->doc), $parsedAttrs];
            }
            if ($data['name'] === 'text') {
                // Where the content starts, to rewrite it at EXIT into its
                // semantic element (heading, blockquote, ...) - see
                // textElement()/semanticText(). null: kept as authored.
                $element = metcomponents_component_manifest::textElement($parsedAttrs);
                self::$textBodies[] = $element === null ? null : [strlen($renderer->doc), $element, $parsedAttrs];
            }

            // The server-rendered no-JS/progressive-enhancement fallback
            // heading (TABS.md §4): emitted here, not by client JS, so it
            // is genuinely present before any script runs. Hardcoded to
            // the one current "flow" consumer (`tab`) rather than a new
            // manifest field - this content model has exactly one real
            // consumer today, and a manifest-driven "does this component
            // want a fallback heading" flag would be speculative ahead of
            // an actual second need (this project's own established
            // "don't build ahead of an actual need" discipline - see
            // syntax/rich.php's own header comment making the identical
            // call for its one real consumer). Fixed at <h3> - a
            // deliberate, documented "least-harmful" choice: real ambient
            // DokuWiki heading depth at the point a `<met tab>` appears
            // cannot be known here (CORSIPP's own page sections are
            // `<h2>`, so `<h3>` sits one level deeper without any
            // structural analysis of the surrounding page) - see
            // docs/ARCHITECTURE.md's own DokuWiki grammar section for the
            // long-form version of this reasoning. Hidden by
            // `<met-tabs>`'s own JS only after that container's full
            // enhancement sequence succeeds (never on its own initiative,
            // and never at all if enhancement fails) - until then it
            // stays visible, exactly labeling this stacked, readable
            // fallback section the same way a tab button would once
            // enhanced.
            if ($data['name'] === 'tab') {
                // Trimmed and skipped entirely when blank (missing or
                // whitespace-only `label`) - an unconditional emission
                // would otherwise leave a visually-empty, meaningless
                // heading in the server-rendered fallback stack.
                // The label links to its own panel (`#id`): a stable,
                // crawlable deep link to the section, and a copyable one
                // for readers of the stacked fallback.
                $label = trim($parsedAttrs['label'] ?? '');
                if ($label !== '') {
                    $id = trim($parsedAttrs['id'] ?? '');
                    $text = htmlspecialchars($label, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                    $renderer->doc .= '<h3 data-met-tab-fallback-heading>'
                        . ($id !== ''
                            ? '<a href="#' . htmlspecialchars($id, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '">' . $text . '</a>'
                            : $text)
                        . '</h3>';
                }
            }
        } elseif ($data['state'] === DOKU_LEXER_EXIT) {
            $tag = metcomponents_component_manifest::outputTag($data['name']);
            if ($data['name'] === 'reference' && self::$referenceBodies !== []) {
                [$start, $attrs] = array_pop(self::$referenceBodies);
                // Metadata only, no authored text: write the formatted
                // entry into the page itself (crawlers, no-JS readers).
                if ($start <= strlen($renderer->doc)
                    && trim(strip_tags(substr($renderer->doc, $start))) === '') {
                    $renderer->doc .= metcomponents_component_manifest::referenceFallbackHtml($attrs);
                }
            }
            if ($data['name'] === 'text' && self::$textBodies !== []) {
                $body = array_pop(self::$textBodies);
                if ($body !== null && $body[0] <= strlen($renderer->doc)) {
                    [$start, $element, $attrs] = $body;
                    $headingId = static function (string $text, int $level) use ($renderer): string {
                        // DokuWiki's own section id (unique on the page) and
                        // a table-of-contents entry, like a wiki heading.
                        $id = method_exists($renderer, '_headerToLink')
                            ? $renderer->_headerToLink($text, true)
                            : sectionID($text, $check);
                        if (method_exists($renderer, 'toc_additem')) {
                            $renderer->toc_additem($id, $text, $level);
                        }
                        return $id;
                    };
                    $renderer->doc = substr($renderer->doc, 0, $start)
                        . metcomponents_component_manifest::semanticText(
                            $element,
                            substr($renderer->doc, $start),
                            $attrs,
                            $headingId,
                        );
                }
            }
            $renderer->doc .= '</' . self::outputElement($data['name']) . '>';
        }

        return true;
    }
}

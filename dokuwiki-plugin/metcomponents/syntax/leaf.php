<?php

use dokuwiki\Extension\SyntaxPlugin;

require_once __DIR__ . '/../inc/component.php';

/**
 * Wiki-native shorthand for the component library. Instead of:
 *
 *   <html><met-figure src="img.png" caption="A cool figure" width="600"></met-figure></html>
 *
 * authors write:
 *
 *   <met figure src="img.png" caption="A cool figure" width="600">
 *
 * which this plugin expands server-side into the real custom element tag.
 * No <html> block, no htmlok dependency for this specific use case.
 *
 * BACKWARD COMPATIBILITY: the original shorthand was `<wc ...>`, expanding
 * to `<wiki-figure>`-style tags, before the project's `met-` naming
 * migration (see docs/ARCHITECTURE.md §8). `<wc ...>` is still accepted
 * here, indefinitely - not just through a deprecation window - so every
 * already-published wiki page using it keeps rendering correctly with zero
 * edits. Both forms parse identically and both now emit the NEW `met-*`
 * output tag (the JS side keeps `wiki-*` registered too, as a permanent
 * alias, purely to cover any RAW `<wiki-figure>`-style HTML that might
 * exist via the DokuWiki HTML plugin, bypassing this shorthand entirely -
 * see custom-elements/defineMetElement.ts's alias registration).
 *
 * This class is now the BLOCK-LEAF syntax component specifically - one of
 * several met-components syntax classes, all living under syntax/ as
 * separate plugin components (see also syntax/inline.php for
 * phrasing-content leaves like Math, and syntax/container.php for
 * components that open a nested scope like FigureGrid) rather than the
 * single generic class this plugin used to be. Deliberately NOT a root
 * dokuwiki-plugin/metcomponents/syntax.php (this file's own former home,
 * before the plugin split into several syntax classes) - a real DokuWiki
 * release still in the wild (2023-04-04a "Jack Jackrum", confirmed
 * directly, not assumed) only discovers a plugin's syntax/NAME.php
 * component files when there is NO root syntax.php at all;
 * PluginController::getListByType() there `continue`s past the
 * subdirectory scan the moment a root syntax.php exists, so syntax/
 * container.php and syntax/inline.php were silently never loaded on that
 * release even though this file's own leaf syntax kept working - a
 * <met figure-grid>...</met> nested-children block, or a <met math ...>
 * used inline, rendered as plain/preformatted text with no error at all.
 * A newer DokuWiki's PluginController fixed this (falls through to the
 * subdirectory scan regardless), but this plugin supports the older
 * behavior too by simply never using a root syntax.php in the first
 * place. It matches:
 *
 *   1. every manifest-declared component whose authoring content model is
 *      "leaf" and paragraph model is "block" (currently just Figure);
 *   2. any manifest-declared "components"-content component's LEGACY
 *      LEAF/DATA form - one that supplies its own
 *      `legacyLeafWhenAttributes` discriminator (FigureGrid + a top-level
 *      `images` attribute) - matched here, at higher priority than
 *      syntax/container.php's entry pattern, specifically so an
 *      images-bearing FigureGrid is recognized as a complete, self-
 *      contained leaf rather than the container parser trying to open a
 *      scope for it (see design.md §7/§17 and that class's own header
 *      comment).
 *
 * Which components fall into which category comes entirely from
 * dokuwiki-plugin/metcomponents/dist/component-manifest.json (see
 * inc/component.php) - adding a new block-leaf component needs zero
 * changes here, only a new *.contract.ts on the JS side (design.md §50).
 */
class syntax_plugin_metcomponents_leaf extends SyntaxPlugin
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
        // Lower than syntax/container.php's getSort() (see that file) -
        // DokuWiki's Lexer resolves two patterns matching at the same
        // start position in registration/sort order, and a images-bearing
        // FigureGrid's legacy-leaf pattern here must win that race over
        // the container class's entry pattern for the exact same text,
        // per this class's own header comment. Unchanged from this
        // plugin's original single-class value.
        return 158;
    }

    public function connectTo($mode): void
    {
        // (?:met|wc) accepts both the canonical and legacy authoring
        // prefixes as one pattern - see this file's class-level comment.
        // Quote-aware token grammar - see parseAttrs()'s own docblock in
        // inc/component.php for why plain `[^>]*` truncates on any `>`
        // embedded in a quoted attribute value.
        $token = metcomponents_component_manifest::TAG_TOKEN;

        $leafNames = [];
        foreach (metcomponents_component_manifest::componentsByAuthoring('leaf', 'block') as $name => $_entry) {
            $leafNames[] = preg_quote($name, '/');
        }
        if ($leafNames !== []) {
            // (?=NAME(?:\s|>)) - a lookahead, not part of the consumed
            // match, requiring the token immediately after "<met "/"<wc "
            // to be exactly one of the known leaf names (followed by
            // whitespace before its attributes, or directly by ">" for a
            // no-attributes tag like "<met figure>") - restricts this
            // pattern to real, manifest-known components rather than
            // matching (and emitting a broken custom element for) any
            // arbitrary/misspelled name, a genuine correctness
            // improvement the manifest makes possible.
            $this->Lexer->addSpecialPattern(
                '<(?:met|wc)\s+(?=(?:' . implode('|', $leafNames) . ')(?:\s|>))' . $token . '*>',
                $mode,
                'plugin_metcomponents_leaf',
            );
        }

        foreach (metcomponents_component_manifest::componentsByAuthoring('components', 'block') as $name => $entry) {
            $discriminators = $entry['authoring']['legacyLeafWhenAttributes'] ?? [];
            foreach ($discriminators as $attr) {
                // A second lookahead, chained with the name lookahead
                // above: scanning forward through the SAME quote-aware
                // token grammar, an "$attr=" token must appear before the
                // tag's own unescaped closing ">" - correctly bounded to
                // the tag's own content (the token alternation excludes a
                // literal ">" outside quotes, so the repetition cannot
                // run past the tag's real end looking for a later,
                // unrelated occurrence of the attribute name elsewhere on
                // the page). This is what makes `images` inside a quoted
                // caption NOT count as the discriminator, per design.md
                // §32's explicit requirement.
                $this->Lexer->addSpecialPattern(
                    '<(?:met|wc)\s+(?=' . preg_quote($name, '/') . '(?:\s|>))(?=' . $token . '*\b' . preg_quote($attr, '/') . '\s*=)' . $token . '*>',
                    $mode,
                    'plugin_metcomponents_leaf',
                );
            }
        }
    }

    public function handle($match, $state, $pos, Doku_Handler $handler)
    {
        // $match looks like: <met figure src="img.png" caption="...">
        // or the legacy <wc figure ...> form - both accepted, see the
        // class-level comment. Strip whichever leading "<met "/"<wc "
        // prefix actually matched (a regex substitution, not a fixed
        // substr offset, since the two prefixes have different lengths)
        // and the trailing ">".
        [$name, $attrs] = metcomponents_component_manifest::splitTag($match);
        // Per-specific-open-container check - see
        // syntax/container.php's own handle()/isChildAllowed() comment
        // for the full reasoning. A leaf has no body/EXIT of its own
        // (nothing to push onto the combined open-scope stack), so this
        // is the only check it ever needs.
        $valid = metcomponents_component_manifest::isChildAllowed($handler, $name);
        return ['name' => $name, 'attrs' => $attrs, 'valid' => $valid];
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
        // container - see container.php's own render() comment on the
        // identical check for the full reasoning. A leaf has no inner
        // content of its own to preserve, so this simply drops it
        // entirely rather than emitting a component the manifest never
        // sanctioned for this specific nesting.
        //
        // Legacy-cached-instruction compatibility: an old cached
        // instruction compiled before handle() ever returned 'valid'
        // lacks the key entirely - defaulting a missing key to `true`
        // (rather than letting `$data['valid'] === false` read an
        // undefined array index directly) avoids both the PHP
        // undefined-key warning and any incorrect invalidation of markup
        // that predates isChildAllowed() ever being able to say
        // otherwise.
        if (($data['valid'] ?? true) === false) {
            return true;
        }

        // A metadata directive (`<met seo>`) renders nothing: the metadata
        // renderer recorded its attributes for the document head.
        if (!empty(metcomponents_component_manifest::entry((string) ($data['name'] ?? ''))['authoring']['metadata'])) {
            return true;
        }

        $parsedAttrs = metcomponents_component_manifest::parseAttrs($data['attrs']);
        if ($data['name'] === 'logo') {
            $renderer->doc .= metcomponents_component_manifest::logoHtml($parsedAttrs);
            return true;
        }

        $tag = metcomponents_component_manifest::outputTag($data['name']);
        if ($data['name'] === 'figure') {
            $parsedAttrs = metcomponents_component_manifest::withLocalImageSize($parsedAttrs);
            $width = $parsedAttrs['width'] ?? '';
            $parsedAttrs = metcomponents_component_manifest::withAutoSrcset(
                $parsedAttrs,
                preg_match('/^[1-9][0-9]{0,4}$/', $width) === 1 ? 'min(' . $width . 'px, 100vw)' : '100vw',
            );
        }
        $safeAttrs = metcomponents_component_manifest::buildSafeAttrString($data['name'], $parsedAttrs);

        $renderer->doc .= '<' . $tag . $safeAttrs . '>'
            . self::fallbackContent($data['name'], $parsedAttrs)
            . '</' . $tag . '>';
        return true;
    }

    /**
     * The image(s) an image leaf shows before it upgrades, and a figure's
     * caption/link text - see metcomponents_component_manifest::
     * fallbackImage() and fallbackText().
     *
     * @param array<string, string> $attrs
     */
    private static function fallbackContent(string $name, array $attrs): string
    {
        if ($name === 'figure') {
            return metcomponents_component_manifest::fallbackImageAndText('figure', $attrs);
        }
        if ($name === 'figure-grid' && isset($attrs['images'])) {
            return metcomponents_component_manifest::fallbackGridImages(
                metcomponents_component_manifest::sanitizeStructuredJsonUrls('images', $attrs['images']),
            );
        }
        return '';
    }
}

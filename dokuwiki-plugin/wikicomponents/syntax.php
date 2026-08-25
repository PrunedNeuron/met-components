<?php

use dokuwiki\Extension\SyntaxPlugin;

/**
 * Wiki-native shorthand for the component library. Instead of:
 *
 *   <html><wiki-figure src="img.png" caption="A cool figure" width="600"></wiki-figure></html>
 *
 * authors write:
 *
 *   <wc figure src="img.png" caption="A cool figure" width="600">
 *
 * which this plugin expands server-side into the real custom element tag.
 * No <html> block, no htmlok dependency for this specific use case.
 *
 * IMPORTANT: this is intentionally GENERIC. It does not know about "figure"
 * or "carousel" specifically - it takes whatever name follows `<wc `,
 * prefixes it with "wiki-", and passes every attribute straight through.
 * That means adding a new component on the JS side (a new *.element.ts
 * file, see the components repo) requires ZERO changes here. This file is
 * the only PHP you should ever need to touch for this whole system, and
 * realistically, never again after today.
 */
class syntax_plugin_wikicomponents extends SyntaxPlugin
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
        return 158;
    }

    public function connectTo($mode): void
    {
        // Quote-aware: matches ordinary tag content OR a complete
        // '...'/"..."-quoted span as a single unit, so a '>' character
        // INSIDE a quoted attribute value (e.g. caption="...<br>...", or
        // any other embedded HTML tag) does not get mistaken for the
        // tag's own closing '>'. The previous pattern, '<wc [^>]*>', had
        // no concept of quoting at all - it matched up to the very FIRST
        // '>' anywhere in the text, which happened to be the '>' inside
        // an embedded <br> long before the tag's real end, truncating
        // everything after it (the rest of the caption, every attribute
        // after it, and the tag's actual closing '>') into leftover text
        // that DokuWiki then tried to render as ordinary wiki syntax -
        // confirmed via DokuWiki's own real parsing pipeline, not
        // assumed: the truncated remainder's leading whitespace was even
        // being picked up by DokuWiki's OWN preformatted/code-block
        // syntax, exactly matching the reported "doesn't work" symptom.
        $this->Lexer->addSpecialPattern(
            '<wc\s+(?:[^\'">]|"[^"]*"|\'[^\']*\')*>',
            $mode,
            'plugin_wikicomponents',
        );
    }

    public function handle($match, $state, $pos, Doku_Handler $handler)
    {
        // $match looks like: <wc figure src="img.png" caption="...">
        $inner = trim(substr($match, 4, -1)); // strip "<wc " and trailing ">"
        [$name, $attrs] = array_pad(preg_split('/\s+/', $inner, 2), 2, '');
        return ['name' => $name, 'attrs' => $attrs];
    }

    public function render($format, Doku_Renderer $renderer, $data): bool
    {
        if ($format !== 'xhtml') {
            return false;
        }

        // Same trust model as the html/htmlok plugin you already use: only
        // people with edit rights on the page can write this syntax at all,
        // so this introduces no new privilege beyond what you already have.
        $tag = 'wiki-' . preg_replace('/[^a-z0-9-]/', '', strtolower($data['name']));

        $renderer->doc .= '<' . $tag . ' ' . $data['attrs'] . '></' . $tag . '>';
        return true;
    }
}

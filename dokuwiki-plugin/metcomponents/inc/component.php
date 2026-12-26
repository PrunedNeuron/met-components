<?php

// Polyfills for str_starts_with() and str_ends_with() (added to PHP core
// only in 8.0) - this file's own typed properties below (private static
// ?array $manifest, private static bool $loadAttempted) already require
// PHP 7.4 to parse at all, so 7.4 - not a looser "PHP 7.x" - is the real
// floor these polyfills extend runtime support down to. See
// docs/COMPATIBILITY.md for the full PHP/DokuWiki version matrix. Every
// syntax subcomponent (syntax/leaf.php, syntax/inline.php,
// syntax/container.php) loads this file, so it is the one place they
// need defining. DokuWiki itself does not provide them on releases that
// still run on PHP 7.4 ("Jack Jackrum" and earlier). Both follow the
// native functions exactly, including an empty needle matching any
// haystack.
if (!function_exists('str_starts_with')) {
    function str_starts_with($haystack, $needle) {
        // We use strncmp to safely and quickly compare the first N characters
        // (where N is the length of the needle) of the haystack.
        // A return value of 0 means the beginning of the haystack exactly matches the needle.
        return strncmp((string)$haystack, (string)$needle, strlen((string)$needle)) === 0;
    }
}
if (!function_exists('str_ends_with')) {
    function str_ends_with($haystack, $needle) {
        $needle = (string)$needle;
        return $needle === '' || substr((string)$haystack, -strlen($needle)) === $needle;
    }
}
if (!function_exists('str_contains')) {
    function str_contains($haystack, $needle) {
        return $needle === '' || strpos((string)$haystack, (string)$needle) !== false;
    }
}

/**
 * Shared parsing/security/manifest logic for every met-components DokuWiki
 * syntax class (syntax/leaf.php's block-leaf parser, syntax/inline.php,
 * syntax/container.php) - design.md's "one shared PHP helper" invariant
 * (implementation.md's "Move shared PHP parsing/security into one helper"
 * phase). Every syntax subcomponent calls into this one place rather than
 * each reimplementing attribute parsing, URL/srcset safety, escaping, or
 * manifest lookup separately - the architectural problem the original
 * single-class syntax.php never had (there was only ever one class to
 * begin with), reintroduced as a real risk the moment that one class
 * split into several, and closed here.
 *
 * Not a DokuWiki "helper plugin" (the formal `helper_plugin_X` extension
 * type, loaded via `$this->loadHelper()`) - a plain class manually
 * `require_once`'d by each syntax file. DokuWiki's own plugin autoloader
 * only recognizes specific file/class naming patterns for actual
 * extension types (syntax_plugin_*, action_plugin_*, ...); an arbitrary
 * shared class under inc/ was never going to be autoloaded by it either
 * way, so the formal helper-plugin mechanism (itself really just
 * `plugin_load()` plus a naming convention) would add indirection
 * without buying anything a plain require_once doesn't already give.
 */
require_once __DIR__ . '/image/dimensions.php';
require_once __DIR__ . '/image/load.php';
require_once __DIR__ . '/bibextract.php';
require_once __DIR__ . '/bibresolve.php';
require_once __DIR__ . '/citation.php';
require_once __DIR__ . '/project.php';

final class metcomponents_component_manifest
{
    /** Cached parsed manifest for this request - loaded at most once,
     * however many syntax subcomponents ask for it (typically 3-4 per
     * page render: the block-leaf, inline, and container classes each
     * need it during connectTo(), and render() may consult it again per
     * matched tag). */
    private static ?array $manifest = null;
    private static bool $loadAttempted = false;
    /** componentsByAuthoring() results, keyed "content|paragraph". */
    private static array $byAuthoring = [];
    /** securityCategoriesByAttribute() results, keyed by component name. */
    private static array $securityByComponent = [];
    /** canonicalValue()'s tables: component => attribute => alias => value. */
    private static array $aliasesByComponent = [];
    /** compileInlineCaptionBody()'s shorthand pattern ('' when there are no inline components). */
    private static ?string $captionShorthandPattern = null;
    /** Per-renderer bibliography defaults while its direct references render. */
    private static array $bibliographyPresentation = [];

    /** @param array<string, string> $attrs */
    public static function pushBibliographyPresentation(Doku_Renderer $renderer, array $attrs): void
    {
        self::$bibliographyPresentation[spl_object_id($renderer)][] = $attrs;
    }

    public static function popBibliographyPresentation(Doku_Renderer $renderer): void
    {
        $id = spl_object_id($renderer);
        array_pop(self::$bibliographyPresentation[$id]);
        if (self::$bibliographyPresentation[$id] === []) {
            unset(self::$bibliographyPresentation[$id]);
        }
    }

    /** @return array{contentSource: string, authorStyle: string, authorConjunction: string, containerStyle: string, titleStyle: string, doiStyle: string, extract: string} */
    public static function referencePresentation(Doku_Renderer $renderer, array $attrs): array
    {
        $stack = self::$bibliographyPresentation[spl_object_id($renderer)] ?? [];
        return self::presentationOf($attrs, $stack === [] ? [] : $stack[count($stack) - 1]);
    }

    /**
     * How a reference is read and shown: its own attributes, then its
     * bibliography's ($parent), then the site's and the built-in defaults.
     */
    public static function presentationOf(array $attrs, array $parent): array
    {
        // Precedence for every setting: the reference, its bibliography,
        // the site's runtime config (conf/metcomponents.json), the built-in
        // default (bibrules.json presentationDefaults, shared with the
        // client). An invalid value falls through to the next level.
        // A named profile (bibliographyProfiles.json "formats") sits just
        // below the explicit settings of the level that names it.
        $defaults = metcomponents_bibextract::rules()['presentationDefaults'] ?? [];
        $formats = metcomponents_bibextract::rules()['formats'] ?? [];
        $profiled = static function ($name, string $prop) use ($formats) {
            // A former name ("apa") resolves to its profile ("surname-ampersand").
            if (is_string($name) && is_string($formats['$aliases'][$name] ?? null) && $name[0] !== '$') {
                $name = $formats['$aliases'][$name];
            }
            return is_string($name) && $name !== '' && $name[0] !== '$' && is_array($formats[$name] ?? null) ? ($formats[$name][$prop] ?? null) : null;
        };
        $pick = static function (string $key, string $prop, array $allowed) use ($attrs, $parent, $defaults, $profiled): string {
            $candidates = [
                $attrs[$key] ?? null, $profiled($attrs['profile'] ?? null, $prop),
                $parent[$key] ?? null, $profiled($parent['profile'] ?? null, $prop),
                self::siteBibliographyDefault($prop, ''), $profiled(self::siteBibliographyDefault('profile', ''), $prop),
            ];
            foreach ($candidates as $value) {
                if (is_string($value) && in_array($value, $allowed, true)) {
                    return $value;
                }
            }
            return (string) ($defaults[$prop] ?? $allowed[0]);
        };
        return [
            'contentSource' => $pick('content-source', 'contentSource', ['generated', 'auto', 'manual', 'enhanced']),
            'authorStyle' => $pick('author-style', 'authorStyle', ['meteo', 'surname-first', 'initials-first', 'full-name']),
            'authorConjunction' => $pick('author-conjunction', 'authorConjunction', ['and', 'ampersand', 'none']),
            'containerStyle' => $pick('container-style', 'containerStyle', ['italic', 'plain', 'bold']),
            'titleStyle' => $pick('title-style', 'titleStyle', ['plain', 'italic', 'quoted']),
            'doiStyle' => $pick('doi-style', 'doiStyle', ['url', 'doi', 'label', 'identifier', 'link', 'none']),
            'linkTarget' => $pick('link-target', 'linkTarget', ['new-tab', 'same-tab']),
            'extract' => $pick('extract', 'extract', metcomponents_bibextract::MODES),
            // Never a site default: what a list holds is the list's to say.
            'typeHint' => metcomponents_bibresolve::resolveTypeHint($attrs['type-hint'] ?? null)
                ?? metcomponents_bibresolve::resolveTypeHint($parent['type-hint'] ?? null) ?? '',
        ];
    }

    /** A `components.bibliography` default from the site's runtime config
     * (properties sit directly under the component, as the schema has it). */
    private static ?array $siteBibliographyDefaults = null;

    public static function siteBibliographyDefault(string $prop, string $fallback): string
    {
        if (self::$siteBibliographyDefaults === null) {
            self::$siteBibliographyDefaults = [];
            $path = DOKU_INC . 'conf/metcomponents.json';
            if (is_readable($path)) {
                $config = json_decode((string) file_get_contents($path), true);
                $defaults = $config['components']['bibliography'] ?? null;
                if (is_array($defaults)) {
                    self::$siteBibliographyDefaults = $defaults;
                }
            }
        }
        $value = self::$siteBibliographyDefaults[$prop] ?? null;
        return is_string($value) ? $value : $fallback;
    }

    /** One attribute-list token of a `<met NAME ...>` opening tag: any
     * character but a quote or `>`, or a whole quoted value (which may
     * contain `>`). Shared by every syntax mode's entry pattern. */
    public const TAG_TOKEN = '(?:[^\'">]|"(?:[^"<]|<(?:met|wc)\s[^<>]*>|<(?!(?:met|wc)\s[^<>]*>))*"|\'(?:[^\'<]|<(?:met|wc)\s[^<>]*>|<(?!(?:met|wc)\s[^<>]*>))*\')';

    /** Schema version this PHP consumer understands - see
     * scripts/generate-component-manifest.mjs's own SCHEMA_VERSION.
     * Bumped only if the manifest's shape changes in a way this class's
     * reader would misinterpret; a mismatch (or any other structural
     * problem) falls back to self::builtInFallback() rather than
     * crashing or trusting a shape it doesn't actually understand. */
    private const SUPPORTED_SCHEMA_VERSION = 1;

    /**
     * Loads dokuwiki-plugin/metcomponents/dist/component-manifest.json
     * (the build artifact scripts/generate-component-manifest.mjs
     * writes - see that script's own header comment), validated and
     * cached. Falls back to a small built-in known-component set - not
     * an empty/broken state - if the file is missing, unreadable, not
     * valid JSON, or fails schemaVersion validation, per design.md §50:
     * "the plugin fails safely with the built-in known component set
     * rather than emitting arbitrary unvalidated elements." This can
     * genuinely happen (a JS-only deploy step that updates dist/ without
     * this PHP file changing at all is exactly the point of the manifest
     * living in dist/ rather than being hand-copied - see design.md
     * §50 - but a partial/interrupted rsync could transiently leave
     * dist/ inconsistent) and must never turn into "every <met ...> tag
     * on the site silently stops rendering, or worse, starts rendering
     * unvalidated."
     */
    public static function load(): array
    {
        if (self::$loadAttempted) {
            return self::$manifest;
        }
        self::$loadAttempted = true;

        // The fallback is stored too, so a missing/corrupt manifest does not
        // rebuild it on every one of the many later lookups.
        $path = __DIR__ . '/../dist/component-manifest.json';
        $raw = is_readable($path) ? file_get_contents($path) : false;
        $data = $raw === false ? null : json_decode($raw, true);
        if (
            !is_array($data)
            || ($data['schemaVersion'] ?? null) !== self::SUPPORTED_SCHEMA_VERSION
            || !is_array($data['components'] ?? null)
        ) {
            $data = self::builtInFallback();
        }

        return self::$manifest = $data;
    }

    /**
     * The safety net for a missing/corrupt manifest - deliberately only
     * the CURRENT known components (figure, figure-grid, math) with just
     * enough per-attribute security data (image-url/navigation-url/
     * srcset categories) to keep render() filtering exactly as
     * conservatively as it always has; every other attribute's security
     * category is simply omitted here, which self::securityCategory()
     * treats as "no special handling" (still on*-stripped and
     * htmlspecialchars()-escaped, same generic safety net as any other
     * plain attribute) - identical to today's pre-manifest behavior for
     * everything except the URL-bearing attributes this fallback
     * explicitly protects.
     */
    private static function builtInFallback(): array
    {
        return [
            'schemaVersion' => self::SUPPORTED_SCHEMA_VERSION,
            'components' => [
                'figure' => [
                    'tag' => 'met-figure',
                    'aliases' => ['wiki-figure'],
                    'authoring' => ['content' => 'leaf', 'paragraph' => 'block'],
                    'attributes' => [
                        'src' => ['attribute' => 'src', 'kind' => 'string', 'security' => 'image-url'],
                        'fullSrc' => ['attribute' => 'full-src', 'kind' => 'string', 'security' => 'image-url'],
                        'href' => ['attribute' => 'href', 'kind' => 'string', 'security' => 'navigation-url'],
                        'srcset' => ['attribute' => 'srcset', 'kind' => 'string', 'security' => 'srcset'],
                    ],
                ],
                'figure-grid' => [
                    'tag' => 'met-figure-grid',
                    'aliases' => ['wiki-figure-grid'],
                    'authoring' => [
                        'content' => 'components',
                        'paragraph' => 'block',
                        'legacyLeafWhenAttributes' => ['images'],
                        // Kept in sync with figure-grid.contract.ts's own
                        // honest self-nesting declaration - now that
                        // isChildAllowed() no longer has a universal
                        // same-name bypass, a stale fallback here would
                        // silently regress FigureGrid's own already-
                        // supported self-nesting whenever the generated
                        // manifest is missing/corrupt.
                        'allowedChildren' => ['figure', 'figure-grid'],
                    ],
                    'attributes' => [],
                ],
                'math' => [
                    'tag' => 'met-math',
                    'aliases' => ['wiki-math'],
                    'authoring' => ['content' => 'leaf', 'paragraph' => 'normal'],
                    'attributes' => [],
                ],
            ],
        ];
    }

    /** All manifest component entries whose authoring content/paragraph
     * match the given pair, keyed by component name (e.g. "figure"). */
    public static function componentsByAuthoring(string $content, string $paragraph): array
    {
        // Called by every syntax mode's connectTo() for every accepting
        // parser mode, and per rendered figure caption - the manifest never
        // changes within a request.
        $key = $content . '|' . $paragraph;
        if (isset(self::$byAuthoring[$key])) {
            return self::$byAuthoring[$key];
        }
        $result = [];
        foreach (self::load()['components'] as $name => $entry) {
            if (
                ($entry['authoring']['content'] ?? null) === $content
                && ($entry['authoring']['paragraph'] ?? null) === $paragraph
            ) {
                $result[$name] = $entry;
            }
        }
        return self::$byAuthoring[$key] = $result;
    }

    /** One component's manifest entry, or null if the manifest does not
     * know it. */
    public static function entry(string $name): ?array
    {
        return self::load()['components'][$name] ?? null;
    }

    /** The native HTML tag a component compiles to (`thead` for
     * `table-head`), or null for an ordinary `met-<name>` custom element. */
    public static function nativeElement(string $name): ?string
    {
        $element = self::entry($name)['authoring']['element'] ?? null;
        return is_string($element) && preg_match('/^[a-z][a-z0-9]*$/', $element) ? $element : null;
    }

    /** True if an instance that is not a legal child of its container must
     * have its whole subtree discarded (rather than just its own tag
     * dropped) - see the contract's `onInvalid`. */
    public static function suppressesWhenInvalid(string $name): bool
    {
        return (self::entry($name)['authoring']['onInvalid'] ?? 'unwrap') === 'suppress';
    }

    /** Components that have a second, "composed" authoring form chosen by
     * their first child (see the contract's `composedWhenFirstChild`),
     * keyed by name. */
    public static function composedComponents(): array
    {
        $result = [];
        foreach (self::load()['components'] as $name => $entry) {
            if (!empty($entry['authoring']['composedWhenFirstChild'])) {
                $result[$name] = $entry;
            }
        }
        return $result;
    }

    /** Regex alternation (unanchored, no delimiters) of the component
     * names that select a component's composed form. */
    public static function composedFirstChildAlternation(string $name): string
    {
        $names = self::entry($name)['authoring']['composedWhenFirstChild'] ?? [];
        return implode('|', array_map(static fn($n) => preg_quote($n, '/'), $names));
    }

    /** True for a container whose content is strictly structural: stray
     * prose inside it is dropped and reported rather than silently
     * discarded. */
    public static function isStrictContainer(string $name): bool
    {
        $authoring = self::entry($name)['authoring'] ?? [];
        return ($authoring['onInvalid'] ?? 'unwrap') === 'suppress'
            || !empty($authoring['composedWhenFirstChild']);
    }

    /** Developer-facing explanation (placed in an HTML comment) for why an
     * instance was dropped, built only from manifest data - never from
     * authored text. */
    public static function invalidReason(string $name): string
    {
        $parents = self::entry($name)['authoring']['allowedParents'] ?? [];
        $label = preg_replace('/[^a-z0-9-]/', '', strtolower($name));
        if ($parents !== []) {
            $list = implode(', ', array_map(static fn($p) => '"met ' . $p . '"', $parents));
            $hint = '';
            foreach ($parents as $parent) {
                if (!empty(self::entry($parent)['authoring']['composedWhenFirstChild'])) {
                    $hint = ' (a "met ' . $parent . '" only accepts these parts when its first child is one,'
                        . ' and the parts cannot be mixed with DokuWiki table syntax.)';
                    break;
                }
            }
            return '"met ' . $label . '" ignored: it is only allowed directly inside ' . $list . '.' . $hint;
        }
        return '"met ' . $label . '" ignored: it is not allowed here.';
    }

    /** Writes a developer diagnostic as an HTML comment. The text is
     * sanitized so it can never terminate the comment. */
    public static function diagnostic(string $text): string
    {
        $text = str_replace(['--', '>', '<'], ['- -', ')', '('], $text);
        return '<!-- met-components: ' . $text . ' -->';
    }

    /** Run-time-only stack of buffers saved by beginBuffer() - see below. */
    private static array $bufferStack = [];

    /**
     * Starts capturing everything rendered until endBuffer(): swaps
     * `$renderer->doc` out for an empty string. Used by a composed table
     * so the whole table can be replaced by a diagnostic if it turns out
     * to lack a required child (known only at its closing tag).
     */
    public static function beginBuffer(Doku_Renderer $renderer): void
    {
        self::$bufferStack[] = $renderer->doc;
        $renderer->doc = '';
    }

    /** Restores the buffer saved by beginBuffer(): appends the captured
     * output if `$keep`, otherwise the diagnostic `$note` instead. */
    public static function endBuffer(Doku_Renderer $renderer, bool $keep, string $note): void
    {
        self::endBufferWith($renderer, static fn(string $captured): string => $keep ? $captured : self::diagnostic($note));
    }

    /** Restores the buffer saved by beginBuffer(), appending `$emit` of
     * the captured output. */
    public static function endBufferWith(Doku_Renderer $renderer, callable $emit): void
    {
        $captured = $renderer->doc;
        $renderer->doc = array_pop(self::$bufferStack) ?? '';
        $renderer->doc .= $emit($captured);
    }

    /**
     * The DokuWiki syntax-mode name that implements a given
     * (content, paragraph) authoring shape - `syntax/leaf.php`
     * (`plugin_metcomponents_leaf`) for leaf/block, `syntax/inline.php`
     * (`plugin_metcomponents_inline`) for leaf/normal,
     * `syntax/container.php` (`plugin_metcomponents_container`) for
     * components/block, `syntax/rich.php` (`plugin_metcomponents_rich`)
     * for rich/block - a single atomic tag+body+`</met>` match, compiled
     * server-side into the same canonical `caption` attribute a compact
     * caption="..." authoring form already uses, never emitted as live
     * page HTML (see that file's own header comment on why paragraph is
     * "block", matching leaf.php's own choice, rather than the "stack" a
     * genuine container would use - confirmed empirically that only this
     * shape reliably avoids DokuWiki auto-wrapping the captured body in a
     * stray `<p>`), and `syntax/flow.php` (`plugin_metcomponents_flow`)
     * for flow/stack - a genuine ENTER/(real sub-parsed DokuWiki flow
     * content)/EXIT container, unlike `rich`'s one atomic capture, that
     * DOES use `paragraph: "stack"` (see that file's own header comment
     * for why `"stack"`, not `"block"`, is the correct choice here -
     * confirmed empirically via `dokuwiki\Parsing\Handler\Block::process()`
     * that this is unrelated to the `rich`/`stack` combination that failed
     * for an entirely different reason). `null` for any other shape no PHP
     * class implements yet.
     *
     * This mapping is itself necessarily hardcoded - DokuWiki fundamentally
     * requires one real PHP class per Lexer-registerable content/paragraph
     * shape, so a genuinely new SHAPE (not just a new component using an
     * existing one) always needs a new PHP file regardless of anything the
     * manifest could express. What this function exists to avoid is a
     * SEPARATE, independent hardcoding: which manifest-declared COMPONENTS
     * use which shape is manifest data already, so callers resolve a
     * component name to its owning mode through this + `self::load()`
     * rather than also hand-listing component names again (see
     * `nestableModesFor()` below, `syntax/container.php`'s own former
     * `NESTABLE_MODES` constant this replaces).
     */
    private static function modeNameForAuthoring(string $content, string $paragraph): ?string
    {
        if ($content === 'leaf' && $paragraph === 'block') {
            return 'plugin_metcomponents_leaf';
        }
        if ($content === 'leaf' && $paragraph === 'normal') {
            return 'plugin_metcomponents_inline';
        }
        if ($content === 'components' && $paragraph === 'block') {
            return 'plugin_metcomponents_container';
        }
        if ($content === 'rich' && $paragraph === 'block') {
            return 'plugin_metcomponents_rich';
        }
        if ($content === 'flow' && $paragraph === 'stack') {
            return 'plugin_metcomponents_flow';
        }
        if ($content === 'phrasing' && $paragraph === 'block') {
            return 'plugin_metcomponents_cell';
        }
        return null;
    }

    /**
     * Resolves a list of manifest component NAMES (e.g. a
     * `components/block` entry's own `authoring.allowedChildren`) to the
     * DokuWiki mode names that actually implement them, deduplicated - the
     * generic replacement for `syntax/container.php`'s own former
     * hardcoded `NESTABLE_MODES` list. A child name the manifest doesn't
     * recognize, or whose authoring shape has no implementing mode yet
     * (`modeNameForAuthoring()` returns `null`), is silently skipped
     * rather than treated as an error - a manifest built from a future
     * contract this PHP version doesn't fully understand yet should
     * degrade, not crash the parser (this project's established
     * fail-safe policy - see `load()`'s own comment).
     */
    public static function nestableModesFor(array $childComponentNames): array
    {
        $components = self::load()['components'];
        $modes = [];
        foreach ($childComponentNames as $name) {
            $entry = $components[$name] ?? null;
            if ($entry === null) {
                continue;
            }
            $mode = self::modeNameForAuthoring(
                $entry['authoring']['content'] ?? '',
                $entry['authoring']['paragraph'] ?? '',
            );
            if ($mode !== null && !in_array($mode, $modes, true)) {
                $modes[] = $mode;
            }
            // A figure may also be written with a body caption
            // (`<met figure ...>caption</met>`, syntax/figurecaption.php).
            if ($name === 'figure' && !in_array('plugin_metcomponents_figurecaption', $modes, true)) {
                $modes[] = 'plugin_metcomponents_figurecaption';
            }
        }
        return $modes;
    }

    /** Shared status-bag key for the combined open-scope stack that both
     * syntax/container.php ("components"-content containers) and
     * syntax/flow.php ("flow"-content containers) push a frame onto at
     * their own ENTER and pop at their own EXIT, alongside each class's
     * own separately-keyed stack (which each still needs unchanged, for
     * its own name/exit matching and, for flow.php, its heading-section
     * isolation bookkeeping).
     *
     * `nestableModes()`/`accepts()` (container.php) validate only that
     * SOME manifest container allows a given child mode to nest AT ALL -
     * a real gap when several containers share this one PHP mode/class,
     * since a child valid for one container's own `allowedChildren`
     * (e.g. Figure under FigureGrid) is accepted just as readily nested
     * under a DIFFERENT container whose own `allowedChildren` never
     * actually names it (e.g. Figure directly under CardGrid, whose real
     * `allowedChildren` is only `["card"]`). Enforcing the SPECIFIC
     * currently-open container's own list needs to know, at
     * handle()-time, exactly which container is immediately/nearest
     * enclosing a given tag - which requires the two content models'
     * stacks to be considered together, in one combined open/close
     * order, not read independently: a leaf nested inside a `flow`
     * container (e.g. `<met figure>` inside a `<met card-section>`,
     * itself nested inside a `<met card>`) must NOT be checked against
     * the flow container's own more-distant "components" ancestor at
     * all - `flow` content is deliberately unrestricted (see flow.php's
     * own header comment, "flow doesn't use allowedChildren") - only
     * against its own truly nearest enclosing scope, whichever kind that
     * is. This combined stack is exactly what answers "what, and of
     * which kind, is nearest" - each class's own pre-existing stack
     * cannot, since it only ever sees frames of its own kind.
     */
    private const OPEN_SCOPE_STACK_KEY = 'metcomponents_open_scope_stack';

    /** Pushes one frame onto the combined open-scope stack - called by
     * container.php/flow.php's own ENTER handling, after this SAME
     * frame's own validity as a child of whatever was already open has
     * been decided via isChildAllowed() below (which must be called
     * BEFORE this, so it still sees only the parent's frame on top).
     * $valid records that same decision on the frame itself - see
     * isChildAllowed()'s own comment for why a frame that isn't valid
     * can never be a legitimate validation scope for ITS OWN children
     * either, since it will not exist in the rendered output at all.
     *
     * Also computes two derived fields, from the PRE-push top-of-stack:
     * - 'suppressed': true if this frame itself is invalid, OR its own
     *   parent frame is already suppressed (suppression is inherited
     *   down the whole subtree once started - see beginRenderSuppression()
     *   below for why).
     * - 'suppressionStartedHere': true only when THIS frame is the one
     *   that first became suppressed (invalid, with a parent that was
     *   not already suppressed) - by construction this can only be true
     *   when $valid is false, since a valid frame can only inherit
     *   'suppressed' from its parent, never originate it. Used by
     *   flow.php's own render() to know exactly where to swap
     *   $renderer->doc out and back in - see beginRenderSuppression()'s
     *   own comment for the full mechanism.
     *
     * Returns the freshly-pushed frame's own 'suppressionStartedHere'
     * value directly, so a caller (flow.php's own handle()) can carry it
     * into its own returned render data without needing to know anything
     * about this stack's internal frame shape. */
    public static function pushOpenScope(Doku_Handler $handler, string $name, string $kind, bool $valid, bool $suppresses = true): bool
    {
        $stack = $handler->getStatus(self::OPEN_SCOPE_STACK_KEY) ?? [];
        $parentSuppressed = $stack !== [] && $stack[count($stack) - 1]['suppressed'];
        // Only an invalid frame whose renderer actually buffers (and
        // discards) its subtree counts as suppressed. An invalid container
        // that merely "unwraps" (its content still renders) must not mark
        // its descendants suppressed - a suppress-policy part nested
        // inside it has to start its own buffer.
        $suppressed = (!$valid && $suppresses) || $parentSuppressed;
        $suppressionStartedHere = $suppressed && !$parentSuppressed;
        $stack[] = [
            'name' => $name,
            'kind' => $kind,
            'valid' => $valid,
            'suppressed' => $suppressed,
            'suppressionStartedHere' => $suppressionStartedHere,
        ];
        $handler->setStatus(self::OPEN_SCOPE_STACK_KEY, $stack);
        return $suppressionStartedHere;
    }

    /** Pops the combined open-scope stack - called by container.php/
     * flow.php's own EXIT handling, symmetric with pushOpenScope() above. */
    public static function popOpenScope(Doku_Handler $handler): void
    {
        $stack = $handler->getStatus(self::OPEN_SCOPE_STACK_KEY) ?? [];
        array_pop($stack);
        $handler->setStatus(self::OPEN_SCOPE_STACK_KEY, $stack);
    }

    /**
     * Whether $childName may legally open/appear as a direct child of
     * whatever is currently nearest-enclosing on the combined open-scope
     * stack, per that specific container's own manifest
     * `authoring.allowedChildren` - see OPEN_SCOPE_STACK_KEY's own
     * comment for the full reasoning. Must be called BEFORE the child's
     * own frame (if any) is pushed via pushOpenScope() above, so this
     * still sees only the parent.
     *
     * Walks the stack from the top, SKIPPING any frame marked invalid -
     * an invalid frame will not exist in the rendered output at all
     * (container.php's/flow.php's own render() drops just that wrapper
     * tag), so it can never be a legitimate validation scope for its own
     * children either. Without this, `<met card-grid><met figure-grid>
     * <met figure ...></met></met></met>` would validate the inner
     * Figure against figure-grid's own allowedChildren (passes) even
     * though figure-grid itself is invalid under card-grid and gets
     * dropped at render time - the EFFECTIVE rendered relationship is
     * Figure directly under CardGrid, exactly what CardGrid's own
     * allowedChildren forbids. Self-consistent by construction: every
     * frame's own `valid` flag was itself computed by an earlier call to
     * this same function (against whatever frames were open at the
     * time), so a chain of several consecutive invalid wrappers is
     * walked through correctly with no separate pass needed.
     *
     * Unrestricted (returns true) once the walk reaches document top
     * level (no valid enclosing met-component container left at all) or
     * a valid `flow`-kind scope (deliberately unrestricted by design -
     * see flow.php's own header comment), and if the nearest valid
     * container's own manifest entry is missing or declares no
     * `allowedChildren` at all (fails OPEN the same way `load()`'s own
     * missing/corrupt-manifest fallback does - a manifest this PHP
     * version doesn't fully understand yet should degrade to today's
     * pre-existing behavior, never start rejecting markup it previously
     * accepted).
     */
    public static function isChildAllowed(Doku_Handler $handler, string $childName): bool
    {
        $stack = $handler->getStatus(self::OPEN_SCOPE_STACK_KEY) ?? [];
        // A component that declares `allowedParents` (a table part) is
        // only ever legal directly inside one of them, and that parent
        // must be a "components" container - never a `flow` scope (which
        // is otherwise unrestricted), never document top level. The
        // parent's own `allowedChildren` is still enforced below.
        $allowedParents = self::entry($childName)['authoring']['allowedParents'] ?? null;
        if ($allowedParents !== null) {
            $parent = null;
            for ($i = count($stack) - 1; $i >= 0; $i--) {
                if ($stack[$i]['valid']) {
                    $parent = $stack[$i];
                    break;
                }
            }
            if ($parent === null
                || $parent['kind'] !== 'components'
                || !in_array($parent['name'], $allowedParents, true)) {
                return false;
            }
        }
        for ($i = count($stack) - 1; $i >= 0; $i--) {
            $frame = $stack[$i];
            if (!$frame['valid']) {
                continue;
            }
            if ($frame['kind'] !== 'components') {
                return true;
            }
            // NOTE: self-nesting is deliberately NOT unconditionally
            // allowed here. container.php's own mode-level guarantee
            // (self::OWN_MODE unconditionally included in nestableModes())
            // is about the PHP Lexer mode accepting itself recursively -
            // needed because different components sharing that one mode
            // legitimately nest - but actual per-instance component
            // legality is a manifest decision, not a property of the
            // mechanism. A component that genuinely supports self-nesting
            // (e.g. FigureGrid) declares that honestly in its own
            // `allowedChildren` (see figure-grid.contract.ts) instead.
            $entry = self::load()['components'][$frame['name']] ?? null;
            $allowed = $entry['authoring']['allowedChildren'] ?? null;
            if ($allowed === null) {
                return true;
            }
            return in_array($childName, $allowed, true);
        }
        return true;
    }

    /**
     * Whether the combined open-scope stack's own nearest-enclosing frame
     * is itself valid (or the stack is empty - top level, always
     * "valid") - true if nothing here needs suppressing, false if the
     * immediately-enclosing scope is an invalid wrapper about to be
     * dropped from the rendered output. Used by flow.php's own
     * DOKU_LEXER_UNMATCHED handling to suppress loose prose that would
     * otherwise flatten directly into whatever the invalid wrapper's own
     * nearest VALID ancestor turns out to be (see isChildAllowed()'s own
     * comment) once that wrapper disappears - "flattening arbitrary prose
     * into a components-only parent" is exactly as structurally invalid
     * as a stray nested component would be there. Deliberately checks
     * only the IMMEDIATE top frame (not a walked-past-invalid frame the
     * way isChildAllowed() does) - this only ever needs to know whether
     * the text being emitted RIGHT NOW belongs to a wrapper that is
     * itself being dropped, not what its own effective ancestor is.
     */
    public static function isCurrentScopeValid(Doku_Handler $handler): bool
    {
        $stack = $handler->getStatus(self::OPEN_SCOPE_STACK_KEY) ?? [];
        if ($stack === []) {
            return true;
        }
        return (bool) $stack[count($stack) - 1]['valid'];
    }

    /** The syntax classes whose scopes can open a render buffer. */
    public const SCOPE_PLUGINS = ['metcomponents_flow', 'metcomponents_container', 'metcomponents_cell'];

    /**
     * Closes, at the end of the document, every scope whose renderer opened a
     * render buffer but that DokuWiki never closed.
     *
     * DokuWiki runs an unclosed container to the end of the input WITHOUT an
     * EXIT instruction. Most components don't care, but a scope that swaps
     * `$renderer->doc` for a scratch buffer on ENTER (an invalid
     * `onInvalid: "suppress"` part, an invalid flow wrapper, a composed table
     * held back until its closing tag) would never restore it, throwing away
     * everything rendered before it. Called from action.php on
     * `PARSER_HANDLER_DONE` - `Handler::finalize()`, before the document
     * start/end instructions are added, so the repaired list is what gets
     * cached. Pairs our ENTER/EXIT instructions on a stack and appends a
     * synthetic EXIT (innermost first, built from the ENTER's own data) for
     * each ENTER left open that opened a buffer. Scopes that open no buffer
     * are left exactly as they were.
     *
     * @param array $calls the handler's final instruction list
     */
    public static function repairUnclosedScopes(array &$calls): void
    {
        $open = [];
        foreach ($calls as $call) {
            if (($call[0] ?? null) !== 'plugin') {
                continue;
            }
            [$plugin, $data, $state] = $call[1] + [null, [], null];
            if (!in_array($plugin, self::SCOPE_PLUGINS, true) || !is_array($data)) {
                continue;
            }
            if ($state === DOKU_LEXER_ENTER) {
                if ($open !== [] && ($data['valid'] ?? true)) {
                    $open[count($open) - 1]['seen'][$data['name'] ?? ''] = true;
                }
                $open[] = ['plugin' => $plugin, 'data' => $data, 'seen' => []];
            } elseif ($state === DOKU_LEXER_EXIT) {
                array_pop($open);
            }
        }
        if ($open === []) {
            return;
        }

        $last = end($calls);
        $pos = is_array($last) ? ($last[2] ?? 0) : 0;
        foreach (array_reverse($open) as $frame) {
            $data = $frame['data'];
            $name = (string) ($data['name'] ?? '');
            $valid = (bool) ($data['valid'] ?? true);
            $suppressionStarted = (bool) ($data['suppressionStartedHere'] ?? false);
            $composedHost = $frame['plugin'] === 'metcomponents_container'
                && $valid
                && !empty(self::entry($name)['authoring']['composedWhenFirstChild']);
            // An `ignored` tab swaps the render buffer out at its ENTER
            // (syntax/flow.php); left unclosed at EOF it needs its EXIT just
            // as much, or everything before it would be lost.
            $ignored = $valid && !empty($data['ignored']);
            if (!$suppressionStarted && !$composedHost && !$ignored) {
                continue;
            }

            $exit = [
                'state' => DOKU_LEXER_EXIT,
                'name' => $name,
                'valid' => $valid,
                'suppressionStartedHere' => $suppressionStarted,
                'ignored' => $ignored,
            ];
            if ($frame['plugin'] === 'metcomponents_container') {
                $exit['complete'] = self::hasRequiredChildren($name, $frame['seen'] ?? []);
            } elseif ($frame['plugin'] === 'metcomponents_cell') {
                $exit['tag'] = $data['tag'] ?? 'td';
            }
            $calls[] = ['plugin', [$frame['plugin'], $exit, DOKU_LEXER_EXIT, ''], $pos];
        }
    }

    /**
     * A bibliography's DokuWiki lists, as references (bibliography
     * `ingest`, default `auto`). Runs on the finished instruction list
     * (PARSER_HANDLER_DONE), so the instruction ranges are canonical and
     * every later reader - the page render, the metadata render, the
     * structured data - sees ordinary `<met reference>` instructions.
     *
     * Each item of a list written directly inside a valid bibliography
     * becomes a reference whose body is the item's own inline
     * instructions (the same body pieces an authored `<met reference>`
     * gets). An item holding a nested list or a component is not a plain
     * entry: it is kept as authored, in a list of its own, in place. An
     * ingested item is anonymous: its anchor is `ref-` and the body
     * fingerprint (referenceBody.ts bodyFingerprint()), with `-2`, `-3`...
     * for repeated text - unique across the page, and the same on every
     * render. A list directly inside any other container is removed, as
     * the stray text it was before lists were accepted there. The docs
     * compiler mirrors this (compile.ts bibliographyLists()).
     *
     * @param array $calls the handler's final instruction list
     */
    public static function ingestBibliographyLists(array &$calls): void
    {
        // Every id the page already uses: any component's (a reference, a
        // figure, a table, a tab...) and a heading's, so a generated anchor
        // never takes one.
        $taken = self::usedIds($calls);
        self::$nextSuffix = [];
        $out = [];
        $open = [];
        $count = count($calls);
        for ($i = 0; $i < $count; $i++) {
            $call = $calls[$i];
            if (($call[0] ?? null) === 'plugin' && in_array($call[1][0] ?? null, self::SCOPE_PLUGINS, true) && is_array($call[1][1] ?? null)) {
                $data = $call[1][1];
                if (($data['state'] ?? null) === DOKU_LEXER_ENTER) {
                    $open[] = ['plugin' => $call[1][0], 'name' => (string) ($data['name'] ?? ''), 'valid' => (bool) ($data['valid'] ?? true),
                        'ingest' => strtolower(trim(self::parseAttrs((string) ($data['attrs'] ?? ''))['ingest'] ?? 'auto')) !== 'off'];
                } elseif (($data['state'] ?? null) === DOKU_LEXER_EXIT) {
                    array_pop($open);
                }
                $out[] = $call;
                continue;
            }
            if (!in_array($call[0] ?? null, ['listu_open', 'listo_open'], true) || $open === []
                || $open[count($open) - 1]['plugin'] !== 'metcomponents_container') {
                $out[] = $call;
                continue;
            }
            // A whole list, directly inside a components container.
            $kind = substr((string) $call[0], 0, 5);
            $depth = 0;
            $end = $i;
            for ($j = $i; $j < $count; $j++) {
                $name = (string) ($calls[$j][0] ?? '');
                if ($name === 'listu_open' || $name === 'listo_open') {
                    $depth++;
                } elseif ($name === 'listu_close' || $name === 'listo_close') {
                    $depth--;
                    if ($depth === 0) {
                        $end = $j;
                        break;
                    }
                }
            }
            $frame = $open[count($open) - 1];
            $list = array_slice($calls, $i, $end - $i + 1);
            $i = $end;
            if ($frame['name'] !== 'bibliography') {
                continue;
            }
            if (!$frame['valid'] || !$frame['ingest']) {
                array_push($out, ...$list);
                continue;
            }
            array_push($out, ...self::ingestList($list, $kind, $taken));
        }
        $calls = $out;
    }

    /** @return array<string, true> every id a page's components and headings use */
    public static function usedIds(array $calls): array
    {
        $ids = [];
        $headings = [];
        foreach ($calls as $call) {
            if (($call[0] ?? null) === 'plugin' && is_array($call[1][1] ?? null) && ($call[1][1]['state'] ?? DOKU_LEXER_ENTER) === DOKU_LEXER_ENTER) {
                $id = trim(self::parseAttrs((string) ($call[1][1]['attrs'] ?? ''))['id'] ?? '');
                if ($id !== '') {
                    $ids[$id] = true;
                }
            } elseif (($call[0] ?? null) === 'header' && is_string($call[1][0] ?? null)) {
                $ids[sectionID($call[1][0], $headings)] = true;
            }
        }
        return $ids;
    }

    /** The attribute that names a component a cross-reference can point at (Xref.tsx NAME_ATTRIBUTES). */
    private const XREF_NAMES = [
        'figure' => 'title',
        'figure-grid' => 'title',
        'table' => 'title',
        'tab' => 'label',
        'bibliography' => 'label',
        'project-section' => 'heading',
        'project-body' => 'heading',
        'project-references' => 'heading',
    ];

    /** The short forms of running text (Xref.tsx SHORT_FORMS). */
    private const XREF_SHORT_FORMS = [
        '/^Figures\s+/' => 'Figs. ',
        '/^Figure\s+/' => 'Fig. ',
        '/^Equations\s+/' => 'Eqs. ',
        '/^Equation\s+/' => 'Eq. ',
        '/^Sections\s+/' => 'Sects. ',
        '/^Section\s+/' => 'Sect. ',
    ];

    /**
     * Gives each `<met xref>` without its own `text` its target's name
     * ("Figure 2", a heading's text), so the page reads the same before any
     * script runs. A target the page does not name keeps its id.
     * The docs compiler mirrors this (model/xrefs.ts).
     */
    public static function nameXrefs(array &$calls): void
    {
        $names = [];
        $headings = [];
        self::collectXrefNames($calls, $names, $headings);
        if ($names !== []) {
            self::applyXrefNames($calls, $names);
        }
    }

    /**
     * @param array<string, string> $names
     * @param array<string, int> $headings
     */
    private static function collectXrefNames(array $calls, array &$names, array &$headings): void
    {
        foreach ($calls as $call) {
            if (($call[0] ?? null) === 'nest' && is_array($call[1][0] ?? null)) {
                self::collectXrefNames($call[1][0], $names, $headings);
                continue;
            }
            if (($call[0] ?? null) === 'header' && is_string($call[1][0] ?? null)) {
                $id = sectionID($call[1][0], $headings);
                $name = self::trimHtmlSpace($call[1][0]);
            } else {
                $data = ($call[0] ?? null) === 'plugin' ? ($call[1][1] ?? null) : null;
                $attribute = is_array($data) ? (self::XREF_NAMES[$data['name'] ?? ''] ?? null) : null;
                if ($attribute === null || !is_string($data['attrs'] ?? null)) {
                    continue;
                }
                $attrs = self::parseAttrs($data['attrs']);
                $id = trim($attrs['id'] ?? '');
                $name = self::plainText($attrs[$attribute] ?? '');
                if ($data['name'] !== 'figure') {
                    // The full stop of "Table 1." belongs to the caption.
                    $name = preg_replace('/\s*[.:]$/', '', $name) ?? $name;
                }
            }
            if ($id !== '' && $name !== '') {
                $names[$id] ??= $name;
            }
        }
    }

    /** @param array<string, string> $names */
    private static function applyXrefNames(array &$calls, array $names): void
    {
        foreach ($calls as &$call) {
            if (($call[0] ?? null) === 'nest' && is_array($call[1][0] ?? null)) {
                self::applyXrefNames($call[1][0], $names);
                continue;
            }
            if (($call[0] ?? null) !== 'plugin' || !is_array($call[1][1] ?? null) || ($call[1][1]['name'] ?? '') !== 'xref') {
                continue;
            }
            $attrs = self::parseAttrs((string) ($call[1][1]['attrs'] ?? ''));
            $name = $names[self::trimHtmlSpace($attrs['target'] ?? '')] ?? null;
            if ($name === null) {
                continue;
            }
            foreach (($attrs['format'] ?? '') === 'short' ? self::XREF_SHORT_FORMS : [] as $pattern => $short) {
                $name = preg_replace($pattern, $short, $name, 1) ?? $name;
            }
            $call[1][1]['label'] = $name;
        }
    }

    /**
     * One bibliography list's instructions, its plain items as references
     * (see ingestBibliographyLists()).
     *
     * @param list<array> $list from its `listu_open`/`listo_open` to its close
     * @param string $kind `listu` or `listo`
     * @param array<string, true> $taken anchors already used on the page
     * @return list<array>
     */
    private static function ingestList(array $list, string $kind, array &$taken): array
    {
        $out = [];
        $kept = [];
        $retained = false;
        $ingested = false;
        $flushKept = static function () use (&$out, &$kept, $kind, $list): void {
            if ($kept === []) {
                return;
            }
            $out[] = [$kind . '_open', [], $kept[0][2] ?? 0];
            array_push($out, ...$kept);
            $out[] = [$kind . '_close', [], end($kept)[2] ?? 0];
            $kept = [];
        };
        $last = count($list) - 1;
        $item = [];
        $depth = 0;
        for ($k = 1; $k < $last; $k++) {
            $call = $list[$k];
            $name = (string) ($call[0] ?? '');
            if ($name === 'listu_open' || $name === 'listo_open') {
                $depth++;
            } elseif ($name === 'listu_close' || $name === 'listo_close') {
                $depth--;
            }
            $item[] = $call;
            if ($name !== 'listitem_close' || $depth !== 0) {
                continue;
            }
            $inline = self::plainListItem($item);
            if ($inline === null) {
                $retained = true;
                array_push($kept, ...$item);
            } else {
                $ingested = true;
                $flushKept();
                array_push($out, ...self::listItemReference($inline, $item[0][2] ?? 0, $taken));
            }
            $item = [];
        }
        $flushKept();
        // An ordered list's numbers belong to its items: splitting it
        // into ingested references and retained fragments would restart
        // the retained items at 1. A mixed ordered list stays as authored.
        if ($kind === 'listo' && $retained && $ingested) {
            return $list;
        }
        return $out;
    }

    /**
     * A list item's inline instructions, or null when it is not a plain
     * entry (a nested list, a component, or no text).
     *
     * @param list<array> $item from `listitem_open` to `listitem_close`
     * @return list<array>|null
     */
    private static function plainListItem(array $item): ?array
    {
        $inline = [];
        foreach ($item as $call) {
            $name = (string) ($call[0] ?? '');
            if (in_array($name, ['listitem_open', 'listitem_close', 'listcontent_open', 'listcontent_close'], true)) {
                continue;
            }
            if (str_starts_with($name, 'list') || ($name === 'plugin' && in_array($call[1][0] ?? null, self::SCOPE_PLUGINS, true))) {
                return null;
            }
            $inline[] = $call;
        }
        // DokuWiki keeps the space after the list marker.
        if (($inline[0][0] ?? null) === 'cdata') {
            $inline[0][1][0] = ltrim((string) $inline[0][1][0]);
        }
        if (($inline[count($inline) - 1][0] ?? null) === 'cdata') {
            $inline[count($inline) - 1][1][0] = rtrim((string) $inline[count($inline) - 1][1][0]);
        }
        $body = self::bodyPiecesFromCalls($inline);
        return metcomponents_bibextract::bodyModel($body)['text'] === '' ? null : $inline;
    }

    /**
     * An ingested item's instructions: an anonymous `<met reference>`
     * around the item's own inline instructions.
     *
     * @param list<array> $inline
     * @param array<string, true> $taken
     * @return list<array>
     */
    /** @var array<string, int> the next suffix to try per anchor base, so repeats stay linear */
    private static array $nextSuffix = [];

    private static function listItemReference(array $inline, int $pos, array &$taken): array
    {
        $body = self::bodyPiecesFromCalls($inline);
        $base = 'ref-' . metcomponents_bibextract::textHash(metcomponents_bibextract::bodyModel($body)['text']);
        $id = $base;
        if (isset($taken[$id])) {
            $n = self::$nextSuffix[$base] ?? 2;
            while (isset($taken[$base . '-' . $n])) {
                $n++;
            }
            $id = $base . '-' . $n;
            self::$nextSuffix[$base] = $n + 1;
        }
        $taken[$id] = true;
        $enter = ['state' => DOKU_LEXER_ENTER, 'name' => 'reference', 'attrs' => 'id="' . $id . '"', 'valid' => true,
            'suppressionStartedHere' => false, 'ignored' => false, 'referenceBody' => $body, 'ingested' => true];
        $exit = ['state' => DOKU_LEXER_EXIT, 'name' => 'reference', 'valid' => true, 'suppressionStartedHere' => false, 'ignored' => false];
        return [
            ['plugin', ['metcomponents_flow', $enter, DOKU_LEXER_ENTER, '<met reference>'], $pos],
            ['p_open', [], $pos],
            ...$inline,
            ['p_close', [], $pos],
            ['plugin', ['metcomponents_flow', $exit, DOKU_LEXER_EXIT, '</met>'], $pos],
        ];
    }

    /**
     * Annotates each valid `<met-tabs>` with what its pre-upgrade tab strip
     * shows (`preview`: one entry per tab, in order) and marks the tab
     * `<met-tabs>` will open first (`initial`) - so the page's first paint
     * can already look like the enhanced component instead of a stack of
     * sections (see fallback.css). Runs on the finished instruction list
     * (PARSER_HANDLER_DONE), the one point where a `<met-tabs>` opening
     * instruction can see all of its tabs; the result is cached with the
     * instructions.
     *
     * Mirrors what the browser does once `<met-tabs>` upgrades
     * (src/components/tabs/Tabs.tsx validateTabs() and
     * Tabs.stateTransition.ts resolveNextActive()): the direct `<met-tab>`
     * children as emitted - id, label, disabled - must form a valid set
     * (two or more, every id present and unique, every label non-blank, at
     * least one enabled), and the first tab is the authored `active` one
     * when it names an enabled tab, else the first enabled tab. Nothing is
     * annotated when the set would be rejected or the strip is vertical, so
     * those keep the plain stacked fallback. The docs compiler
     * (src/components/docs/model/compile.ts) emits the same markup.
     */
    public static function annotateTabsPreviews(array &$calls): void
    {
        $open = [];
        foreach ($calls as $i => $call) {
            if (($call[0] ?? null) !== 'plugin') {
                continue;
            }
            [$plugin, $data, $state] = $call[1] + [null, [], null];
            if (!in_array($plugin, self::SCOPE_PLUGINS, true) || !is_array($data)) {
                continue;
            }
            if ($state === DOKU_LEXER_ENTER) {
                $valid = (bool) ($data['valid'] ?? true);
                if ($valid && $plugin === 'metcomponents_flow' && ($data['name'] ?? '') === 'tab') {
                    // The nearest EMITTED ancestor: an invalid wrapper
                    // renders no tag, so its tabs are the outer
                    // container's direct children in the page.
                    for ($f = count($open) - 1; $f >= 0 && !$open[$f]['valid']; $f--);
                    if ($f >= 0 && $open[$f]['tabs'] !== null && !self::isIgnoredTab(self::parseAttrs((string) ($data['attrs'] ?? '')))) {
                        $open[$f]['tabs'][] = ['index' => $i, 'attrs' => self::parseAttrs((string) ($data['attrs'] ?? ''))];
                    }
                }
                $isTabs = $valid && $plugin === 'metcomponents_container' && ($data['name'] ?? '') === 'tabs';
                $open[] = ['index' => $i, 'valid' => $valid, 'tabs' => $isTabs ? [] : null];
            } elseif ($state === DOKU_LEXER_EXIT) {
                $frame = array_pop($open);
                if ($frame === null || $frame['tabs'] === null) {
                    continue;
                }
                $tabsAttrs = self::parseAttrs((string) ($calls[$frame['index']][1][1]['attrs'] ?? ''));
                $preview = self::tabsPreview($tabsAttrs, $frame['tabs']);
                if ($preview === null) {
                    continue;
                }
                $calls[$frame['index']][1][1]['preview'] = $preview['labels'];
                $calls[$preview['initial']][1][1]['initial'] = true;
            }
        }
    }

    /**
     * @param array<string, string> $tabsAttrs
     * @param list<array{index: int, attrs: array<string, string>}> $tabs
     * @return array{labels: list<array{label: string, short: string, active: bool, disabled: bool, badge: string}>, initial: int}|null
     */
    private static function tabsPreview(array $tabsAttrs, array $tabs): ?array
    {
        if (count($tabs) < 2) {
            return null;
        }
        $seen = [];
        $enabled = [];
        foreach ($tabs as $n => $tab) {
            $id = $tab['attrs']['id'] ?? '';
            if ($id === '' || isset($seen[$id]) || trim($tab['attrs']['label'] ?? '') === '') {
                return null;
            }
            $seen[$id] = $n;
            if (!isset($tab['attrs']['disabled']) || !self::boolAttr($tab['attrs']['disabled'])) {
                $enabled[$id] = $n;
            }
        }
        if ($enabled === []) {
            return null;
        }
        $initial = $enabled[$tabsAttrs['active'] ?? ''] ?? reset($enabled);
        $labels = [];
        foreach ($tabs as $n => $tab) {
            $labels[] = [
                'id' => $tab['attrs']['id'],
                'label' => $tab['attrs']['label'],
                'short' => self::trimHtmlSpace($tab['attrs']['short-label'] ?? ''),
                'active' => $n === $initial,
                'disabled' => !in_array($n, $enabled, true),
                'badge' => trim($tab['attrs']['badge'] ?? ''),
                'icon' => self::tabIconName($tab['attrs']['icon'] ?? ''),
            ];
        }
        return ['labels' => $labels, 'initial' => $tabs[$initial]['index']];
    }

    /**
     * Whether the strip fallback.css draws - the enhanced strip's default
     * look (horizontal, `variant="soft"`, `density="auto"`, content-sized,
     * scrolling, start-aligned, `size="md"`, with its divider line) - is
     * what these tabs will look like. Any other layout keeps
     * the stacked fallback instead of a strip that changes on upgrade.
     * action.php applies the same rule to site-wide defaults
     * (TABS_PREVIEW_DEFAULTS).
     *
     * @param array<string, string> $tabsAttrs
     */
    public static function tabsPreviewMatches(array $tabsAttrs): bool
    {
        foreach (self::TABS_PREVIEW_DEFAULTS as $name => $allowed) {
            $value = strtolower(trim($tabsAttrs[$name] ?? ''));
            if ($value !== '' && $value !== $allowed && in_array($value, self::TABS_LAYOUT_VALUES[$name], true)) {
                return false;
            }
        }
        // `divider` is a boolean attribute: present and false-y
        // (`divider="false"`) removes the line the strip draws.
        if (isset($tabsAttrs['divider']) && !self::boolAttr(strtolower(trim($tabsAttrs['divider'])))) {
            return false;
        }
        return true;
    }

    /** The `<met-tabs>` layout attributes the pre-upgrade strip reproduces, and the one value of each it reproduces. */
    public const TABS_PREVIEW_DEFAULTS = [
        'orientation' => 'horizontal',
        'variant' => 'soft',
        'density' => 'auto',
        'fit' => 'content',
        'overflow' => 'scroll',
        'align' => 'start',
        'size' => 'md',
    ];

    /** Their valid values (tabs.contract.ts) - anything else falls back to the default. */
    private const TABS_LAYOUT_VALUES = [
        'orientation' => ['horizontal', 'vertical'],
        'variant' => ['soft', 'underline', 'minimal', 'pill', 'bordered', 'legacy', 'segmented', 'enclosed', 'solid', 'overline', 'glass', 'floating', 'ghost', 'contained', 'rail'],
        'density' => ['auto', 'compact', 'comfortable'],
        'fit' => ['content', 'fill'],
        'overflow' => ['scroll', 'wrap', 'menu'],
        'align' => ['start', 'center', 'end'],
        'size' => ['sm', 'md', 'lg'],
    ];

    /**
     * The pre-upgrade tab strip for annotateTabsPreviews()' `preview`: a
     * link to each enabled panel, so a reader can switch panels before the
     * component has loaded (fallback.css shows the `:target` panel), and a
     * plain label for a disabled one.
     */
    /** A `<met-tab icon>` value the enhanced strip draws (the contract's enum), else ''. */
    private static function tabIconName(string $value): string
    {
        $value = strtolower(trim($value));
        $known = (self::entry('tab') ?? [])['attributes']['icon']['values'] ?? [];
        return $value !== '' && in_array($value, $known, true) ? $value : '';
    }

    /** The escaped label, with its `short-label` (if any) beside it for a narrow strip (inc/tabs.css). */
    private static function tabLabelHtml(string $label, string $shortLabel, callable $escape): string
    {
        return $shortLabel === ''
            ? $escape($label)
            : '<span class="met-tabs__tab-label-full" data-met-tabs-full>' . $escape($label) . '</span><span class="met-tabs__tab-label-short" data-met-tabs-short>' . $escape($shortLabel) . '</span>';
    }

    /**
     * The layout `<met-tabs>` will render with: each layout attribute as
     * authored when valid, else its default (TABS_PREVIEW_DEFAULTS, the
     * contract's defaults). The preview strip carries these as the same
     * data attributes the enhanced strip has, so tabs-preview.css (generated
     * from Tabs.css) draws every variant exactly as it will look.
     *
     * @param array<string, string> $tabsAttrs
     * @return array<string, string>
     */
    public static function tabsPreviewLayout(array $tabsAttrs): array
    {
        $layout = [];
        $contract = (self::entry('tabs') ?? [])['attributes'] ?? [];
        foreach (self::TABS_PREVIEW_DEFAULTS as $name => $default) {
            $value = strtolower(trim($tabsAttrs[$name] ?? ''));
            $values = $contract[$name]['values'] ?? self::TABS_LAYOUT_VALUES[$name];
            $layout[$name] = in_array($value, $values, true) ? $value : $default;
        }
        return $layout;
    }

    /**
     * The pre-upgrade tab strip: the enhanced strip's own structure and
     * classes (Tabs.tsx: `.met-tabs__bar > .met-tabs__scroller >
     * .met-tabs__tablist > .met-tabs__tab`), with a link to each enabled
     * panel so a reader can switch panels before the component loads
     * (tabs.css shows the `:target` panel), and a plain label for a
     * disabled one.
     *
     * @param array<string, string> $tabsAttrs
     */
    public static function tabsPreviewHtml(array $labels, string $ariaLabel = '', array $tabsAttrs = []): string
    {
        $escape = static fn(string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $layout = self::tabsPreviewLayout($tabsAttrs);
        $divider = !isset($tabsAttrs['divider']) || self::boolAttr(strtolower(trim($tabsAttrs['divider'])));
        $html = '<nav data-met-tabs-preview class="met-tabs__bar"' . (trim($ariaLabel) !== '' ? ' aria-label="' . $escape($ariaLabel) . '"' : '') . '>'
            . '<div class="met-tabs__scroller" data-overflow="' . ($layout['overflow'] === 'wrap' ? 'wrap' : 'scroll') . '">'
            . '<div class="met-tabs__tablist"'
            . ' data-variant="' . $layout['variant'] . '"'
            . ' data-fit="' . $layout['fit'] . '"'
            . ' data-density="' . $layout['density'] . '"'
            . ' data-align="' . $layout['align'] . '"'
            . ' data-size="' . $layout['size'] . '"'
            . ($divider ? '' : ' data-divider="false"')
            . '>';
        foreach ($labels as $tab) {
            // A tab's `badge` follows its label, as on the enhanced button;
            // the leading space (collapsed on screen) keeps the accessible
            // name "Label 3" rather than "Label3".
            $badge = trim((string) ($tab['badge'] ?? ''));
            // An icon is reserved as an empty box of the enhanced icon's
            // size, so the strip keeps its width on upgrade.
            $label = (($tab['icon'] ?? '') !== '' ? '<span class="met-tabs__tab-icon" data-met-tabs-icon aria-hidden="true"></span>' : '')
                . '<span class="met-tabs__tab-label">' . self::tabLabelHtml((string) $tab['label'], (string) ($tab['short'] ?? ''), $escape) . '</span>'
                . ($badge !== '' ? '<span class="met-tabs__tab-badge" data-met-tabs-badge> ' . $escape($badge) . '</span>' : '');
            $state = ($tab['active'] ? ' data-active' : '') . ($tab['disabled'] ? ' data-disabled' : '');
            $html .= $tab['disabled'] || !isset($tab['id'])
                ? '<span class="met-tabs__tab"' . $state . '>' . $label . '</span>'
                : '<a class="met-tabs__tab" href="#' . $escape((string) $tab['id']) . '"' . $state . '>' . $label . '</a>';
        }
        return $html . '</div></div></nav>';
    }

    /**
     * A plain `<img>` showing what an image component will show, emitted
     * inside the custom element so the image is in the page before any
     * script runs: the browser's preload scanner discovers and starts it
     * with the HTML, it is visible (and has its alt text) without
     * JavaScript, and its box exists from the first paint instead of an
     * empty, zero-height tag. `slot="met-fallback"` is a slot no component
     * renders, so once the element upgrades the fallback is simply
     * unassigned - not displayed and not in the accessibility tree - while
     * the component's own `<img>`, with the same `src`/`srcset`/`sizes`,
     * reuses the response instead of downloading it again.
     *
     * `$attrs` are the parsed authored attributes; URLs pass the same
     * checks as buildSafeAttrString(). `loading="lazy"` unless the author
     * marked the image `fetch-priority="high"` or `loading="eager"`. The docs compiler
     * (src/components/docs/model/compile.ts fallbackImage()) emits the
     * same markup. Returns '' when there is nothing safe to show.
     *
     * @param array<string, string> $attrs
     */
    public static function fallbackImage(
        array $attrs,
        string $srcAttr = 'src',
        bool $withSrcset = true,
        ?string $autoSizes = null,
        bool $browserPicksWidth = true
    ): string {
        $src = $attrs[$srcAttr] ?? '';
        if (self::trimHtmlSpace($src) === '' || !self::isSafeUrl($src, true)) {
            return '';
        }
        $display = metcomponents_image_dimensions::parseLength($attrs['width'] ?? null);
        // The component opts in with `$autoSizes` (its layout's `sizes`);
        // an author's own srcset always wins and then gets no sources.
        $plan = $autoSizes !== null && !isset($attrs['srcset'])
            ? self::imagePlan($src, $display, $attrs)
            : null;
        // The <img>'s HTML size is its DISPLAY size (the authored width at the
        // file's ratio), not the file's: an unrendered (unslotted) image
        // reports its attributes as its size, and these are what reserve
        // the box before the file arrives. The intrinsic size stays on the
        // host's `intrinsic-*` attributes (withLocalImageSize()).
        $dimensions = metcomponents_image_dimensions::display(
            metcomponents_image_dimensions::intrinsic($attrs, $plan),
            $display,
        );
        $size = $dimensions === null ? [] : array_map('strval', $dimensions);
        $priority = strtolower(self::trimHtmlSpace($attrs['fetch-priority'] ?? ''));
        // An explicit `loading="eager"` (a card's) is as eager as a high
        // priority: the component renders it so, and both must pick one file.
        $lazy = $priority !== 'high' && strtolower(self::trimHtmlSpace($attrs['loading'] ?? '')) !== 'eager';
        $img = ['src' => $src];
        // The sources need `sizes` even when the <img> has no srcset of its
        // own (an AVIF original, a source too small for a smaller rung).
        // `auto` is ours to add, never to an author's own `sizes`.
        $sizes = $plan === null ? null : ($attrs['sizes']
            ?? metcomponents_image_markup::effectiveSizes($autoSizes, $lazy && $browserPicksWidth, count($size) === 2));
        if ($plan !== null && $plan['fallbackSrcset'] !== null) {
            $img['srcset'] = $plan['fallbackSrcset'];
            $img['sizes'] = $sizes;
        } elseif ($withSrcset && isset($attrs['srcset']) && self::isSafeSrcset($attrs['srcset'])) {
            $img['srcset'] = $attrs['srcset'];
            if (isset($attrs['sizes'])) {
                $img['sizes'] = $attrs['sizes'];
            }
        }
        $img['alt'] = isset($attrs['decorative']) && self::boolAttr($attrs['decorative'])
            ? ''
            : ($attrs['alt'] ?? self::plainText($attrs['caption'] ?? $attrs['title'] ?? ''));
        $img += $size;
        if (in_array($priority, ['high', 'low', 'auto'], true)) {
            $img['fetchpriority'] = $priority;
        }
        $img['loading'] = $lazy ? 'lazy' : 'eager';
        $img['decoding'] = 'async';
        // A figure's `width` caps it (Figure.css --met-figure-max-width).
        if ($display !== null) {
            $img['style'] = 'max-inline-size:' . $display . 'px';
        }
        if ($plan === null) {
            return self::imageTag('img', ['slot' => 'met-fallback'] + $img);
        }
        return metcomponents_image_markup::html($img, $plan['sources'], $sizes);
    }

    /** True when the responsive-image subsystem (inc/image/, PHP 8.1+) is loaded. */
    private static function imagesAvailable(): bool
    {
        return class_exists('metcomponents_image_markup', false);
    }

    /**
     * The image plan (dimensions, same-format ladder, AVIF/WebP sources) for
     * an authored `src`, honouring `image-optimize="off"` and
     * `image-fidelity`; null when it is not one of this wiki's media or the
     * subsystem is unavailable.
     *
     * @param array<string, string> $attrs
     * @return array{id: string, width: int, height: int, fallbackSrcset: string|null, sources: list<array{type: string, srcset: string}>}|null
     */
    private static function imagePlan(string $src, ?int $display, array $attrs): ?array
    {
        if (!self::imagesAvailable()) {
            return null;
        }
        $optimize = strtolower(self::trimHtmlSpace($attrs['image-optimize'] ?? '')) !== 'off';
        return metcomponents_image_markup::plan(
            $src,
            $display,
            metcomponents_image_policy::normalizeFidelity($attrs['image-fidelity'] ?? null),
            $optimize,
        );
    }

    /**
     * One escaped HTML start tag - the single place image tags are written.
     *
     * @param array<string, string> $attrs
     */
    public static function imageTag(string $name, array $attrs): string
    {
        $html = '<' . $name;
        foreach ($attrs as $attr => $value) {
            $html .= ' ' . $attr . '="' . htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"';
        }
        return $html . '>';
    }

    /**
     * Fallback `<img>`s for a legacy `<met-figure-grid images="[...]">`,
     * one per entry (keys as in src/shared/figureSpec.schema.ts), from the
     * already URL-sanitized JSON.
     */
    public static function fallbackGridImages(string $json): string
    {
        $entries = json_decode($json, true);
        if (!is_array($entries)) {
            return '';
        }
        $html = '';
        foreach ($entries as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $attrs = [];
            foreach (['src', 'alt', 'caption', 'title', 'srcset', 'sizes'] as $key) {
                if (isset($entry[$key]) && is_string($entry[$key])) {
                    $attrs[$key] = $entry[$key];
                }
            }
            $html .= self::fallbackImage($attrs);
        }
        return $html;
    }

    /**
     * fallbackImage() followed by fallbackText(). The image keeps its own
     * caption/title-derived alt: the text block is hidden while scripts
     * run, so if the loader itself never executes (blocked, failed) the
     * alt is the image's only description.
     *
     * @param array<string, string> $attrs
     */
    public static function fallbackImageAndText(
        string $name,
        array $attrs,
        string $srcAttr = 'src',
        bool $withSrcset = true,
        bool $hasBodyCaption = false
    ): string {
        return self::fallbackImage($attrs, $srcAttr, $withSrcset, self::imageSizes($name, $attrs))
            . self::fallbackText($name, $attrs, $hasBodyCaption);
    }

    /**
     * The `sizes` of the layout slot a component's image fills - the one
     * thing the responsive-image subsystem needs from a component. Null
     * for a component whose image is not optimized automatically.
     *
     * @param array<string, string> $attrs
     */
    public static function imageSizes(string $name, array $attrs): ?string
    {
        switch ($name) {
            case 'figure':
                // Without a width a figure fills the content column (FLUID_CSS_WIDTH).
                $fluid = self::imagesAvailable() ? metcomponents_image_policy::FLUID_CSS_WIDTH : 1200;
                return 'min(' . (metcomponents_image_dimensions::parseLength($attrs['width'] ?? null) ?? $fluid) . 'px, 100vw)';
            case 'slide':
                // A slide spans the content column.
                return '(min-width: 75rem) 70rem, 100vw';
            case 'card':
                // Up to three cards abreast; `auto` corrects it to the real width.
                return '(min-width: 64rem) 33vw, (min-width: 40rem) 50vw, 100vw';
            default:
                return null;
        }
    }

    /**
     * The server-rendered body of a `<met-slide>`: the real
     * `<figure><picture/><figcaption>` content the page shows, the slider's
     * crawlable text and its first paint at once. There is nothing to hand
     * off: the script
     * only adds behaviour, and src/components/slider/slideMarkup.ts builds
     * this same structure for slides authored in script.
     *
     * Rich text is reduced to plain text and escaped (a caption with markup
     * keeps its source in `data-met-rich`, which the browser renders through
     * the rich-text core); links pass isSafeUrl(). The title is an `<h3>`
     * here; slider closing rewrites it to the slider's `heading-level`
     * (finishSlider()).
     *
     * @param array<string, string> $attrs
     */
    public static function slideMarkup(array $attrs): string
    {
        $escape = static fn(string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $plain = static fn(string $key): string => self::trimHtmlSpace($attrs[$key] ?? '');
        // The image's alt is its slide's title (the caption is right beside
        // it), else the caption: not both read out twice.
        if (!isset($attrs['alt'])) {
            $attrs['alt'] = self::plainText($attrs['title'] ?? '') ?: self::plainText($attrs['caption'] ?? '');
        }
        // `sizes="auto"` cannot apply to a slide the script moves around.
        $image = self::fallbackImage($attrs, 'src', true, self::imageSizes('slide', $attrs), false);
        // Not a hidden fallback: the image is the slide.
        $image = preg_replace(['/^<picture slot="met-fallback">/', '/^<img slot="met-fallback"/'], ['<picture>', '<img'], $image) ?? $image;
        $badge = $plain('badge');
        $look = $plain('badge-variant');
        $badgeClass = 'met-slide__badge'
            . (in_array($look, ['frosted', 'solid', 'dark', 'accent'], true) ? ' met-slide__badge--' . $look : '');
        $html = '<figure class="met-slide__figure"><div class="met-slide__media">' . $image
            . ($badge !== '' ? '<span class="' . $badgeClass . '">' . $escape($badge) . '</span>' : '')
            . '</div>';

        $body = '';
        $eyebrow = $plain('eyebrow');
        if ($eyebrow !== '') {
            $body .= '<div class="met-slide__eyebrow">' . $escape($eyebrow) . '</div>';
        }
        $title = self::plainText($attrs['title'] ?? '');
        if ($title !== '') {
            $body .= '<h3 class="met-slide__title">' . $escape($title) . '</h3>';
        }
        $rawCaption = $attrs['caption'] ?? '';
        $caption = self::plainText($rawCaption);
        if ($caption !== '') {
            $rich = preg_match('/[<&]/', $rawCaption) === 1;
            $body .= '<div class="met-slide__text"' . ($rich ? ' data-met-rich="' . $escape($rawCaption) . '"' : '') . '>'
                . $escape($caption) . '</div>';
        }
        $href = $plain('href');
        if ($href !== '' && self::isSafeUrl($href, false)) {
            $label = $plain('action-label');
            $blank = $plain('target') === '_blank';
            $body .= '<a class="met-slide__cta" href="' . $escape($href) . '"'
                . ($blank ? ' target="_blank" rel="noopener noreferrer"' : '') . '>'
                . $escape($label !== '' ? $label : 'More Information') . '</a>';
        }
        if ($body !== '') {
            $html .= '<figcaption class="met-slide__caption"><div class="met-slide__body">' . $body . '</div></figcaption>';
        }
        return $html . '</figure>';
    }

    /**
     * The `sizes` of a slider's pictures: on a phone (up to 40rem) the
     * width its phone preset gives a slide - most show the next one peeking
     * in - and above that the width of its own preset: three or two cards
     * abreast, the editorial picture beside its text, otherwise the column.
     *
     * @param array<string, string> $attrs the slider's attributes
     */
    public static function sliderImageSizes(array $attrs): string
    {
        $narrow = [
            'hero' => '100vw',
            'thumbs' => '100vw',
            'cards' => '84vw',
        ][self::sliderMobileVariant($attrs)] ?? '88vw';
        $variant = self::trimHtmlSpace($attrs['variant'] ?? '');
        $wide = [
            'cards' => '(min-width: 75rem) 23rem, (min-width: 60rem) 33vw, 50vw',
            'editorial' => '(min-width: 75rem) 39rem, (min-width: 48rem) 58vw, 100vw',
        ][$variant] ?? '(min-width: 75rem) 70rem, 100vw';
        return '(max-width: 40rem) ' . $narrow . ', ' . $wide;
    }

    /**
     * What the server adds to a `<met-slider>` open tag: its phone preset
     * (`data-mobile-variant`) and, for the first paint, the custom
     * properties `radius`, `border-color` and `accent-color` set - each
     * validated so the inline style cannot carry anything else. The script
     * writes the same properties (sliderBehavior.ts #syncVars()).
     *
     * @param array<string, string> $attrs the slider's attributes
     */
    public static function sliderHostAttrs(array $attrs): string
    {
        $html = ' data-mobile-variant="' . self::sliderMobileVariant($attrs) . '"';
        $style = [];
        $radius = self::trimHtmlSpace($attrs['radius'] ?? '');
        if (preg_match('/^\d{1,4}(?:\.\d{1,3})?$/', $radius) === 1) {
            $style[] = '--met-slider-radius-attr:' . (0 + $radius) . 'px';
        }
        foreach (['border-color' => 'border-color', 'accent-color' => 'accent'] as $attr => $name) {
            $color = trim($attrs[$attr] ?? '');
            if (self::isSafeColor($color)) {
                $style[] = '--met-slider-' . $name . '-attr:' . $color;
            }
        }
        if ($style !== []) {
            $html .= ' style="' . htmlspecialchars(implode(';', $style), ENT_QUOTES, 'UTF-8') . '"';
        }
        return $html;
    }

    public const SLIDER_VARIANTS = ['classic', 'hero', 'gallery', 'cards', 'thumbs', 'editorial'];

    /**
     * The slider's preset on narrow containers: a valid `mobile-variant`,
     * else its `variant`, else `classic` - exactly what
     * src/components/slider/config.ts resolveMobileVariant() computes.
     *
     * @param array<string, string> $attrs
     */
    public static function sliderMobileVariant(array $attrs): string
    {
        foreach (['mobile-variant', 'variant'] as $key) {
            $value = self::trimHtmlSpace($attrs[$key] ?? '');
            if (in_array($value, self::SLIDER_VARIANTS, true)) {
                return $value;
            }
        }
        return 'classic';
    }

    /**
     * A slider's closing: wraps its slides in the scroll track, marks the
     * initial slide (`data-active`, so the first paint shows it before the
     * script runs) and gives only ITS image `data-met-media` - the one
     * prioritizeFirstImage() may promote, whichever slide `initial-slide`
     * names - and rewrites the titles to the slider's `heading-level`.
     *
     * @param array<string, string> $attrs the slider's attributes
     */
    public static function finishSlider(string $slides, array $attrs): string
    {
        // Each slide was rendered for the whole column; now that the
        // presets are known, ask for the width the picture really takes.
        // Lazy pictures carry `auto, ` before the list; it stays.
        $sizes = self::sliderImageSizes($attrs);
        if ($sizes !== self::imageSizes('slide', [])) {
            $slides = preg_replace(
                '/ sizes="(auto, )?' . preg_quote(self::imageSizes('slide', []), '/') . '"/',
                ' sizes="$1' . $sizes . '"',
                $slides,
            ) ?? $slides;
        }
        $initial = self::trimHtmlSpace($attrs['initial-slide'] ?? '');
        $initial = preg_match('/^[0-9]{1,3}$/', $initial) === 1 ? (int) $initial : 0;
        $level = self::trimHtmlSpace($attrs['heading-level'] ?? '');
        if (preg_match('/^[2-6]$/', $level) === 1 && $level !== '3') {
            $slides = preg_replace(
                '#<h3 class="met-slide__title">(.*?)</h3>#s',
                '<h' . $level . ' class="met-slide__title">$1</h' . $level . '>',
                $slides,
            ) ?? $slides;
        }
        if (preg_match_all('/<met-slide\b/', $slides, $found, PREG_OFFSET_CAPTURE) > 0) {
            $starts = array_column($found[0], 1);
            $index = min($initial, count($starts) - 1);
            $from = $starts[$index];
            $to = $starts[$index + 1] ?? strlen($slides);
            $slide = substr($slides, $from, $to - $from);
            $slide = preg_replace('/^<met-slide\b/', '<met-slide data-active', $slide, 1) ?? $slide;
            $slide = preg_replace(
                ['/<picture>/', '/<img(?![^>]*\bdata-met-media\b)/'],
                ['<picture data-met-media>', '<img data-met-media'],
                $slide,
                1,
            ) ?? $slide;
            // `<picture>` sets the marker once; the <img> inside it must not repeat it.
            $slide = preg_replace('/(<picture data-met-media>.*?)<img data-met-media/s', '$1<img', $slide, 1) ?? $slide;
            $slides = substr($slides, 0, $from) . $slide . substr($slides, $to);
        }
        return '<div class="met-slider__track">' . $slides . '</div>';
    }

    /**
     * Metadata pass, a slider's own open/close: the images its slides record
     * (recordStructuredData() 'slide') become one `ImageGallery`.
     *
     * @param array<string, mixed> $data the container's instruction data
     */
    public static function recordSliderBoundary(Doku_Renderer $renderer, array $data): void
    {
        if (!$renderer instanceof Doku_Renderer_metadata) {
            return;
        }
        self::syncRenderer($renderer);
        $meta = &$renderer->meta['plugin_metcomponents'];
        if (($data['state'] ?? null) === DOKU_LEXER_ENTER) {
            $attrs = isset($data['attrs']) && is_string($data['attrs']) ? self::parseAttrs($data['attrs']) : [];
            self::$sliderOpen[] = ['first' => count($meta['images'] ?? []), 'attrs' => $attrs];
            return;
        }
        if (($data['state'] ?? null) !== DOKU_LEXER_EXIT || self::$sliderOpen === []) {
            return;
        }
        $open = array_pop(self::$sliderOpen);
        $last = count($meta['images'] ?? []);
        if ($last <= $open['first'] || count($meta['galleries'] ?? []) >= self::limit()) {
            return;
        }
        if (strtolower(self::plainText($open['attrs']['schema'] ?? '')) === 'none') {
            return;
        }
        $gallery = ['images' => range($open['first'], $last - 1), 'kind' => 'slider'];
        $label = self::plainText($open['attrs']['label'] ?? '');
        if ($label !== '') {
            $gallery['title'] = $label;
        }
        $description = self::plainText($open['attrs']['description'] ?? '');
        if ($description !== '') {
            $gallery['description'] = $description;
        }
        $id = self::trimHtmlSpace($open['attrs']['id'] ?? '');
        if (preg_match('/^[A-Za-z][\w:.-]*$/', $id) === 1) {
            $gallery['id'] = $id;
        }
        $schemaId = self::trimHtmlSpace($open['attrs']['schema-id'] ?? '');
        if (preg_match('/^[A-Za-z][\w:.-]*$/', $schemaId) === 1) {
            $gallery['schemaId'] = $schemaId;
        }
        $meta['galleries'][] = $gallery;
    }

    /**
     * Metadata pass, a card grid's own open/close: the cards recorded
     * between them (recordStructuredData() 'card') become one list, unless
     * the grid opted out with `schema="none"`.
     *
     * @param array<string, mixed> $data the container's instruction data
     */
    public static function recordCardGridBoundary(Doku_Renderer $renderer, array $data): void
    {
        if (!$renderer instanceof Doku_Renderer_metadata) {
            return;
        }
        self::syncRenderer($renderer);
        $meta = &$renderer->meta['plugin_metcomponents'];
        if (($data['state'] ?? null) === DOKU_LEXER_ENTER) {
            $attrs = isset($data['attrs']) && is_string($data['attrs']) ? self::parseAttrs($data['attrs']) : [];
            self::$cardGridOpen[] = [
                'id' => ++self::$cardGridSerial,
                'attrs' => $attrs,
                'sort' => self::cardGridServerSort($attrs),
                'cardDepth' => self::$cardDepth,
                // Not inside any other component (trackComponentContent()
                // has already counted this grid itself).
                'main' => (self::$contentDepth[spl_object_id($renderer)] ?? 0) <= 1,
            ];
            return;
        }
        if (($data['state'] ?? null) !== DOKU_LEXER_EXIT || self::$cardGridOpen === []) {
            return;
        }
        $open = array_pop(self::$cardGridOpen);
        if (count($meta['card_lists'] ?? []) >= self::limit()
            || strtolower(self::plainText($open['attrs']['schema'] ?? '')) === 'none') {
            // An opted-out grid's cards are in no list.
            return;
        }
        // This grid's own cards - not those of a grid nested inside one of
        // its cards, which form their own list.
        $indices = [];
        foreach ($meta['cards'] ?? [] as $index => $card) {
            if (($card['grid'] ?? null) === $open['id']) {
                $indices[] = $index;
            }
        }
        if ($indices === []) {
            return;
        }
        if ($open['sort'] !== null) {
            // Listed in the order the page shows them - sortCardGridChildren().
            $order = self::sortedCardOrder(
                array_map(static fn(int $i): ?string => $meta['cards'][$i]['sortKey'] ?? null, $indices),
                $open['sort'],
            );
            if ($order !== null) {
                $indices = array_map(static fn(int $position): int => $indices[$position], $order);
            }
        }
        $meta['card_lists'][] = ['cards' => $indices, 'main' => $open['main']];
    }

    /**
     * Metadata pass, a card's own open/close: a card inside a card (in one
     * of its sections) is not one of the enclosing grid's items.
     *
     * @param array<string, mixed> $data the container's instruction data
     */
    public static function recordCardBoundary(Doku_Renderer $renderer, array $data): void
    {
        if (!$renderer instanceof Doku_Renderer_metadata || ($data['valid'] ?? true) === false) {
            return;
        }
        self::syncRenderer($renderer);
        if (($data['state'] ?? null) === DOKU_LEXER_ENTER) {
            self::$cardDepth++;
        } elseif (($data['state'] ?? null) === DOKU_LEXER_EXIT && self::$cardDepth > 0) {
            self::$cardDepth--;
        }
    }

    private static int $cardGridSerial = 0;

    private static int $cardDepth = 0;

    /** @var list<array{id: int, attrs: array<string, string>, sort: ?array, cardDepth: int, main: bool}> card grids the metadata pass is inside */
    private static array $cardGridOpen = [];

    /** @var list<array{first: int, attrs: array<string, string>}> sliders the metadata pass is inside */
    private static array $sliderOpen = [];

    /**
     * The text and link a component shows in its Shadow DOM - a card's
     * heading, subtitle and link, a figure's title/caption and link - as plain
     * light-DOM HTML, so they are in the page's HTML for crawlers and
     * for readers without JavaScript instead of only in attributes.
     *
     * In `slot="met-fallback"`, like fallbackImage(): once the element
     * upgrades the block is unassigned (not displayed, not in the
     * accessibility tree), so nothing is duplicated. Before that,
     * fallback.css hides it (`display: none`, so the page looks exactly
     * as it did and holds no invisible focusable link); noscript-content.css
     * shows it when JavaScript is off. Rich text is reduced to plain text
     * (plainText()) and escaped, and links pass isSafeUrl() - authored
     * HTML is never emitted as live markup (see syntax/rich.php). The
     * docs compiler (src/components/docs/model/compile.ts fallbackText())
     * emits the same markup. Returns '' when there is nothing to show.
     *
     * @param array<string, string> $attrs
     */
    public static function fallbackText(string $name, array $attrs, bool $hasBodyCaption = false): string
    {
        $escape = static fn(string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        // Rich-text attributes (a slide's or figure's title/caption) are
        // reduced to their visible text; plain-text ones are kept as is.
        $text = static fn(string $key): string => self::plainText($attrs[$key] ?? '');
        $plain = static fn(string $key): string => self::trimHtmlSpace($attrs[$key] ?? '');
        $href = self::trimHtmlSpace($attrs['href'] ?? '');
        $href = $href !== '' && self::isSafeUrl($href, false) ? $href : '';
        // A figure's explicit lightbox replaces its link (Figure.tsx,
        // resolveLightboxIntent()).
        if ($name === 'figure' && (isset($attrs['lightbox'])
            ? self::boolAttr($attrs['lightbox'])
            : self::trimHtmlSpace($attrs['click-action'] ?? '') === 'lightbox')) {
            $href = '';
        }
        $link = static fn(string $label): string => $href !== ''
            ? '<a href="' . $escape($href) . '">' . $escape($label) . '</a>'
            : $escape($label);
        $alt = isset($attrs['decorative']) && self::boolAttr($attrs['decorative']) ? '' : $plain('alt');

        if ($name === 'card') {
            // Card.tsx: the heading level, and a link around the header
            // whenever it has accessible content.
            $level = self::trimHtmlSpace($attrs['heading-level'] ?? '');
            $heading = 'h' . (preg_match('/^[1-6]$/', $level) === 1 ? $level : '3');
            $title = $plain('title');
            $subtitle = $plain('subtitle');
            $html = '';
            if ($title !== '') {
                $html .= '<' . $heading . '>' . $link($title) . '</' . $heading . '>';
            }
            if ($subtitle !== '') {
                $html .= '<p>' . ($title !== '' ? $escape($subtitle) : $link($subtitle)) . '</p>';
            }
            if ($html === '' && $href !== '' && $alt !== '') {
                $html = '<p>' . $link($alt) . '</p>';
            }
            return $html === '' ? '' : '<div slot="met-fallback" data-met-fallback-text>' . $html . '</div>';
        }

        if ($name === 'figure') {
            // Figure.tsx's caption (buildCaptionHtml(): a bold title, then
            // the caption); its link wraps the image, so here it wraps the
            // title, or the caption when there is none. A body caption is
            // already light-DOM text (<span slot="caption">).
            $title = $text('title');
            $caption = $hasBodyCaption ? '' : $text('caption');
            $style = strtolower(self::trimHtmlSpace($attrs['caption-style'] ?? ''));
            $separator = in_array($style, ['badge', 'eyebrow'], true) ? ' ' : ': ';
            if ($title !== '') {
                $html = '<strong>' . $link($title) . '</strong>'
                    . ($caption !== '' ? $escape($separator . $caption) : '');
            } elseif ($caption !== '') {
                $html = $link($caption);
            } else {
                $html = $href !== '' && $alt !== '' ? $link($alt) : '';
            }
            return $html === '' ? '' : '<p slot="met-fallback" data-met-fallback-text>' . $html . '</p>';
        }

        return '';
    }

    /**
     * The readable text an inline scientific component carries in the
     * page's HTML, for crawlers and readers without JavaScript instead of
     * an empty element:
     *
     * - `<met-cite>`/`<met-xref>`: a real fragment link to its target,
     *   labelled with its authored `text`, else the name found on the
     *   server (nameXrefs()), else the target id. In the
     *   `met-fallback` slot, so it is shown before the element upgrades
     *   (it has no shadow root yet) and unassigned - hidden - once the
     *   component renders its own link.
     * - `<met-math>`: its TeX source, as hidden fallback text
     *   (`data-met-fallback-text`, the same as a figure's caption: kept
     *   out of the pre-upgrade layout, shown when JavaScript is off).
     *
     * The docs compiler (compile.ts leafFallback()) emits the same markup.
     *
     * @param array<string, string> $attrs
     * @param array<string, array{author: string, who: string, year: string}> $cited a
     *   citation's references, by id - metcomponents_citation::resolve()
     * @param string $named a cross-reference's target name - nameXrefs()
     */
    public static function inlineFallback(string $name, array $attrs, array $cited = [], string $named = ''): string
    {
        $escape = static fn(string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        if ($name === 'cite' || $name === 'xref') {
            $target = self::trimHtmlSpace($attrs[$name === 'cite' ? 'ref' : 'target'] ?? '');
            if ($target === '') {
                return '';
            }
            $label = self::trimHtmlSpace($attrs['text'] ?? '');
            $label = $label !== '' ? $label : $named;
            // A citation may name several references (`ref="a b, c"`):
            // without an authored label, each gets its own real link, so
            // every cited entry stays reachable and indexable without
            // JavaScript. The separators are plain text, shown only before
            // the element upgrades (the upgraded component has no default
            // slot, so it never renders them).
            $targets = $name === 'cite' ? (metcomponents_citation::targets($target) ?: [$target]) : [$target];
            if ($label === '' && $cited !== []) {
                return implode('', array_map(
                    static fn(array $part): string => $part[0] === 'link'
                        ? '<a slot="met-fallback" href="#' . $escape($part[2]) . '">' . $escape($part[1]) . '</a>'
                        : $escape($part[1]),
                    metcomponents_citation::label($targets, $cited, $attrs),
                ));
            }
            if ($label !== '' || count($targets) === 1) {
                return '<a slot="met-fallback" href="#' . $escape($targets[0]) . '">'
                    . $escape($label !== '' ? $label : $targets[0]) . '</a>';
            }
            return implode('; ', array_map(
                static fn(string $id): string => '<a slot="met-fallback" href="#' . $escape($id) . '">' . $escape($id) . '</a>',
                $targets,
            ));
        }
        if ($name === 'math') {
            $tex = self::trimHtmlSpace($attrs['tex'] ?? '');
            if ($tex === '') {
                return '';
            }
            // A pre-rendered expression (scripts/prerender-math.mjs) is real
            // MathML: what crawlers and readers without JavaScript get
            // instead of the TeX source. It comes from the plugin's own
            // build output, never from page input.
            $display = isset($attrs['display']) && self::boolAttr($attrs['display']);
            // A tagged display equation shows its number only once the
            // component renders, so it never uses the (number-less) cache.
            $tagged = $display && self::trimHtmlSpace($attrs['tag'] ?? '') !== '';
            $mathml = $tagged ? null : (self::mathCache()[sha1(($display ? 'D|' : 'I|') . $tex)] ?? null);
            if (is_string($mathml)) {
                return '<span slot="met-fallback" data-met-prerendered>' . $mathml . '</span>';
            }
            return '<span slot="met-fallback" data-met-fallback-text>' . $escape($tex) . '</span>';
        }
        return '';
    }

    /**
     * Delimited math in component body content (`$…$`, `$$…$$`, `\(…\)`,
     * `\[…\]`, display environments): [pattern, display, delimiter length
     * at each end]. The same list, in the same order, as
     * src/shared/mathDelimiters.mjs DELIMITER_PATTERNS (mathDelimiters.test.ts
     * compares them); see that file for the rules.
     */
    public const MATH_DELIMITERS = [
        ['(?<!\\\\)\\$\\$(?!\\$)[\\s\\S]+?\\$\\$', true, 2],
        ['(?<!\\\\)\\\\\\[[\\s\\S]+?\\\\\\]', true, 2],
        ['(?<!\\\\)\\\\\\([\\s\\S]+?\\\\\\)', false, 2],
        ['(?<!\\\\)\\\\begin\\{equation\\}[\\s\\S]*?\\\\end\\{equation\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{equation\\*\\}[\\s\\S]*?\\\\end\\{equation\\*\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{align\\}[\\s\\S]*?\\\\end\\{align\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{align\\*\\}[\\s\\S]*?\\\\end\\{align\\*\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{gather\\}[\\s\\S]*?\\\\end\\{gather\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{gather\\*\\}[\\s\\S]*?\\\\end\\{gather\\*\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{multline\\}[\\s\\S]*?\\\\end\\{multline\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{multline\\*\\}[\\s\\S]*?\\\\end\\{multline\\*\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{flalign\\}[\\s\\S]*?\\\\end\\{flalign\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{flalign\\*\\}[\\s\\S]*?\\\\end\\{flalign\\*\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{alignat\\}[\\s\\S]*?\\\\end\\{alignat\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{alignat\\*\\}[\\s\\S]*?\\\\end\\{alignat\\*\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{eqnarray\\}[\\s\\S]*?\\\\end\\{eqnarray\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{eqnarray\\*\\}[\\s\\S]*?\\\\end\\{eqnarray\\*\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{displaymath\\}[\\s\\S]*?\\\\end\\{displaymath\\}', true, 0],
        ['(?<!\\\\)\\\\begin\\{displaymath\\*\\}[\\s\\S]*?\\\\end\\{displaymath\\*\\}', true, 0],
        ['(?<![\\\\$])\\$(?![\\s$])(?:\\\\[^\\n]|[^$\\\\\\n])+?(?<!\\s)\\$(?![\\d$])', false, 1],
    ];

    /**
     * Render-time depth of met-component content per renderer: above 0
     * while rendering the body of a flow component, a components container
     * or a table cell. syntax/mathdelim.php turns delimited math into
     * <met-math> there (or everywhere, by configuration).
     *
     * @var array<int, int>
     */
    private static array $contentDepth = [];

    /** The renderer `$contentDepth` counts for: an earlier page's unclosed containers must not leak into the next. */
    private static ?Doku_Renderer $contentOwner = null;

    /** Called by the container syntaxes on their ENTER and EXIT calls. */
    public static function trackComponentContent(Doku_Renderer $renderer, $state): void
    {
        if (self::$contentOwner !== $renderer) {
            self::$contentOwner = $renderer;
            self::$contentDepth = [];
        }
        $key = spl_object_id($renderer);
        if ($state === DOKU_LEXER_ENTER) {
            self::$contentDepth[$key] = (self::$contentDepth[$key] ?? 0) + 1;
        } elseif ($state === DOKU_LEXER_EXIT) {
            $depth = (self::$contentDepth[$key] ?? 0) - 1;
            if ($depth > 0) {
                self::$contentDepth[$key] = $depth;
            } else {
                unset(self::$contentDepth[$key]);
            }
        }
    }

    public static function inComponentContent(Doku_Renderer $renderer): bool
    {
        return (self::$contentDepth[spl_object_id($renderer)] ?? 0) > 0;
    }

    /**
     * The TeX and display mode of one delimited-math match (lexed with
     * MATH_DELIMITERS), or null when it holds no TeX.
     *
     * @return array{tex: string, display: bool}|null
     */
    public static function delimitedMath(string $match): ?array
    {
        if (str_starts_with($match, '$$') || str_starts_with($match, '\\[')) {
            [$tex, $display] = [substr($match, 2, -2), true];
        } elseif (str_starts_with($match, '\\(')) {
            [$tex, $display] = [substr($match, 2, -2), false];
        } elseif (str_starts_with($match, '$')) {
            [$tex, $display] = [substr($match, 1, -1), false];
        } else {
            // A display environment is its own TeX.
            [$tex, $display] = [$match, true];
        }
        $tex = self::trimHtmlSpace($tex);
        return $tex === '' ? null : ['tex' => $tex, 'display' => $display];
    }

    /**
     * The <met-math> markup for one delimited expression: the same element
     * and fallback (pre-rendered MathML or the TeX) `<met math>` produces.
     */
    public static function delimitedMathHtml(string $tex, bool $display): string
    {
        $attrs = ['tex' => $tex];
        if ($display) {
            $attrs['display'] = '';
        }
        $tag = self::outputTag('math');
        return '<' . $tag . self::buildSafeAttrString('math', $attrs) . '>'
            . self::inlineFallback('math', $attrs)
            . '</' . $tag . '>';
    }

    public static function delimiterPattern(): string
    {
        return '/' . implode('|', array_map(
            static fn(array $d) => '(?:' . str_replace('/', '\\/', $d[0]) . ')',
            self::MATH_DELIMITERS,
        )) . '/';
    }

    /**
     * Escaped plain text in which every delimited-math match (the
     * MATH_DELIMITERS grammar syntax/mathdelim.php lexes) becomes
     * <met-math>, for text DokuWiki's lexer never sees: a figure's body
     * caption is captured as one token (syntax/figurecaption.php).
     */
    public static function textWithDelimitedMath(string $text): string
    {
        $pattern = self::delimiterPattern();
        $out = '';
        $offset = 0;
        if (preg_match_all($pattern, $text, $matches, PREG_OFFSET_CAPTURE)) {
            foreach ($matches[0] as [$match, $at]) {
                $math = self::delimitedMath($match);
                if ($math === null) {
                    continue;
                }
                $out .= htmlspecialchars(substr($text, $offset, $at - $offset), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')
                    . self::delimitedMathHtml($math['tex'], $math['display']);
                $offset = $at + strlen($match);
            }
        }
        return $out . htmlspecialchars(substr($text, $offset), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    /** Whether text holds delimited math (see textWithDelimitedMath()). */
    public static function hasDelimitedMath(string $text): bool
    {
        return self::textWithDelimitedMath($text) !== htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    /** @var array<string, string>|null */
    private static ?array $mathCache = null;

    /**
     * MathML elements and attributes a cached expression may contain.
     * Mirrors MATHML_ELEMENTS / MATHML_ATTRIBUTES / MATHML_VALUE in
     * src/shared/mathjax/texSetup.mjs (checked by texSetup.test.ts).
     */
    private const MATHML_ELEMENTS = [
        'math',
        'annotation',
        'annotation-xml',
        'maction',
        'maligngroup',
        'malignmark',
        'menclose',
        'merror',
        'mfrac',
        'mglyph',
        'mi',
        'mlabeledtr',
        'mmultiscripts',
        'mn',
        'mo',
        'mover',
        'mpadded',
        'mphantom',
        'mprescripts',
        'mroot',
        'mrow',
        'ms',
        'mspace',
        'msqrt',
        'mstyle',
        'msub',
        'msubsup',
        'msup',
        'mtable',
        'mtd',
        'mtext',
        'mtr',
        'munder',
        'munderover',
        'none',
        'semantics',
    ];
    private const MATHML_ATTRIBUTES = [
        'accent',
        'accentunder',
        'align',
        'columnalign',
        'columnlines',
        'columnspacing',
        'columnspan',
        'depth',
        'display',
        'displaystyle',
        'fence',
        'form',
        'frame',
        'height',
        'largeop',
        'linethickness',
        'lspace',
        'mathbackground',
        'mathcolor',
        'mathsize',
        'mathvariant',
        'maxsize',
        'minlabelspacing',
        'minsize',
        'movablelimits',
        'notation',
        'rowalign',
        'rowlines',
        'rowspacing',
        'rowspan',
        'rspace',
        'scriptlevel',
        'separator',
        'side',
        'stretchy',
        'symmetric',
        'voffset',
        'width',
        'xmlns',
    ];
    private const MATHML_VALUE = '/^[\w\s#.,%+\-()]*$/';
    private const MATHML_NS = 'http://www.w3.org/1998/Math/MathML';

    /**
     * The pre-rendered MathML cache (`dist/math-cache.json`, written by
     * scripts/prerender-math.mjs), keyed by sha1("D|"/"I|" + tex). Empty
     * when the file is absent, unreadable, an older format, or was built
     * for a different math configuration (macros, packages, numbering)
     * than this plugin build (`dist/math-config.json`): serving it could
     * show MathML the page renders differently. Every entry is re-checked
     * against the MathML allowlist here as well, so a tampered or stale
     * cache can never put arbitrary markup into a page; an entry that
     * fails is dropped and that expression falls back to its TeX source.
     *
     * @return array<string, string>
     */
    private static function mathCache(): array
    {
        if (self::$mathCache !== null) {
            return self::$mathCache;
        }
        self::$mathCache = [];
        $dir = dirname(__DIR__) . '/dist/';
        if (!is_file($dir . 'math-cache.json') || !is_file($dir . 'math-config.json')) {
            return self::$mathCache;
        }
        $data = json_decode((string) file_get_contents($dir . 'math-cache.json'), true);
        $config = json_decode((string) file_get_contents($dir . 'math-config.json'), true);
        if (
            !is_array($data) || !is_array($config)
            || ($data['version'] ?? null) !== 2
            || !is_string($config['fingerprint'] ?? null)
            || ($data['fingerprint'] ?? null) !== $config['fingerprint']
            || !is_array($data['entries'] ?? null)
        ) {
            return self::$mathCache;
        }
        foreach ($data['entries'] as $key => $mathml) {
            if (is_string($key) && is_string($mathml) && self::isSafeMathml($mathml)) {
                self::$mathCache[$key] = $mathml;
            }
        }
        return self::$mathCache;
    }

    /** True when `$mathml` is one <math> element built only from the
     * allowlisted MathML elements and attributes. */
    public static function isSafeMathml(string $mathml): bool
    {
        if (!str_starts_with($mathml, '<math') || preg_match('/<[!?]/', $mathml) === 1 || !class_exists('DOMDocument')) {
            return false;
        }
        $doc = new \DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $loaded = $doc->loadXML($mathml, LIBXML_NONET);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
        $root = $loaded ? $doc->documentElement : null;
        if ($root === null || $root->localName !== 'math') {
            return false;
        }
        $stack = [$root];
        while ($stack) {
            $node = array_pop($stack);
            if (!in_array($node->localName, self::MATHML_ELEMENTS, true)) {
                return false;
            }
            if ($node->namespaceURI !== null && $node->namespaceURI !== self::MATHML_NS) {
                return false;
            }
            foreach ($node->attributes as $attr) {
                if (
                    !in_array($attr->name, self::MATHML_ATTRIBUTES, true)
                    || preg_match(self::MATHML_VALUE, $attr->value) !== 1
                ) {
                    return false;
                }
            }
            foreach ($node->childNodes as $child) {
                if ($child instanceof \DOMElement) {
                    $stack[] = $child;
                } elseif (!($child instanceof \DOMText)) {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * The entry text of a `<met reference>` that has metadata but no
     * authored body, written into the page's HTML so crawlers and readers
     * without JavaScript see the entry rather than an empty list item (the
     * upgraded component simply shows it as the entry's body). The order
     * the wiki's hand-written entries use, mirrored exactly by the client
     * (referenceMetadata.ts referenceFallbackParts()) and the docs
     * compiler: "Authors, Year: Title, <i>Container</i>, Volume(Issue),
     * Pages, https://doi.org/...". The link carries DokuWiki's own
     * `urlextern` class, so it looks like every other external link on the
     * site. Empty when there is nothing to show.
     *
     * @param array<string, string> $attrs
     */
    /** Format semicolon-separated `Family, Given[, suffix]` authors without reordering them. */
    private static function formatReferenceAuthors(string $authors, string $style, string $conjunction = 'and', bool $incomplete = false): string
    {
        $initial = static function (string $part): string {
            if (preg_match('/^(?:\p{L}\.)+$/u', $part) === 1) {
                return $part;
            }
            if (preg_match('/\A\X/u', $part, $match) !== 1) {
                return '';
            }
            $letter = function_exists('mb_strtoupper')
                ? mb_strtoupper($match[0], 'UTF-8')
                : strtoupper($match[0]);
            return $letter . '.';
        };
        $givenInitials = static function (string $given) use ($initial): string {
            $words = preg_split('/\s+/u', $given, -1, PREG_SPLIT_NO_EMPTY) ?: [];
            return implode(' ', array_map(
                static fn(string $word): string => implode('-', array_map($initial, explode('-', $word))),
                $words,
            ));
        };
        $out = [];
        foreach (explode(';', $authors) as $raw) {
            $author = trim($raw);
            if ($author === '') {
                continue;
            }
            // "…": names left out here; the gap keeps its place.
            if ($author === "\u{2026}") {
                $out[] = $author;
                continue;
            }
            if (preg_match('/^\{(.+)\}$/su', $author, $literal) === 1) {
                // An institution: one name, shown without its braces.
                $out[] = $literal[1];
                continue;
            }
            $parts = array_map('trim', explode(',', $author));
            $family = $parts[0] ?? '';
            $given = $parts[1] ?? '';
            if ($family === '' || $given === '') {
                $out[] = $author;
                continue;
            }
            $suffix = implode(', ', array_values(array_filter(array_slice($parts, 2), 'strlen')));
            $tail = $suffix !== '' ? ', ' . $suffix : '';
            $initials = $givenInitials($given);
            $inverted = $family . ', ' . $initials . $tail;
            $natural = ($style === 'full-name' ? $given : $initials) . ' ' . $family . $tail;
            $out[] = $style === 'surname-first' || ($style === 'meteo' && count($out) === 0)
                ? $inverted
                : $natural;
        }
        // An incomplete list is never joined as if it were complete.
        if ($incomplete && $out !== [] && !in_array("\u{2026}", $out, true)) {
            return implode(', ', $out) . ', et al.';
        }
        // `A`, `A and B`, `A, B, and C` (shared with referenceMetadata.ts joinAuthors()).
        $word = $conjunction === 'ampersand' ? '&' : 'and';
        if ($conjunction === 'none' || count($out) < 2) {
            return implode(', ', $out);
        }
        if (count($out) === 2) {
            return $out[0] . ' ' . $word . ' ' . $out[1];
        }
        $last = array_pop($out);
        return implode(', ', $out) . ', ' . $word . ' ' . $last;
    }

    /**
     * The runs of a generated entry from a resolved record (camelCase
     * fields, referenceRecord()/resolveReference()) - the mirror of
     * referenceMetadata.ts referenceSegments(), held to
     * tests/fixtures/bibliography/format.json and pipeline.json:
     * ['text', value] | ['i'|'b', value] | ['a', text, href]. Type-aware:
     * a book's title takes the container style, a chapter reads "In: Eds
     * (Eds.), Book", a report names its number.
     *
     * @return list<array{0: string, 1: string, 2?: string}>
     */
    public static function referenceSegments(array $record, array $presentation = [], ?array &$shown = null, ?array &$unplaced = null): array
    {
        $unplaced = [];
        // The record fields the entry shows (referenceMetadata.ts
        // referenceCoverage()): reconstruction keeps an authored body
        // that held a field missing from this list.
        $shown = [];
        $get = static fn(string $key): string => trim(preg_replace('/\s+/u', ' ', (string) ($record[$key] ?? '')) ?? '');
        $type = metcomponents_bibresolve::profileType($get('type'));
        $authorStyle = $presentation['authorStyle'] ?? 'meteo';
        $conjunction = $presentation['authorConjunction'] ?? 'and';
        $containerStyle = $presentation['containerStyle'] ?? 'italic';
        $styled = static function (string $value, string $style): array {
            return match ($style) {
                'italic' => ['i', $value],
                'bold' => ['b', $value],
                'quoted' => ['text', "\u{201C}" . $value . "\u{201D}"],
                default => ['text', $value],
            };
        };
        $segments = [];
        $push = static function (array $segment, string $separator) use (&$segments): void {
            if ($segments !== [] && $separator !== '') {
                $segments[] = ['text', $separator];
            }
            $segments[] = $segment;
        };
        $authors = self::formatReferenceAuthors($get('authors'), $authorStyle, $conjunction, !empty($record['authorsIncomplete']));
        $year = $get('year') !== ''
            ? $get('year') . $get('yearSuffix')
            : ($get('status') !== '' ? $get('status') : (!empty($record['undated']) ? 'n.d.' : ''));
        $lead = implode(', ', array_filter([$authors !== '' ? $authors : $get('authorShort'), $year], 'strlen'));
        if ($lead !== '') {
            $push(['text', $lead], '');
        }
        if ($authors !== '' && $get('authors') !== '') {
            $shown[] = 'authors';
        }
        if ($get('year') !== '') {
            $shown[] = 'year';
            if ($get('yearSuffix') !== '') {
                $shown[] = 'yearSuffix';
            }
        }
        if ($get('status') !== '') {
            $shown[] = 'status';
        }
        // A date that is only a year is the year shown (a fuller one
        // follows the details).
        if ($get('date') !== '' && $get('date') === $get('year')) {
            $shown[] = 'date';
        }
        $title = preg_replace('/\.+$/u', '', $get('title')) ?? '';
        if ($title !== '') {
            $push($styled($title, $type === 'book' ? $containerStyle : ($presentation['titleStyle'] ?? 'plain')), ': ');
            $shown[] = 'title';
        }
        $container = $get('containerTitle');
        if ($type === 'incollection' && $container !== '') {
            $editors = self::formatReferenceAuthors($get('editor'), $authorStyle === 'meteo' ? 'initials-first' : $authorStyle, $conjunction);
            $count = count(array_filter(array_map('trim', explode(';', $get('editor'))), 'strlen'));
            $push(['text', 'In: ' . ($editors !== '' ? $editors . ' (' . ($count > 1 ? 'Eds.' : 'Ed.') . '), ' : '')], ', ');
            $segments[] = $styled($container, $containerStyle);
            $shown[] = 'containerTitle';
            if ($editors !== '') {
                $shown[] = 'editor';
            }
        } elseif ($container !== '') {
            $named = $type === 'techreport' && $get('number') !== '' ? $container . ' ' . $get('number') : $container;
            $push($styled($named, $containerStyle), ', ');
            $shown[] = 'containerTitle';
            if ($named !== $container) {
                $shown[] = 'number';
            }
        }
        // "in press", "accepted": shown where the year does not already hold it.
        // A status qualifies the container it was sent to; with none it
        // closes the details (referenceMetadata.ts).
        if ($get('year') !== '' && $get('status') !== '' && $container !== '') {
            $push(['text', '(' . $get('status') . ')'], ' ');
        }
        $details = [];
        if ($type === 'techreport' && $get('number') !== '' && $container === '') {
            $details[] = 'No. ' . $get('number');
            $shown[] = 'number';
        }
        $volume = $get('volume');
        if ($volume !== '' && $get('issue') !== '') {
            $volume .= '(' . $get('issue') . ')';
        }
        if ($volume !== '') {
            $details[] = $volume;
            $shown[] = 'volume';
            if ($get('issue') !== '') {
                $shown[] = 'issue';
            }
        }
        // An issue without a volume, or a number outside a report: still a
        // locator, written as such.
        // ... of the work the entry names.
        $located = $title !== '' || $container !== '';
        if ($get('issue') !== '' && $get('volume') === '' && $located) {
            $details[] = 'no. ' . $get('issue');
            $shown[] = 'issue';
        }
        if ($get('number') !== '' && $type !== 'techreport' && $located) {
            $details[] = 'No. ' . $get('number');
            $shown[] = 'number';
        }
        if ($get('pages') !== '') {
            $details[] = preg_replace('/\.+$/u', '', $get('pages')) ?? '';
            $shown[] = 'pages';
        }
        if ($get('editor') !== '' && $type !== 'incollection') {
            $editors = self::formatReferenceAuthors($get('editor'), $authorStyle === 'meteo' ? 'initials-first' : $authorStyle, $conjunction);
            if ($editors !== '') {
                $count = count(array_filter(array_map('trim', explode(';', $get('editor'))), 'strlen'));
                $details[] = $editors . ' (' . ($count > 1 ? 'Eds.' : 'Ed.') . ')';
                $shown[] = 'editor';
            }
        }
        // "EMS Annual Meeting, 4–9 September 2022, Bonn, Germany, poster": when,
        // where and how the work was given follow the event's name.
        foreach (['eventDate', 'eventPlace', 'presentation'] as $field) {
            if ($get($field) !== '') {
                $details[] = $get($field);
                $shown[] = $field;
            }
        }
        // "Version 1.2, Level 2": which release and product of a dataset; a
        // level the title already states is not repeated.
        if ($get('version') !== '') {
            $v = $get('version');
            $details[] = preg_match('/^\d/u', $v) === 1 ? 'Version ' . $v : $v;
            $shown[] = 'version';
        }
        if ($get('processingLevel') !== '') {
            if (mb_stripos($get('title'), $get('processingLevel')) === false) {
                $details[] = $get('processingLevel');
            }
            $shown[] = 'processingLevel';
        }
        // "Dissertation, University of Leipzig": the kind of degree leads its school.
        if ($get('genre') !== '') {
            $details[] = $get('genre');
            $shown[] = 'genre';
        }
        if ($get('publisher') !== '') {
            $details[] = $get('publisher');
            $shown[] = 'publisher';
        }
        // A date with a month or day: the year leads the entry, the full
        // date follows the details.
        if ($get('date') !== '' && $get('date') !== $get('year')) {
            $details[] = $get('date');
            $shown[] = 'date';
        }
        if ($get('isbn') !== '') {
            $details[] = 'ISBN ' . $get('isbn');
            $shown[] = 'isbn';
        }
        if ($get('issn') !== '') {
            $details[] = 'ISSN ' . $get('issn');
            $shown[] = 'issn';
        }
        if ($get('year') !== '' && $get('status') !== '' && $container === '') {
            $details[] = $get('status');
        }
        if ($details !== []) {
            $push(['text', implode(', ', $details)], ', ');
        }
        $doi = metcomponents_doi::normalize($get('doi'));
        $url = $get('url');
        $arxiv = $get('arxiv');
        if ($doi !== '') {
            $href = metcomponents_doi::url($doi);
            $doiStyle = $presentation['doiStyle'] ?? 'url';
            // `doi-style="none"` hides the DOI on purpose (exports keep it).
            $shown[] = 'doi';
            if ($doiStyle === 'label') {
                $push(['text', 'DOI: '], ', ');
                $segments[] = ['a', $doi, $href];
            } elseif ($doiStyle !== 'none') {
                $text = match ($doiStyle) {
                    'doi' => 'doi:' . $doi,
                    'identifier' => $doi,
                    'link' => 'DOI',
                    default => metcomponents_doi::displayUrl($doi),
                };
                $push(['a', $text, $href], ', ');
            }
        } elseif ($url !== '' && self::isSafeUrl($url, false)) {
            $push(['a', metcomponents_doi::displayLink($url), $url], ', ');
            $shown[] = 'url';
        } elseif ($arxiv !== '' && preg_match('~^[\w./-]+$~u', $arxiv) === 1) {
            $push(['a', 'arXiv:' . $arxiv, 'https://arxiv.org/abs/' . $arxiv], ', ');
            $shown[] = 'arxiv';
        }
        // Further identifiers beside the main one: a landing page beside a
        // DOI, an arXiv id beside either, a PubMed id.
        if ($doi !== '' && $url !== '' && self::isSafeUrl($url, false)) {
            $push(['a', metcomponents_doi::displayLink($url), $url], ', ');
            $shown[] = 'url';
        }
        if (($doi !== '' || in_array('url', $shown, true)) && $arxiv !== '' && preg_match('~^[\w./-]+$~u', $arxiv) === 1 && !in_array('arxiv', $shown, true)) {
            $push(['a', 'arXiv:' . $arxiv, 'https://arxiv.org/abs/' . $arxiv], ', ');
            $shown[] = 'arxiv';
        }
        // "Data: https://...": what else the work comes with, labelled as
        // written (referenceMetadata.ts relatedLinks()).
        foreach (explode("\n", (string) ($record['related'] ?? '')) as $line) {
            $parts = explode("\t", $line);
            if (count($parts) !== 3 || $parts[0] === '' || $parts[1] === '' || $parts[2] === '' || !self::isSafeUrl($parts[2], false)) {
                continue;
            }
            $push(['text', $parts[1] . (preg_match('/\s(?:at|from|on|in|via)$/iu', $parts[1]) === 1 ? ' ' : ': ')], ', ');
            $segments[] = ['a', metcomponents_doi::displayLink($parts[2]), $parts[2]];
            $shown[] = 'related';
        }
        $pmid = $get('pmid');
        if ($pmid !== '' && preg_match('/^\d+$/u', $pmid) === 1) {
            $push(['a', 'PMID: ' . $pmid, 'https://pubmed.ncbi.nlm.nih.gov/' . $pmid . '/'], ', ');
            $shown[] = 'pmid';
        }
        if ($segments !== [] && preg_match('/[.!?]$/u', $segments[count($segments) - 1][1]) !== 1) {
            $segments[] = ['text', '.'];
        }
        $merged = [];
        foreach ($segments as $segment) {
            $last = count($merged) - 1;
            if ($segment[0] === 'text' && $last >= 0 && $merged[$last][0] === 'text') {
                $merged[$last][1] .= $segment[1];
            } else {
                $merged[] = $segment;
            }
        }
        // Text extraction could not place in any field is never dropped: it
        // follows the constructed entry as written (referenceMetadata.ts).
        if ($merged === []) {
            return $merged;
        }
        $text = static function (string $value) use (&$merged): void {
            $last = count($merged) - 1;
            if ($last >= 0 && $merged[$last][0] === 'text') {
                $merged[$last][1] .= $value;
            } else {
                $merged[] = ['text', $value];
            }
        };
        $hrefs = [];
        foreach ($merged as $segment) {
            if ($segment[0] === 'a') {
                $hrefs[$segment[2]] = true;
            }
        }
        // Text no field holds goes before the entry's links, a left-over
        // link or second DOI after them; nothing is written twice
        // (referenceMetadata.ts referenceEntry()).
        $seen = [];
        // Text an attribute already states is in the entry once.
        foreach (metcomponents_bibresolve::FIELDS as $field) {
            if ($field !== 'type' && is_string($record[$field] ?? null) && $record[$field] !== '') {
                $seen[metcomponents_bibresolve::fold($record[$field])] = true;
            }
        }
        $words = [];
        $links = [];
        foreach ($record['analysis']['residual'] ?? [] as $raw) {
            $part = trim(preg_replace('/\s+/u', ' ', (string) $raw) ?? '');
            if ($part === '' || isset($seen[metcomponents_bibresolve::fold($part)])) {
                continue;
            }
            // Only what adds to the fields is carried over (residualRole()).
            if (preg_match('/^(?:link|url|doi):/u', $part) !== 1
                && metcomponents_bibresolve::residualRole($part, $record) !== 'supplementary') {
                continue;
            }
            $seen[metcomponents_bibresolve::fold($part)] = true;
            // A bare address left in the text is a link too.
            $link = preg_match('/^(?:link|url):(.+)$/u', $part, $m) === 1 ? $m[1]
                : (preg_match('~^https?://\S+$~u', $part) === 1 ? (preg_replace('/[.,;]+$/u', '', $part) ?? $part) : null);
            $doi = $link === null && preg_match('/^doi:(.+)$/u', $part, $m) === 1 ? $m[1] : null;
            $href = $link ?? ($doi !== null ? metcomponents_doi::url($doi) : null);
            if ($href !== null && ($link === null || self::isSafeUrl($link, false))) {
                if (isset($hrefs[$href])) {
                    continue;
                }
                $hrefs[$href] = true;
                // A link on text the entry shows (a title linked to its
                // page) stays on that text.
                if ($link !== null) {
                    foreach ($record['analysis']['links'] ?? [] as $label) {
                        if ($label['href'] !== $link || preg_match('~^(?:https?://|www\.|doi:|10\.\d)~iu', trim((string) $label['text'])) === 1) {
                            continue;
                        }
                        $labelText = trim(preg_replace('/\s+/u', ' ', (string) $label['text']) ?? '');
                        $sameHref = count(array_filter($record['analysis']['links'] ?? [], static fn(array $other): bool => $other['href'] === $link));
                        if (($label['occurrences'] ?? 1) === 1 && $sameHref === 1
                            && self::countInEntry($merged, ($label['before'] ?? '') . $labelText . ($label['after'] ?? '')) === 1
                            && self::placeInEntry($merged, $labelText, (string) ($label['before'] ?? ''), (string) ($label['after'] ?? ''),
                            static fn(string $value, ?string $outer): array => $outer !== null ? ['a', $value, $link, $outer] : ['a', $value, $link])) {
                            continue 2;
                        }
                        break;
                    }
                }
                $links[] = ['a', $link !== null ? metcomponents_doi::displayLink($link) : metcomponents_doi::displayUrl($doi), $href];
            } else {
                $words[] = $part;
            }
        }
        $firstLink = -1;
        foreach ($merged as $k => $segment) {
            if ($segment[0] === 'a') {
                $firstLink = $k;
                break;
            }
        }
        $joined = implode(', ', array_map(static fn(string $w): string => preg_replace('/\.$/u', '', $w) ?? $w, $words));
        $lastIndex = count($merged) - 1;
        if ($words !== [] && $firstLink > 0 && $merged[$firstLink - 1][0] === 'text' && str_ends_with($merged[$firstLink - 1][1], ', ')) {
            $merged[$firstLink - 1][1] .= $joined . ', ';
        } elseif ($words !== [] && $firstLink < 0 && $merged[$lastIndex][0] === 'text' && preg_match('/(?:[)\d]|\p{Ll}{3,})\.$/u', $merged[$lastIndex][1]) === 1) {
            // The entry's closing period, not an abbreviation's.
            $merged[$lastIndex][1] = substr($merged[$lastIndex][1], 0, -1) . ', ' . $joined . '.';
        } else {
            foreach ($words as $word) {
                $text(' ' . (preg_match('/[.!?]$/u', $word) === 1 ? $word : $word . '.'));
            }
        }
        foreach ($links as $segment) {
            $text(' ');
            $merged[] = $segment;
            $text('.');
        }
        $unplaced = self::placeMarkup($merged, $record);
        return $merged;
    }

    /** referenceMetadata.ts placeable(): a text or field segment. */
    private static function placeable(array $segment): bool
    {
        $kind = $segment[0];
        return ($kind === 'text' || $kind === 'i' || $kind === 'b') && !isset($segment[2]);
    }

    /** referenceMetadata.ts countInEntry(). */
    private static function countInEntry(array $segments, string $needle): int
    {
        $n = 0;
        foreach ($segments as $segment) {
            if (self::placeable($segment)) {
                $n += count(metcomponents_bibresolve::matchesIn($segment[1], $needle));
            }
        }
        return $n;
    }

    /**
     * referenceMetadata.ts placeInEntry(): wraps a stretch of the entry's
     * text in place - $marked, found with the letters and digits around
     * it in a text or field segment, becomes $make($value, $outer). False
     * when it has no place.
     */
    private static function placeInEntry(array &$segments, string $marked, string $before, string $after, callable $make): bool
    {
        $needle = $before . $marked . $after;
        foreach ($segments as $k => $segment) {
            $kind = $segment[0];
            if (!self::placeable($segment)) {
                continue;
            }
            $value = $segment[1];
            $piece = $make($marked, $kind === 'text' ? null : $kind);
            if ($piece === null) {
                continue;
            }
            $at = metcomponents_bibresolve::matchesIn($value, $needle)[0] ?? false;
            if ($at === false) {
                continue;
            }
            $start = $at + strlen($before);
            $end = $start + strlen($marked);
            $pieces = [];
            if ($start > 0) {
                $pieces[] = [$kind, substr($value, 0, $start)];
            }
            $pieces[] = $piece;
            if ($end < strlen($value)) {
                $pieces[] = [$kind, substr($value, $end)];
            }
            array_splice($segments, $k, 1, $pieces);
            return true;
        }
        return false;
    }

    /**
     * referenceMetadata.ts placeMarkup(): carries the body's markup onto
     * the entry, in place; emphasis over a whole field is presentation
     * (the field's style decides), emphasis inside text of the same style
     * would not show. Returns `markup:<kind>` for each span with no place.
     */
    private static function placeMarkup(array &$segments, array $record): array
    {
        $unplaced = [];
        $whole = [];
        foreach ([preg_replace('/\.+$/u', '', (string) ($record['title'] ?? '')), $record['containerTitle'] ?? '', $record['volume'] ?? '', $record['publisher'] ?? ''] as $value) {
            if ((string) $value !== '') {
                $whole[metcomponents_bibresolve::fold((string) $value)] = true;
            }
        }
        // Spans with the same text and surroundings are placed together,
        // only when the body and the entry hold that text equally often.
        $groups = [];
        $entryCounts = [];
        $spans = $record['analysis']['spans'] ?? [];
        foreach ($spans as $span) {
            $marked = trim(preg_replace('/\s+/u', ' ', (string) $span['text']) ?? '');
            $key = json_encode([$span['kind'], $marked, $span['before'] ?? '', $span['after'] ?? '']);
            $groups[$key] = ($groups[$key] ?? 0) + 1;
            $needle = ($span['before'] ?? '') . $marked . ($span['after'] ?? '');
            if (!isset($entryCounts[$needle])) {
                $entryCounts[$needle] = self::countInEntry($segments, $needle);
            }
        }
        foreach ($spans as $span) {
            $marked = trim(preg_replace('/\s+/u', ' ', (string) $span['text']) ?? '');
            if ($marked === '') {
                continue;
            }
            if (($span['kind'] === 'i' || $span['kind'] === 'b') && isset($whole[metcomponents_bibresolve::fold($marked)])) {
                continue;
            }
            $kind = $span['kind'];
            $size = $groups[json_encode([$kind, $marked, $span['before'] ?? '', $span['after'] ?? ''])];
            $needle = ($span['before'] ?? '') . $marked . ($span['after'] ?? '');
            if ($size !== ($span['occurrences'] ?? $size) || $size !== $entryCounts[$needle]) {
                $unplaced[] = 'markup:' . $kind;
                continue;
            }
            $placed = self::placeInEntry($segments, $marked, (string) ($span['before'] ?? ''), (string) ($span['after'] ?? ''),
                static fn(string $value, ?string $outer): ?array => $outer === $kind ? null : ($outer !== null ? [$kind, $value, $outer] : [$kind, $value]));
            if (!$placed) {
                $unplaced[] = 'markup:' . $kind;
            }
        }
        return $unplaced;
    }

    /**
     * The generated entry as server HTML (the no-JavaScript entry, and the
     * client's generated slot before upgrade). Empty when there is nothing
     * to show.
     */
    /** referenceEnhance.ts occurrences(): whole-word byte offsets of $needle. */
    private static function wholeWordAt(string $text, string $needle): array
    {
        return metcomponents_bibresolve::matchesIn($text, $needle);
    }

    /**
     * referenceEnhance.ts referenceEnhancements(): what of a body's plain
     * text can safely be formatted in the enhanced view - the container
     * where it stands exactly once, and bare `doi:` identifiers.
     * @return list<array{kind: string, text: string, tag?: string, href?: string}>
     */
    public static function referenceEnhancements(string $bodyText, array $record, string $containerStyle): array
    {
        $found = [];
        $tag = ['italic' => 'i', 'bold' => 'b'][$containerStyle] ?? null;
        if ($tag !== null) {
            $candidates = [(string) ($record['containerTitle'] ?? '')];
            foreach ($record['issues'] ?? [] as $issue) {
                if (($issue['field'] ?? null) === 'containerTitle' && ($issue['detail'] ?? '') !== '') {
                    $candidates[] = (string) $issue['detail'];
                }
            }
            // Outside the located work title only (referenceEnhance.ts).
            $title = trim((string) ($record['title'] ?? ''));
            $titleAt = $title === '' ? [] : self::wholeWordAt($bodyText, $title);
            foreach ($candidates as $raw) {
                $text = trim($raw);
                $at = $text === '' ? [] : self::wholeWordAt($bodyText, $text);
                $outside = $titleAt !== [];
                foreach ($titleAt as $from) {
                    if (!(($at[0] ?? 0) + strlen($text) <= $from || ($at[0] ?? 0) >= $from + strlen($title))) {
                        $outside = false;
                    }
                }
                if (mb_strlen($text) >= 3 && count($at) === 1 && $outside) {
                    $found[] = ['kind' => 'container', 'text' => $text, 'tag' => $tag];
                    break;
                }
            }
        }
        // A bare doi: up to whitespace; trimIdentifier() gives back sentence
        // punctuation and an unpartnered bracket (referenceEnhance.ts).
        if (preg_match_all('~\bdoi:\s*(10\.\d{4,9}/[^\s"]+)~iu', $bodyText, $matches, PREG_SET_ORDER) > 0) {
            foreach ($matches as $m) {
                $kept = metcomponents_doi::trimIdentifier($m[1]);
                $doi = preg_match('~^10\.\d{4,9}/.~u', $kept) === 1 ? metcomponents_doi::normalize($kept) : '';
                if ($doi !== '') {
                    $text = substr($m[0], 0, strlen($m[0]) - (strlen($m[1]) - strlen($kept)));
                    $found[] = ['kind' => 'doi', 'text' => $text, 'href' => metcomponents_doi::url($doi)];
                }
            }
        }
        return $found;
    }

    /**
     * referenceEnhance.ts applyEnhancements() over rendered body HTML: each
     * enhancement wraps its first eligible occurrence (inside one text node,
     * not already linked or formatted) in a `data-met-enhanced` element,
     * which the client's body reader looks through. Anything it cannot
     * place stays as authored.
     */
    public static function enhanceReferenceHtml(string $html, array $enhancements, string $linkTarget = 'new-tab'): string
    {
        if ($enhancements === [] || trim($html) === '' || !class_exists('DOMDocument')) {
            return $html;
        }
        $doc = new DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $loaded = $doc->loadHTML('<?xml encoding="utf-8"?><div id="met-enhance-root">' . $html . '</div>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
        $root = $loaded ? $doc->getElementById('met-enhance-root') : null;
        if ($root === null) {
            return $html;
        }
        $skip = ['a', 'i', 'em', 'cite', 'b', 'strong', 'code', 'tt', 'kbd', 'sub', 'sup', 'script', 'style'];
        $changed = false;
        foreach ($enhancements as $enhancement) {
            $xpath = new DOMXPath($doc);
            foreach ($xpath->query('.//text()', $root) ?: [] as $node) {
                $eligible = true;
                for ($el = $node->parentNode; $el !== null && $el !== $root; $el = $el->parentNode) {
                    if ($el instanceof DOMElement && (in_array(strtolower($el->tagName), $skip, true) || $el->hasAttribute('data-met-enhanced'))) {
                        $eligible = false;
                        break;
                    }
                }
                if (!$eligible) {
                    continue;
                }
                $at = self::wholeWordAt($node->data, $enhancement['text'])[0] ?? null;
                if ($at === null) {
                    continue;
                }
                $chars = mb_strlen(substr($node->data, 0, $at), 'UTF-8');
                $middle = $node->splitText($chars);
                $middle->splitText(mb_strlen($enhancement['text'], 'UTF-8'));
                $wrapper = $doc->createElement($enhancement['kind'] === 'doi' ? 'a' : $enhancement['tag']);
                if ($enhancement['kind'] === 'doi') {
                    $wrapper->setAttribute('href', $enhancement['href']);
                    $wrapper->setAttribute('class', 'urlextern');
                    if ($linkTarget === 'same-tab') {
                        $wrapper->setAttribute('rel', 'ugc nofollow');
                    } else {
                        $wrapper->setAttribute('target', '_blank');
                        $wrapper->setAttribute('rel', 'ugc nofollow noopener noreferrer');
                    }
                }
                $wrapper->setAttribute('data-met-enhanced', $enhancement['kind']);
                $middle->parentNode->replaceChild($wrapper, $middle);
                $wrapper->appendChild($middle);
                $changed = true;
                break;
            }
        }
        if (!$changed) {
            return $html;
        }
        $out = '';
        foreach ($root->childNodes as $child) {
            $out .= $doc->saveHTML($child);
        }
        return $out;
    }

    public static function referenceFallbackHtml(array $record, array $presentation = [], ?array &$shown = null, ?array &$unplaced = null): string
    {
        $escape = static fn(string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $segments = self::referenceSegments($record, $presentation, $shown, $unplaced);
        if ($segments === []) {
            return '';
        }
        $html = '';
        // Links open in a new tab unless the presentation says otherwise.
        $target = ($presentation['linkTarget'] ?? 'new-tab') === 'same-tab' ? '' : ' target="_blank" rel="noopener noreferrer"';
        foreach ($segments as $segment) {
            [$kind, $value] = $segment;
            $html .= match ($kind) {
                'text' => $escape($value),
                'a' => isset($segment[3])
                    ? '<' . $segment[3] . '><a class="urlextern" href="' . $escape($segment[2] ?? $value) . '"' . $target . '>' . $escape($value) . '</a></' . $segment[3] . '>'
                    : '<a class="urlextern" href="' . $escape($segment[2] ?? $value) . '"' . $target . '>' . $escape($value) . '</a>',
                // Authored markup inside a styled field: <i><sub>2</sub></i>.
                default => isset($segment[2])
                    ? '<' . $segment[2] . '><' . $kind . '>' . $escape($value) . '</' . $kind . '></' . $segment[2] . '>'
                    : '<' . $kind . '>' . $escape($value) . '</' . $kind . '>',
            };
        }
        return '<p data-met-reference-generated slot="met-generated">' . $html . '</p>';
    }

    /**
     * Fills in `intrinsic-width`/`intrinsic-height` for a figure whose
     * `src` is an image in this wiki's own media library and which does
     * not author them, so both the fallback image and the upgraded
     * component reserve the image's aspect ratio before it loads instead
     * of growing from zero height when it arrives. Read once per render
     * (the result is in DokuWiki's XHTML cache); external URLs, SVGs and
     * anything unreadable are left alone.
     *
     * @param array<string, string> $attrs
     * @return array<string, string>
     */
    public static function withLocalImageSize(array $attrs): array
    {
        if (isset($attrs['intrinsic-width']) || isset($attrs['intrinsic-height']) || !isset($attrs['src'])) {
            return $attrs;
        }
        if (!self::imagesAvailable()) {
            return $attrs;
        }
        $id = metcomponents_image_source::mediaId($attrs['src']);
        $source = $id === null ? null : metcomponents_image_source::describe($id);
        if ($source !== null) {
            $attrs['intrinsic-width'] = (string) $source['width'];
            $attrs['intrinsic-height'] = (string) $source['height'];
        }
        return $attrs;
    }

    /**
     * Records the custom element an instruction renders in the page's
     * metadata (`plugin_metcomponents` > `tags`), DokuWiki's own per-page
     * store, refreshed whenever the page is re-rendered - so action.php can
     * preload exactly the components a page uses without parsing it.
     */
    public static function recordComponent(Doku_Renderer $renderer, $data): void
    {
        if (!$renderer instanceof Doku_Renderer_metadata || !is_array($data)) {
            return;
        }
        self::syncRenderer($renderer);
        $name = (string) ($data['name'] ?? '');
        if ($name === '' || ($data['valid'] ?? true) === false) {
            return;
        }
        $attrs = isset($data['attrs']) && is_string($data['attrs']) ? self::parseAttrs($data['attrs']) : [];
        if (is_array($data['referenceBody'] ?? null)) {
            // Not an attribute: the authored body, for extraction only.
            $attrs['__body'] = $data['referenceBody'];
        } elseif (is_string($data['referenceBody'] ?? null) && trim($data['referenceBody']) !== '') {
            // Instructions cached by an earlier version: a plain-text body.
            $attrs['__body'] = [['text' => $data['referenceBody']]];
        }
        if ($name === 'hero') {
            // The homepage hero can be the page's only authored heading.
            // Preserve explicit DokuWiki metadata, while giving social
            // metadata a useful title and abstract when neither exists.
            $title = trim(self::plainText($attrs['title'] ?? ''));
            if ($title !== '' && trim((string) ($renderer->meta['title'] ?? '')) === '') {
                $renderer->meta['title'] = $title;
            }
            $summary = trim(self::plainText($attrs['summary'] ?? ''));
            if ($summary !== '' && trim((string) ($renderer->meta['description']['abstract'] ?? '')) === '') {
                $renderer->meta['description']['abstract'] = $summary;
            }
        }
        $entry = self::entry($name);
        $partOf = $entry['authoring']['partOf'] ?? null;
        if (self::nativeElement($name) !== null && $partOf !== null && ($entry['attributes'] ?? []) === []) {
            // A structural part (`table-row`): nothing of its own to load,
            // style or describe - its parent records the page's needs.
            return;
        }
        $renderer->meta['plugin_metcomponents']['present'] = true;
        if (self::nativeElement($name) !== null) {
            // Compiled to native HTML: no browser chunk, but the page needs
            // the component's stylesheet (action.php pageComponentTags()).
            $renderer->meta['plugin_metcomponents']['styles'][self::outputTag($partOf ?? $name)] = true;
        } elseif (empty($entry['authoring']['metadata'])) {
            $renderer->meta['plugin_metcomponents']['tags'][self::outputTag($name)] = true;
        }
        if ($attrs !== []) {
            self::recordStructuredData($renderer, $name, $attrs);
            self::recordMedia($renderer, $name, $attrs);
        }
        if (is_array($data['projectHeader'] ?? null) && !isset($renderer->meta['plugin_metcomponents']['project']['header'])) {
            $renderer->meta['plugin_metcomponents']['project']['header'] = $data['projectHeader'];
        }
    }

    /**
     * Records which of this wiki's own media files a page's components
     * show (`plugin_metcomponents` > `media`). Their sizes and responsive
     * candidates are written into the page's cached HTML, so action.php
     * makes that cache depend on the files: replace one and the page is
     * rendered again.
     *
     * @param array<string, string> $attrs
     */
    private static function recordMedia(Doku_Renderer $renderer, string $name, array $attrs): void
    {
        if (!self::imagesAvailable()) {
            return;
        }
        foreach (self::securityCategoriesByAttribute($name) as $attr => $security) {
            if ($security === 'image-url' && isset($attrs[$attr])) {
                $id = metcomponents_image_source::mediaId($attrs[$attr]);
                if ($id !== null) {
                    $renderer->meta['plugin_metcomponents']['media'][cleanID($id)] = true;
                }
            }
        }
    }

    /**
     * The sort a `<met-card-grid>`'s server HTML can apply itself, from its
     * parsed attributes: `['by' => ..., 'type' => ..., 'desc' => bool]`,
     * or null. Only `date` and `number` keys: their order is exactly
     * reproducible here, whereas `text` compares with the browser's own
     * locale collation, so a text-sorted grid is left to the browser.
     */
    public static function cardGridServerSort(array $attrs): ?array
    {
        $direction = $attrs['sort'] ?? 'none';
        $by = $attrs['sort-by'] ?? '';
        $type = $attrs['sort-type'] ?? 'text';
        if (!in_array($direction, ['asc', 'desc'], true) || $by === '' || !in_array($type, ['date', 'number'], true)) {
            return null;
        }
        return ['by' => $by, 'type' => $type, 'desc' => $direction === 'desc'];
    }

    /**
     * A sorted `<met-card-grid>`'s cards in the order the browser would
     * sort them (CardGrid.element.ts, sortCards.ts), so the page arrives
     * in its final order: the grid no longer rearranges its cards after it
     * upgrades (a large layout shift), and the first card, whose image
     * prioritizeFirstImage() loads eagerly, is the one actually shown
     * first. The browser's own sort then finds nothing to move.
     *
     * Mirrors sortCards.ts exactly: a missing or invalid key sorts after
     * every valid one in either direction, and equal keys keep authored
     * order (an explicit index tie-break: usort is only stable from PHP 8).
     * `$html` is everything rendered between the grid's tags; it is
     * returned unchanged unless it is only `<met-card>` elements and
     * whitespace, and when a number key is one only JavaScript's Number()
     * reads (`0x1F`, non-ASCII spacing), so the two never disagree.
     */
    public static function sortCardGridChildren(string $html, array $sort): string
    {
        if (preg_match_all('/<met-card(?=[\s>])|<\/met-card>/', $html, $tags, PREG_OFFSET_CAPTURE) === false) {
            return $html;
        }
        $cards = [];
        $depth = 0;
        $start = 0;
        $end = 0;
        foreach ($tags[0] as [$tag, $offset]) {
            if ($tag !== '</met-card>') {
                if ($depth++ === 0) {
                    if (trim(substr($html, $end, $offset - $end)) !== '') {
                        return $html;
                    }
                    $start = $offset;
                }
            } elseif (--$depth === 0) {
                $end = $offset + strlen($tag);
                $cards[] = substr($html, $start, $end - $start);
            } elseif ($depth < 0) {
                return $html;
            }
        }
        if ($depth !== 0 || count($cards) < 2 || trim(substr($html, $end)) !== '') {
            return $html;
        }

        $attr = '/^<met-card\b[^>]*?\sdata-' . preg_quote($sort['by'], '/') . '="([^"]*)"/i';
        $raws = [];
        foreach ($cards as $card) {
            $raws[] = preg_match($attr, $card, $m) === 1
                ? html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8')
                : null;
        }
        $order = self::sortedCardOrder($raws, $sort);
        if ($order === null) {
            return $html;
        }
        return implode('', array_map(static fn(int $index): string => $cards[$index], $order));
    }

    /**
     * The positions of cards with these raw sort keys (null: no key) in
     * sorted order - sortCards.ts: a missing or invalid key sorts after
     * every valid one in either direction, equal keys keep authored order.
     * Null when a key is one only JavaScript reads (numberKey() false).
     *
     * @param list<?string> $raws
     * @return list<int>|null
     */
    private static function sortedCardOrder(array $raws, array $sort): ?array
    {
        $keyed = [];
        foreach ($raws as $index => $raw) {
            $key = null;
            if ($raw !== null) {
                $key = $sort['type'] === 'date' ? self::isoDateKey($raw) : self::numberKey($raw);
                if ($key === false) {
                    return null;
                }
            }
            $keyed[] = ['key' => $key, 'index' => $index];
        }
        $sign = $sort['desc'] ? -1 : 1;
        usort($keyed, static function (array $a, array $b) use ($sign): int {
            if ($a['key'] === null || $b['key'] === null) {
                $cmp = ($a['key'] === null) <=> ($b['key'] === null);
            } else {
                $cmp = $sign * (is_string($a['key']) ? strcmp($a['key'], $b['key']) <=> 0 : $a['key'] <=> $b['key']);
            }
            return $cmp !== 0 ? $cmp : $a['index'] <=> $b['index'];
        });
        return array_column($keyed, 'index');
    }

    /** sortCards.ts isValidIsoDateKey(): a real YYYY-MM-DD date, compared as a string; null if invalid. */
    private static function isoDateKey(string $raw): ?string
    {
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $raw, $m) !== 1) {
            return null;
        }
        [$year, $month, $day] = [(int) $m[1], (int) $m[2], (int) $m[3]];
        if ($month < 1 || $month > 12) {
            return null;
        }
        $leap = ($year % 4 === 0 && $year % 100 !== 0) || $year % 400 === 0;
        $days = [31, $leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][$month - 1];
        return $day >= 1 && $day <= $days ? $raw : null;
    }

    /**
     * sortCards.ts isValidNumberKey() (`Number(trimmed)` finite): the
     * number, or null if JavaScript reads it as NaN or infinite. False for
     * a value only JavaScript's own number grammar handles (hexadecimal,
     * binary, octal, Unicode spacing): the caller then leaves the order to
     * the browser.
     */
    private static function numberKey(string $raw)
    {
        $value = trim($raw, " \t\n\r\x0B\f");
        if (preg_match('/[^\x20-\x7E]/', $value) === 1 || preg_match('/^0[xob]/i', $value) === 1) {
            return false;
        }
        if (preg_match('/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i', $value) !== 1) {
            return null;
        }
        $number = (float) $value;
        return is_finite($number) ? $number : null;
    }

    /**
     * The page's first VISIBLE server-rendered fallback image loads eagerly
     * when its author set no priority (see action.php prioritizeFirstImage()
     * for why). Images inside a `<met-tab>` that is not its tab set's
     * initially open one (`data-met-initial`) are skipped: they are hidden
     * until a reader opens that tab, so loading them eagerly would only
     * compete with the image that is actually on screen. Only ever one
     * image: if the first visible one has an authored `fetch-priority`,
     * nothing else is promoted.
     */
    public static function prioritizeFirstImage(string $html): string
    {
        // `data-met-media` marks the one image of a slider's initial slide:
        // the other slides are never LCP candidates.
        $pattern = '/<picture (?:slot="met-fallback"|data-met-media)>.*?<\/picture>|<img (?:slot="met-fallback"|data-met-media)[^>]*>|<\/?met-tabs?\b[^>]*>/s';
        if (preg_match_all($pattern, $html, $matches, PREG_OFFSET_CAPTURE) === false) {
            return $html;
        }
        $tokens = $matches[0];
        // Pass 1: which tab sets mark an initially open tab of their own.
        $marks = [];
        $sets = [];
        foreach ($tokens as $i => [$tag]) {
            if (str_starts_with($tag, '<met-tabs')) {
                $sets[] = $i;
                $marks[$i] = false;
            } elseif (str_starts_with($tag, '</met-tabs')) {
                array_pop($sets);
            } elseif (str_starts_with($tag, '<met-tab') && $sets !== [] && str_contains($tag, ' data-met-initial')) {
                $marks[end($sets)] = true;
            }
        }
        // Pass 2: the first fallback image outside every hidden tab. A tab
        // is shown when it is marked initial, or - in a set marking none -
        // when it is the set's first tab.
        $sets = [];
        $hidden = [];
        foreach ($tokens as $i => [$tag, $offset]) {
            if (str_starts_with($tag, '<met-tabs')) {
                $sets[] = ['marked' => $marks[$i] ?? false, 'seen' => 0];
            } elseif (str_starts_with($tag, '</met-tabs')) {
                array_pop($sets);
            } elseif (str_starts_with($tag, '</met-tab')) {
                array_pop($hidden);
            } elseif (str_starts_with($tag, '<met-tab')) {
                $set = $sets === [] ? null : array_key_last($sets);
                $first = $set !== null && $sets[$set]['seen']++ === 0;
                $shown = $set === null
                    || str_contains($tag, ' data-met-initial')
                    || (!$sets[$set]['marked'] && $first);
                $hidden[] = !$shown;
            } elseif (!in_array(true, $hidden, true)) {
                if (str_contains($tag, ' fetchpriority=') || !str_contains($tag, ' loading="lazy"')) {
                    return $html;
                }
                // The LCP candidate: eager and high priority, and no
                // `sizes="auto"` (only valid on a lazy image).
                $promoted = str_replace(
                    [' loading="lazy"', 'sizes="auto, '],
                    [' fetchpriority="high" loading="eager"', 'sizes="'],
                    $tag,
                );
                if (str_starts_with($tag, '<picture') && class_exists('metcomponents_image_handler', false)) {
                    metcomponents_image_handler::warm(self::warmCandidates($tag));
                }
                return substr_replace($html, $promoted, $offset, strlen($tag));
            }
        }
        return $html;
    }

    /**
     * The derivative URLs of a `<picture>` worth encoding ahead of the
     * first visitor: per format, the candidates nearest a phone (640) and
     * a laptop (1280) width.
     *
     * @return list<string>
     */
    private static function warmCandidates(string $picture): array
    {
        preg_match_all('/<source [^>]*srcset="([^"]*)"/', $picture, $sets);
        $urls = [];
        foreach ($sets[1] as $srcset) {
            $entries = [];
            foreach (explode(', ', html_entity_decode($srcset)) as $entry) {
                [$url, $width] = array_pad(explode(' ', trim($entry), 2), 2, '0w');
                $entries[(int) $width] = $url;
            }
            foreach ([640, 1280] as $target) {
                $nearest = null;
                foreach (array_keys($entries) as $width) {
                    if ($nearest === null || abs($width - $target) < abs($nearest - $target)) {
                        $nearest = $width;
                    }
                }
                if ($nearest !== null) {
                    $urls[$entries[$nearest]] = $entries[$nearest];
                }
            }
        }
        return array_values($urls);
    }

    /**
     * A page abstract as a search-result description: whitespace collapsed,
     * and cut at a word boundary to about `$limit` characters (160: what
     * search engines show) with an ellipsis. UTF-8 safe through DokuWiki's
     * own PhpString (the mbstring extension is not a DokuWiki requirement).
     */
    public static function metaDescription(string $abstract, int $limit = 160): string
    {
        $text = trim(preg_replace('/\s+/u', ' ', $abstract) ?? '');
        if (\dokuwiki\Utf8\PhpString::strlen($text) <= $limit) {
            return $text;
        }
        $cut = (string) \dokuwiki\Utf8\PhpString::substr($text, 0, $limit - 3);
        // A space is a single ASCII byte in UTF-8, so a byte offset is a
        // safe place to cut.
        $space = strrpos($cut, ' ');
        if ($space !== false && $space > strlen($cut) * 0.6) {
            $cut = substr($cut, 0, $space);
        }
        return rtrim($cut, " ,;:.") . '…';
    }

    /** Upper bound on recorded figures/references per page (structured data). */
    private const STRUCTURED_DATA_LIMIT = 60;

    /**
     * A component's attributes with its `preset` expanded: every attribute
     * the preset stands for that the author did not set explicitly is
     * added, so the rendered HTML carries ordinary attributes that every
     * stylesheet (the plugin's and the site's own) already understands.
     * Mirrored by the docs compiler (compile.ts expandPreset()).
     */
    public static function expandPreset(string $name, array $attrs): array
    {
        if ($name !== 'project') {
            return $attrs;
        }
        foreach (metcomponents_project::preset($attrs['preset'] ?? '')['attributes'] ?? [] as $key => $value) {
            if (!array_key_exists($key, $attrs)) {
                $attrs[$key] = $value;
            }
        }
        return $attrs;
    }

    /**
     * A project header's title and people, read from the DokuWiki
     * instructions authored inside `<met project-header>`: the first
     * heading is the title, and every internal link with a text label is
     * a person (or group) - `[[:researchers#jdoe|Jane Doe (PI)]]` becomes
     * `['name' => 'Jane Doe', 'role' => 'PI', 'id' => ':researchers#jdoe']`.
     * A trailing parenthesized role is split off the name. Bounded, plain
     * text only.
     *
     * @param array $calls the handler's instructions from the header's ENTER on
     * @return array{title?: string, people: list<array{name: string, role?: string, id: string}>}
     */
    /**
     * The readable text of a run of parser instructions - a reference's
     * authored body as a reader sees it: text, link labels (or the URL
     * itself), unformatted and code spans. Formatting is dropped.
     *
     * @param list<array> $calls
     */
    public static function plainTextFromCalls(array $calls): string
    {
        $text = '';
        foreach ($calls as $call) {
            $args = $call[1] ?? [];
            switch ($call[0] ?? '') {
                case 'cdata':
                case 'unformatted':
                case 'monospace_open':
                    $text .= is_string($args[0] ?? null) ? $args[0] : '';
                    break;
                case 'externallink':
                case 'internallink':
                case 'interwikilink':
                case 'emaillink':
                    $label = $args[1] ?? null;
                    $text .= is_string($label) && $label !== '' ? $label : (string) ($args[0] ?? '');
                    break;
                case 'doublequoteopening':
                case 'doublequoteclosing':
                    $text .= '"';
                    break;
                case 'singlequoteopening':
                case 'singlequoteclosing':
                case 'apostrophe':
                    $text .= "'";
                    break;
                case 'entity':
                    $text .= match ((string) ($args[0] ?? '')) {
                        '--' => "\u{2013}", '---' => "\u{2014}", '...' => "\u{2026}",
                        default => (string) ($args[0] ?? ''),
                    };
                    break;
                case 'linebreak':
                case 'p_open':
                case 'p_close':
                    $text .= ' ';
                    break;
            }
        }
        return trim(preg_replace('/\s+/u', ' ', $text) ?? '');
    }

    /**
     * A reference's authored body as body-model pieces (bibextract.php
     * bodyModel(), referenceBody.ts domBodyPieces()): text as the page
     * shows it (DokuWiki's typographic quotes and entities), link targets,
     * and the semantic markup spans (i, b, sub, sup, code).
     *
     * @param list<array> $calls
     * @return list<array{text: string, href?: string, kind?: string}>
     */
    public static function bodyPiecesFromCalls(array $calls): array
    {
        global $lang;
        $quote = static fn(string $key, string $default): string => is_string($lang[$key] ?? null) ? $lang[$key] : $default;
        $kinds = [
            'emphasis' => 'i', 'underline' => 'i', 'strong' => 'b',
            'subscript' => 'sub', 'superscript' => 'sup', 'monospace' => 'code',
        ];
        $open = [];
        $pieces = [];
        $add = static function (string $text, ?string $href = null) use (&$pieces, &$open): void {
            if ($text === '') {
                return;
            }
            $piece = ['text' => $text];
            if ($href !== null && $href !== '') {
                $piece['href'] = $href;
            }
            // Every open kind, outer to inner (referenceBody.ts
            // domBodyPieces()): nested emphasis keeps both.
            $kinds = array_values(array_unique($open));
            if ($kinds !== []) {
                $piece['kinds'] = $kinds;
            }
            $pieces[] = $piece;
        };
        foreach ($calls as $call) {
            $name = (string) ($call[0] ?? '');
            $args = $call[1] ?? [];
            if (preg_match('/^(emphasis|underline|strong|subscript|superscript|monospace)_(open|close)$/', $name, $m) === 1) {
                if ($m[2] === 'open') {
                    $open[] = $kinds[$m[1]];
                } else {
                    array_pop($open);
                }
                continue;
            }
            switch ($name) {
                case 'plugin':
                    // Match mathSource.ts even when the fallback contains
                    // MathML or is empty. Do not copy any rendered markup.
                    $data = $args[1] ?? [];
                    if (($args[0] ?? '') === 'metcomponents_mathdelim') {
                        $math = self::delimitedMath((string) ($data['match'] ?? ''));
                        if ($math !== null) {
                            $add($math['display'] ? '\\[' . $math['tex'] . '\\]' : '\\(' . $math['tex'] . '\\)');
                        }
                    } elseif (($args[0] ?? '') === 'metcomponents_inline'
                        && ($data['name'] ?? '') === 'math' && ($data['valid'] ?? true)) {
                        $attrs = self::parseAttrs((string) ($data['attrs'] ?? ''));
                        $tex = $attrs['tex'] ?? '';
                        if ($tex !== '') {
                            $display = isset($attrs['display']) && self::boolAttr($attrs['display']);
                            $add($display ? '\\[' . $tex . '\\]' : '\\(' . $tex . '\\)');
                        }
                    }
                    break;
                case 'cdata':
                case 'unformatted':
                    $add(is_string($args[0] ?? null) ? $args[0] : '');
                    break;
                case 'externallink':
                case 'emaillink':
                case 'internallink':
                case 'interwikilink':
                    $target = (string) ($args[0] ?? '');
                    $label = $args[1] ?? null;
                    $href = match ($name) {
                        'externallink' => $target,
                        'emaillink' => 'mailto:' . $target,
                        'internallink' => function_exists('wl') ? wl(cleanID($target)) : $target,
                        default => $target,
                    };
                    $add(is_string($label) && $label !== '' ? $label : $target, $href);
                    break;
                case 'doublequoteopening':
                    $add($quote('doublequoteopening', "\u{201C}"));
                    break;
                case 'doublequoteclosing':
                    $add($quote('doublequoteclosing', "\u{201D}"));
                    break;
                case 'singlequoteopening':
                    $add($quote('singlequoteopening', "\u{2018}"));
                    break;
                case 'singlequoteclosing':
                    $add($quote('singlequoteclosing', "\u{2019}"));
                    break;
                case 'apostrophe':
                    $add($quote('apostrophe', "\u{2019}"));
                    break;
                case 'entity':
                    $add(match ((string) ($args[0] ?? '')) {
                        '--' => "\u{2013}", '---' => "\u{2014}", '...' => "\u{2026}",
                        default => (string) ($args[0] ?? ''),
                    });
                    break;
                case 'linebreak':
                case 'p_open':
                case 'p_close':
                    $add(' ');
                    break;
            }
        }
        return $pieces;
    }

    /**
     * A reference's authored attributes as an explicit record, keyed as
     * the extractor's fields (`containerTitle`, ...); referenceMetadata.ts
     * readExplicitMetadata(). A final `others` / `et al.` author entry
     * marks the list incomplete.
     *
     * @param array<string, string> $attrs
     */
    public static function referenceRecord(array $attrs): array
    {
        $clean = static fn(string $key): string => trim(metcomponents_bibextract::canonicalPiece((string) ($attrs[$key] ?? ''), false));
        $record = [];
        foreach (metcomponents_bibextract::ATTRIBUTES as $field => $attribute) {
            $value = $clean($attribute);
            if ($value !== '') {
                $record[$field] = $value;
            }
        }
        // related-url/-role/-label, related-2-*, related-3-* (referenceMetadata.ts relatedAttributes()).
        $lines = [];
        foreach (['related', 'related-2', 'related-3'] as $slot) {
            $url = $clean($slot . '-url');
            if ($url === '') {
                continue;
            }
            $role = strtolower($clean($slot . '-role'));
            $known = in_array($role, ['data', 'code', 'supplement', 'preprint', 'slides', 'poster', 'video'], true) ? $role : 'related';
            $label = $clean($slot . '-label');
            $lines[] = $known . "\t" . ($label !== '' ? $label : ucfirst($known)) . "\t" . $url;
        }
        if ($lines !== []) {
            $record['related'] = implode("\n", $lines);
        }
        if (isset($record['doi'])) {
            $record['doi'] = metcomponents_doi::normalize($record['doi']);
            if ($record['doi'] === '') {
                unset($record['doi']);
            }
        }
        if (isset($record['authors'])) {
            $entries = array_values(array_filter(array_map('trim', explode(';', $record['authors'])), 'strlen'));
            $last = $entries[count($entries) - 1] ?? '';
            if (preg_match('/^(?:others|et\s+al\.?)$/iu', $last) === 1) {
                array_pop($entries);
                $record['authorsIncomplete'] = true;
                if ($entries === []) {
                    unset($record['authors']);
                } else {
                    $record['authors'] = implode('; ', $entries);
                }
            }
        }
        if ($clean('author-short') !== '') {
            $record['authorShort'] = $clean('author-short');
        }
        return $record;
    }

    /**
     * The whole pipeline for one reference (referenceMetadata.ts
     * readReferenceMetadata()): the explicit record, and - when extraction
     * is on and there is an authored body - the body model, its
     * fingerprint, the raw extraction, and the resolved record with its
     * analysis.
     *
     * @param array<string, string> $attrs
     * @param list<array>|null $pieces bodyPiecesFromCalls()
     * @return array{record: array, extraction?: array, fp?: string}
     */
    public static function resolveReference(array $attrs, ?array $pieces, string $extract, string $typeHint = ''): array
    {
        $record = self::referenceRecord($attrs);
        if ($extract === 'off' || $pieces === null || $pieces === []) {
            return ['record' => metcomponents_bibresolve::resolve($record, null)];
        }
        $body = metcomponents_bibextract::bodyModel($pieces);
        if ($body['text'] === '') {
            return ['record' => metcomponents_bibresolve::resolve($record, null)];
        }
        // Explicit metadata informs segmentation, and is part of what the
        // extraction's fingerprint covers (referenceMetadata.ts extractedFor()).
        $hints = metcomponents_bibresolve::extractionHints($record, $typeHint);
        $extraction = metcomponents_bibextract::extract($body, $hints);
        $resolved = metcomponents_bibresolve::resolve($record, $extraction);
        $resolved['analysis'] = metcomponents_bibresolve::analysis($body, $extraction);
        return ['record' => $resolved, 'extraction' => $extraction,
            'fp' => metcomponents_bibextract::fingerprint($body, metcomponents_bibresolve::extractionContext($hints))];
    }

    /**
     * The `data-met-extracted` payload: the raw extraction and the body
     * fingerprint it belongs to. The client re-resolves it against the
     * current attributes, and re-extracts once the body no longer matches.
     */
    public static function extractedAttribute(array $resolution): string
    {
        if (!isset($resolution['extraction'])) {
            return '';
        }
        $extraction = $resolution['extraction'];
        $json = json_encode([
            'v' => metcomponents_bibextract::version(),
            'fp' => $resolution['fp'],
            'fields' => (object) $extraction['fields'],
            'issues' => $extraction['issues'],
            'residual' => $extraction['residual'],
            'evidence' => (object) $extraction['evidence'],
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        return $json === false ? '' : $json;
    }

    public static function projectHeaderFromCalls(array $calls): array
    {
        $result = ['people' => []];
        $seen = [];
        $inStrong = false;
        $strong = '';
        foreach ($calls as $call) {
            if (!is_array($call) || !is_string($call[0] ?? null) || !is_array($call[1] ?? null)) {
                continue;
            }
            if ($call[0] === 'header' && !isset($result['title']) && is_string($call[1][0] ?? null)) {
                $title = trim(preg_replace('/\s+/u', ' ', $call[1][0]) ?? '');
                if ($title !== '') {
                    $result['title'] = mb_substr($title, 0, 300);
                }
                continue;
            }
            // The first bold run in the meta lines names the institution
            // ("Project by \\ **Deutscher Wetterdienst**").
            if ($call[0] === 'strong_open' && !isset($result['institution'])) {
                $strong = '';
                $inStrong = true;
                continue;
            }
            if ($inStrong && $call[0] === 'cdata' && is_string($call[1][0] ?? null)) {
                $strong .= $call[1][0];
                continue;
            }
            // A linked institution (`**[[:inst:dwd|DWD]]**`) is the
            // institution's name, not a person.
            if ($inStrong && $call[0] === 'internallink') {
                $linkLabel = $call[1][1] ?? null;
                $linkId = $call[1][0] ?? null;
                $strong .= is_string($linkLabel) && $linkLabel !== '' ? $linkLabel : (is_string($linkId) ? noNS($linkId) : '');
                continue;
            }
            if ($inStrong && $call[0] === 'strong_close') {
                $inStrong = false;
                $institution = trim(preg_replace('/\s+/u', ' ', $strong) ?? '', " \t\n\r\0\x0B,;:");
                if ($institution !== '') {
                    $result['institution'] = mb_substr($institution, 0, 200);
                }
                continue;
            }
            if ($call[0] !== 'internallink' || count($result['people']) >= 24) {
                continue;
            }
            [$id, $label] = $call[1] + [null, null];
            if (!is_string($id) || !is_string($label)) {
                continue;
            }
            $label = trim(preg_replace('/\s+/u', ' ', $label) ?? '');
            $role = null;
            if (preg_match('/^(.*\S)\s*\(([^()]{1,40})\)$/u', $label, $m) === 1) {
                [$label, $role] = [trim($m[1]), trim($m[2])];
            }
            if ($label === '' || isset($seen[$id . '|' . $label])) {
                continue;
            }
            $seen[$id . '|' . $label] = true;
            $person = ['name' => mb_substr($label, 0, 120), 'id' => $id];
            if ($role !== null && $role !== '') {
                $person['role'] = $role;
            }
            $result['people'][] = $person;
        }
        return $result;
    }

    /**
     * The entity-metadata attributes a `project` or `seo` directive records
     * (recordStructuredData()), from the manifest: every `seo` attribute,
     * and for `project` the ones it shares with `seo` plus its own
     * `structured-data` switch. Both contracts spread one definition
     * (src/contracts/entityMetadata.shared.ts), so this never drifts.
     *
     * @return list<string>
     */
    private static function entityMetadataAttributes(string $name): array
    {
        $seo = self::attributeNames('seo');
        if ($seo === []) {
            // builtInFallback(): no generated manifest.
            $seo = ['name', 'program', 'funder', 'institution', 'start-date', 'end-date', 'keywords', 'image', 'logo', 'social-image', 'social-image-alt', 'same-as', 'identifier'];
        }
        if ($name === 'seo') {
            return $seo;
        }
        $project = self::attributeNames('project');
        return [...($project === [] ? $seo : array_values(array_intersect($seo, $project))), 'structured-data'];
    }

    /** @return list<string> a component's authored attribute names, in contract order */
    private static function attributeNames(string $name): array
    {
        $out = [];
        foreach (self::entry($name)['attributes'] ?? [] as $meta) {
            if (is_string($meta['attribute'] ?? null)) {
                $out[] = $meta['attribute'];
            }
        }
        return $out;
    }

    /**
     * An enum attribute's effective value: the authored one when it is one
     * of the contract's `values`, else the contract `default` (null when
     * there is none). The single resolution every native-element component
     * uses - the docs compiler mirrors it (compile.ts nativeAttrs()).
     */
    public static function enumValue(string $name, string $attribute, ?string $value): ?string
    {
        foreach (self::entry($name)['attributes'] ?? [] as $meta) {
            if (($meta['attribute'] ?? null) !== $attribute) {
                continue;
            }
            $value = $value === null ? null : strtolower(self::trimHtmlSpace($value));
            $value = $value === null ? null : self::canonicalValue($name, $attribute, $value);
            $values = is_array($meta['values'] ?? null) ? $meta['values'] : [];
            foreach ($values as $allowed) {
                if (is_string($allowed) && strtolower($allowed) === $value) {
                    return $allowed;
                }
            }
            return is_string($meta['default'] ?? null) ? $meta['default'] : null;
        }
        return null;
    }

    /** The global HTML attributes an author may set on a native-element component. */
    private const NATIVE_GLOBAL_ATTRIBUTES = ['id', 'lang', 'dir', 'title', 'translate', 'hidden', 'role', 'tabindex'];

    /**
     * The opening-tag attributes of a native-element component (contract
     * `element`, e.g. `hero` -> `<header>`): `class="met-<name> <author
     * class>"`, one `data-<attribute>` per enum prop resolved to its
     * default (the hooks layout.css styles), the author's safe HTML globals
     * (`id lang dir title …`, `aria-*`, `data-*`; never event handlers or
     * the component's own props) and then `$generated` - attributes the
     * component adds itself (a role, an accessible name) unless the author
     * set the same one. Empty `aria-*` values are dropped. Structural
     * parts without props (`table-row`) get no attributes at all.
     *
     * @param array<string, string> $attrs parsed authored attributes
     * @param array<string, string> $generated
     * @param list<string> $omit enum props that are not styling hooks
     */
    public static function nativeElementAttrs(string $name, array $attrs, array $generated = [], array $omit = []): string
    {
        $entry = self::entry($name) ?? [];
        $meta = is_array($entry['attributes'] ?? null) ? $entry['attributes'] : [];
        if ($meta === [] && $generated === []) {
            return '';
        }
        $esc = static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $own = [];
        $out = [];
        $class = 'met-' . preg_replace('/[^a-z0-9-]/', '', strtolower($name));
        $authorClass = preg_replace('/[^A-Za-z0-9_ -]/', '', $attrs['class'] ?? '');
        $authorClass = trim((string) preg_replace('/\s+/', ' ', (string) $authorClass));
        $out['class'] = $authorClass === '' ? $class : $class . ' ' . $authorClass;
        foreach ($meta as $prop) {
            $attribute = $prop['attribute'] ?? null;
            if (!is_string($attribute)) {
                continue;
            }
            $own[$attribute] = true;
            if (($prop['kind'] ?? '') === 'enum' && !in_array($attribute, $omit, true)) {
                $value = self::enumValue($name, $attribute, $attrs[$attribute] ?? null);
                if ($value !== null) {
                    $out['data-' . $attribute] = $value;
                }
            }
        }
        foreach ($attrs as $key => $value) {
            if ($key === 'class' || isset($own[$key]) || isset($out[$key])) {
                continue;
            }
            $aria = str_starts_with($key, 'aria-');
            if (!in_array($key, self::NATIVE_GLOBAL_ATTRIBUTES, true)
                && preg_match('/^(?:aria|data)-[a-z0-9-]+$/', $key) !== 1) {
                continue;
            }
            if (($aria || $key === 'role' || $key === 'id') && self::trimHtmlSpace($value) === '') {
                continue;
            }
            $out[$key] = $value;
        }
        foreach ($generated as $key => $value) {
            if (!isset($out[$key]) && !($key === 'aria-label' && isset($out['aria-labelledby']))
                && !($key === 'aria-labelledby' && isset($out['aria-label']))) {
                $out[$key] = $value;
            }
        }
        $html = '';
        foreach ($out as $key => $value) {
            $html .= $key === 'hidden' ? ' hidden' : ' ' . $key . '="' . $esc((string) $value) . '"';
        }
        return $html;
    }

    /**
     * Attributes a native-element component adds to its own opening tag
     * (nativeElementAttrs() `$generated`): a logo grid is a list (`role`
     * kept explicit - `list-style: none` drops list semantics in Safari)
     * named by its `label`.
     *
     * @param array<string, string> $attrs
     * @return array<string, string>
     */
    public static function nativeGeneratedAttrs(string $name, array $attrs): array
    {
        if ($name !== 'logo-grid') {
            return [];
        }
        $label = self::plainText($attrs['label'] ?? '');
        if (trim($label) === '') {
            $label = (string) (self::attributeDefault($name, 'label') ?? '');
        }
        return trim($label) === '' ? ['role' => 'list'] : ['role' => 'list', 'aria-label' => trim($label)];
    }

    /** A prop's contract `default` from the manifest, by attribute name. */
    private static function attributeDefault(string $name, string $attribute): ?string
    {
        foreach (self::entry($name)['attributes'] ?? [] as $meta) {
            if (($meta['attribute'] ?? null) === $attribute) {
                return is_string($meta['default'] ?? null) ? $meta['default'] : null;
            }
        }
        return null;
    }

    /** A DokuWiki media ID (`add:dfg_logo.png`, `:logo.png`) as opposed to a URL. */
    private const MEDIA_ID_PATTERN = '#^:?[A-Za-z0-9._-]+(?::[A-Za-z0-9._-]+)*\.[A-Za-z0-9]{2,5}$#';

    /** True when `$src` is a DokuWiki media ID: namespaced (`ns:file.png`) or rooted (`:file.png`). */
    public static function isMediaId(string $src): bool
    {
        $src = self::trimHtmlSpace($src);
        return (strpos($src, ':') !== false && strpos($src, '/') === false)
            && preg_match(self::MEDIA_ID_PATTERN, $src) === 1
            && preg_match('#^(?:https?|mailto|data|javascript|vbscript):#i', $src) !== 1;
    }

    /**
     * An image source for the page: a DokuWiki media ID becomes this wiki's
     * media URL (`ml()`), a URL passes the image-URL safety check, anything
     * else is null. Lets authors write `src="add:logo.png"` the way
     * DokuWiki's own `{{add:logo.png}}` does.
     */
    public static function resolveImageSrc(string $src): ?string
    {
        $src = self::trimHtmlSpace($src);
        if ($src === '') {
            return null;
        }
        if (self::isMediaId($src)) {
            return function_exists('ml') && function_exists('cleanID')
                ? ml(cleanID($src), '', true, '&', false)
                : 'lib/exe/fetch.php?media=' . rawurlencode(ltrim($src, ':'));
        }
        return self::isSafeUrl($src, true) ? $src : null;
    }

    /**
     * `<met logo>`: an `<li>` holding the logo `<img>` - linked when it has
     * an `href` - with its real `width`/`height` (no layout shift), an
     * automatic `srcset` for local raster media, `decoding="async"` and
     * eager loading unless `loading="lazy"`. No custom element, no script.
     * Returns '' for a logo without a usable image.
     *
     * @param array<string, string> $attrs parsed authored attributes
     */
    public static function logoHtml(array $attrs): string
    {
        $esc = static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $src = self::resolveImageSrc($attrs['src'] ?? '');
        if ($src === null) {
            return '';
        }
        $img = ['src' => $src, 'alt' => self::plainText($attrs['alt'] ?? '')];
        $display = metcomponents_image_dimensions::parseLength($attrs['width'] ?? null);
        $plan = self::imagePlan($attrs['src'] ?? '', $display, $attrs);
        $loading = self::enumValue('logo', 'loading', $attrs['loading'] ?? null) ?? 'eager';
        $sources = [];
        $sizes = null;
        if ($plan !== null) {
            $size = metcomponents_image_dimensions::display(metcomponents_image_dimensions::intrinsic([], $plan), $display);
            $width = $size['width'];
            $img['width'] = (string) $width;
            $img['height'] = (string) $size['height'];
            $sizes = metcomponents_image_markup::effectiveSizes('min(' . $width . 'px, 100vw)', $loading === 'lazy', true);
            if ($plan['fallbackSrcset'] !== null) {
                $img['srcset'] = $plan['fallbackSrcset'];
                $img['sizes'] = $sizes;
            }
            $sources = $plan['sources'];
        } elseif ($display !== null) {
            $img['width'] = (string) $display;
        }
        $img['loading'] = $loading;
        $img['decoding'] = 'async';
        $html = $plan === null
            ? self::imageTag('img', $img)
            : metcomponents_image_markup::html($img, $sources, $sizes, false);
        $href = self::trimHtmlSpace($attrs['href'] ?? '');
        if ($href !== '' && self::isSafeUrl($href, false)) {
            $external = preg_match('#^https?://#i', $href) === 1
                && strcasecmp((string) parse_url($href, PHP_URL_HOST), (string) parse_url(DOKU_URL, PHP_URL_HOST)) !== 0;
            $html = '<a href="' . $esc($href) . '"' . ($external ? ' rel="noopener"' : '') . '>' . $html . '</a>';
        }
        return '<li' . self::nativeElementAttrs('logo', $attrs, [], ['loading', 'image-optimize', 'image-fidelity']) . '>' . $html . '</li>';
    }

    /**
     * Records what a page's figures and references say about themselves -
     * image URL, title, caption, size; title, authors, year, journal, DOI -
     * in the page metadata (`plugin_metcomponents` > `images`/`references`),
     * next to `tags`. action.php turns it into one schema.org JSON-LD block
     * in the page head (structuredData()), so search engines and AI
     * assistants read figures as images with captions and references as
     * scholarly citations, instead of only seeing custom-element
     * attributes. Only the attribute data is used; nothing is rendered.
     *
     * @param array<string, string> $attrs
     */
    private static function recordStructuredData(Doku_Renderer_metadata $renderer, string $name, array $attrs): void
    {
        $meta = &$renderer->meta['plugin_metcomponents'];
        $plain = static fn(string $key): string => self::plainText($attrs[$key] ?? '');
        $limit = self::limit();
        if ($name === 'project' || $name === 'seo') {
            // The page's first main-entity declaration of each kind: its
            // explicit metadata props. Both share one prop definition
            // (src/contracts/entityMetadata.shared.ts), read here from the
            // manifest - `seo` declares every entity attribute, `project`
            // the shared subset plus its own `structured-data` switch.
            $props = [];
            foreach (self::entityMetadataAttributes($name) as $key) {
                // `json-ld` is JSON text, kept as written (HTML-space trimmed).
                $value = in_array($key, ['json-ld', 'extra-meta'], true)
                    ? self::trimHtmlSpace(html_entity_decode($attrs[$key] ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8'))
                    : $plain($key);
                if ($value !== '' || ($key === 'structured-data' && array_key_exists($key, $attrs))) {
                    $props[$key] = $value;
                }
            }
            if (isset($meta[$name]['props'])) {
                // A further `<met seo name=…>` describes another entity the
                // page is about (a person, a dataset, a partner).
                if ($name === 'seo' && isset($props['name']) && count($meta['seo']['extra'] ?? []) < 10) {
                    $meta['seo']['extra'][] = $props;
                }
                return;
            }
            $meta[$name]['props'] = $props;
            return;
        }
        if ($name === 'card') {
            // Only cards inside a card-grid are described (as the grid's
            // ItemList); `schema="none"` on the card leaves it out.
            $grid = self::$cardGridOpen === [] ? null : self::$cardGridOpen[count(self::$cardGridOpen) - 1];
            if ($grid === null || $grid['cardDepth'] !== self::$cardDepth
                || strtolower($plain('schema')) === 'none'
                || count($meta['cards'] ?? []) >= $limit) {
                return;
            }
            $card = ['grid' => $grid['id']];
            $sortAttr = $grid['sort'] !== null ? 'data-' . strtolower($grid['sort']['by']) : null;
            if ($sortAttr !== null && isset($attrs[$sortAttr])) {
                $card['sortKey'] = $attrs[$sortAttr];
            }
            foreach (['title', 'subtitle', 'alt'] as $key) {
                $value = $plain($key);
                if ($value !== '') {
                    $card[$key] = $value;
                }
            }
            foreach (['href', 'image'] as $key) {
                $value = self::trimHtmlSpace($attrs[$key] ?? '');
                if ($value !== '' && self::isSafeUrl($value, false)) {
                    $card[$key] = $value;
                }
            }
            // A card with nothing to name it is not a list item.
            if (isset($card['title']) || isset($card['href'])) {
                $meta['cards'][] = $card;
            }
            return;
        }
        if ($name === 'slide' || $name === 'figure') {
            if ($name === 'slide' && !isset($attrs['credit']) && isset($attrs['creator'])) {
                $attrs['credit'] = $attrs['creator'];
            }
            $image = self::structuredImage($attrs);
            if ($image !== null && count($meta['images'] ?? []) < $limit) {
                $image['kind'] = $name;
                $meta['images'][] = $image;
            }
            return;
        }
        if ($name === 'tab') {
            // Each tab is a named, deep-linkable part of the page.
            $id = self::trimHtmlSpace($attrs['id'] ?? '');
            $label = $plain('label');
            // Any HTML id (production tab ids are years: `2023`).
            if (preg_match('/^[\w:.-]+$/', $id) === 1 && $label !== ''
                && !self::isIgnoredTab($attrs)
                && count($meta['tabs'] ?? []) < $limit) {
                $meta['tabs'][] = ['id' => $id, 'label' => $label];
            }
            return;
        }
        if ($name === 'section' || $name === 'project-section' || $name === 'project-body' || $name === 'project-references') {
            // A headed section is a named, deep-linkable part of the page;
            // its id is the heading's own DokuWiki section id (the same
            // one the rendered heading carries - flow.php sectionSemantics()).
            $heading = $plain('heading');
            if ($heading === '' || strtolower($plain('schema')) === 'none' || count($meta['sections'] ?? []) >= $limit) {
                return;
            }
            $id = method_exists($renderer, '_headerToLink')
                ? $renderer->_headerToLink(trim($attrs['heading'] ?? ''), true)
                : 'section-' . substr(md5($heading), 0, 8);
            $kind = $plain('kind') !== '' ? $plain('kind') : ($name === 'project-references' ? 'references' : 'prose');
            $meta['sections'][] = ['id' => $id, 'name' => $heading, 'kind' => $kind];
            return;
        }
        if ($name === 'figure-grid') {
            // A titled or captioned grid is a gallery; its legacy `images`
            // JSON entries are images like any figure (nested <met figure>
            // children are recorded on their own).
            $gallery = [];
            foreach (['title', 'caption', 'description'] as $key) {
                $value = $plain($key);
                if ($value !== '') {
                    $gallery[$key] = $value;
                }
            }
            $id = self::trimHtmlSpace($attrs['id'] ?? '');
            if (preg_match('/^[A-Za-z][\w:.-]*$/', $id) === 1) {
                $gallery['id'] = $id;
            }
            if (strtolower($plain('schema')) === 'none') {
                $gallery['schema'] = 'none';
            }
            $schemaId = self::trimHtmlSpace($attrs['schema-id'] ?? '');
            if (preg_match('/^[A-Za-z][\w:.-]*$/', $schemaId) === 1) {
                $gallery['schemaId'] = $schemaId;
            }
            $gallery['kind'] = 'grid';
            $first = count($meta['images'] ?? []);
            // A legacy `images` grid is a leaf (no close to wait for).
            $leaf = isset($attrs['images']);
            if (!$leaf) {
                self::$gridOpen[] = ['first' => $first, 'gallery' => $gallery];
            }
            $entries = json_decode(html_entity_decode($attrs['images'] ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8'), true);
            foreach (is_array($entries) ? $entries : [] as $entry) {
                if (!is_array($entry) || count($meta['images'] ?? []) >= $limit) {
                    continue;
                }
                $flat = [];
                foreach (['src', 'title', 'caption', 'alt', 'credit', 'license', 'source', 'creator', 'full-src', 'decorative'] as $key) {
                    $camel = lcfirst(str_replace(' ', '', ucwords(str_replace('-', ' ', $key))));
                    if (is_string($entry[$camel] ?? null)) {
                        $flat[$key] = $entry[$camel];
                    }
                }
                foreach (['intrinsicWidth' => 'intrinsic-width', 'intrinsicHeight' => 'intrinsic-height'] as $from => $to) {
                    if (is_int($entry[$from] ?? null)) {
                        $flat[$to] = (string) $entry[$from];
                    }
                }
                $image = self::structuredImage($flat);
                if ($image !== null) {
                    $image['kind'] = 'grid';
                    $meta['images'][] = $image;
                }
            }
            // Nested <met figure> children join this grid at its close
            // (recordFigureGridBoundary()); a legacy leaf grid closes here.
            if ($leaf && count($meta['images'] ?? []) > $first && count($meta['galleries'] ?? []) < $limit) {
                $gallery['images'] = range($first, count($meta['images']) - 1);
                $meta['galleries'][] = $gallery;
            }
            return;
        }
        if ($name === 'table') {
            // A captioned or described table, as a schema.org Table.
            $table = [];
            foreach (['title', 'caption', 'description'] as $key) {
                $value = $plain($key);
                if ($value !== '') {
                    $table[$key] = $value;
                }
            }
            $id = self::trimHtmlSpace($attrs['id'] ?? '');
            if (preg_match('/^[A-Za-z][\w:.-]*$/', $id) === 1) {
                $table['id'] = $id;
            }
            if (strtolower($plain('schema')) === 'none') {
                $table['schema'] = 'none';
            }
            if (($table['caption'] ?? $table['title'] ?? $table['description'] ?? '') !== ''
                && count($meta['tables'] ?? []) < $limit) {
                $meta['tables'][] = $table;
            }
            return;
        }
        if ($name === 'cite') {
            // What the page cites: a bibliography nothing points into is a
            // list of publications, not of cited works (seo-build.php).
            foreach (preg_split('/[\t\n\f\r ,]+/', self::trimHtmlSpace($attrs['ref'] ?? ''), -1, PREG_SPLIT_NO_EMPTY) ?: [] as $target) {
                if (count($meta['cites'] ?? []) < $limit * 4 && !in_array($target, $meta['cites'] ?? [], true)) {
                    $meta['cites'][] = $target;
                }
            }
            return;
        }
        if ($name === 'xref') {
            $target = self::trimHtmlSpace($attrs['target'] ?? '');
            if ($target !== '' && count($meta['xrefs'] ?? []) < $limit * 4) {
                $meta['xrefs'][] = $target;
            }
            return;
        }
        if ($name === 'reference') {
            if (count($meta['references'] ?? []) >= $limit) {
                return;
            }
            $reference = [];
            foreach (self::REFERENCE_FIELDS as $key) {
                $value = $plain($key);
                if ($value !== '') {
                    $reference[$key] = $value;
                }
            }
            if (strtolower($plain('schema')) === 'none') {
                $reference['schema'] = 'none';
            }
            // The resolved record: explicit attributes win, extraction
            // (when on) fills the gaps - the same record the entry, the
            // citations and the exports read. An incomplete author list
            // carries the names given only.
            $presentation = self::referencePresentation($renderer, $attrs);
            $body = is_array($attrs['__body'] ?? null) ? $attrs['__body'] : null;
            $resolution = self::resolveReference($attrs, $body, $presentation['extract'], $presentation['typeHint']);
            // Only a generated entry has been checked against its body: for
            // a manual or enhanced one the extracted work type is a guess,
            // and is left out (referenceMetadata.ts exportableMetadata()).
            $shown = [];
            $unplaced = [];
            $entryHtml = self::referenceFallbackHtml($resolution['record'], $presentation, $shown, $unplaced);
            $hasBody = $body !== null && metcomponents_bibextract::bodyModel($body)['text'] !== '';
            $content = metcomponents_bibresolve::decideContent($resolution['record'], $presentation['contentSource'], $hasBody, $entryHtml !== '', $shown, $unplaced)['content'];
            // Field by field (exportableMetadata()): outside a generated
            // entry an extracted value is recorded only when nothing about
            // it is unresolved, and the extracted type never.
            $doubtful = [];
            foreach (metcomponents_bibresolve::unresolvedIssues($resolution['record']) as $issue) {
                if (isset($issue['field'])) {
                    $doubtful[$issue['field']] = true;
                }
            }
            foreach ($resolution['record']['provenance'] ?? [] as $field => $_) {
                if ($content !== 'generated' && ($field === 'type' || isset($doubtful[$field]))) {
                    continue;
                }
                $key = metcomponents_bibextract::ATTRIBUTES[$field] ?? '';
                if (in_array($key, self::REFERENCE_FIELDS, true) && !isset($reference[$key])) {
                    $reference[$key] = (string) $resolution['record'][$field];
                }
            }
            if (!empty($resolution['record']['authorsIncomplete']) && isset($resolution['record']['authors'])) {
                $reference['authors'] = $resolution['record']['authors'];
            }
            // Related addresses (data, code, ...): authored, or found in a
            // checked (generated) entry.
            $record = $resolution['record'];
            $related = $content === 'generated' || !isset($record['provenance']['related'])
                ? ($record['related'] ?? '') : ($record['explicitRelated'] ?? '');
            if ($related !== '') {
                $reference['related'] = $related;
            }
            $id = self::trimHtmlSpace($attrs['id'] ?? '');
            if (preg_match('/^[A-Za-z][\w:.-]*$/', $id) === 1) {
                $reference['id'] = $id;
            }
            // Only references that identify a work (a title, a DOI or a
            // URL) are worth describing.
            if (isset($reference['publication-title']) || isset($reference['doi']) || isset($reference['url'])) {
                $meta['references'][] = $reference;
            }
        }
    }

    /** The `<met reference>` attributes recorded for a page's structured data. */
    private const REFERENCE_FIELDS = ['publication-title', 'authors', 'year', 'container-title', 'volume', 'issue', 'pages', 'doi', 'url', 'type',
        'publisher', 'genre', 'version', 'processing-level', 'event-date', 'event-place', 'presentation', 'editor', 'isbn', 'issn', 'abstract', 'language', 'date', 'arxiv', 'pmid', 'license', 'keywords'];

    /** @var list<array{first: int, gallery: array<string, mixed>}> figure grids the metadata pass is inside */
    private static array $gridOpen = [];

    /** @var list<array{first: int, attrs: array<string, string>}> bibliographies the metadata pass is inside */
    private static array $bibliographyOpen = [];

    /** The most items of one kind described per page in structured data (setting `seo_limit`). */
    private static function limit(): int
    {
        global $conf;
        $limit = (int) ($conf['plugin']['metcomponents']['seo_limit'] ?? 60);
        return $limit > 0 ? min($limit, 500) : self::STRUCTURED_DATA_LIMIT;
    }

    /** The renderer the per-page static recording state belongs to. */
    private static ?Doku_Renderer $stateOwner = null;

    /**
     * The recording state (open grids, sliders, cards, bibliographies) is
     * per page. A bulk indexer or a test renders several pages in one PHP
     * process, and an unclosed container must never leak into the next page.
     */
    private static function syncRenderer(Doku_Renderer $renderer): void
    {
        if (self::$stateOwner === $renderer) {
            return;
        }
        self::$stateOwner = $renderer;
        self::$cardGridOpen = [];
        self::$sliderOpen = [];
        self::$gridOpen = [];
        self::$bibliographyOpen = [];
        self::$cardDepth = 0;
        self::$cardGridSerial = 0;
    }

    /**
     * Metadata pass, a figure grid's close (the grid is a `components`
     * container): the figures recorded inside it - or its own legacy
     * `images` - become one `ImageGallery`.
     *
     * @param array<string, mixed> $data the container's instruction data
     */
    public static function recordFigureGridBoundary(Doku_Renderer $renderer, array $data): void
    {
        if (!$renderer instanceof Doku_Renderer_metadata) {
            return;
        }
        self::syncRenderer($renderer);
        if (($data['state'] ?? null) !== DOKU_LEXER_EXIT || self::$gridOpen === []) {
            return;
        }
        $meta = &$renderer->meta['plugin_metcomponents'];
        $open = array_pop(self::$gridOpen);
        $last = count($meta['images'] ?? []);
        $gallery = $open['gallery'];
        if ($last > $open['first']) {
            $gallery['images'] = range($open['first'], $last - 1);
        }
        if (isset($gallery['images']) && count($meta['galleries'] ?? []) < self::limit()) {
            $meta['galleries'][] = $gallery;
        }
    }

    /**
     * Metadata pass, a bibliography's own open/close: the references
     * recorded between them are the bibliography's entries.
     *
     * @param array<string, mixed> $data the container's instruction data
     */
    public static function recordBibliographyBoundary(Doku_Renderer $renderer, array $data): void
    {
        if (!$renderer instanceof Doku_Renderer_metadata) {
            return;
        }
        self::syncRenderer($renderer);
        $meta = &$renderer->meta['plugin_metcomponents'];
        if (($data['state'] ?? null) === DOKU_LEXER_ENTER) {
            $attrs = isset($data['attrs']) && is_string($data['attrs']) ? self::parseAttrs($data['attrs']) : [];
            self::$bibliographyOpen[] = ['first' => count($meta['references'] ?? []), 'attrs' => $attrs];
            return;
        }
        if (($data['state'] ?? null) !== DOKU_LEXER_EXIT || self::$bibliographyOpen === []) {
            return;
        }
        $open = array_pop(self::$bibliographyOpen);
        $last = count($meta['references'] ?? []);
        if ($last <= $open['first'] || strtolower(self::plainText($open['attrs']['schema'] ?? '')) === 'none') {
            return;
        }
        $entry = ['refs' => range($open['first'], $last - 1)];
        $id = self::trimHtmlSpace($open['attrs']['id'] ?? '');
        if (preg_match('/^[A-Za-z][\w:.-]*$/', $id) === 1) {
            $entry['id'] = $id;
        }
        $label = self::plainText($open['attrs']['label'] ?? '');
        if ($label !== '') {
            $entry['label'] = $label;
        }
        $kind = strtolower(self::plainText($open['attrs']['kind'] ?? ''));
        if ($kind === 'cited' || $kind === 'archive') {
            $entry['kind'] = $kind;
        }
        $meta['bibliographies'][] = $entry;
    }

    /** Elements `<met text as="...">` may become (`p` keeps the paragraphs). */
    private const TEXT_ELEMENTS = ['p', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'small', 'strong', 'em', 'mark'];

    /** The element a `variant` implies when neither `as` nor `heading-level` is set. */
    private const TEXT_VARIANT_ELEMENTS = ['quote' => 'blockquote', 'pullquote' => 'blockquote', 'small' => 'small', 'highlight' => 'mark'];

    /**
     * The real HTML element `<met text>` renders its content as - what
     * search engines and assistive technology read (a custom element is a
     * generic container to them): `as`, else `heading-level`, else the one
     * its `variant` implies (a quote is a blockquote, a highlight is a
     * mark). Null keeps the authored paragraphs exactly as they are, which
     * is also what every other variant does - a `display` or `title`
     * variant is never silently promoted to a heading, since that would
     * change the page's outline and table of contents.
     *
     * @param array<string, string> $attrs
     */
    public static function textElement(array $attrs): ?string
    {
        $as = strtolower(self::trimHtmlSpace($attrs['as'] ?? ''));
        if (in_array($as, self::TEXT_ELEMENTS, true)) {
            return $as === 'p' ? null : $as;
        }
        $level = self::trimHtmlSpace($attrs['heading-level'] ?? '');
        if (preg_match('/^[1-6]$/', $level) === 1) {
            return 'h' . $level;
        }
        return self::TEXT_VARIANT_ELEMENTS[self::trimHtmlSpace($attrs['variant'] ?? '')] ?? null;
    }

    /**
     * Rewrites `<met text>`'s rendered content (DokuWiki paragraphs) into
     * its semantic element (textElement()):
     * - a heading takes the paragraphs' text as one heading line, with a
     *   DokuWiki section id (and table-of-contents entry, via
     *   `$headingId`); content that is not only paragraphs (a list, a
     *   table) cannot be a heading and is left as authored;
     * - a blockquote wraps the paragraphs, inside a <figure> with a
     *   <figcaption><cite> when `cite` names the source;
     * - a phrase element (mark, small, strong, em, span) wraps each
     *   paragraph's text.
     * The docs compiler (compile.ts semanticText()) mirrors this.
     *
     * @param array<string, string> $attrs
     * @param callable(string, int): string $headingId plain heading text, level -> id
     */
    public static function semanticText(string $element, string $inner, array $attrs, callable $headingId): string
    {
        $escape = static fn(string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        if (preg_match('/^h([1-6])$/', $element, $level) === 1) {
            if (preg_match_all('#<p>(.*?)</p>#s', $inner, $paragraphs) < 1
                || trim(preg_replace('#<p>.*?</p>#s', '', $inner) ?? '') !== '') {
                return $inner;
            }
            $content = implode(' ', array_map('trim', $paragraphs[1]));
            $text = self::plainText($content);
            return "\n<" . $element . ' id="' . $escape($headingId($text, (int) $level[1])) . '">'
                . $content . '</' . $element . ">\n";
        }
        if ($element === 'blockquote') {
            $quote = '<blockquote>' . $inner . '</blockquote>';
            $cite = self::plainText($attrs['cite'] ?? '');
            return "\n" . ($cite === ''
                ? $quote
                : '<figure class="met-text__quote">' . $quote
                    . '<figcaption><cite>' . $escape($cite) . '</cite></figcaption></figure>') . "\n";
        }
        if (str_contains($inner, '<p>')) {
            return preg_replace(
                '#<p>\s*(.*?)\s*</p>#s',
                "<p>\n<" . $element . '>$1</' . $element . ">\n</p>",
                $inner,
            ) ?? $inner;
        }
        return '<' . $element . '>' . trim($inner) . '</' . $element . '>';
    }

    /**
     * One figure's recorded image: URL, its plain-text title, caption and
     * alt, intrinsic size, attribution (credit, license, source) and its
     * anchor id - or null for a missing or unsafe URL.
     *
     * @param array<string, string> $attrs
     * @return array<string, string|int>|null
     */
    private static function structuredImage(array $attrs): ?array
    {
        $src = self::trimHtmlSpace($attrs['src'] ?? '');
        if ($src === '' || !self::isSafeUrl($src, false)) {
            return null;
        }
        $image = ['src' => $src];
        foreach (['title', 'caption', 'alt', 'credit'] as $key) {
            $value = self::plainText($attrs[$key] ?? '');
            if ($value !== '') {
                $image[$key] = $value;
            }
        }
        // License and source are rich text; what schema.org wants from them
        // is a URL (the license deed, the original), else their text.
        foreach (['license', 'source'] as $key) {
            $raw = html_entity_decode($attrs[$key] ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8');
            $url = preg_match('/href\s*=\s*["\']([^"\']+)["\']/i', $raw, $m) === 1
                ? html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8')
                : self::plainText($raw);
            if ($url !== '' && preg_match('#^https?://#i', $url) === 1 && self::isSafeUrl($url, false)) {
                $image[$key . 'Url'] = $url;
            } elseif (self::plainText($raw) !== '') {
                $image[$key] = self::plainText($raw);
            }
        }
        foreach (['intrinsic-width' => 'width', 'intrinsic-height' => 'height'] as $from => $to) {
            $value = self::trimHtmlSpace($attrs[$from] ?? '');
            if (preg_match('/^[1-9][0-9]{0,4}$/', $value) === 1) {
                $image[$to] = (int) $value;
            }
        }
        $id = self::trimHtmlSpace($attrs['id'] ?? '');
        if (preg_match('/^[A-Za-z][\w:.-]*$/', $id) === 1) {
            $image['id'] = $id;
        }
        // A decorative image says nothing about the page: it is not described.
        if (isset($attrs['decorative']) && preg_match('/^(?:false|0|no|off)$/i', trim($attrs['decorative'])) !== 1) {
            $image['decorative'] = true;
        }
        if (strtolower(self::plainText($attrs['schema'] ?? '')) === 'none') {
            $image['schema'] = 'none';
        }
        // The full-resolution original is the image's content; `src` its preview.
        foreach (['full-src' => 'fullSrc', 'thumb' => 'thumb', 'href' => 'href', 'acquire-license-page' => 'acquireLicensePage'] as $from => $to) {
            $value = self::trimHtmlSpace($attrs[$from] ?? '');
            if ($value !== '' && self::isSafeUrl($value, false)) {
                $image[$to] = $value;
            }
        }
        foreach (['creator' => 'creator', 'copyright-holder' => 'copyrightHolder', 'copyright-year' => 'copyrightYear', 'keywords' => 'keywords', 'date-created' => 'dateCreated', 'schema-id' => 'schemaId'] as $from => $to) {
            $value = self::plainText($attrs[$from] ?? '');
            if ($value !== '') {
                $image[$to] = $value;
            }
        }
        if (isset($attrs['representative']) && preg_match('/^(?:false|0|no|off)$/i', trim($attrs['representative'])) !== 1) {
            $image['representative'] = true;
        }
        return $image;
    }

    /**
     * A page's search and sharing data from its recorded metadata
     * (recordStructuredData()): the schema.org JSON-LD graph (`jsonld`,
     * null when there is nothing to say), the head tags (`tags`: Open Graph,
     * Twitter, Google Scholar, robots, author, keywords) and what the
     * validator removed and why (`problems`). All the rules live in
     * seo.php and seo-build.php; `$ctx` is the page context only the
     * caller knows (action.php pageContext()).
     *
     * @param array<string, mixed> $recorded
     * @param array<string, mixed> $ctx
     * @return array{jsonld: ?array<string, mixed>, tags: list<array<string, mixed>>, problems: list<string>}
     */
    public static function structuredData(array $recorded, array $ctx): array
    {
        require_once __DIR__ . '/seo-build.php';
        return metcomponents_seo_build::build($recorded, $ctx);
    }
    /**
     * A card's `href` as an absolute URL for its list item, or null:
     * absolute URLs as written, protocol-relative ones on https, site paths
     * on the wiki's origin, and wiki links - `page`, `ns:page#section`,
     * `?id=ns:page`, `/doku.php?id=ns:page` - through the page resolver.
     */
    public static function cardItemUrl(string $href, callable $absolute, $resolve): ?string
    {
        if ($href === '') {
            return null;
        }
        $url = null;
        if (preg_match('#^https?://#i', $href) === 1) {
            $url = $href;
        } elseif (str_starts_with($href, '//')) {
            $url = 'https:' . $href;
        } elseif (preg_match('#^(?:/[^?\#]*doku\.php)?\?([^\#]*)(\#.*)?$#', $href, $m) === 1) {
            parse_str($m[1], $query);
            $id = is_string($query['id'] ?? null) ? $query['id'] : '';
            if ($id !== '' && is_callable($resolve)) {
                $url = $resolve($id . ($m[2] ?? ''));
            }
        } elseif ($href[0] === '/') {
            $url = $absolute($href);
        } elseif (is_callable($resolve)) {
            $url = $resolve($href);
        }
        return is_string($url) && $url !== '' ? $url : null;
    }
    /** resolveStructuredImageUrl() for callers outside this class (action.php's site identity). */
    public static function structuredImageUrl(string $source, callable $absolute): ?string
    {
        return $source === '' ? null : self::resolveStructuredImageUrl($source, $absolute);
    }

    /** Resolve explicit image props (including DokuWiki media IDs) before validating the final URL. */
    private static function resolveStructuredImageUrl(string $source, callable $absolute): ?string
    {
        $source = trim($source);
        if ($source === '' || preg_match('#^(?:javascript|data|vbscript):#i', $source) === 1) {
            return null;
        }
        // Absolute web URLs are checked directly. Other values are resolved
        // through the caller, which maps DokuWiki media IDs via ml().
        if (preg_match('#^https?://#i', $source) === 1) {
            return self::isSafeUrl($source, false) ? $source : null;
        }
        // A colon-bearing token is a media ID only when it has DokuWiki's
        // namespace/file shape. Reject arbitrary URI schemes before resolver use.
        if (strpos($source, ':') !== false
            && preg_match('#^[A-Za-z0-9._-]+(?::[A-Za-z0-9._-]+)+$#', $source) !== 1) {
            return null;
        }
        $resolved = $absolute($source);
        if (!is_string($resolved) || preg_match('#^https?://#i', $resolved) !== 1 || !self::isSafeUrl($resolved, false)) {
            return null;
        }
        return $resolved;
    }

    /** Strips HTML (ASCII) whitespace from both ends. */
    private static function trimHtmlSpace(string $value): string
    {
        return preg_replace('/^[\t\n\f\r ]+|[\t\n\f\r ]+$/', '', $value) ?? '';
    }

    /**
     * Visible text of a rich caption for alt text: tags dropped (`<br>` as
     * a space), whitespace collapsed, the basic and numeric character
     * references decoded. Deliberately small and mirrored exactly by the
     * docs compiler, rather than a full HTML parse.
     */
    public static function plainText(string $html): string
    {
        // Mirror mathSource.ts protectComparisons before stripping HTML.
        if (str_contains($html, '<') && strpbrk($html, '$\\') !== false) {
            $html = preg_replace_callback(self::delimiterPattern(), static fn(array $match): string =>
                preg_replace('~<(?=[a-z])(?![a-z][\w-]*(?:\s[^<>]*)?/?>)~i', '&lt;', $match[0]) ?? $match[0],
                $html,
            ) ?? $html;
        }
        $text = preg_replace('/<br[\t\n\f\r ]*\/?>/i', ' ', $html) ?? '';
        $text = preg_replace('/<[^>]*>/', '', $text) ?? '';
        $text = preg_replace_callback(
            '/&(?:#([0-9]{1,7})|#[xX]([0-9a-fA-F]{1,6})|(amp|lt|gt|quot|apos));/',
            static function (array $m): string {
                if (($m[3] ?? '') !== '') {
                    return ['amp' => '&', 'lt' => '<', 'gt' => '>', 'quot' => '"', 'apos' => "'"][$m[3]];
                }
                $code = ($m[1] ?? '') !== '' ? (int) $m[1] : (int) hexdec($m[2]);
                $valid = $code > 0 && $code <= 0x10FFFF && ($code < 0xD800 || $code > 0xDFFF);
                return $valid ? (string) mb_chr($code, 'UTF-8') : $m[0];
            },
            $text,
        ) ?? '';
        return self::trimHtmlSpace(metcomponents_bibextract::canonicalPiece($text, false));
    }

    /** Run-time-only (never stored in the Handler's per-parse status bag,
     * unlike OPEN_SCOPE_STACK_KEY above - this is a render()-phase concern,
     * not a handle()-phase one) scratch stack of saved `$renderer->doc`
     * buffers - see beginRenderSuppression()/endRenderSuppression() below. */
    private static array $renderSuppressionStack = [];

    /**
     * Swaps $renderer->doc out for an empty scratch string, ONLY when
     * $suppressionStartedHere is true (this frame is the one that first
     * became suppressed - see pushOpenScope()'s own comment). Paired with
     * endRenderSuppression() below, called around the ENTER..EXIT span of
     * an invalid flow wrapper in flow.php's own render().
     *
     * WHY a buffer swap, not a per-content-type check: every DokuWiki
     * renderer method - every built-in one (bold, list, heading, link,
     * table, cdata) and every met-component's own render() - writes to
     * this ONE shared $renderer->doc property. Swapping it to empty for
     * exactly this span transparently discards ALL nested output of ANY
     * kind (formatting, lists, headings, links, tables, nested
     * met-components of any content model) without needing a separate
     * check inside each individual renderer class. This also correctly
     * closes the "reach-through" gap for a nested frame that is itself
     * genuinely VALID against a more distant ancestor (isChildAllowed()'s
     * own walk-past-invalid-frames behavior) but is still logically inside
     * this doomed subtree: since 'suppressionStartedHere' is never true
     * for that nested valid frame (only 'suppressed', inherited - see
     * pushOpenScope()), its own render() call still writes into the still-
     * swapped scratch buffer here, and is discarded right along with
     * everything else in this subtree - no change needed to that nested
     * frame's own valid/invalid computation.
     *
     * KNOWN RESIDUAL LIMITATION (documented, not fixed here): DokuWiki's
     * renderer also tracks side-channel metadata beyond `$this->doc` (for
     * example TOC/heading registration via addToc()) that this buffer
     * swap does not undo - a heading inside a suppressed invalid wrapper
     * would still register in the page's TOC even though its visible HTML
     * output is discarded. Out of scope: this fix targets visible-HTML
     * leakage, which is what every regression test in this area asserts.
     */
    public static function beginRenderSuppression(Doku_Renderer $renderer, bool $suppressionStartedHere): void
    {
        if (!$suppressionStartedHere) {
            return;
        }
        self::$renderSuppressionStack[] = $renderer->doc;
        $renderer->doc = '';
    }

    /** Restores whatever `$renderer->doc` held before the matching
     * beginRenderSuppression() call - a no-op unless
     * $suppressionStartedHere is true, symmetric with that method. The
     * suppressed content accumulated in between is simply discarded by
     * never being appended back. */
    public static function endRenderSuppression(Doku_Renderer $renderer, bool $suppressionStartedHere): void
    {
        if (!$suppressionStartedHere) {
            return;
        }
        $renderer->doc = array_pop(self::$renderSuppressionStack) ?? $renderer->doc;
    }

    /**
     * `<met tab ... ignored>` (tab.contract.ts): the tab is left out
     * entirely - syntax/flow.php renders nothing for it and
     * annotateTabsPreviews() does not count it. The same truthiness as
     * every other boolean attribute (boolAttr()).
     *
     * @param array<string, string> $attrs parsed attributes
     */
    public static function isIgnoredTab(array $attrs): bool
    {
        return isset($attrs['ignored']) && self::boolAttr(strtolower(trim($attrs['ignored'])));
    }

    /** Same truthiness as the browser side (`propCoercion.ts`): a bare or
     * empty attribute is true; otherwise only a leading t/y/1-9 is. */
    private static function boolAttr(string $value): bool
    {
        return $value === '' || preg_match('/^[ty1-9]/i', $value) === 1;
    }

    /** A conservative CSS color check (hex, named color, or a color
     * function) - strict enough that the value can be placed in an inline
     * `style` without any way to inject another declaration or URL. */
    public static function isSafeColor(string $value): bool
    {
        $value = trim($value);
        if ($value === '' || strlen($value) > 80) {
            return false;
        }
        return preg_match('/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i', $value) === 1
            || preg_match('/^[a-z]{3,30}$/i', $value) === 1
            || preg_match('/^(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\([0-9a-z\s.,%\/+-]*\)$/i', $value) === 1;
    }

    /** `8` / `8.5` (px) or a number with a known unit; null if invalid. */
    public static function normalizeLength(string $value): ?string
    {
        $value = trim($value);
        if (preg_match('/^\d+(?:\.\d+)?$/', $value) === 1) {
            return $value . 'px';
        }
        if (preg_match('/^\d+(?:\.\d+)?(?:px|%|rem|em|ch|ex|vw|vh|cm|mm|in|pt)$/', $value) === 1) {
            return $value;
        }
        return null;
    }

    /**
     * Validates a `<met table-cell>`'s authored attributes and compiles
     * them to the native cell's attributes. Returns the tag (`th`/`td`),
     * the safe attribute string, and developer diagnostics for every
     * dropped value (attribute NAMES only - never authored values - so the
     * diagnostics cannot carry injected text).
     *
     * Appearance is emitted as DokuWiki's own alignment classes
     * (`leftalign`/...) and a validated inline `style`, so an explicit cell
     * setting beats the table's column defaults (an inline style outranks
     * any stylesheet; Table.element.ts already skips cells carrying an
     * alignment class when applying `column-align`) and the cell renders
     * correctly with no JavaScript at all.
     *
     * @return array{tag: string, attrs: string, diagnostics: string[]}
     */
    public static function buildCellMarkup(array $parsed): array
    {
        $diagnostics = [];
        $attrs = '';
        $style = [];
        $classes = [];

        $header = isset($parsed['header']) && self::boolAttr($parsed['header']);

        foreach ($parsed as $name => $value) {
            switch ($name) {
                case 'header':
                    break;
                case 'colspan':
                case 'rowspan':
                    $max = $name === 'colspan' ? 1000 : 65534;
                    if (preg_match('/^\d{1,5}$/', $value) === 1 && (int) $value >= 1 && (int) $value <= $max) {
                        if ((int) $value > 1) {
                            $attrs .= ' ' . $name . '="' . (int) $value . '"';
                        }
                    } else {
                        $diagnostics[] = 'invalid "' . $name . '" ignored (expected a positive integer)';
                    }
                    break;
                case 'scope':
                    if (!$header) {
                        $diagnostics[] = '"scope" ignored (it is only valid together with "header")';
                    } elseif (in_array($value, ['row', 'col', 'rowgroup', 'colgroup'], true)) {
                        $attrs .= ' scope="' . $value . '"';
                    } else {
                        $diagnostics[] = 'invalid "scope" ignored (expected row, col, rowgroup or colgroup)';
                    }
                    break;
                case 'align':
                    if (in_array($value, ['left', 'center', 'right'], true)) {
                        $classes[] = $value . 'align';
                    } else {
                        $diagnostics[] = 'invalid "align" ignored (expected left, center or right)';
                    }
                    break;
                case 'valign':
                    if (in_array($value, ['top', 'middle', 'bottom'], true)) {
                        $style[] = 'vertical-align:' . $value;
                    } else {
                        $diagnostics[] = 'invalid "valign" ignored (expected top, middle or bottom)';
                    }
                    break;
                case 'width':
                    $length = self::normalizeLength($value);
                    if ($length !== null) {
                        $style[] = 'width:' . $length;
                    } else {
                        $diagnostics[] = 'invalid "width" ignored (expected a number or a CSS length)';
                    }
                    break;
                case 'nowrap':
                    if (self::boolAttr($value)) {
                        $style[] = 'white-space:nowrap';
                    }
                    break;
                case 'background':
                case 'text-color':
                    if (self::isSafeColor($value)) {
                        $style[] = ($name === 'background' ? 'background-color:' : 'color:') . trim($value);
                    } else {
                        $diagnostics[] = 'invalid "' . $name . '" ignored (expected a CSS color)';
                    }
                    break;
                default:
                    if (!str_starts_with($name, 'on')) {
                        $diagnostics[] = 'unknown attribute "' . preg_replace('/[^a-z0-9-]/', '', $name) . '" ignored';
                    }
            }
        }

        if ($classes !== []) {
            $attrs .= ' class="' . implode(' ', $classes) . '"';
        }
        if ($style !== []) {
            $attrs .= ' style="' . htmlspecialchars(implode(';', $style), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"';
        }

        return ['tag' => $header ? 'th' : 'td', 'attrs' => $attrs, 'diagnostics' => $diagnostics];
    }

    /** The tag's real, safe output name: "met-" plus the component name
     * with anything outside [a-z0-9-] stripped - moved verbatim from the
     * original syntax.php::render(). Component names come from the
     * manifest (trusted, build-time data), not wiki markup, but this
     * still guards a component whose *authored* name in `<met NAME ...>`
     * differs from any manifest entry (a typo, or markup naming a
     * component this build doesn't actually include). */
    public static function outputTag(string $name): string
    {
        return 'met-' . preg_replace('/[^a-z0-9-]/', '', strtolower($name));
    }

    /** True when every child the component's contract requires
     * (`requiredChildren`) is among `$seen` (child name => true). */
    public static function hasRequiredChildren(string $name, array $seen): bool
    {
        foreach (self::entry($name)['authoring']['requiredChildren'] ?? [] as $required) {
            if (empty($seen[$required])) {
                return false;
            }
        }
        return true;
    }

    /**
     * Splits a matched opening tag (`<met NAME attrs...>` or the legacy
     * `<wc ...>` prefix) into its component name and raw attribute string.
     *
     * @return array{0: string, 1: string}
     */
    public static function splitTag(string $openTag): array
    {
        $inner = trim(preg_replace('/^<(?:met|wc)\s+/', '', substr($openTag, 0, -1)));
        return array_pad(preg_split('/\s+/', $inner, 2), 2, '');
    }

    /**
     * Parses a raw "name1=\"value1\" name2='value2'" attribute string into
     * a name => value map. Moved verbatim from the original syntax.php -
     * see that file's own former docblock (preserved in full below) for
     * the complete reasoning; nothing about the parsing logic itself
     * changed, only its home.
     *
     * (["\'])(.*?)\2 - a captured quote character with a backreference to
     * the SAME character at the end, rather than two separate
     * alternatives - correctly handles a value containing the OTHER
     * quote type unescaped (e.g. caption="isn't this great"), since the
     * lazy .*? only stops at the matching quote, not the first quote
     * character of either kind.
     *
     * The trailing `s` modifier (PCRE_DOTALL) is required, not cosmetic:
     * without it, `.` never matches a literal newline, so any attribute
     * value that itself spans multiple lines (a rich, multi-paragraph
     * `caption="..."`, written across several lines for readability - a
     * completely normal, expected way to author one) fails to match AT
     * ALL, since the lazy `.*?` cannot cross the first `\n` it hits to
     * reach the real closing quote several lines later.
     *
     * Attribute NAMES are restricted to [a-zA-Z][a-zA-Z0-9-]* - standard
     * HTML/custom-element attribute syntax - so anything malformed in the
     * name position is simply never captured at all (fails closed, not
     * open) rather than needing a separate rejection step.
     *
     * BARE (valueless) attributes - `<met figure zoom-pan>` rather than
     * `zoom-pan="true"` - are treated as `="true"`, giving boolean props
     * real HTML boolean-attribute semantics for wiki authors.
     * PREG_UNMATCHED_AS_NULL makes an unmatched optional group's captures
     * `null` rather than an ambiguous empty string, so `$m[3] ?? 'true'`
     * cleanly distinguishes "no value given" from "value was the empty
     * string" (`caption=""`, a real, if unusual, case).
     */
    public static function parseAttrs(string $attrs): array
    {
        $result = [];
        if (preg_match_all(
            // A quoted value may hold an inline `<met cite ref="...">`
            // (a caption citing a reference): its own quotes do not end
            // the value. Matches TAG_TOKEN.
            '/([a-zA-Z][a-zA-Z0-9-]*)(?:\s*=\s*(?:"((?:[^"<]|<(?:met|wc)\s[^<>]*>|<(?!(?:met|wc)\s[^<>]*>))*)"|\'((?:[^\'<]|<(?:met|wc)\s[^<>]*>|<(?!(?:met|wc)\s[^<>]*>))*)\'))?/s',
            $attrs,
            $matches,
            PREG_SET_ORDER | PREG_UNMATCHED_AS_NULL,
        )) {
            foreach ($matches as $m) {
                $result[strtolower($m[1])] = $m[2] ?? $m[3] ?? 'true';
            }
        }
        return $result;
    }

    /**
     * A relative URL (no scheme at all - "foo.png", "/foo.png",
     * "//host/foo.png") is always safe: the browser resolves it against
     * the current page's own origin exactly like any other relative
     * link or image src already on the page - there is no scheme for a
     * `javascript:`-style attack to hide in. An explicit scheme is only
     * accepted from a fixed allowlist. `data:` is allowed for image-url
     * attributes (small inline images are a real, legitimate use case)
     * but deliberately NOT for navigation-url ones - a data: URL used as
     * a clickable link's destination (rather than an image source) is a
     * meaningfully different, higher-risk case (e.g. `data:text/html`)
     * this project has no real need to support.
     *
     * The scheme is read the way a browser reads it (the WHATWG URL
     * parser), not with parse_url(): leading/trailing C0 controls and
     * spaces are stripped and every tab/LF/CR is removed first, then a
     * scheme is a letter followed by letters/digits/`+.-` up to the first
     * `:`. parse_url() disagrees with browsers on exactly the inputs that
     * matter - " javascript:x", "java\tscript:x" and "\x01javascript:x"
     * have no scheme for parse_url() but are `javascript:` URLs to a
     * browser, and "javascript:12/x" is read as host "javascript", port
     * 12. Mirrored exactly by src/shared/urlSafety.ts (shared test
     * vectors: tests/browser/fixtures/url-safety-cases.json).
     */
    public static function isSafeUrl(string $value, bool $allowData): bool
    {
        $value = str_replace(["\t", "\n", "\r"], '', $value);
        $value = preg_replace('/^[\x00-\x20]+|[\x00-\x20]+$/', '', $value);
        if (preg_match('/^([a-zA-Z][a-zA-Z0-9+.-]*):/', $value, $m) !== 1) {
            return true;
        }
        $scheme = strtolower($m[1]);
        $allowed = ['http', 'https', 'mailto'];
        if ($allowData) {
            $allowed[] = 'data';
        }
        return in_array($scheme, $allowed, true);
    }

    /**
     * Validates every URL candidate inside a `srcset` attribute value - a
     * comma-separated list of "url descriptor" pairs
     * (`"a.jpg 480w, b.jpg 900w"` or `"a.jpg 1x, b.jpg 2x"`). Rejects the
     * WHOLE attribute if any single candidate fails, matching
     * isSafeUrl()'s own "drop entirely, don't try to partially sanitize"
     * behavior - a srcset with one bad candidate is not meaningfully
     * safer than one with several. Moved verbatim from the original
     * syntax.php, with one deliberate correction since: a plain
     * `explode(',', $value)` conflicts with a `data:` URL candidate,
     * which contains at least one unescaped, structurally-required comma
     * of its own (`data:[<mediatype>][;base64],<data>`) - naively
     * splitting on every comma tears a single `data:` candidate into
     * unrelated fragments, which can misjudge an otherwise-safe `data:`
     * srcset as unsafe (or, less predictably, validate the wrong
     * substring). Rather than writing a full srcset-candidate parser to
     * correctly handle that internal comma, `data:` is simply disallowed
     * here (`isSafeUrl($url, false)`, matching navigation-url's own
     * stricter policy, not image-url's `data:`-allowing one) - a real
     * policy choice, not a workaround: an inline `data:` thumbnail is a
     * far less common authoring pattern for a multi-candidate responsive
     * srcset than for a single plain `src`, and every ordinary
     * http(s)/relative candidate (the entire realistic srcset use case)
     * is completely unaffected. `data:` remains fully supported for
     * `src`/`href`/`full-src` (the `image-url` category), unchanged.
     */
    public static function isSafeSrcset(string $value): bool
    {
        foreach (explode(',', $value) as $candidate) {
            // Split on ASCII whitespace exactly as the browser's srcset
            // parser does (trim()/`\s` disagree with it on form feed), so
            // the first token is the URL the browser would load.
            $tokens = preg_split('/[\t\n\f\r ]+/', $candidate, -1, PREG_SPLIT_NO_EMPTY);
            if ($tokens === []) {
                continue;
            }
            if (!self::isSafeUrl($tokens[0], false)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Filters and escapes a parsed attribute map into a ready-to-splice
     * ' name="value" name2="value2"...' string (leading space on every
     * entry, empty string if nothing survives) - the shared render-time
     * safety/serialization step every syntax subcomponent's render()
     * uses for its opening tag, whether that tag is immediately
     * self-closed (a leaf) or left open for a container's children.
     *
     * $componentName looks up the manifest's per-attribute security
     * categories for THIS component specifically (see
     * securityCategoriesByAttribute()) - the manifest-driven replacement
     * for the two hardcoded `$urlAttributes`/`$srcsetAttributes` arrays
     * the original syntax.php carried (real, but the same generic rules
     * for every component regardless of which attributes it actually
     * has); real Phase-14-style security consolidation, not just a
     * refactor for its own sake - a future component's own URL-bearing
     * attribute is protected automatically the moment its contract
     * declares the right `security` category, with zero PHP changes.
     *
     * Dropping any attribute NAME starting with "on" (case-insensitively
     * - parseAttrs already lowercases names) closes the DOM-event-handler
     * gap - the browser fires on* attributes on ANY element, custom or
     * not, purely from HTML parsing, independent of anything the
     * component's own JS does. Escaping the value's quote AND < > &
     * characters via htmlspecialchars() (not just the quote character)
     * is strictly correct, not a tradeoff: a browser decodes HTML entity
     * references in attribute values during parsing, before any
     * JavaScript ever reads them, so `caption="&lt;br&gt;"` and
     * `caption="<br>"` produce the IDENTICAL string once
     * `element.caption`/`getAttribute('caption')` reads it back -
     * entities are a serialization detail of the HTML source text, not a
     * permanent transformation of the value itself. Moved verbatim from
     * the original syntax.php::render(), generalized only to look up
     * security categories from the manifest instead of two fixed arrays.
     */
    public static function buildSafeAttrString(string $componentName, array $parsedAttrs): string
    {
        $securityByAttr = self::securityCategoriesByAttribute($componentName);
        $safeAttrs = '';
        foreach ($parsedAttrs as $name => $value) {
            if (str_starts_with($name, 'on')) {
                continue;
            }
            $value = self::canonicalValue($componentName, $name, $value);
            $security = $securityByAttr[$name] ?? 'none';
            if ($security === 'image-url' && !self::isSafeUrl($value, true)) {
                continue;
            }
            if ($security === 'navigation-url' && !self::isSafeUrl($value, false)) {
                continue;
            }
            if ($security === 'srcset' && !self::isSafeSrcset($value)) {
                continue;
            }
            // `structured` (a JSON blob, e.g. `images`) is opaque to every
            // check above - none of them validate a whole attribute value
            // as one URL, which is meaningless for a JSON array of
            // objects. Without this, a URL nested inside one of its
            // entries would sail through untouched - see
            // sanitizeStructuredJsonUrls()'s own comment.
            if ($security === 'structured') {
                $value = self::sanitizeStructuredJsonUrls($name, $value);
            }
            if (str_contains($value, '<met ') || str_contains($value, '<wc ')) {
                $value = self::compileInlineScholarlyTags($value);
            }
            $safeAttrs .= ' ' . $name . '="' . htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"';
        }
        return $safeAttrs;
    }

    /**
     * `<met cite ref="x">` / `<met xref target="y">` written inside a rich
     * attribute value (a figure or grid `caption`) becomes the real
     * element, with only its own validated attributes - the client's
     * caption sanitizer keeps exactly these (richTextCore.ts
     * SCHOLARLY_ATTRIBUTES). Anything else in the value is untouched.
     */
    public static function compileInlineScholarlyTags(string $value): string
    {
        return preg_replace_callback(
            '/<(?:met|wc)\s+(cite|xref)((?:\s+[a-zA-Z][a-zA-Z0-9-]*(?:\s*=\s*(?:"[^"<>]*"|\'[^\'<>]*\'))?)*)\s*\/?>/',
            static function (array $m): string {
                $tag = self::outputTag($m[1]);
                return '<' . $tag . self::buildSafeAttrString($m[1], self::parseAttrs($m[2])) . '></' . $tag . '>';
            },
            $value,
        ) ?? $value;
    }

    /**
     * Validates the URL-bearing fields nested inside a `security:
     * "structured"` JSON attribute value - confirmed by the architecture
     * overhaul's Phase 2 security audit to otherwise bypass URL/security
     * policy entirely: buildSafeAttrString()'s image-url/navigation-url/
     * srcset checks above only ever validate a whole top-level attribute
     * value as one opaque URL string, which doesn't apply to a JSON array
     * of objects - `images='[{"src":"javascript:..."}]'` would previously
     * reach the browser with that scheme completely unexamined.
     *
     * Deliberately hardcoded to the one structured attribute that
     * actually has URL-bearing sub-fields today (`images` -
     * `figureDefaults`, this plugin's only other `structured` attribute,
     * has none) rather than a generic recursive JSON-schema validator -
     * "don't build a large generic validation framework" (design.md's own
     * Phase 2 scope). A future structured attribute gaining its own
     * URL-bearing sub-fields would need a similar small addition here,
     * not a rewrite of this function into something generic.
     *
     * A field that fails validation is dropped from its entry (not the
     * whole entry, and not the whole attribute) - the same "malformed
     * produces a contained diagnostic, not a whole-gallery failure"
     * fail-open policy the JS side's figureSpec.schema.ts already applies
     * for a structurally-invalid entry. Malformed JSON, or anything that
     * doesn't decode to an array, is returned unchanged - not this
     * function's job to validate JSON syntax (propCoercion.ts's own
     * JSON.parse already handles that independently on the JS side).
     */
    public static function sanitizeStructuredJsonUrls(string $attrName, string $json): string
    {
        if ($attrName !== 'images') {
            return $json;
        }
        $decoded = json_decode($json, true);
        if (!is_array($decoded)) {
            return $json;
        }
        // image-url fields (data: allowed) vs navigation-url (not) -
        // matches figure.contract.ts's own security category for each of
        // FigureSpec's equivalent fields.
        $imageUrlFields = ['src', 'fullSrc'];
        $navigationUrlFields = ['href'];
        foreach ($decoded as &$entry) {
            if (!is_array($entry)) {
                continue;
            }
            foreach ($imageUrlFields as $field) {
                if (isset($entry[$field]) && is_string($entry[$field]) && !self::isSafeUrl($entry[$field], true)) {
                    unset($entry[$field]);
                }
            }
            foreach ($navigationUrlFields as $field) {
                if (isset($entry[$field]) && is_string($entry[$field]) && !self::isSafeUrl($entry[$field], false)) {
                    unset($entry[$field]);
                }
            }
            if (isset($entry['srcset']) && is_string($entry['srcset']) && !self::isSafeSrcset($entry['srcset'])) {
                unset($entry['srcset']);
            }
        }
        unset($entry);
        // UNESCAPED_SLASHES/UNICODE - re-encoding shouldn't introduce
        // gratuitous escaping differences from what the author actually
        // wrote (PHP's json_encode() default escapes "/" as "\/" and every
        // non-ASCII character as \uXXXX, neither of which JSON requires -
        // matching this file's own Unicode-fidelity care elsewhere).
        $reencoded = json_encode($decoded, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        return $reencoded === false ? $json : $reencoded;
    }

    /**
     * An accepted alternative spelling of an enum value (contract `aliases`,
     * e.g. `shadow="soft"` for `subtle`) as its canonical value; anything
     * else unchanged. Mirrored by the docs compiler (contractIndex.ts
     * canonicalValue()).
     */
    private static function canonicalValue(string $componentName, string $attribute, string $value): string
    {
        if (!isset(self::$aliasesByComponent[$componentName])) {
            $byAttr = [];
            foreach (self::entry($componentName)['attributes'] ?? [] as $meta) {
                if (is_array($meta['aliases'] ?? null)) {
                    $byAttr[$meta['attribute']] = $meta['aliases'];
                }
            }
            self::$aliasesByComponent[$componentName] = $byAttr;
        }
        $canonical = self::$aliasesByComponent[$componentName][$attribute][self::trimHtmlSpace($value)] ?? null;
        return is_string($canonical) ? $canonical : $value;
    }

    /** Real HTML attribute name (kebab-case, e.g. "full-src") -> security
     * category, for one component - the reverse-index
     * buildSafeAttrString() needs, since wiki markup/parseAttrs() only
     * ever produces real attribute names, never the JS prop names the
     * manifest itself is keyed by. */
    private static function securityCategoriesByAttribute(string $componentName): array
    {
        // Built once per component, not once per rendered tag.
        if (isset(self::$securityByComponent[$componentName])) {
            return self::$securityByComponent[$componentName];
        }
        $byAttr = [];
        foreach (self::entry($componentName)['attributes'] ?? [] as $meta) {
            $byAttr[$meta['attribute']] = $meta['security'];
        }
        return self::$securityByComponent[$componentName] = $byAttr;
    }

    /** Formatting tags a figure body-caption may use directly, verbatim -
     * the plain-text-formatting subset of shared/RichCaption.tsx's own
     * `ALLOWED_TAGS` allowlist for an authored `caption="..."` attribute
     * (everything there except `a`, handled separately below with its own
     * href validation, and `img`/`svg`/its child shapes, which a figure's
     * OWN image already covers - a caption has no real use for a second,
     * independent image), so a body-caption and an attribute-caption read
     * identically once rendered - not a separate, drifting allowlist. */
    private const CAPTION_BODY_ALLOWED_TAGS = [
        'strong', 'b', 'em', 'i', 'u', 'span', 'br', 'code', 'sub', 'sup', 'small',
    ];

    /** The inline CSS properties a caption's `style="..."` may set: text
     * styling only (no positioning, no `url()`), the same on a body caption
     * and a `caption="..."` attribute. Mirrored by docs/model/compile.ts. */
    private const CAPTION_STYLE_PROPERTIES = [
        'color', 'background-color', 'font-style', 'font-weight', 'font-size', 'font-family',
        'font-variant', 'text-decoration', 'text-decoration-line', 'text-decoration-style',
        'text-decoration-color', 'text-decoration-thickness', 'text-underline-offset',
        'text-transform', 'letter-spacing', 'word-spacing', 'white-space', 'vertical-align',
        'line-height', 'opacity',
    ];

    /**
     * The attributes a caption tag keeps: `class`, `title` and a text-only
     * `style` (the same set the `caption` attribute's sanitizer allows on
     * these tags); anything else, including every `on*` handler, is dropped.
     *
     * @return list<array{0: string, 1: string}> name/value pairs in source order
     */
    public static function captionTagAttributes(string $source): array
    {
        $out = [];
        $seen = [];
        if (preg_match_all('/([a-zA-Z][a-zA-Z0-9-]*)\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/', $source, $matches, PREG_SET_ORDER) < 1) {
            return [];
        }
        foreach ($matches as $match) {
            $name = strtolower($match[1]);
            $value = html_entity_decode($match[2] !== '' ? $match[2] : ($match[3] ?? ''), ENT_QUOTES | ENT_HTML5, 'UTF-8');
            if (isset($seen[$name])) {
                continue;
            }
            if ($name === 'class') {
                $value = trim(preg_replace('/\s+/u', ' ', $value) ?? '');
                if ($value === '' || preg_match('/^[\w -]+$/u', $value) !== 1) {
                    continue;
                }
            } elseif ($name === 'title') {
                $value = trim(preg_replace('/\s+/u', ' ', $value) ?? '');
                if ($value === '') {
                    continue;
                }
            } elseif ($name === 'style') {
                $value = self::safeCaptionStyle($value);
                if ($value === '') {
                    continue;
                }
            } else {
                continue;
            }
            $seen[$name] = true;
            $out[] = [$name, $value];
        }
        return $out;
    }

    /** A caption `style` reduced to its allowed text-styling declarations. */
    public static function safeCaptionStyle(string $style): string
    {
        $kept = [];
        foreach (explode(';', $style) as $declaration) {
            $parts = explode(':', $declaration, 2);
            if (count($parts) !== 2) {
                continue;
            }
            $property = strtolower(trim($parts[0]));
            $value = trim($parts[1]);
            if (!in_array($property, self::CAPTION_STYLE_PROPERTIES, true)
                || $value === ''
                || strlen($value) > 120
                || preg_match('/^[\p{L}\p{N}#%.,\s()+\-_\'"\/]+$/u', $value) !== 1
                || preg_match('/url\s*\(|expression|javascript|image-set|var\s*\(/i', $value) === 1) {
                continue;
            }
            $kept[] = $property . ':' . $value;
        }
        return implode(';', $kept);
    }

    /** The ` name="value"` text for {@see captionTagAttributes()} output. */
    private static function captionAttributeString(array $attributes): string
    {
        $out = '';
        foreach ($attributes as [$name, $value]) {
            $out .= ' ' . $name . '="' . htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '"';
        }
        return $out;
    }

    /**
     * Compiles a figure body-caption's raw captured text (see
     * syntax/figure-caption.php) into safe XHTML for direct, real
     * light-DOM emission - unlike syntax/rich.php's own render() (which
     * compiles an atomic body into the `caption="..."` ATTRIBUTE slot
     * specifically so the browser only ever decodes it as a plain string,
     * never live markup - see that file's own extensive security
     * comment), a figure body-caption's whole point is to give a nested
     * `<met cite>`/`<met xref>` a REAL element with its own live
     * hover/focus preview and click navigation, which an attribute value
     * could never do. That means THIS content, uniquely among every
     * authoring form this plugin supports, becomes real page HTML the
     * browser's own HTML parser sees immediately, well before any
     * client-side sanitizer (DOMPurify/`sanitizeRichText()`) ever runs -
     * so this function, not that later JS-side pass, is this content's
     * REAL and ONLY security boundary. It therefore:
     *
     *   1. expands `<met cite/xref/math ...>` shorthand (the exact
     *      "leaf"/"normal"-paragraph manifest bucket syntax/inline.php
     *      itself already compiles, generically - never a citation-
     *      specific check) into its real, already-audited compiled output
     *      tag via the SAME parseAttrs()/buildSafeAttrString()/outputTag()
     *      pipeline used everywhere else in this plugin;
     *   2. passes through a small fixed allowlist of inline formatting
     *      tags (self::CAPTION_BODY_ALLOWED_TAGS) verbatim, plus a
     *      separately-validated `<a href="...">` (isSafeUrl(), same
     *      navigation-url policy `href`/`fullSrc` attributes already get);
     *   3. entity-escapes literally everything else - including any OTHER
     *      raw HTML tag an author might type (`<script>`, `<img>`,
     *      `<style>`, an on*-bearing tag, ...) - as inert literal text,
     *      never live markup.
     *
     * This is deliberately a small, fixed allowlist compiler, not a
     * general HTML sanitizer/parser framework - the smallest mechanism
     * that lets a figure caption's body contain plain text, links,
     * formatting, line breaks, math, and citations/cross-references, and
     * nothing else.
     */
    public static function compileInlineCaptionBody(string $body, bool $convertMath = true): string
    {
        if (self::$captionShorthandPattern === null) {
            $quotedNames = array_map(
                static fn($n) => preg_quote($n, '/'),
                array_keys(self::componentsByAuthoring('leaf', 'normal')),
            );
            self::$captionShorthandPattern = $quotedNames === []
                ? ''
                : '/^<(?:met|wc)\s+(?=(?:' . implode('|', $quotedNames) . ')(?:\s|>))' . self::TAG_TOKEN . '*>$/';
        }
        $shorthandPattern = self::$captionShorthandPattern === '' ? null : self::$captionShorthandPattern;

        // Splits the body on every real HTML tag (opening, closing, or
        // self-closing) so each piece can be judged independently: a
        // plain-text run between tags is entity-escaped outright, and
        // each tag is either the met-shorthand pattern above (expanded),
        // an allowlisted formatting tag (passed through as-is), a
        // separately-handled `<a href>`/`</a>`, or anything else
        // (escaped as literal text, exactly like plain text).
        $pieces = preg_split('/(<[^>]*>)/', $body, -1, PREG_SPLIT_DELIM_CAPTURE | PREG_SPLIT_NO_EMPTY);

        // Tracks how many currently-open `<a href="...">` tags had their
        // href rejected as unsafe, so this method can drop the MATCHING
        // `</a>` too instead of leaving a stray, unopened closing tag once
        // the opening one was silently skipped below.
        $openUnsafeLinks = 0;
        // Open <code> tags: their text is never math (NO_MATH_SELECTOR).
        $codeDepth = 0;

        $out = '';
        foreach ($pieces as $piece) {
            if ($piece === '') {
                continue;
            }
            if ($piece[0] !== '<') {
                $out .= $convertMath && $codeDepth === 0
                    ? self::textWithDelimitedMath($piece)
                    : htmlspecialchars($piece, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                continue;
            }

            if ($shorthandPattern !== null && preg_match($shorthandPattern, $piece)) {
                [$name, $attrs] = self::splitTag($piece);
                $tag = self::outputTag($name);
                $safeAttrs = self::buildSafeAttrString($name, self::parseAttrs($attrs));
                $out .= '<' . $tag . $safeAttrs . '></' . $tag . '>';
                continue;
            }

            // A formatting tag; an opening one may carry class/title/style
            // (captionTagAttributes()), exactly as in a `caption` attribute.
            if (
                preg_match('#^<(/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^<>]*?)?)\s*(/?)>$#', $piece, $m)
                && in_array(strtolower($m[2]), self::CAPTION_BODY_ALLOWED_TAGS, true)
                && !($m[1] === '/' && trim($m[3]) !== '')
            ) {
                $isClosing = $m[1] === '/';
                $tagName = strtolower($m[2]);
                if ($tagName === 'code' && $m[4] !== '/') {
                    $codeDepth = max(0, $codeDepth + ($isClosing ? -1 : 1));
                }
                $out .= $isClosing
                    ? ('</' . $tagName . '>')
                    : ('<' . $tagName . self::captionAttributeString(self::captionTagAttributes($m[3])) . '>');
                continue;
            }

            if (preg_match('#^<a(\s+[^<>]*)>$#is', $piece, $m)) {
                $href = null;
                if (preg_match('/\bhref\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/i', $m[1], $hrefMatch) === 1) {
                    $href = html_entity_decode($hrefMatch[1] !== '' ? $hrefMatch[1] : ($hrefMatch[2] ?? ''), ENT_QUOTES | ENT_HTML5, 'UTF-8');
                }
                if ($href !== null && self::isSafeUrl($href, false)) {
                    $out .= '<a href="'
                        . htmlspecialchars($href, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')
                        . '"' . self::captionAttributeString(self::captionTagAttributes($m[1]))
                        . ' rel="noopener noreferrer">';
                } else {
                    $openUnsafeLinks++;
                }
                continue;
            }
            if (strtolower($piece) === '</a>') {
                if ($openUnsafeLinks > 0) {
                    $openUnsafeLinks--;
                } else {
                    $out .= '</a>';
                }
                continue;
            }

            // Anything else - an unrecognized tag, a malformed fragment,
            // an on*-bearing or otherwise unsafe element - is not live
            // markup this project trusts; escaped as literal text
            // instead, the same fail-closed policy buildSafeAttrString()'s
            // own on*-attribute stripping already applies elsewhere.
            $out .= htmlspecialchars($piece, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        }

        return $out;
    }
}

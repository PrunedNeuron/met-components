<?php

/**
 * What `<met project preset="...">` and `<met project figure-defaults='...'>`
 * add to a page. The presets themselves come from the component manifest
 * (`projectPresets`, generated from src/contracts/project.contract.ts); this
 * class only applies them.
 *
 * Everything becomes ordinary instructions and attributes before the page is
 * cached, so the renderer, the metadata and the browser see exactly what a
 * page with every section and attribute written out would give them. The
 * docs compiler mirrors this in src/components/docs/model/projectStructure.ts.
 */
final class metcomponents_project
{
    private const SECTIONS = ['project-section', 'project-body', 'project-references'];

    private const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

    /** @return array{attributes: array<string, string>, sections?: array, defaults?: array, figures?: array}|null */
    public static function preset(string $name): ?array
    {
        $preset = metcomponents_component_manifest::load()['projectPresets'][$name] ?? null;
        return is_array($preset) && is_array($preset['attributes'] ?? null) ? $preset : null;
    }

    /**
     * Applies every project's preset structure and defaults to the finished
     * instruction list (PARSER_HANDLER_DONE).
     *
     * @param array $calls the handler's final instruction list
     */
    public static function apply(array &$calls): void
    {
        $scopes = self::scopes($calls);
        $projects = [];
        foreach ($scopes['close'] as $i => $_end) {
            if (self::name($calls[$i]) !== 'project') {
                continue;
            }
            $attrs = metcomponents_component_manifest::parseAttrs((string) ($calls[$i][1][1]['attrs'] ?? ''));
            $preset = self::preset($attrs['preset'] ?? '');
            $figures = self::figureDefaults($attrs['figure-defaults'] ?? '')
                + self::figureDefaults((string) json_encode((object) ($preset['figures'] ?? [])));
            if (isset($preset['sections']) || isset($preset['defaults']) || $figures !== []) {
                $projects[$i] = ['preset' => $preset ?? [], 'figures' => $figures, 'justify' => $attrs['justify'] ?? null];
            }
        }
        if ($projects === []) {
            return;
        }
        self::applyDefaults($calls, $scopes, $projects);
        self::addSections($calls, $scopes, $projects);
    }

    /**
     * The closed, valid component scopes: `close` maps an opening
     * instruction to its closing one, `parent` every instruction to the
     * opening instruction of its nearest scope, valid or not (-1: none).
     *
     * @return array{close: array<int, int>, parent: array<int, int>}
     */
    private static function scopes(array $calls): array
    {
        $close = [];
        $parent = [];
        $open = [];
        foreach ($calls as $i => $call) {
            $state = self::scopeState($call);
            if ($state === DOKU_LEXER_EXIT && $open !== []) {
                $start = array_pop($open);
                if ($calls[$start][1][1]['valid'] ?? true) {
                    $close[$start] = $i;
                }
            }
            $parent[$i] = $open === [] ? -1 : $open[count($open) - 1];
            if ($state === DOKU_LEXER_ENTER) {
                $open[] = $i;
            }
        }
        ksort($close);
        return ['close' => $close, 'parent' => $parent];
    }

    /** DOKU_LEXER_ENTER or _EXIT for a component scope's own instructions, else null. */
    private static function scopeState($call): ?int
    {
        if (($call[0] ?? null) !== 'plugin' || !is_array($call[1][1] ?? null)
            || !in_array($call[1][0] ?? null, metcomponents_component_manifest::SCOPE_PLUGINS, true)) {
            return null;
        }
        $state = $call[1][1]['state'] ?? null;
        return $state === DOKU_LEXER_ENTER || $state === DOKU_LEXER_EXIT ? $state : null;
    }

    private static function name($call): string
    {
        return (string) ($call[1][1]['name'] ?? '');
    }

    /**
     * A `figure-defaults` value as figure attributes: the properties a
     * figure may inherit (the contract's `inheritable`), by attribute name.
     *
     * @return array<string, array{prop: string, value: mixed, text: string}>
     */
    private static function figureDefaults(string $json): array
    {
        $values = $json === '' ? null : json_decode($json, true);
        if (!is_array($values)) {
            return [];
        }
        $known = metcomponents_component_manifest::entry('figure')['attributes'] ?? [];
        $out = [];
        foreach ($values as $prop => $value) {
            $entry = $known[$prop] ?? null;
            if (empty($entry['inheritable']) || !is_scalar($value)) {
                continue;
            }
            $text = is_bool($value) ? ($value ? 'true' : 'false') : (string) $value;
            if (strpbrk($text, '"<>') === false) {
                $out[$entry['attribute']] = ['prop' => $prop, 'value' => $value, 'text' => $text];
            }
        }
        return $out;
    }

    /** Fills in the attributes a project's preset and `figure-defaults` supply. */
    private static function applyDefaults(array &$calls, array $scopes, array $projects): void
    {
        foreach ($calls as $i => $call) {
            if (($call[0] ?? null) !== 'plugin' || !str_starts_with((string) ($call[1][0] ?? ''), 'metcomponents_')
                || !is_array($call[1][1] ?? null) || !is_string($call[1][1]['attrs'] ?? null)) {
                continue;
            }
            $name = self::name($call);
            $project = null;
            for ($p = $scopes['parent'][$i]; $p >= 0 && $project === null; $p = $scopes['parent'][$p]) {
                if (self::name($calls[$p]) === 'project') {
                    $project = $projects[$p] ?? [];
                }
            }
            if ($project === null || $project === []) {
                continue;
            }
            $authored = metcomponents_component_manifest::parseAttrs($call[1][1]['attrs']);
            $add = [];
            foreach ($project['preset']['defaults'][$name] ?? [] as $attribute => $value) {
                $add[$attribute] = $value;
            }
            if ($project['figures'] !== [] && $name === 'figure') {
                $grid = $scopes['parent'][$i];
                // A grid's figures get the defaults through the grid, whose
                // own `figure-defaults` they must not overrule.
                if ($grid < 0 || self::name($calls[$grid]) !== 'figure-grid') {
                    $add += array_map(static fn(array $default): string => $default['text'], $project['figures']);
                }
            } elseif ($project['figures'] !== [] && $name === 'figure-grid') {
                $own = json_decode($authored['figure-defaults'] ?? '{}', true);
                if (is_array($own)) {
                    foreach ($project['figures'] as $attribute => $default) {
                        $own += [$default['prop'] => $default['value']];
                        if (str_starts_with($attribute, 'caption-')) {
                            $add[$attribute] = $default['text'];
                        }
                    }
                    // Appended last, so it replaces the authored value.
                    $calls[$i][1][1]['attrs'] .= " figure-defaults='"
                        . json_encode((object) $own, JSON_HEX_APOS | JSON_HEX_TAG | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "'";
                }
            }
            foreach (array_diff_key($add, $authored) as $attribute => $value) {
                $calls[$i][1][1]['attrs'] .= ' ' . $attribute . '="' . $value . '"';
            }
        }
    }

    /**
     * Writes the sections a preset promises. A tab, project or header with a
     * project section of its own directly inside is left as the author
     * structured it.
     */
    private static function addSections(array &$calls, array $scopes, array $projects): void
    {
        ['close' => $close, 'parent' => $parent] = $scopes;
        $children = [];
        foreach ($close as $i => $_end) {
            $children[$parent[$i]][] = $i;
        }
        $named = static fn(int $of, string $name): array => array_values(array_filter(
            $children[$of] ?? [],
            static fn(int $i): bool => self::name($calls[$i]) === $name,
        ));
        $structured = static function (int $of) use ($children, $calls): bool {
            foreach ($children[$of] ?? [] as $i) {
                if (in_array(self::name($calls[$i]), self::SECTIONS, true)) {
                    return true;
                }
            }
            return false;
        };

        // The rewritten contents of each host, by its opening instruction.
        $rewritten = [];
        foreach ($projects as $i => $project) {
            $sections = $project['preset']['sections'] ?? null;
            if ($sections === null) {
                continue;
            }
            if ($project['justify'] !== null) {
                // The project's own `justify` decides for its whole text.
                unset($sections['body']['attributes']['justify']);
            }
            foreach ($named($i, 'project-header') as $header) {
                if (!$structured($header)) {
                    $rewritten[$header] = self::byline($calls, $close, $header, $sections['byline']);
                }
            }
            $tabs = [];
            foreach ($named($i, 'tabs') as $set) {
                array_push($tabs, ...$named($set, 'tab'));
            }
            foreach ($tabs !== [] || $named($i, 'tabs') !== [] ? $tabs : [$i] as $host) {
                if (!$structured($host)) {
                    $rewritten[$host] = self::sectioned($calls, $close, $parent, $host, $sections);
                }
            }
        }
        ksort($rewritten);
        $calls = self::splice($calls, $close, $rewritten, 0, count($calls));
    }

    /**
     * $calls from $from up to $to, with each rewritten host's contents in
     * place. A host inside another (a header in a project without tabs)
     * appears in the outer one's list as its opening index.
     *
     * @param array<int, list<int|array>> $rewritten
     */
    private static function splice(array $calls, array $close, array $rewritten, int $from, int $to): array
    {
        $out = [];
        for ($i = $from; $i < $to; $i++) {
            $out[] = $calls[$i];
            if (!isset($rewritten[$i])) {
                continue;
            }
            foreach ($rewritten[$i] as $item) {
                if (is_array($item)) {
                    $out[] = $item;
                } else {
                    array_push($out, ...self::splice($calls, $close, $rewritten, $item, ($close[$item] ?? $item) + 1));
                }
            }
            $i = $close[$i] - 1;
        }
        return $out;
    }

    /**
     * A host's contents, its runs of prose and its bibliographies each in
     * the section the preset names. Items are instruction indexes (a whole
     * component by its opening one) or new instructions.
     *
     * DokuWiki opens a `<div class="levelN">` after a heading and closes it
     * before the next one or at the end of the component, so a run that ends
     * inside one closes it, and the close that would have followed is left out.
     *
     * @return list<int|array>
     */
    private static function sectioned(array $calls, array $close, array $parent, int $host, array $sections): array
    {
        $out = [];
        $run = [];
        $filled = false;
        $level = false;
        $closed = false;
        $nesting = 0;
        $end = $close[$host];
        $flush = static function (int $at) use (&$out, &$run, &$filled, &$level, &$closed, $calls, $sections): void {
            if ($filled) {
                if ($level) {
                    $run[] = ['section_close', [], $calls[$at][2] ?? 0];
                    $level = false;
                    $closed = true;
                }
                $run = self::wrap($run, $sections['body'], $calls[$at][2] ?? 0);
            }
            array_push($out, ...$run);
            $run = [];
            $filled = false;
        };
        for ($i = $host + 1; $i < $end; $i++) {
            $call = $calls[$i];
            if (isset($close[$i])) {
                $name = self::name($call);
                $last = $close[$i];
                if ($nesting === 0 && ($name === 'bibliography' || $name === 'project-header')) {
                    $flush($i);
                    array_push($out, ...($name === 'bibliography' ? self::wrap([$i], $sections['references'], $call[2] ?? 0) : [$i]));
                } else {
                    $run[] = $i;
                    $filled = true;
                }
                $i = $last;
                continue;
            }
            $kind = (string) ($call[0] ?? '');
            if ($kind === 'section_close') {
                if ($closed) {
                    $closed = false;
                    continue;
                }
                $level = false;
            } elseif ($kind === 'section_open') {
                $level = true;
            } else {
                $nesting += self::nesting($call);
            }
            $run[] = $i;
            $filled = $filled || !self::isBlank($call);
        }
        $flush($end);
        return $out;
    }

    /**
     * A header's contents, everything after its title in the byline section;
     * unchanged when it has no title first, or nothing after it.
     *
     * @return list<int|array>
     */
    private static function byline(array $calls, array $close, int $header, array $section): array
    {
        $end = $close[$header];
        $out = [];
        $title = false;
        for ($i = $header + 1; $i < $end && !$title; $i++) {
            $call = $calls[$i];
            $out[] = $i;
            if (($call[0] ?? null) === 'header') {
                $title = true;
                if (($calls[$i + 1][0] ?? null) === 'section_open') {
                    $out[] = ++$i;
                }
            } elseif (isset($close[$i]) && self::name($call) === 'text') {
                $attrs = metcomponents_component_manifest::parseAttrs((string) ($call[1][1]['attrs'] ?? ''));
                if (!in_array($attrs['as'] ?? '', self::HEADING_TAGS, true)) {
                    break;
                }
                $title = true;
                $i = $close[$i];
            } elseif (!self::isBlank($call)) {
                break;
            }
        }
        $rest = [];
        $tail = [];
        $filled = false;
        for (; $title && $i < $end; $i++) {
            $call = $calls[$i];
            if (($call[0] ?? null) === 'header') {
                // A second heading: more than a byline follows.
                $title = false;
                break;
            }
            if (($call[0] ?? null) === 'section_close') {
                $tail[] = $i;
                continue;
            }
            $rest[] = $i;
            $filled = $filled || !self::isBlank($call);
            $i = $close[$i] ?? $i;
        }
        if (!$title || !$filled) {
            $out = [];
            for ($i = $header + 1; $i < $end; $i++) {
                $out[] = $i;
                $i = $close[$i] ?? $i;
            }
            return $out;
        }
        return [...$out, ...self::wrap($rest, $section, $calls[$rest[0]][2] ?? 0), ...$tail];
    }

    /**
     * $items inside a new section component.
     *
     * @param list<int|array> $items
     * @return list<int|array>
     */
    private static function wrap(array $items, array $section, int $pos): array
    {
        $attrs = '';
        foreach ($section['attributes'] ?? [] as $name => $value) {
            $attrs .= ($attrs === '' ? '' : ' ') . $name . '="' . $value . '"';
        }
        $data = ['name' => $section['name'], 'valid' => true, 'suppressionStartedHere' => false, 'ignored' => false];
        return [
            ['plugin', ['metcomponents_flow', ['state' => DOKU_LEXER_ENTER, 'attrs' => $attrs] + $data, DOKU_LEXER_ENTER, ''], $pos],
            ...$items,
            ['plugin', ['metcomponents_flow', ['state' => DOKU_LEXER_EXIT] + $data, DOKU_LEXER_EXIT, ''], $pos],
        ];
    }

    /** How an instruction changes the nesting of lists, tables, quotes and other plugins' blocks. */
    private static function nesting(array $call): int
    {
        $kind = (string) ($call[0] ?? '');
        if ($kind === 'plugin') {
            return match ($call[1][2] ?? null) {
                DOKU_LEXER_ENTER => 1,
                DOKU_LEXER_EXIT => -1,
                default => 0,
            };
        }
        return str_ends_with($kind, '_open') ? 1 : (str_ends_with($kind, '_close') ? -1 : 0);
    }

    /** Whether an instruction shows nothing by itself. */
    private static function isBlank(array $call): bool
    {
        $kind = (string) ($call[0] ?? '');
        return in_array($kind, ['p_open', 'p_close', 'eol', 'section_open', 'section_close', 'linebreak'], true)
            || ($kind === 'cdata' && trim((string) ($call[1][0] ?? '')) === '');
    }
}

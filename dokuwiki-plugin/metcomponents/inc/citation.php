<?php

/**
 * Citations resolved on the server.
 *
 * - `<met cite ref="kotsche-2025">` finds its entry by first author and year,
 *   so a plain bibliography list needs no ids. The key is replaced by the
 *   entry's real id before the page is cached: the browser never sees one.
 * - Tabs may repeat a paper under one id (`<met reference id="ori-2020">`):
 *   later ones get `-2`, `-3`, and a citation goes to the one in its tab.
 * - A citation that names nothing, or more than one work, tells its author so
 *   in the edit preview (problemHtml()).
 * - A citation without its own `text` gets its readable label ("Kötsche et
 *   al., 2025") before any script runs, instead of the id.
 *
 * The docs compiler mirrors this (src/components/docs/model/citations.ts);
 * the label is a port of referenceMetadata.ts authorYearParts().
 */
final class metcomponents_citation
{
    private const TAG = '/<(?:met|wc)\s+cite\b[^<>]*>/';

    private const REF = '/((?:^|\s)ref\s*=\s*)(?:"([^"]*)"|\'([^\']*)\')/i';

    /** Letters with two usual spellings: "ö" is typed "o" or "oe". */
    private const PLAIN = ['ä' => 'a', 'ö' => 'o', 'ü' => 'u', 'å' => 'a', 'ø' => 'o', 'æ' => 'ae', 'œ' => 'oe', 'ß' => 'ss'];
    private const EXPANDED = ['ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'å' => 'aa', 'ø' => 'oe'] + self::PLAIN;

    /** @var list<array{id: string, attrs: array, parent: array, body: ?array, list: int, at: int, tab: int, listId: string, name: string, ingested: bool}> */
    private array $references = [];
    /** @var array<int, array> resolved records, by index in $references */
    private array $records = [];
    /** @var array<int, list<string>> keys(), by index in $references */
    private array $keys = [];
    /** @var array<string, int> the reference each id names */
    private array $byId = [];
    /** @var array<string, list<int>> the references authored with each id */
    private array $byName = [];
    /** @var list<array{target: string, ambiguous: bool, names: list<string>}> citations in captions that need their author */
    private array $captionProblems = [];

    /** @param array<string, true> $ids every id the page uses */
    private function __construct(private readonly array $ids)
    {
    }

    /**
     * Resolves the citations of a finished instruction list
     * (PARSER_HANDLER_DONE, after the lists became references).
     *
     * @param array $calls the handler's final instruction list
     */
    public static function resolve(array &$calls): void
    {
        self::uniqueIds($calls);
        if (!self::cites($calls)) {
            return;
        }
        $page = new self(metcomponents_component_manifest::usedIds($calls));
        $tabs = $page->index($calls);
        foreach ($calls as $i => &$call) {
            $page->resolveCall($call, $i, $tabs[$i]);
        }
        unset($call);
        if ($page->captionProblems !== []) {
            array_unshift($calls, ['plugin', ['metcomponents_inline', ['name' => 'cite-notes', 'attrs' => '', 'problems' => $page->captionProblems], DOKU_LEXER_SPECIAL, ''], 0]);
        }
    }

    /**
     * Gives every reference its own HTML id: an id used again (the same
     * paper in another tab) becomes `id-2`, `id-3`. The authored id stays
     * with the instruction, so citations can still name it.
     */
    private static function uniqueIds(array &$calls): void
    {
        $seen = [];
        $taken = null;
        foreach ($calls as $i => $call) {
            $data = $call[1][1] ?? null;
            if (($call[0] ?? null) !== 'plugin' || !is_array($data) || ($data['name'] ?? '') !== 'reference'
                || ($data['state'] ?? null) !== DOKU_LEXER_ENTER || !($data['valid'] ?? true) || !empty($data['ignored'])) {
                continue;
            }
            $id = trim(metcomponents_component_manifest::parseAttrs((string) ($data['attrs'] ?? ''))['id'] ?? '');
            if ($id === '' || !isset($seen[$id])) {
                $seen[$id] = 2;
                continue;
            }
            $taken ??= metcomponents_component_manifest::usedIds($calls);
            while (isset($taken[$id . '-' . $seen[$id]])) {
                $seen[$id]++;
            }
            $unique = $id . '-' . $seen[$id]++;
            $taken[$unique] = true;
            $calls[$i][1][1]['authoredId'] = $id;
            $calls[$i][1][1]['attrs'] = preg_replace_callback(
                '/((?:^|\s)id\s*=\s*)(?:"[^"]*"|\'[^\']*\'|[^\s"\'>]+)/i',
                static fn(array $m): string => $m[1] . '"' . $unique . '"',
                (string) $data['attrs'],
            ) ?? $data['attrs'];
        }
    }

    private static function cites(array $calls): bool
    {
        foreach ($calls as $call) {
            if (($call[0] ?? null) === 'nest' && is_array($call[1][0] ?? null) && self::cites($call[1][0])) {
                return true;
            }
            $data = ($call[0] ?? null) === 'plugin' && str_starts_with((string) ($call[1][0] ?? ''), 'metcomponents_')
                ? ($call[1][1] ?? null)
                : null;
            if (is_array($data) && (($data['name'] ?? '') === 'cite'
                || preg_match(self::TAG, (is_string($data['attrs'] ?? null) ? $data['attrs'] : '') . (is_string($data['body'] ?? null) ? $data['body'] : '')) === 1)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Collects the page's references.
     *
     * @return list<int> each instruction's nearest tab, by its opening index (-1: none)
     */
    private function index(array $calls): array
    {
        $open = [];
        $tabs = [];
        foreach ($calls as $i => $call) {
            $top = $open === [] ? ['tab' => -1, 'list' => -1, 'attrs' => [], 'valid' => true] : $open[count($open) - 1];
            $tabs[$i] = $top['tab'];
            $data = $call[1][1] ?? null;
            if (($call[0] ?? null) !== 'plugin' || !is_array($data)
                || !in_array($call[1][0] ?? null, metcomponents_component_manifest::SCOPE_PLUGINS, true)) {
                continue;
            }
            if (($data['state'] ?? null) === DOKU_LEXER_EXIT) {
                array_pop($open);
                continue;
            }
            if (($data['state'] ?? null) !== DOKU_LEXER_ENTER) {
                continue;
            }
            $name = (string) ($data['name'] ?? '');
            $frame = $top;
            $frame['valid'] = $top['valid'] && ($data['valid'] ?? true) && empty($data['ignored']);
            if ($name === 'tab') {
                $frame['tab'] = $i;
            } elseif ($name === 'bibliography') {
                $frame['list'] = $i;
                $frame['attrs'] = metcomponents_component_manifest::parseAttrs((string) ($data['attrs'] ?? ''));
            } elseif ($name === 'reference' && $frame['valid']) {
                $attrs = metcomponents_component_manifest::parseAttrs((string) ($data['attrs'] ?? ''));
                $id = trim($attrs['id'] ?? '');
                if ($id !== '') {
                    $authored = (string) ($data['authoredId'] ?? $id);
                    $this->byId[$id] ??= count($this->references);
                    $this->byName[$authored][] = count($this->references);
                    $this->references[] = [
                        'id' => $id, 'attrs' => $attrs, 'parent' => $top['attrs'],
                        'body' => is_array($data['referenceBody'] ?? null) ? $data['referenceBody'] : null,
                        'list' => $top['list'], 'at' => $i, 'tab' => $top['tab'], 'listId' => trim($top['attrs']['id'] ?? ''),
                        'name' => $authored, 'ingested' => !empty($data['ingested']),
                    ];
                }
            }
            $open[] = $frame;
        }
        return $tabs;
    }

    private function resolveCall(array &$call, int $at, int $tab): void
    {
        if (($call[0] ?? null) === 'nest' && is_array($call[1][0] ?? null)) {
            foreach ($call[1][0] as &$nested) {
                $this->resolveCall($nested, $at, $tab);
            }
            return;
        }
        if (($call[0] ?? null) !== 'plugin' || !str_starts_with((string) ($call[1][0] ?? ''), 'metcomponents_') || !is_array($call[1][1] ?? null)) {
            return;
        }
        $data = &$call[1][1];
        if (($data['name'] ?? '') === 'cite' && is_string($data['attrs'] ?? null)) {
            $problems = [];
            $data['attrs'] = $this->withIds($data['attrs'], $at, $tab, $problems);
            if ($problems !== []) {
                $data['problems'] = $problems;
            }
            $attrs = metcomponents_component_manifest::parseAttrs($data['attrs']);
            if (trim($attrs['text'] ?? '') === '') {
                foreach (self::targets($attrs['ref'] ?? '') as $id) {
                    if (isset($this->byId[$id])) {
                        $data['cited'][$id] = self::cited($this->record($this->byId[$id]));
                    }
                }
            }
            return;
        }
        // A caption: in the `caption` attribute or the component's body.
        foreach (['attrs', 'body'] as $key) {
            if (is_string($data[$key] ?? null) && preg_match(self::TAG, $data[$key]) === 1) {
                $data[$key] = preg_replace_callback(
                    self::TAG,
                    fn(array $m): string => $this->withIds($m[0], $at, $tab, $this->captionProblems),
                    $data[$key],
                ) ?? $data[$key];
            }
        }
    }

    /** @return list<string> the ids or keys a `ref` names */
    public static function targets(string $ref): array
    {
        return preg_split('/[\t\n\f\r ,]+/', $ref, -1, PREG_SPLIT_NO_EMPTY) ?: [];
    }

    /**
     * A citation's tag or attribute text with each author-year key, and each
     * id several tabs use, replaced by its reference's id.
     *
     * @param list<array{target: string, ambiguous: bool, names: list<string>}> $problems
     */
    private function withIds(string $source, int $at, int $tab, array &$problems): string
    {
        $scope = trim(metcomponents_component_manifest::parseAttrs($source)['scope'] ?? '');
        return preg_replace_callback(self::REF, function (array $m) use ($at, $tab, $scope, &$problems): string {
            $value = ($m[2] ?? '') !== '' ? $m[2] : ($m[3] ?? '');
            $changed = false;
            foreach (self::targets($value) as $target) {
                $named = $this->byName[$target] ?? [];
                $found = null;
                if (count($named) > 1 || ($named === [] && !isset($this->ids[$target]))) {
                    $found = $this->find($named !== [] ? $named : $this->withKey($target), $at, $tab, $scope, $rivals);
                    if ($found === null) {
                        $problems[] = ['target' => $target, 'ambiguous' => $rivals !== [], 'names' => $this->names($rivals, $tab)];
                    }
                }
                $out[] = $found ?? $target;
                $changed = $changed || $found !== null;
            }
            return $changed ? $m[1] . '"' . implode(' ', $out) . '"' : $m[0];
        }, $source) ?? $source;
    }

    /** @return list<int> the references an author-year key could name */
    private function withKey(string $key): array
    {
        $wanted = array_unique([self::slug($key, self::PLAIN), self::slug($key, self::EXPANDED)]);
        return array_values(array_filter(
            array_keys($this->references),
            fn(int $n): bool => array_intersect($wanted, $this->keysOf($n)) !== [],
        ));
    }

    /** @return list<string> */
    private function keysOf(int $n): array
    {
        return $this->keys[$n] ??= self::keys($this->record($n));
    }

    /**
     * What a citation can name instead: the rivals of an ambiguous one, else
     * the references of its tab (or, in a tab without any, of the page).
     *
     * @param list<int> $rivals
     * @return list<string>
     */
    private function names(array $rivals, int $tab): array
    {
        $all = array_keys($this->references);
        $here = $rivals !== [] ? $rivals : array_filter($all, fn(int $n): bool => $this->references[$n]['tab'] === $tab);
        $here = $here !== [] ? $here : $all;
        // A list item's own id is generated: it is cited by its first key
        // that names no other work here.
        $claims = [];
        foreach ($here as $n) {
            foreach ($this->keysOf($n) as $key) {
                $claims[$key][] = $n;
            }
        }
        $names = [];
        foreach ($here as $n) {
            $name = $this->references[$n]['name'];
            if ($this->references[$n]['ingested']) {
                $name = '';
                foreach ($this->keysOf($n) as $key) {
                    if (array_filter($claims[$key], fn(int $other): bool => !self::sameWork($this->record($n), $this->record($other))) === []) {
                        $name = $key;
                        break;
                    }
                }
            }
            if ($name !== '') {
                $names[$name] = true;
            }
        }
        return array_map('strval', array_slice(array_keys($names), 0, 60));
    }

    /**
     * The id of the one work among the references a citation could mean:
     * those in the bibliography `scope` names, else in the next one in the
     * same tab, any in that tab, then any on the page. The first of these
     * with a match decides; two different works there leave the citation
     * unresolved, and are its $rivals.
     *
     * @param list<int> $matches
     * @param list<int>|null $rivals
     */
    private function find(array $matches, int $at, int $tab, string $scope, ?array &$rivals): ?string
    {
        $rivals = [];
        $next = null;
        foreach ($this->references as $reference) {
            if ($reference['at'] > $at && $reference['tab'] === $tab) {
                $next = $reference['list'];
                break;
            }
        }
        $levels = [
            fn(int $n): bool => $scope !== '' && $this->references[$n]['listId'] === $scope,
            fn(int $n): bool => $next !== null && $this->references[$n]['list'] === $next,
            fn(int $n): bool => $this->references[$n]['tab'] === $tab,
            static fn(int $n): bool => true,
        ];
        foreach ($levels as $level) {
            $here = array_values(array_filter($matches, $level));
            if ($here === []) {
                continue;
            }
            foreach ($here as $n) {
                if (!self::sameWork($this->record($here[0]), $this->record($n))) {
                    $rivals = $here;
                    return null;
                }
            }
            $id = $this->references[$here[0]]['id'];
            return preg_match('/[\s,"\'<>&]/', $id) === 1 ? null : $id;
        }
        return null;
    }

    private function record(int $n): array
    {
        if (!isset($this->records[$n])) {
            $reference = $this->references[$n];
            $presentation = metcomponents_component_manifest::presentationOf($reference['attrs'], $reference['parent']);
            $this->records[$n] = metcomponents_component_manifest::resolveReference(
                $reference['attrs'],
                $reference['body'],
                $presentation['extract'],
                $presentation['typeHint'],
            )['record'];
        }
        return $this->records[$n];
    }

    private static function sameWork(array $a, array $b): bool
    {
        foreach (['doi', 'title'] as $field) {
            $value = metcomponents_bibresolve::fold((string) ($a[$field] ?? ''));
            if ($value !== '' && $value === metcomponents_bibresolve::fold((string) ($b[$field] ?? ''))) {
                return true;
            }
        }
        return $a === $b;
    }

    private static function slug(string $value, array $spelling): string
    {
        $value = strtr(mb_strtolower($value, 'UTF-8'), $spelling);
        $value = preg_replace('/\p{M}+/u', '', \dokuwiki\Utf8\Clean::deaccent($value)) ?? $value;
        return trim(preg_replace('/[^\p{L}\p{N}]+/u', '-', $value) ?? $value, '-');
    }

    /**
     * The keys a reference answers to: its first author's surname, or its
     * first two or three, and the year - "kotsche-2025", "kotsche-maahn-2025".
     *
     * @return list<string>
     */
    private static function keys(array $record): array
    {
        $lists = [array_slice(self::families((string) ($record['authors'] ?? '')), 0, 3)];
        if ($lists === [[]]) {
            // The name the entry opens with, in full or its first word:
            // "campaign-second-winter-2023b", "campaign-2023b".
            $opening = preg_replace('/ et al\.$/u', '', (string) ($record['openingName'] ?? '')) ?? '';
            $lists = match (true) {
                ($record['authorShort'] ?? '') !== '' => [[['', (string) $record['authorShort']]]],
                $opening !== '' => [[['', $opening]], [['', explode(' ', $opening)[0]]]],
                default => [],
            };
        }
        $year = (string) ($record['year'] ?? $record['openingYear'] ?? '');
        $years = $year !== ''
            ? array_unique([$year . ($record['yearSuffix'] ?? ''), $year])
            : [($record['status'] ?? '') !== '' ? (string) $record['status'] : 'nd'];
        $keys = [];
        foreach ([self::PLAIN, self::EXPANDED] as $spelling) {
            foreach ([true, false] as $particle) {
                foreach ($lists as $names) {
                    $author = '';
                    foreach ($names as [$lead, $family]) {
                        $author .= self::slug(($particle ? $lead . ' ' : '') . $family, $spelling) . '-';
                        foreach ($years as $label) {
                            $keys[$author . self::slug($label, $spelling)] = true;
                        }
                    }
                }
            }
        }
        return array_map('strval', array_keys($keys));
    }

    /**
     * Each author's particle and family name (referenceMetadata.ts parseAuthorName()).
     *
     * @return list<array{0: string, 1: string}>
     */
    private static function families(string $authors): array
    {
        $out = [];
        foreach (explode(';', $authors) as $entry) {
            $entry = trim($entry);
            if ($entry === '' || $entry === "\u{2026}") {
                continue;
            }
            if (preg_match('/^\{(.+)\}$/su', $entry, $m) === 1) {
                $out[] = ['', $m[1]];
                continue;
            }
            $parts = array_map('trim', explode(',', $entry));
            if (($parts[1] ?? '') === '') {
                $out[] = ['', $entry];
            } elseif (preg_match('/^((?:\p{Ll}+\s+)+)(.+)$/u', $parts[0], $m) === 1) {
                $out[] = [trim($m[1]), $m[2]];
            } else {
                $out[] = ['', $parts[0]];
            }
        }
        return $out;
    }

    /**
     * What a citation's label needs of one reference.
     *
     * @return array{author: string, who: string, year: string}
     */
    private static function cited(array $record): array
    {
        $names = array_values(array_filter(array_map(
            static fn(array $name): string => trim($name[0] . ' ' . $name[1]),
            self::families((string) ($record['authors'] ?? '')),
        ), 'strlen'));
        $author = (string) ($record['authorShort'] ?? '');
        if ($author === '' && $names !== []) {
            $author = match (true) {
                !empty($record['authorsIncomplete']), count($names) > 2 => $names[0] . ' et al.',
                count($names) === 2 => $names[0] . ' and ' . $names[1],
                default => $names[0],
            };
        }
        if ($author === '') {
            $author = (string) ($record['openingName'] ?? '');
        }
        $year = (string) ($record['year'] ?? '');
        $who = array_values(array_filter(array_map('trim', explode(';', (string) ($record['authors'] ?? ''))), 'strlen'));
        return [
            'author' => $author,
            // Who the authors are: "Smith et al." can be two teams.
            'who' => md5($who === [] ? $author : mb_strtolower(preg_replace('/\s+/u', ' ', implode(';', $who)) ?? '', 'UTF-8')),
            'year' => $year !== ''
                ? $year . ($record['yearSuffix'] ?? '')
                : (($record['status'] ?? '') !== '' ? (string) $record['status'] : (!empty($record['undated']) ? 'n.d.' : (string) ($record['openingYear'] ?? ''))),
        ];
    }

    /**
     * What the page says after citations that name no reference, or several:
     * in the edit preview, a note with the names to use instead; on the saved
     * page, an HTML comment. A preview of one section says nothing about a
     * missing reference, which may stand in another.
     *
     * @param list<array{target: string, ambiguous: bool, names: list<string>}> $problems
     */
    public static function problemHtml(array $problems, bool $inCaptions = false): string
    {
        global $ACT, $PRE, $SUF;
        $preview = ($ACT ?? '') === 'preview';
        $section = trim((string) ($PRE ?? '')) !== '' || trim((string) ($SUF ?? '')) !== '';
        $out = '';
        foreach ($problems as ['target' => $target, 'ambiguous' => $ambiguous, 'names' => $names]) {
            if (!$preview) {
                $out .= $inCaptions || (!$ambiguous && $names === []) ? '' : metcomponents_component_manifest::diagnostic(
                    $ambiguous
                        ? '"met cite": the author and year match more than one reference here. Add the second author'
                            . ' ("frech-seltmann-2017") or cite the reference\'s own id.'
                        : '"met cite": no reference here is called "' . $target . '".',
                );
                continue;
            }
            if ($section && !$ambiguous) {
                continue;
            }
            $names = implode(', ', $names);
            $text = 'Citation "' . $target . '"' . ($inCaptions ? ' in a caption' : '') . ($ambiguous
                ? ' matches more than one reference' . ($names !== '' ? ' (' . $names . ')' : '') . '. Give each its own id: <met reference id="...">.'
                : ' matches no reference.' . ($names !== '' ? ' You can cite: ' . $names . '.' : ''));
            $tag = $inCaptions ? 'div' : 'span';
            $out .= '<' . $tag . ' class="met-preview-note" role="note" style="margin:0 .25em;padding:.1em .4em;border:1px solid #b45309;'
                . 'border-radius:.25em;background:#fffbeb;color:#7c2d12;font-size:.875em">'
                . htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</' . $tag . '>';
        }
        return $out;
    }

    /**
     * An author-year citation as text and links: `['text', value]` and
     * `['link', value, id]`. Bibliography numbers exist only once the
     * component renders, so a numeric list is cited author-year until then.
     *
     * @param list<string> $ids
     * @param array<string, array{author: string, who: string, year: string}> $cited
     * @param array<string, string> $attrs the citation's attributes
     * @return list<array{0: string, 1: string, 2?: string}>
     */
    public static function label(array $ids, array $cited, array $attrs): array
    {
        $mode = in_array($attrs['mode'] ?? '', ['narrative', 'bare', 'author', 'year'], true) ? $attrs['mode'] : 'parenthetical';
        $note = static fn(string $key): string => trim($attrs[$key] ?? '');
        $before = $note('prenote') !== '' ? $note('prenote') . ' ' : '';
        $after = $note('postnote');
        $after = $after === '' || strpbrk($after[0], ',;.:') !== false ? $after : ', ' . $after;

        $groups = [];
        foreach ($ids as $id) {
            $item = ($cited[$id] ?? ['author' => '', 'who' => '', 'year' => '']) + ['id' => $id];
            $key = $item['author'] !== '' && ($attrs['collapse'] ?? '') !== 'none' ? $item['author'] . "\n" . $item['who'] : count($groups);
            $groups[$key][] = $item;
        }
        $groups = array_values($groups);
        $year = static fn(array $item): array => ['link', $item['year'] !== '' ? $item['year'] : $item['id'], $item['id']];
        $join = static function (array $lists, string $separator, ?string $last = null): array {
            $out = [];
            foreach ($lists as $n => $list) {
                if ($n > 0) {
                    $out[] = ['text', $last !== null && $n === count($lists) - 1 ? $last : $separator];
                }
                array_push($out, ...$list);
            }
            return $out;
        };
        $years = static fn(array $group): array => $join(array_map(static fn(array $item): array => [$year($item)], $group), ', ');
        $lastGroup = count($groups) - 1;
        $parts = match ($mode) {
            'author' => $join(array_map(
                static fn(array $group): array => [['link', $group[0]['author'] !== '' ? $group[0]['author'] : $group[0]['id'], $group[0]['id']]],
                $groups,
            ), ', ', ' and '),
            'year' => [['text', '(' . $before], ...$join(array_map($years, $groups), '; '), ['text', $after . ')']],
            'narrative' => [['text', $before], ...$join(array_map(
                static function (array $group, int $n) use ($year, $years, $after, $lastGroup): array {
                    if ($group[0]['author'] === '') {
                        return array_map($year, $group);
                    }
                    if (array_filter(array_column($group, 'year'), 'strlen') === []) {
                        return [['link', $group[0]['author'], $group[0]['id']]];
                    }
                    return [['text', $group[0]['author'] . ' ('], ...$years($group), ['text', ($n === $lastGroup ? $after : '') . ')']];
                },
                $groups,
                array_keys($groups),
            ), ', ', ' and ')],
            default => [['text', ($mode === 'bare' ? '' : '(') . $before], ...$join(array_map(
                static function (array $group) use ($year): array {
                    $first = $group[0];
                    $head = implode(', ', array_filter([$first['author'], $first['year']], 'strlen'));
                    $out = [['link', $head !== '' ? $head : $first['id'], $first['id']]];
                    foreach (array_slice($group, 1) as $item) {
                        array_push($out, ['text', ', '], $year($item));
                    }
                    return $out;
                },
                $groups,
            ), '; '), ['text', $after . ($mode === 'bare' ? '' : ')')]],
        };
        // One reference: one link carrying the whole label.
        if (count($ids) === 1) {
            return [['link', implode('', array_column($parts, 1)), $ids[0]]];
        }
        $merged = [];
        foreach ($parts as $part) {
            if ($part[1] === '') {
                continue;
            }
            $last = count($merged) - 1;
            if ($part[0] === 'text' && $last >= 0 && $merged[$last][0] === 'text') {
                $merged[$last][1] .= $part[1];
            } else {
                $merged[] = $part;
            }
        }
        return $merged;
    }
}

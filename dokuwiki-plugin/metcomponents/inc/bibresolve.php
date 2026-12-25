<?php
/**
 * Field-level resolution, completeness and the content decision: the PHP
 * mirror of src/shared/referenceResolve.ts and decideReferenceContent() in
 * src/shared/referenceMetadata.ts. Explicit attributes always win;
 * extraction fills the gaps; disagreements are recorded as resolved
 * conflicts. Records are camelCase arrays (`containerTitle`, ...), the
 * shape metcomponents_bibextract returns.
 */
if (!defined('DOKU_INC')) {
    die();
}

require_once __DIR__ . '/bibextract.php';
require_once __DIR__ . '/doi.php';

final class metcomponents_bibresolve
{
    /** referenceResolve.ts RESOLVED_FIELDS, in attribute order. */
    public const FIELDS = ['authors', 'year', 'yearSuffix', 'date', 'status', 'title', 'containerTitle', 'volume',
        'issue', 'pages', 'number', 'publisher', 'genre', 'version', 'processingLevel', 'related', 'eventDate', 'eventPlace', 'presentation', 'editor', 'doi', 'url', 'arxiv', 'isbn', 'issn', 'pmid', 'type'];

    private const TYPE_ALIASES = [
        'article-journal' => 'article', 'journal' => 'article', 'paper-conference' => 'inproceedings',
        'conference' => 'inproceedings', 'chapter' => 'incollection', 'inbook' => 'incollection',
        'report-technical' => 'techreport', 'report' => 'techreport', 'mastersthesis' => 'thesis',
        'data' => 'dataset', 'unpublished' => 'preprint', 'manuscript' => 'preprint',
    ];

    private static function issueField(string $code): ?string
    {
        if (str_starts_with($code, 'ambiguous:')) {
            return substr($code, strlen('ambiguous:'));
        }
        return [
            'authors-ambiguous' => 'authors', 'authors-irregular' => 'authors', 'authors-incomplete' => 'authors', 'year-not-found' => 'year', 'year-irregular' => 'year',
            'title-ambiguous' => 'title', 'editors-ambiguous' => 'editor',
        ][$code] ?? null;
    }

    public static function fold(string $value): string
    {
        if (class_exists('Normalizer')) {
            $value = Normalizer::normalize($value, Normalizer::FORM_KC) ?: $value;
        }
        $value = mb_strtolower($value, 'UTF-8');
        $value = preg_replace('/[\x{2010}-\x{2015}-]/u', '-', $value) ?? $value;
        $value = preg_replace('/[^\p{L}\p{N}-]+/u', ' ', $value) ?? $value;
        return trim($value);
    }

    public static function abbreviates(string $short, string $long): bool
    {
        $function = ['of', 'the', 'and', 'for', 'in', 'on', 'de', 'und', '&'];
        $words = static fn(string $v): array => array_values(array_filter(
            explode(' ', self::fold($v)),
            static fn(string $w): bool => !in_array($w, $function, true),
        ));
        $shortWords = $words($short);
        $longWords = $words($long);
        $j = 0;
        foreach ($shortWords as $word) {
            $prefix = mb_substr($word, 0, max(1, mb_strlen($word)));
            while ($j < count($longWords) && !str_starts_with($longWords[$j], $prefix)) {
                $j++;
            }
            if ($j >= count($longWords)) {
                return false;
            }
            $j++;
        }
        return $shortWords !== [];
    }

    private static function firstFamily(string $authors): string
    {
        foreach (explode(';', $authors) as $name) {
            $family = self::fold(explode(',', $name)[0]);
            if ($family !== '') {
                return $family;
            }
        }
        return '';
    }

    public static function fieldsConflict(string $field, string $explicit, string $extracted): bool
    {
        switch ($field) {
            case 'doi':
                return strtolower(metcomponents_doi::normalize($explicit)) !== strtolower(metcomponents_doi::normalize($extracted));
            case 'pages':
                return preg_replace('/\s/u', '', self::fold($explicit)) !== preg_replace('/\s/u', '', self::fold($extracted));
            case 'title':
            case 'containerTitle':
            case 'publisher':
                $a = self::fold($explicit);
                $b = self::fold($extracted);
                return !($a === $b || str_contains($a, $b) || str_contains($b, $a)
                    || self::abbreviates($extracted, $explicit) || self::abbreviates($explicit, $extracted));
            case 'authors':
                return self::firstFamily($explicit) !== self::firstFamily($extracted);
            case 'type':
                return false;
        }
        return self::fold($explicit) !== self::fold($extracted);
    }

    /**
     * referenceResolve.ts resolveFields(): $explicit (camelCase record)
     * merged with an extraction result.
     */
    /** Two addresses name the same destination (referenceRelated.ts relatedKey()). */
    public static function relatedKey(string $url): string
    {
        // Equivalent addresses only (referenceRelated.ts relatedKey()):
        // scheme and host case, a default port and an empty path do not
        // matter; path, query and fragment are kept as written.
        $trimmed = trim($url);
        if (preg_match('~^([A-Za-z][A-Za-z0-9+.-]*)://([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$~u', $trimmed, $m) !== 1) {
            return $trimmed;
        }
        $scheme = strtolower($m[1]);
        $authority = $m[2];
        $at = strrpos($authority, '@');
        $userinfo = $at === false ? '' : substr($authority, 0, $at + 1);
        $host = strtolower($at === false ? $authority : substr($authority, $at + 1));
        $defaults = ['http' => '80', 'https' => '443'];
        if (preg_match('/:(\d*)$/', $host, $port) === 1 && ($port[1] === '' || $port[1] === ($defaults[$scheme] ?? null))) {
            $host = substr($host, 0, -strlen($port[0]));
        }
        $path = $m[3] !== '' ? $m[3] : '/';
        $query = $m[4] ?? '';
        $fragment = $m[5] ?? '';
        if (($scheme === 'http' || $scheme === 'https') && $userinfo === '' && ($host === 'doi.org' || $host === 'dx.doi.org')
            && $query === '' && $fragment === '' && strlen($path) > 1) {
            return 'doi:' . mb_strtolower(rawurldecode(substr($path, 1)));
        }
        return $scheme . '://' . $userinfo . $host . $path . $query . $fragment;
    }

    /**
     * One entry per destination and role. Attributes override inferred
     * labels, conflicting labels within a source keep the first value.
     * Mirrored by referenceRelated.ts mergeRelated().
     * @return array{0: string, 1: list<string>}
     */
    public static function mergeRelated(string $explicit, string $extracted): array
    {
        $single = $explicit !== '' ? $explicit : $extracted;
        if (($explicit === '' || $extracted === '') && !str_contains($single, "\n")) {
            return [$single, []];
        }
        $parse = static function (string $lines): array {
            $out = [];
            foreach (explode("\n", $lines) as $line) {
                $parts = explode("\t", $line);
                if (count($parts) >= 3 && $parts[0] !== '' && $parts[1] !== '' && $parts[2] !== '') {
                    $out[] = ['role' => $parts[0], 'label' => $parts[1], 'url' => $parts[2]];
                }
            }
            return $out;
        };
        $out = [];
        $destinations = [];
        $authored = [];
        $conflicts = [];
        foreach ([$parse($extracted), $parse($explicit)] as $source => $resources) {
            foreach ($resources as $resource) {
                $key = self::relatedKey($resource['url']);
                $slots = $destinations[$key] ?? [];
                foreach ($slots as $index) {
                    $kept = $out[$index];
                    if ($kept['role'] !== $resource['role'] && $kept['role'] !== 'related'
                        && !($resource['role'] === 'related' && count($slots) === 1)) {
                        continue;
                    }
                    $override = $source && !$authored[$index];
                    if (!$override && $kept['role'] === $resource['role'] && $kept['label'] !== $resource['label']) {
                        $conflicts[] = $resource['url'];
                    }
                    if ($override || ($kept['role'] === 'related' && $resource['role'] !== 'related')) {
                        $out[$index]['label'] = $resource['label'];
                    }
                    if ($resource['role'] !== 'related') {
                        $out[$index]['role'] = $resource['role'];
                    }
                    $authored[$index] = $source;
                    continue 2;
                }
                $destinations[$key][] = count($out);
                $authored[] = $source;
                $out[] = $resource;
            }
        }
        return [implode("\n", array_map(static fn($r) => $r['role'] . "\t" . $r['label'] . "\t" . $r['url'], $out)), $conflicts];
    }

    public static function resolve(array $explicit, ?array $extraction): array
    {
        if ($extraction === null && !isset($explicit['related'])) {
            return $explicit;
        }
        $merged = $explicit;
        $provenance = [];
        $issues = [];
        $authored = $explicit['related'] ?? '';
        $inferred = $extraction['fields']['related'] ?? '';
        if ($authored !== '' || $inferred !== '') {
            [$related, $conflicts] = self::mergeRelated($authored, $inferred);
            $merged['related'] = $related;
            if ($inferred !== '' && $related !== $authored) {
                $provenance['related'] = $authored !== '' ? 'mixed' : 'extracted';
                if ($authored !== '') {
                    $merged['explicitRelated'] = self::mergeRelated($authored, '')[0];
                }
            }
            foreach ($conflicts as $url) {
                $issues[] = ['code' => 'related-conflict', 'field' => 'related', 'resolved' => false, 'detail' => $url];
            }
        }
        if ($extraction === null) {
            if ($issues !== []) {
                $merged['issues'] = $issues;
            }
            return $merged;
        }
        $fields = $extraction['fields'];
        foreach (self::FIELDS as $field) {
            $value = $fields[$field] ?? null;
            if (!is_string($value) || $value === '' || $field === 'related') {
                continue;
            }
            $current = (string) ($explicit[$field] ?? '');
            if ($current === '') {
                $merged[$field] = $field === 'doi' ? metcomponents_doi::normalize($value) : $value;
                $provenance[$field] = 'extracted';
            } elseif (self::fieldsConflict($field, $current, $value)) {
                $issues[] = ['code' => 'conflict', 'field' => $field, 'resolved' => true, 'detail' => $value];
            }
        }
        if (isset($provenance['authors']) && !empty($fields['authorsIncomplete'])) {
            $merged['authorsIncomplete'] = true;
        }
        self::resolveDependentDates($merged, $explicit, is_string($fields['year'] ?? null) ? $fields['year'] : null, $provenance, $issues);
        if (($explicit['year'] ?? '') === '' && ($explicit['status'] ?? '') === '' && ($explicit['date'] ?? '') === '' && !empty($fields['undated'])) {
            $merged['undated'] = true;
        }
        // What a citation calls an entry whose authors or year no rule reads.
        foreach (['openingName', 'openingYear'] as $key) {
            if (($extraction['evidence'][$key] ?? '') !== '') {
                $merged[$key] = $extraction['evidence'][$key];
            }
        }
        foreach ($extraction['issues'] as $code) {
            $field = self::issueField($code);
            if ($code === 'authors-incomplete' && !isset($provenance['authors'])) {
                continue;
            }
            $issue = ['code' => $field !== null && str_starts_with($code, 'ambiguous:') ? 'ambiguous' : $code];
            if ($field !== null) {
                $issue['field'] = $field;
            }
            $issue['resolved'] = $field !== null && ($explicit[$field] ?? '') !== '';
            $issues[] = $issue;
        }
        if ($provenance !== []) {
            $merged['provenance'] = $provenance;
        }
        if ($issues !== []) {
            $merged['issues'] = $issues;
        }
        return $merged;
    }

    /**
     * referenceResolve.ts resolveDependentDates(): an explicit correction of
     * year or date never leaves an extracted value that contradicts it, and
     * an extracted suffix belongs to the extracted year only.
     */
    private static function resolveDependentDates(array &$merged, array $explicit, ?string $extractedYear, array &$provenance, array &$issues): void
    {
        $yearOf = static fn(?string $date): ?string => preg_match('/^\d{4}/u', (string) $date, $m) === 1 ? $m[0] : null;
        $explicitYear = (string) ($explicit['year'] ?? '');
        if ($explicitYear !== '' && isset($provenance['date']) && $yearOf($merged['date'] ?? null) !== $explicitYear) {
            $issues[] = ['code' => 'dependent', 'field' => 'date', 'resolved' => true, 'detail' => $merged['date']];
            unset($merged['date'], $provenance['date']);
        }
        $dateYear = $yearOf($explicit['date'] ?? null);
        if ($explicitYear === '' && $dateYear !== null && ($merged['year'] ?? null) !== $dateYear) {
            if (($merged['year'] ?? '') !== '') {
                $issues[] = ['code' => 'conflict', 'field' => 'year', 'resolved' => true, 'detail' => $merged['year']];
            }
            $merged['year'] = $dateYear;
            unset($provenance['year']);
        }
        if (isset($provenance['yearSuffix']) && ($merged['year'] ?? null) !== $extractedYear) {
            $issues[] = ['code' => 'dependent', 'field' => 'yearSuffix', 'resolved' => true, 'detail' => $merged['yearSuffix']];
            unset($merged['yearSuffix'], $provenance['yearSuffix']);
        }
    }

    public static function profileType(?string $type): string
    {
        $name = preg_replace('/[\s_]+/u', '-', mb_strtolower(trim((string) $type), 'UTF-8')) ?? '';
        $resolved = self::TYPE_ALIASES[$name] ?? $name;
        return isset(metcomponents_bibextract::rules()['required'][$resolved]) ? $resolved : 'misc';
    }

    private static function present(array $record, string $key): bool
    {
        foreach (explode('|', $key) as $alternative) {
            if (($record[$alternative] ?? '') !== '' && ($record[$alternative] ?? '') !== false) {
                return true;
            }
        }
        return false;
    }

    /** @return list<string> */
    public static function missingRequired(array $record): array
    {
        $profile = metcomponents_bibextract::rules()['required'][self::profileType($record['type'] ?? null)];
        $missing = array_values(array_filter($profile['all'], static fn(string $k): bool => !self::present($record, $k)));
        if (isset($profile['anyOf'])) {
            $any = false;
            foreach ($profile['anyOf'] as $key) {
                $any = $any || self::present($record, $key);
            }
            if (!$any) {
                $missing[] = implode('|', $profile['anyOf']);
            }
        }
        return $missing;
    }

    public static function unresolvedIssues(array $record): array
    {
        return array_values(array_filter($record['issues'] ?? [], static fn(array $i): bool => !$i['resolved']));
    }

    /**
     * referenceResolve.ts reconstructionBlockers(): ['blockers' => what
     * keeps the body, 'notes' => what a generated entry carries over
     * (text no field holds)]. $unplaced: markup referenceSegments() could
     * not locate in the entry.
     */
    public static function reconstructionBlockers(array $record, array $shown, array $unplaced = []): array
    {
        $analysis = $record['analysis'] ?? null;
        if ($analysis === null) {
            return ['blockers' => ['not-analysed'], 'notes' => []];
        }
        $blockers = array_map(static fn(string $m): string => 'missing:' . $m, self::missingRequired($record));
        foreach (self::unresolvedIssues($record) as $issue) {
            if ($issue['code'] === 'authors-incomplete') {
                continue;
            }
            $blockers[] = isset($issue['field']) ? $issue['code'] . ':' . $issue['field'] : $issue['code'];
        }
        // Every field the body held is in the entry the formatter writes
        // (component.php referenceSegments() $shown); `type` is never
        // printed, only implied.
        // A field an explicit attribute superseded is corrected, not lost.
        $superseded = [];
        foreach ($record['issues'] ?? [] as $issue) {
            if (!empty($issue['resolved']) && isset($issue['field'])) {
                $superseded[$issue['field']] = true;
            }
        }
        foreach ($analysis['bodyFields'] ?? [] as $field) {
            if ($field === 'type' || in_array($field, $shown, true)) {
                continue;
            }
            if ((string) ($record[$field] ?? '') === '' && isset($superseded[$field])) {
                continue;
            }
            $blockers[] = 'unshown:' . $field;
        }
        // A link whose label is an address naming somewhere else: which
        // one is meant is the author's call (referenceResolve.ts).
        $addressOf = static function (string $value): string {
            $key = mb_strtolower(trim($value), 'UTF-8');
            foreach (['~^https?://~u' => '', '~^www\.~u' => '', '~^(?:dx\.)?doi\.org/~u' => 'doi:', '~^doi:\s*~u' => 'doi:', '~^(10\.\d)~u' => 'doi:$1', '~[/.,;]+$~u' => ''] as $pattern => $replacement) {
                $key = preg_replace($pattern, $replacement, $key) ?? $key;
            }
            return $key;
        };
        foreach ($analysis['links'] ?? [] as $link) {
            $label = trim((string) $link['text']);
            if (preg_match('~^(?:https?://|www\.|doi:\s*10\.|10\.\d)~iu', $label) === 1 && $addressOf($label) !== $addressOf((string) $link['href'])) {
                $blockers[] = 'link-mismatch';
            }
        }
        foreach ($unplaced as $marker) {
            $blockers[] = $marker;
        }
        // Text no field holds is carried over only when it adds to the
        // entry (residualRole(), referenceResolve.ts).
        $notes = [];
        foreach ($analysis['residual'] as $part) {
            $part = (string) $part;
            if (trim($part) === '') {
                continue;
            }
            if (preg_match('/^(?:link|url|doi):/u', $part) === 1) {
                $notes[] = 'residual:' . $part;
                continue;
            }
            $role = self::residualRole($part, $record);
            if ($role === 'supplementary') {
                $notes[] = 'residual:' . $part;
            } elseif ($role === 'represented') {
                $notes[] = 'represented:' . $part;
            } else {
                $blockers[] = 'unresolved:' . trim(preg_replace('/\s+/u', ' ', $part) ?? $part);
            }
        }
        return ['blockers' => $blockers, 'notes' => $notes];
    }

    /** referenceResolve.ts extractionHints(): the explicit title and container, and the inherited type hint. */
    public static function extractionHints(array $record, string $typeHint = ''): array
    {
        $hints = [];
        foreach (['title', 'containerTitle'] as $key) {
            $value = trim(preg_replace('/\s+/u', ' ', (string) ($record[$key] ?? '')) ?? '');
            if ($value !== '') {
                $hints[$key] = $value;
            }
        }
        $type = self::resolveTypeHint($typeHint);
        if ($type !== null) {
            $hints['type'] = $type;
        }
        return $hints;
    }

    /** referenceResolve.ts resolveTypeHint(): an entry type with a required-field profile. */
    public static function resolveTypeHint(?string $value): ?string
    {
        $hint = strtolower(trim((string) $value));
        $required = metcomponents_bibextract::rules()['required'] ?? [];
        return $hint !== '' && $hint !== '$comment' && array_key_exists($hint, $required) ? $hint : null;
    }

    /** referenceResolve.ts extractionContext(). */
    public static function extractionContext(array $hints): string
    {
        return (($hints['title'] ?? '') !== '' || ($hints['containerTitle'] ?? '') !== ''
            ? 't=' . ($hints['title'] ?? '') . "\u{2}c=" . ($hints['containerTitle'] ?? '')
            : '') . (($hints['type'] ?? '') !== '' ? "\u{2}y=" . $hints['type'] : '');
    }

    /** Words an abbreviated name may leave out (referenceResolve.ts NAME_FILLER). */
    private const NAME_FILLER = ['of', 'the', 'and', 'for', 'in', 'on', 'de', 'und', '&'];

    /** referenceResolve.ts TEXT_FIELDS: fields a segment may restate by value. */
    private const TEXT_FIELDS = ['title', 'containerTitle', 'publisher', 'genre', 'version', 'processingLevel', 'eventDate', 'eventPlace', 'presentation', 'authors', 'editor', 'volume', 'issue', 'pages', 'number', 'year', 'date', 'isbn', 'issn', 'arxiv', 'pmid'];

    /** referenceResolve.ts wordsOf(). */
    private static function wordsOf(string $text): array
    {
        return array_values(array_filter(preg_split('/[^\p{L}\p{N}]+/u', self::fold($text)) ?: [], static fn(string $w): bool => $w !== ''));
    }

    /** referenceResolve.ts abbreviatesName(). */
    private static function abbreviatesName(string $segment, string $name): bool
    {
        $short = [];
        if (preg_match_all('/([\p{L}\p{N}]+)(\.?)/u', $segment, $m, PREG_SET_ORDER) > 0) {
            foreach ($m as $hit) {
                $word = self::fold($hit[1]);
                if (!in_array($word, self::NAME_FILLER, true)) {
                    $short[] = ['word' => $word, 'dotted' => $hit[2] === '.'];
                }
            }
        }
        $long = array_values(array_filter(self::wordsOf($name), static fn(string $w): bool => !in_array($w, self::NAME_FILLER, true)));
        if ($short === [] || $long === [] || !in_array(true, array_column($short, 'dotted'), true)) {
            return false;
        }
        $j = 0;
        foreach ($short as $k => $t) {
            $fits = static function (string $w) use ($t): bool {
                $wl = mb_strlen($w);
                $tl = mb_strlen($t['word']);
                return $w === $t['word']
                    || ($t['dotted'] && $wl > $tl && str_starts_with($w, $t['word']))
                    || ($tl >= 4 && str_starts_with($w, $t['word']) && $wl - $tl <= 2);
            };
            if ($k === 0) {
                $first = $long[0];
                if (!$fits($first) && !(mb_strlen($t['word']) >= 3 && str_starts_with($first, $t['word']) && count($short) > 2)) {
                    return false;
                }
                $j = 1;
                continue;
            }
            while ($j < count($long) && !$fits($long[$j])) {
                $j++;
            }
            if ($j >= count($long)) {
                return false;
            }
            $j++;
        }
        return true;
    }

    /** referenceResolve.ts continuesName(). */
    private static function continuesName(string $segment, string $name): bool
    {
        $content = static fn(array $words): array => array_values(array_filter($words, static fn(string $w): bool => !in_array($w, self::NAME_FILLER, true)));
        $seg = $content(self::wordsOf($segment));
        if (count($seg) < 2) {
            return false;
        }
        return str_contains(' ' . implode(' ', $content(self::wordsOf($name))) . ' ', ' ' . implode(' ', $seg) . ' ');
    }

    /** referenceResolve.ts restatesTitle(). */
    private static function restatesTitle(string $segment, string $title): bool
    {
        $words = self::wordsOf($segment);
        $full = self::wordsOf($title);
        if ($words === []) {
            return false;
        }
        if ($words === $full) {
            return true;
        }
        if (count($words) < 4) {
            return false;
        }
        return str_contains(' ' . implode(' ', $full) . ' ', ' ' . implode(' ', $words) . ' ');
    }

    /** referenceResolve.ts restatesLocators(). */
    private static function restatesLocators(string $segment, array $record): bool
    {
        $bare = preg_replace('/\b(?:vol|no|pp|p)\b/u', ' ', self::fold($segment)) ?? '';
        if (preg_match('/\p{L}/u', $bare) === 1 || preg_match_all('/\p{N}+/u', $bare, $numbers) === 0) {
            return false;
        }
        $known = [];
        foreach (['volume', 'issue', 'number', 'year', 'pages'] as $field) {
            if (is_string($record[$field] ?? null) && preg_match_all('/\p{N}+/u', $record[$field], $n) > 0) {
                foreach ($n[0] as $digits) {
                    $known[$digits] = true;
                }
            }
        }
        foreach ($numbers[0] as $digits) {
            if (!isset($known[$digits])) {
                return false;
            }
        }
        return true;
    }

    /** referenceResolve.ts correspondsToOne(). */
    private static function correspondsToOne(string $segment, array $record): bool
    {
        $folded = implode(' ', self::wordsOf($segment));
        if ($folded === '') {
            return false;
        }
        foreach (self::TEXT_FIELDS as $field) {
            if (is_string($record[$field] ?? null) && $record[$field] !== '' && implode(' ', self::wordsOf($record[$field])) === $folded) {
                return true;
            }
        }
        foreach (['containerTitle', 'publisher'] as $field) {
            if (is_string($record[$field] ?? null) && $record[$field] !== ''
                && (self::abbreviatesName($segment, $record[$field]) || self::continuesName($segment, $record[$field]))) {
                return true;
            }
        }
        if (is_string($record['title'] ?? null) && self::restatesTitle($segment, $record['title'])) {
            return true;
        }
        return self::restatesLocators($segment, $record)
            || self::labelsOwnLink(implode(' ', self::wordsOf($segment)), $record)
            || self::restatesLeadAuthor($segment, $record);
    }

    /** referenceResolve.ts labelsOwnLink(): a label linked to the record's own DOI or URL. */
    private static function labelsOwnLink(string $folded, array $record): bool
    {
        $doi = isset($record['doi']) ? mb_strtolower((string) $record['doi']) : '';
        $url = (string) ($record['url'] ?? '');
        foreach ($record['analysis']['links'] ?? [] as $link) {
            if (implode(' ', self::wordsOf((string) $link['text'])) !== $folded) {
                continue;
            }
            if ($url !== '' && $link['href'] === $url) {
                return true;
            }
            if ($doi !== '' && preg_match('~^https?://(?:dx\.)?doi\.org/(.+)$~iu', (string) $link['href'], $m) === 1
                && mb_strtolower(rawurldecode($m[1])) === $doi) {
                return true;
            }
        }
        return false;
    }

    /** referenceResolve.ts restatesLeadAuthor(): "Chen and colleagues", "Chen et al.". */
    private static function restatesLeadAuthor(string $segment, array $record): bool
    {
        if (preg_match("/^(\\p{L}[\\p{L}'\u{2019}-]*)\\s+(?:et\\s+al\\.?|and\\s+(?:colleagues|co-?authors|others))$/iu", trim($segment), $m) !== 1) {
            return false;
        }
        $family = trim(explode(',', explode(';', (string) ($record['authors'] ?? ''))[0])[0]);
        return $family !== '' && self::fold($m[1]) === self::fold($family);
    }

    /** referenceResolve.ts segmentCorresponds(). */
    private static function segmentCorresponds(string $segment, array $record): bool
    {
        if (self::correspondsToOne($segment, $record)) {
            return true;
        }
        if (preg_match_all('/\s+/u', $segment, $m, PREG_OFFSET_CAPTURE) > 0) {
            foreach ($m[0] as [$_, $at]) {
                if (self::correspondsToOne(substr($segment, 0, $at), $record) && self::correspondsToOne(substr($segment, $at), $record)) {
                    return true;
                }
            }
        }
        return false;
    }

    /** referenceResolve.ts variesTitle(). */
    private static function variesTitle(string $segment, array $record): bool
    {
        if (!is_string($record['title'] ?? null)) {
            return false;
        }
        $seg = self::wordsOf($segment);
        $full = ' ' . implode(' ', self::wordsOf($record['title'])) . ' ';
        for ($i = 0; $i + 3 <= count($seg); $i++) {
            if (str_contains($full, ' ' . implode(' ', array_slice($seg, $i, 3)) . ' ')) {
                return true;
            }
        }
        return false;
    }

    /** referenceResolve.ts residualRole(): represented | supplementary | unresolved. */
    public static function residualRole(string $part, array $record): string
    {
        if (preg_match('/[\p{L}\p{N}]/u', $part) !== 1) {
            return 'represented';
        }
        $segments = array_values(array_filter(
            array_map('trim', preg_split('/[,;]/u', $part) ?: []),
            static fn(string $s): bool => preg_match('/[\p{L}\p{N}]/u', $s) === 1,
        ));
        $fits = array_values(array_filter($segments, static fn(string $s): bool => self::segmentCorresponds($s, $record)));
        if (count($fits) === count($segments)) {
            return 'represented';
        }
        if ($fits !== []) {
            return 'unresolved';
        }
        foreach ($segments as $s) {
            if (self::variesTitle($s, $record)) {
                return 'unresolved';
            }
        }
        return count(self::wordsOf($part)) > 16 ? 'unresolved' : 'supplementary';
    }

    /** referenceMetadata.ts matchesIn(): byte offsets where $needle stands as a whole run of letters and digits. */
    public static function matchesIn(string $value, string $needle): array
    {
        $found = [];
        if ($needle === '') {
            return $found;
        }
        $offset = 0;
        while (($at = strpos($value, $needle, $offset)) !== false) {
            $left = $at > 0 ? mb_substr(substr($value, 0, $at), -1, 1, 'UTF-8') : '';
            $right = mb_substr(substr($value, $at + strlen($needle)), 0, 1, 'UTF-8');
            if (preg_match('/[\p{L}\p{N}]/u', $left) !== 1 && preg_match('/[\p{L}\p{N}]/u', $right) !== 1) {
                $found[] = $at;
            }
            $offset = $at + 1;
        }
        return $found;
    }

    /** The analysis kept on a resolved record (referenceMetadata.ts). */
    public static function analysis(array $body, array $extraction): array
    {
        $chars = preg_split('//u', $body['text'], -1, PREG_SPLIT_NO_EMPTY) ?: [];
        // The letters and digits directly around a span or link locate it
        // in the entry's text (component.php placeInEntry()).
        $whole = preg_replace('/\s+/u', ' ', $body['text']) ?? $body['text'];
        $located = static function (int $start, int $end) use ($chars, $whole): array {
            $out = ['text' => implode('', array_slice($chars, $start, $end - $start))];
            preg_match('/[\p{L}\p{N}]*$/u', implode('', array_slice($chars, 0, $start)), $before);
            preg_match('/^[\p{L}\p{N}]*/u', implode('', array_slice($chars, $end)), $after);
            if (($before[0] ?? '') !== '') {
                $out['before'] = $before[0];
            }
            if (($after[0] ?? '') !== '') {
                $out['after'] = $after[0];
            }
            $needle = ($before[0] ?? '') . trim(preg_replace('/\s+/u', ' ', $out['text']) ?? '') . ($after[0] ?? '');
            $out['occurrences'] = count(self::matchesIn($whole, $needle));
            return $out;
        };
        $spans = array_map(static fn(array $s): array => $s + $located($s['start'], $s['end']), $body['spans']);
        $links = array_map(static fn(array $l): array => ['href' => $l['href']] + $located($l['start'], $l['end']), $body['links']);
        $bodyFields = array_values(array_filter(self::FIELDS, static fn(string $f): bool => is_string($extraction['fields'][$f] ?? null) && $extraction['fields'][$f] !== ''));
        $analysis = ['residual' => $extraction['residual'], 'bodyFields' => $bodyFields, 'spans' => $spans, 'links' => $links];
        if (isset($extraction['evidence']['typeBasis'])) {
            $analysis['typeBasis'] = $extraction['evidence']['typeBasis'];
        }
        return $analysis;
    }

    /**
     * referenceMetadata.ts decideReferenceContent(): ['content' =>
     * 'generated'|'enhanced'|'manual'|'empty', 'blockers' => [...],
     * 'notes' => [...]]. $renderable is whether the record yields any
     * entry segment.
     */
    public static function decideContent(array $record, string $contentSource, bool $hasBody, bool $renderable, array $shown = [], array $unplaced = []): array
    {
        if (!$hasBody) {
            return ['content' => $renderable ? 'generated' : 'empty', 'blockers' => []];
        }
        if ($contentSource === 'manual') {
            return ['content' => 'manual', 'blockers' => []];
        }
        if (isset($record['analysis'])) {
            $found = self::reconstructionBlockers($record, $shown, $unplaced);
            $blockers = $found['blockers'];
            $notes = $found['notes'];
            if (!$renderable) {
                $blockers[] = 'empty-entry';
            }
            $content = $contentSource === 'enhanced' ? 'enhanced' : ($blockers === [] ? 'generated' : 'enhanced');
            $decision = ['content' => $content, 'blockers' => $blockers];
            if ($notes !== []) {
                $decision['notes'] = $notes;
            }
            return $decision;
        }
        if ($contentSource === 'enhanced') {
            return ['content' => 'enhanced', 'blockers' => []];
        }
        if ($contentSource === 'auto') {
            return ['content' => 'manual', 'blockers' => ['not-analysed']];
        }
        $blockers = array_map(static fn(string $m): string => 'missing:' . $m, self::missingRequired($record));
        if (!$renderable) {
            $blockers[] = 'empty-entry';
        }
        return ['content' => $blockers === [] ? 'generated' : 'manual', 'blockers' => $blockers];
    }
}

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
        'issue', 'pages', 'number', 'publisher', 'editor', 'doi', 'url', 'arxiv', 'isbn', 'issn', 'pmid', 'type'];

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
            'authors-ambiguous' => 'authors', 'authors-incomplete' => 'authors', 'year-not-found' => 'year',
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
    public static function resolve(array $explicit, ?array $extraction): array
    {
        if ($extraction === null) {
            return $explicit;
        }
        $merged = $explicit;
        $provenance = [];
        $issues = [];
        $fields = $extraction['fields'];
        foreach (self::FIELDS as $field) {
            $value = $fields[$field] ?? null;
            if (!is_string($value) || $value === '') {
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
        $vocabulary = self::residualVocabulary($record);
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
            $role = self::residualRole($part, $vocabulary);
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

    /** referenceResolve.ts extractionHints(): the explicit title and container. */
    public static function extractionHints(array $record): array
    {
        $hints = [];
        foreach (['title', 'containerTitle'] as $key) {
            $value = trim(preg_replace('/\s+/u', ' ', (string) ($record[$key] ?? '')) ?? '');
            if ($value !== '') {
                $hints[$key] = $value;
            }
        }
        return $hints;
    }

    /** referenceResolve.ts extractionContext(). */
    public static function extractionContext(array $hints): string
    {
        return ($hints['title'] ?? '') !== '' || ($hints['containerTitle'] ?? '') !== ''
            ? 't=' . ($hints['title'] ?? '') . "\u{2}c=" . ($hints['containerTitle'] ?? '')
            : '';
    }

    private const FILLER = ['a', 'an', 'and', 'at', 'by', 'de', 'for', 'from', 'in', 'of', 'on', 'the', 'to', 'und', 'with', 'vol', 'no', 'pp', 'p'];

    /** referenceResolve.ts residualVocabulary(): the resolved fields' words. */
    public static function residualVocabulary(array $record): array
    {
        $words = [];
        foreach (self::FIELDS as $field) {
            if (in_array($field, ['type', 'url', 'doi'], true) || !is_string($record[$field] ?? null)) {
                continue;
            }
            foreach (preg_split('/[\s-]+/u', self::fold($record[$field])) ?: [] as $word) {
                // Single letters (initials) are no field's word (referenceResolve.ts).
                if (mb_strlen($word) > 1 || preg_match('/^\p{N}$/u', $word) === 1) {
                    $words[$word] = true;
                }
            }
        }
        return array_keys($words);
    }

    /** referenceResolve.ts residualRole(): represented | supplementary | unresolved. */
    public static function residualRole(string $part, array $vocabulary): string
    {
        $words = array_flip(array_map('strval', $vocabulary));
        $tokens = array_values(array_filter(
            preg_split('/[\s-]+/u', self::fold($part)) ?: [],
            static fn(string $t): bool => $t !== '' && !in_array($t, self::FILLER, true),
        ));
        if ($tokens === []) {
            // Only punctuation restates nothing; a lone word is still text.
            return preg_match('/[\p{L}\p{N}]/u', $part) === 1 ? 'supplementary' : 'represented';
        }
        // A single letter is an abbreviation only with its point ("J.").
        $abbreviated = [];
        if (preg_match_all('/(?<![\p{L}\p{N}])(\p{L})\./u', $part, $letters) > 0) {
            foreach ($letters[1] as $letter) {
                $abbreviated[self::fold($letter)] = true;
            }
        }
        $accounted = 0;
        foreach ($tokens as $token) {
            if (isset($words[$token])) {
                $accounted++;
                continue;
            }
            $numeric = preg_match('/^\p{N}+$/u', $token) === 1;
            foreach ($vocabulary as $word) {
                $word = (string) $word;
                if ($numeric ? (preg_match('/^\p{N}+$/u', $word) === 1 && str_contains($word, $token))
                    : ((mb_strlen($token) > 1 || isset($abbreviated[$token])) && mb_strlen($word) > mb_strlen($token) && str_starts_with($word, $token))) {
                    $accounted++;
                    break;
                }
            }
        }
        $rest = count($tokens) - $accounted;
        if ($rest === 0) {
            return 'represented';
        }
        if ($rest > 12 || ($accounted >= 2 && $accounted / count($tokens) >= 0.5)) {
            return 'unresolved';
        }
        return 'supplementary';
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
            if ($contentSource === 'generated') {
                // Asked for the fields' entry: text it cannot place is
                // left out (and noted), never appended.
                $kept = [];
                foreach ($blockers as $blocker) {
                    if (str_starts_with($blocker, 'unresolved:')) {
                        $notes[] = 'omitted:' . substr($blocker, strlen('unresolved:'));
                    } else {
                        $kept[] = $blocker;
                    }
                }
                $blockers = $kept;
            }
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

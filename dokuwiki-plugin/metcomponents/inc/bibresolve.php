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

    private static function fold(string $value): string
    {
        if (class_exists('Normalizer')) {
            $value = Normalizer::normalize($value, Normalizer::FORM_KC) ?: $value;
        }
        $value = mb_strtolower($value, 'UTF-8');
        $value = preg_replace('/[\x{2010}-\x{2015}-]/u', '-', $value) ?? $value;
        $value = preg_replace('/[^\p{L}\p{N}-]+/u', ' ', $value) ?? $value;
        return trim($value);
    }

    private static function abbreviates(string $short, string $long): bool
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

    /** referenceResolve.ts reconstructionBlockers(). */
    public static function reconstructionBlockers(array $record, array $shown): array
    {
        $analysis = $record['analysis'] ?? null;
        if ($analysis === null) {
            return ['not-analysed'];
        }
        $blockers = array_map(static fn(string $m): string => 'missing:' . $m, self::missingRequired($record));
        foreach (self::unresolvedIssues($record) as $issue) {
            if ($issue['code'] === 'authors-incomplete') {
                continue;
            }
            $blockers[] = isset($issue['field']) ? $issue['code'] . ':' . $issue['field'] : $issue['code'];
        }
        foreach ($analysis['residual'] as $part) {
            $blockers[] = 'residual:' . $part;
        }
        // Every field the body held must be in the entry the formatter
        // writes (component.php referenceSegments() $shown); `type` is
        // never printed, only implied.
        foreach ($analysis['bodyFields'] ?? [] as $field) {
            if ($field !== 'type' && !in_array($field, $shown, true)) {
                $blockers[] = 'unshown:' . $field;
            }
        }
        foreach ($analysis['spans'] as $span) {
            if ($span['kind'] === 'i' || $span['kind'] === 'b') {
                $text = self::fold($span['text']);
                $container = self::fold((string) ($record['containerTitle'] ?? ''));
                $title = self::fold((string) ($record['title'] ?? ''));
                if ($text !== '' && ($container === $text || $text === self::fold((string) ($record['volume'] ?? ''))
                    || ($title === $text && ($record['containerTitle'] ?? '') === ''))) {
                    continue;
                }
            }
            $blockers[] = 'markup:' . $span['kind'];
        }
        return $blockers;
    }

    /** The analysis kept on a resolved record (referenceMetadata.ts). */
    public static function analysis(array $body, array $extraction): array
    {
        $chars = preg_split('//u', $body['text'], -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $spans = array_map(static fn(array $s): array => $s + [
            'text' => implode('', array_slice($chars, $s['start'], $s['end'] - $s['start'])),
        ], $body['spans']);
        $bodyFields = array_values(array_filter(self::FIELDS, static fn(string $f): bool => is_string($extraction['fields'][$f] ?? null) && $extraction['fields'][$f] !== ''));
        $analysis = ['residual' => $extraction['residual'], 'bodyFields' => $bodyFields, 'spans' => $spans, 'body' => $body];
        if (isset($extraction['evidence']['typeBasis'])) {
            $analysis['typeBasis'] = $extraction['evidence']['typeBasis'];
        }
        return $analysis;
    }

    /**
     * referenceMetadata.ts decideReferenceContent(): ['content' =>
     * 'generated'|'manual'|'empty', 'blockers' => [...]]. $renderable is
     * whether the record yields any entry segment.
     */
    public static function decideContent(array $record, string $contentSource, bool $hasBody, bool $renderable, array $shown = [], array $presentation = []): array
    {
        if (!$hasBody) {
            return ['content' => $renderable ? 'generated' : 'empty', 'blockers' => []];
        }
        if ($contentSource === 'manual') {
            return ['content' => 'manual', 'blockers' => []];
        }
        if (isset($record['analysis'])) {
            $blockers = self::reconstructionBlockers($record, $shown);
            if (!$renderable) {
                $blockers[] = 'empty-entry';
            }
            if ($blockers === []) {
                return ['content' => 'generated', 'blockers' => []];
            }
            // Kept, but not left unstyled: the fields located in the body
            // take the presentation in place (referenceStyledBody.ts).
            $styled = isset($record['analysis']['body'])
                ? metcomponents_component_manifest::styledBodySegments($record['analysis']['body'], $record, $presentation)
                : null;
            return $styled !== null
                ? ['content' => 'generated', 'blockers' => $blockers, 'segments' => $styled]
                : ['content' => 'manual', 'blockers' => $blockers];
        } elseif ($contentSource === 'auto') {
            return ['content' => 'manual', 'blockers' => ['not-analysed']];
        } else {
            $blockers = array_map(static fn(string $m): string => 'missing:' . $m, self::missingRequired($record));
        }
        if (!$renderable) {
            $blockers[] = 'empty-entry';
        }
        return ['content' => $blockers === [] ? 'generated' : 'manual', 'blockers' => $blockers];
    }
}

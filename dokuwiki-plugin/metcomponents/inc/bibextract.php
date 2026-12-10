<?php
/**
 * Conservative extraction of bibliographic metadata from a hand-written
 * reference. The PHP mirror of src/shared/referenceExtract.ts - see that
 * file for the stages and their rationale. Both are held to the same
 * fixtures (tests/fixtures/bibliography/extract.json, checked by
 * test-syntax.php and referenceExtract.test.ts), so a change here without
 * the same change there fails CI.
 */
if (!defined('DOKU_INC')) {
    die();
}

require_once __DIR__ . '/doi.php';

final class metcomponents_bibextract
{
    private const DOI = '~(?:https?://(?:dx\.)?doi\.org/|\bdoi:\s*)?\b(10\.\d{4,9}/[^\s"]+)~iu';
    private const URL = '~\bhttps?://[^\s"<>]+~iu';
    private const ARXIV = '~\barXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?)~iu';
    private const INITIALS = '/^(?:\p{Lu}\p{Ll}?\.(?:\s*-\s*|\s+)?)+$/u';
    private const NATURAL_NAME = "/^((?:\\p{Lu}\\p{Ll}?\\.(?:\\s*-\\s*|\\s*))+)\\s*((?:(?:\\p{Ll}+|d'|D')\\s+)*[\\p{Lu}\\p{Lt}][\\p{L}\\p{M}'’-]*(?:\\s+[\\p{Lu}][\\p{L}\\p{M}'’-]*)*)$/u";
    private const MAX_REFERENCE_LENGTH = 2000;
    private const FAMILY = "/^(?:(?:\\p{Ll}+|d'|D')\\s+)*[\\p{Lu}\\p{Lt}][\\p{L}\\p{M}'’-]*(?:\\s+[\\p{Lu}][\\p{L}\\p{M}'’-]*)?$/u";
    private const ANCHORS = [
        ['/,\s*((?:1[6-9]|20)\d{2})([a-z])?\s*[:.]\s+/u', false],
        ['/\s*\(((?:1[6-9]|20)\d{2})([a-z])?\)[.,:]?\s+/u', true],
    ];
    private const PAGES = '/^(?:pp?\.\s*)?(\p{L}{0,2}\d+\p{L}{0,2}(?:\s*[-–—]\s*\p{L}{0,2}\d+\p{L}{0,2})?)$/u';
    private const ARTICLE_NUMBER = '/^(?:Art\.\s*(?:No\.\s*)?)?([A-Za-z]{0,3}\d{3,}[A-Za-z0-9]*)$/u';
    private const VOLUME_ISSUE = '/^(?:Vol\.\s*)?(\d+[A-Za-z]?)\s*(?:\(([^()]+)\))?$/u';
    private const CONTAINER_NAME = "/^\\p{Lu}[\\p{L}'’-]*\\.?(?:\\s+(?:of|the|and|for|in|on|de|der|des|du|für|und|&|\\p{Lu}[\\p{L}'’-]*\\.?))*$/u";

    /** Extraction modes, as the `extract` prop takes them. */
    public const MODES = ['off', 'auto', 'strict'];

    private static function clean(string $value): string
    {
        return trim(preg_replace('/\s+/u', ' ', $value) ?? '');
    }

    /** @see referenceExtract.ts trimIdentifier() */
    public static function trimIdentifier(string $value): string
    {
        $out = $value;
        while (true) {
            $before = $out;
            $out = preg_replace('/[.,;:]+$/u', '', $out) ?? $out;
            foreach ([['(', ')'], ['[', ']'], ['<', '>']] as [$open, $close]) {
                if (str_ends_with($out, $close) && substr_count($out, $open) < substr_count($out, $close)) {
                    $out = substr($out, 0, -1);
                }
            }
            if ($out === $before) {
                return $out;
            }
        }
    }

    private static function normalizeInitials(string $value): string
    {
        $value = preg_replace('/\s*-\s*/u', '-', self::clean($value)) ?? $value;
        return preg_replace('/\.(?=\p{Lu})/u', '. ', $value) ?? $value;
    }

    /** @return array{names: list<string>, etAl: bool}|null */
    public static function parseAuthorRun(string $run): ?array
    {
        $text = preg_replace('/[,;]\s*$/u', '', self::clean($run)) ?? '';
        $etAl = false;
        if (preg_match('/,?\s*(?:et\s+al\.?|and\s+others)$/iu', $text, $m, PREG_OFFSET_CAPTURE) === 1) {
            $etAl = true;
            $text = substr($text, 0, $m[0][1]);
        }
        $tokens = [];
        foreach (preg_split('/\s*,\s*|\s*;\s*|\s+(?:and|&|und)\s+/u', $text) ?: [] as $token) {
            $token = preg_replace('/^(?:and|&|und)\s+/u', '', self::clean($token)) ?? '';
            if ($token !== '') {
                $tokens[] = $token;
            }
        }
        if ($tokens === []) {
            return null;
        }
        $names = [];
        $count = count($tokens);
        for ($i = 0; $i < $count; $i++) {
            $token = $tokens[$i];
            $next = $tokens[$i + 1] ?? null;
            if (preg_match(self::NATURAL_NAME, $token, $natural) === 1 && preg_match(self::INITIALS, $token) !== 1) {
                $names[] = self::clean($natural[2]) . ', ' . self::normalizeInitials($natural[1]);
                continue;
            }
            if (preg_match(self::FAMILY, $token) === 1 && $next !== null && preg_match(self::INITIALS, $next) === 1) {
                $names[] = $token . ', ' . self::normalizeInitials($next);
                $i++;
                continue;
            }
            if ($count === 1 && preg_match('/^\{.+\}$|^\p{Lu}[\p{L}\s&()-]{3,}$/u', $token) === 1) {
                $names[] = '{' . preg_replace('/^\{|\}$/u', '', $token) . '}';
                continue;
            }
            return null;
        }
        return ['names' => $names, 'etAl' => $etAl];
    }

    private static function familyOf(string $name): string
    {
        return str_starts_with($name, '{') ? substr($name, 1, -1) : explode(',', $name)[0];
    }

    /** @return array{left: string, container: string}|null */
    private static function sentenceSplit(string $value): ?array
    {
        if (preg_match_all('/[.?!]\s+/u', $value, $matches, PREG_OFFSET_CAPTURE) === false) {
            return null;
        }
        foreach ($matches[0] as [, $offset]) {
            $end = $offset + 1;
            $left = self::clean(substr($value, 0, $end));
            $right = self::clean(substr($value, $end));
            $words = explode(' ', $left);
            $titleLike = count($words) >= 3;
            foreach ($words as $word) {
                if (preg_match('/^\p{Ll}/u', $word) === 1) {
                    $titleLike = true;
                }
            }
            if ($titleLike && preg_match(self::CONTAINER_NAME, $right) === 1) {
                return ['left' => preg_replace('/\.$/u', '', $left) ?? $left, 'container' => $right];
            }
        }
        return null;
    }

    /** @param list<string> $head @return array{title: string, container: string}|null */
    private static function splitTitleContainer(array $head, bool $apa): ?array
    {
        if ($head === []) {
            return null;
        }
        $last = $head[count($head) - 1];
        $sentence = self::sentenceSplit($last);
        if ($sentence !== null) {
            return [
                'title' => implode(', ', [...array_slice($head, 0, -1), $sentence['left']]),
                'container' => $sentence['container'],
            ];
        }
        if ($apa || count($head) < 2) {
            return null;
        }
        return [
            'title' => preg_replace('/\.$/u', '', implode(', ', array_slice($head, 0, -1))) ?? '',
            'container' => $last,
        ];
    }

    /**
     * @return array{fields: array<string, string>, issues: list<string>}
     *   fields keyed as in referenceExtract.ts (camelCase)
     */
    public static function extract(string $input): array
    {
        $issues = [];
        $fields = [];
        $text = self::clean($input);
        if ($text === '') {
            return ['fields' => $fields, 'issues' => ['empty']];
        }
        // Longest body text read (code points); mirrors referenceExtract.ts.
        if (mb_strlen($text, 'UTF-8') > self::MAX_REFERENCE_LENGTH) {
            return ['fields' => $fields, 'issues' => ['too-long']];
        }
        $cut = static function (string $text, int $offset, int $length): string {
            return substr($text, 0, $offset) . substr($text, $offset + $length);
        };
        if (preg_match(self::DOI, $text, $m, PREG_OFFSET_CAPTURE) === 1) {
            $fields['doi'] = metcomponents_doi::normalize(self::trimIdentifier($m[1][0]));
            $text = $cut($text, $m[0][1], strlen($m[0][0]));
        } elseif (preg_match(self::URL, $text, $m, PREG_OFFSET_CAPTURE) === 1) {
            $fields['url'] = self::trimIdentifier($m[0][0]);
            $text = $cut($text, $m[0][1], strlen($m[0][0]));
        }
        if (preg_match(self::ARXIV, $text, $m, PREG_OFFSET_CAPTURE) === 1) {
            $fields['arxiv'] = $m[1][0];
            $text = $cut($text, $m[0][1], strlen($m[0][0]));
        }
        $text = preg_replace('/\b(?:DOI|URL|Available at|Online)\s*:?\s*(?=[,.\]]|$)/iu', '', $text) ?? $text;
        $text = preg_replace('/\[\s*\]|\(\s*\)/u', '', $text) ?? $text;
        $text = preg_replace('/[\s,;:.]+$/u', '', self::clean($text)) ?? $text;

        $anchor = null;
        foreach (self::ANCHORS as [$pattern, $apa]) {
            if (preg_match($pattern, $text, $m, PREG_OFFSET_CAPTURE | PREG_UNMATCHED_AS_NULL) === 1
                && ($anchor === null || $m[0][1] < $anchor['index'])) {
                $anchor = [
                    'index' => $m[0][1],
                    'length' => strlen($m[0][0]),
                    'year' => $m[1][0],
                    'suffix' => $m[2][0] ?? null,
                    'apa' => $apa,
                ];
            }
        }
        if ($anchor === null) {
            return ['fields' => $fields, 'issues' => ['year-not-found']];
        }
        $fields['year'] = $anchor['year'];
        if ($anchor['suffix'] !== null && $anchor['suffix'] !== '') {
            $fields['yearSuffix'] = $anchor['suffix'];
        }

        $authors = self::parseAuthorRun(substr($text, 0, $anchor['index']));
        if ($authors === null) {
            $issues[] = 'authors-ambiguous';
        } elseif ($authors['etAl']) {
            if (isset($authors['names'][0])) {
                $fields['authorShort'] = self::familyOf($authors['names'][0]) . ' et al.';
            }
            $issues[] = 'authors-incomplete';
        } else {
            $fields['authors'] = implode('; ', $authors['names']);
        }

        $rest = preg_replace('/\.$/u', '', substr($text, $anchor['index'] + $anchor['length'])) ?? '';
        $parts = array_values(array_filter(
            array_map([self::class, 'clean'], preg_split('/,\s+/u', $rest) ?: []),
            static fn(string $part): bool => $part !== '',
        ));
        $volumeIndex = -1;
        for ($i = count($parts) - 1; $i >= 1; $i--) {
            if (preg_match(self::VOLUME_ISSUE, $parts[$i]) === 1) {
                $volumeIndex = $i;
                break;
            }
        }
        // A trailing bare number after another volume-like part is the page
        // or article number ("…, Atmospheric Research, 245, 105120").
        if (
            $volumeIndex === count($parts) - 1
            && $volumeIndex >= 2
            && preg_match('/^\d+$/u', $parts[$volumeIndex]) === 1
            && preg_match(self::VOLUME_ISSUE, $parts[$volumeIndex - 1]) === 1
        ) {
            $volumeIndex--;
        }
        if ($volumeIndex >= 1) {
            $tail = array_slice($parts, $volumeIndex + 1);
            $pagePart = $tail[0] ?? null;
            $pages = null;
            if ($pagePart !== null) {
                if (preg_match(self::PAGES, $pagePart, $pm) === 1 || preg_match(self::ARTICLE_NUMBER, $pagePart, $pm) === 1) {
                    $pages = $pm;
                }
            }
            if (count($tail) <= 1 && ($pagePart === null || $pages !== null)) {
                preg_match(self::VOLUME_ISSUE, $parts[$volumeIndex], $vm, PREG_UNMATCHED_AS_NULL);
                $fields['volume'] = $vm[1];
                if (($vm[2] ?? null) !== null && $vm[2] !== '') {
                    $fields['issue'] = $vm[2];
                }
                if ($pages !== null && ($pages[1] ?? '') !== '') {
                    $fields['pages'] = preg_replace('/\s+/u', '', $pages[1]);
                }
                $split = self::splitTitleContainer(array_slice($parts, 0, $volumeIndex), $anchor['apa']);
                if ($split !== null) {
                    $fields['title'] = $split['title'];
                    $fields['containerTitle'] = $split['container'];
                } else {
                    $issues[] = 'title-ambiguous';
                }
            } else {
                $issues[] = 'details-ambiguous';
            }
        } elseif (count($parts) === 1) {
            $fields['title'] = preg_replace('/\.$/u', '', $parts[0]);
        } elseif ($parts !== []) {
            $issues[] = 'title-ambiguous';
        }
        return ['fields' => $fields, 'issues' => $issues];
    }

    /** camelCase extraction field => `<met reference>` attribute. */
    public const ATTRIBUTES = [
        'authors' => 'authors',
        'authorShort' => 'author-short',
        'year' => 'year',
        'yearSuffix' => 'year-suffix',
        'title' => 'publication-title',
        'containerTitle' => 'container-title',
        'volume' => 'volume',
        'issue' => 'issue',
        'pages' => 'pages',
        'doi' => 'doi',
        'url' => 'url',
        'arxiv' => 'arxiv',
    ];

    /**
     * The extracted fields an explicit attribute does not already set,
     * keyed by attribute name - explicit metadata always wins.
     *
     * @param array<string, string> $attrs
     * @return array{fields: array<string, string>, issues: list<string>}
     */
    public static function supplement(array $attrs, string $body): array
    {
        $result = self::extract($body);
        $fields = [];
        $issues = $result['issues'];
        foreach ($result['fields'] as $key => $value) {
            $attribute = self::ATTRIBUTES[$key] ?? null;
            if ($attribute === null) {
                continue;
            }
            $explicit = trim($attrs[$attribute] ?? '');
            if ($explicit === '') {
                $fields[$attribute] = $value;
            } elseif (self::conflicts($attribute, $explicit, $value)) {
                $issues[] = 'conflict:' . $attribute;
            }
        }
        return ['fields' => $fields, 'issues' => $issues];
    }

    /** Only identity-bearing fields are compared; wording differences in a title are not conflicts. */
    private static function conflicts(string $attribute, string $explicit, string $extracted): bool
    {
        if ($attribute === 'year' || $attribute === 'volume') {
            return $explicit !== $extracted;
        }
        if ($attribute === 'doi') {
            $normalize = static fn(string $doi): string => strtolower(metcomponents_doi::normalize($doi));
            return $normalize($explicit) !== $normalize($extracted);
        }
        return false;
    }
}

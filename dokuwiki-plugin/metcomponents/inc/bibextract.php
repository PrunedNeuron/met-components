<?php
/**
 * Deterministic, offline extraction of bibliographic metadata from an
 * authored reference: the PHP mirror of src/shared/referenceExtract.ts (see
 * that file for the architecture: identifiers, date anchors, an author
 * grammar, scored segmentation candidates with abstention, contextual type
 * inference). Both read the same declarative rules (bibrules.json, a copy
 * of src/shared/bibliographyRules.json kept current by
 * scripts/generate-bib-rules.mjs) and are held to the same fixtures
 * (tests/fixtures/bibliography/{extract,pipeline}.json and the corpus
 * parity sweep), so a change here without the same change there fails CI.
 *
 * String offsets: match offsets are bytes here and UTF-16 units in
 * TypeScript, but each is only used to cut the same string it came from,
 * so both cut identically. Body-model offsets are code points in both.
 */
if (!defined('DOKU_INC')) {
    die();
}

require_once __DIR__ . '/doi.php';

final class metcomponents_bibextract
{
    /** Extraction modes, as the `extract` prop takes them. */
    public const MODES = ['off', 'auto', 'strict'];

    /** Extractor field -> reference attribute (referenceExtract.ts EXTRACTED_ATTRIBUTES). */
    public const ATTRIBUTES = [
        'authors' => 'authors',
        'year' => 'year',
        'yearSuffix' => 'year-suffix',
        'date' => 'date',
        'status' => 'status',
        'title' => 'publication-title',
        'containerTitle' => 'container-title',
        'volume' => 'volume',
        'issue' => 'issue',
        'pages' => 'pages',
        'number' => 'number',
        'publisher' => 'publisher',
        'editor' => 'editor',
        'doi' => 'doi',
        'url' => 'url',
        'arxiv' => 'arxiv',
        'isbn' => 'isbn',
        'issn' => 'issn',
        'genre' => 'genre',
        'version' => 'version',
        'processingLevel' => 'processing-level',
        'eventDate' => 'event-date',
        'eventPlace' => 'event-place',
        'presentation' => 'presentation',
        'pmid' => 'pmid',
        'type' => 'type',
    ];

    /** JavaScript's `\s` (ECMAScript WhiteSpace and LineTerminator), spelled out for PCRE. */
    public const WHITESPACE = '[\x{0009}-\x{000D}\x{0020}\x{00A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]';

    private const FUNCTION_WORDS = ['of', 'the', 'and', 'for', 'in', 'on', 'at', 'to', 'a', 'an', 'de', 'der',
        'des', 'du', 'für', 'und', '&', 'la', 'le', 'et', 'y', 'e', 'di', 'del'];

    private const PATTERN_FLAGS = [
        'doiHref' => 'iu', 'url' => 'iu', 'arxiv' => 'iu', 'isbn' => 'iu', 'issn' => 'iu', 'issueLabel' => 'iu', 'dataset' => 'iu',
        // referenceExtract.ts reads it case-insensitively ("Online:", "online,").
        'identifierLabel' => 'iu',
    ];

    private const INITIAL_WORD = '~^(?:(?:\p{Lu}\p{Ll}?\.)+(?:-(?:\p{Lu}\p{Ll}?\.)+)*|\p{Lu})$~u';
    private const PLACE_NAME = "~^\\p{Lu}[\\p{L}.'’-]*(?:\\s+\\p{Lu}[\\p{L}.'’-]*){0,2}(?:\\s+\\([^()]+\\))?$~u";
    private const STATUS_NOTE = '~^(?:\(?(in press|im Druck|forthcoming|accepted|submitted|in review|under review|in preparation)\)?)(?:\s+(?:to|in|for|at)\s+(.+))?$~iu';
    private const PRESENTATION = '~^(?:online\s+)?(?:(?:oral|poster|invited|keynote)(?:\s+(?:presentation|talk|contribution))?|talk|presentation|abstract)$~iu';
    /** referenceExtract.ts VERSION. */
    private const VERSION = '~^(?:version|ver\.?|v)\s?\d+(?:\.\d+)*[a-z]?$~iu';
    /** referenceExtract.ts PROCESSING_LEVEL. */
    private const PROCESSING_LEVEL = '~^(?:(?:processing\s+)?level[-\s]?\d[a-z]?|L[0-4][a-c]?)(?:\s+data)?$~iu';
    /** referenceExtract.ts ONLINE. */
    private const ONLINE = '~^(?:online|virtual|hybrid)(?:\s+(?:event|meeting|conference))?$~iu';

    private static ?array $rules = null;
    /** @var array<string, string> */
    private static array $compiled = [];

    /** The shared rules (bibrules.json). */
    /** The thesis type its own degree words name (referenceExtract.ts thesisType()). */
    public static function thesisType(string $phrase): string
    {
        if (preg_match('/\b(?:bachelor|b\.?\s?sc\b|b\.?\s?a\.)/iu', $phrase) === 1) {
            return 'thesis';
        }
        if (preg_match('/\b(?:master|m\.?\s?sc\b|diplom)/iu', $phrase) === 1) {
            return 'mastersthesis';
        }
        if (preg_match('/\b(?:ph\.?\s?d|doctoral|doktor)|^dissertation/iu', $phrase) === 1) {
            return 'phdthesis';
        }
        return 'thesis';
    }

    public static function rules(): array
    {
        if (self::$rules === null) {
            $rules = json_decode((string) file_get_contents(__DIR__ . '/bibrules.json'), true);
            self::$rules = is_array($rules) ? $rules : [];
        }
        return self::$rules;
    }

    public static function version(): int
    {
        return (int) (self::rules()['version'] ?? 0);
    }

    private static function pattern(string $key): string
    {
        if (!isset(self::$compiled[$key])) {
            if ($key === 'eventDate') {
                $months = implode('|', array_map(static fn($m) => preg_quote((string) $m, '~'), array_keys(self::rules()['months'])));
                self::$compiled[$key] = '~^(?:\d{1,2}\.?\s*(?:[-–]\s*\d{1,2}\.?\s*)?)?(?:' . $months . ')\.?(?:\s+\d{1,2})?(?:\s*[-–]\s*\d{1,2}\.?(?:\s+\p{L}+)?)?,?\s+\d{4}$~iu';
            } else {
                self::$compiled[$key] = '~' . self::rules()['patterns'][$key] . '~' . (self::PATTERN_FLAGS[$key] ?? 'u');
            }
        }
        return self::$compiled[$key];
    }

    private static function test(string $key, string $text, ?array &$m = null): bool
    {
        return preg_match(self::pattern($key), $text, $m) === 1;
    }

    private static function inList(string $list, string $word): bool
    {
        static $sets = [];
        $sets[$list] ??= array_flip(self::rules()[$list]);
        return isset($sets[$list][$word]);
    }

    private static function replaceFirst(string $search, string $replace, string $subject): string
    {
        $at = $search === '' ? false : strpos($subject, $search);
        return $at === false ? $subject : substr($subject, 0, $at) . $replace . substr($subject, $at + strlen($search));
    }

    private static function clean(string $value): string
    {
        return trim(preg_replace('/\s+/u', ' ', $value) ?? '');
    }

    /** @return list<string> */
    private static function codePoints(string $value): array
    {
        return $value === '' ? [] : (preg_split('//u', $value, -1, PREG_SPLIT_NO_EMPTY) ?: []);
    }

    private static function cpLength(string $value): int
    {
        return count(self::codePoints($value));
    }

    // ------------------------------------------------------------ body model

    /** Same prose/TeX boundary as referenceBody.ts. Offsets here are bytes. */
    public static function canonicalPiece(string $text, bool $nfc = true): string
    {
        $text = str_replace(["\r\n", "\r"], "\n", $text);
        $prose = static function (string $part) use ($nfc): string {
            if ($nfc && class_exists('Normalizer')) {
                $part = Normalizer::normalize($part, Normalizer::FORM_C) ?: $part;
            }
            return preg_replace('/' . self::WHITESPACE . '+/u', ' ', $part) ?? $part;
        };
        if (strpbrk($text, '$\\') === false) {
            return $prose($text);
        }
        $offset = 0;
        $out = '';
        preg_match_all(metcomponents_component_manifest::delimiterPattern(), $text, $matches, PREG_OFFSET_CAPTURE);
        foreach ($matches[0] as [$source, $at]) {
            if (metcomponents_component_manifest::delimitedMath($source) === null) {
                continue;
            }
            $out .= $prose(substr($text, $offset, $at - $offset)) . $source;
            $offset = $at + strlen($source);
        }
        return $out . $prose(substr($text, $offset));
    }

    /**
     * The canonical body model (referenceBody.ts buildBodyModel()): NFC,
     * collapsed spaces in prose, preserved TeX; link and span
     * ranges in code points.
     *
     * @param list<array{text: string, href?: string, kind?: string}> $pieces
     * @return array{text: string, links: list<array{start: int, end: int, href: string}>, spans: list<array{start: int, end: int, kind: string}>}
     */
    public static function bodyModel(array $pieces): array
    {
        $chars = [];
        $links = [];
        $spans = [];
        foreach ($pieces as $piece) {
            $text = self::canonicalPiece((string) ($piece['text'] ?? ''));
            $start = count($chars);
            if (str_starts_with($text, ' ') && (!$start || $chars[$start - 1] === ' ')) {
                $text = substr($text, 1);
            }
            foreach (self::codePoints($text) as $char) {
                $chars[] = $char;
            }
            $begin = ($chars[$start] ?? null) === ' ' ? $start + 1 : $start;
            $end = count($chars);
            if ($end > $begin && $chars[$end - 1] === ' ') {
                $end--;
            }
            if ($end <= $begin) {
                continue;
            }
            if (($piece['href'] ?? '') !== '') {
                $links[] = ['start' => $begin, 'end' => $end, 'href' => trim((string) $piece['href'])];
            }
            $kinds = $piece['kinds'] ?? ((($piece['kind'] ?? '') !== '') ? [(string) $piece['kind']] : []);
            foreach (array_unique(array_map('strval', $kinds)) as $kind) {
                $spans[] = ['start' => $begin, 'end' => $end, 'kind' => $kind];
            }
        }
        while ($chars !== [] && $chars[count($chars) - 1] === ' ') {
            array_pop($chars);
        }
        if (($chars[0] ?? null) === ' ') {
            array_shift($chars);
            foreach ([&$links, &$spans] as &$ranges) {
                foreach ($ranges as &$range) {
                    $range['start'] = max(0, $range['start'] - 1);
                    $range['end']--;
                }
                unset($range);
            }
            unset($ranges);
        }
        $length = count($chars);
        $clamp = static function (array $ranges) use ($length): array {
            $out = [];
            foreach ($ranges as $range) {
                $range['end'] = min($range['end'], $length);
                if ($range['end'] > $range['start']) {
                    $out[] = $range;
                }
            }
            return $out;
        };
        return ['text' => implode('', $chars), 'links' => $clamp($links), 'spans' => self::canonicalSpans($clamp($spans), $chars)];
    }

    /**
     * Overlapping spans in canonical form (referenceBody.ts
     * canonicalSpans()): same-kind runs that touch, or are separated only
     * by a space, merged; sorted by start then kind.
     *
     * @param list<array{start: int, end: int, kind: string}> $spans
     * @return list<array{start: int, end: int, kind: string}>
     */
    private static function canonicalSpans(array $spans, array $chars): array
    {
        $order = static fn(array $a, array $b): int => ($a['start'] <=> $b['start']) ?: strcmp($a['kind'], $b['kind']);
        usort($spans, $order);
        $out = [];
        foreach ($spans as $span) {
            $open = null;
            for ($i = count($out) - 1; $i >= 0; $i--) {
                if ($out[$i]['kind'] === $span['kind']) {
                    $open = $i;
                    break;
                }
            }
            $touches = $open !== null && ($span['start'] <= $out[$open]['end']
                || array_filter(array_slice($chars, $out[$open]['end'], $span['start'] - $out[$open]['end']), static fn(string $c): bool => $c !== ' ') === []);
            if ($touches) {
                $out[$open]['end'] = max($out[$open]['end'], $span['end']);
            } else {
                $out[] = $span;
            }
        }
        usort($out, $order);
        return $out;
    }

    /**
     * referenceBody.ts textHash(): FNV-1a 32 over the UTF-8 text alone,
     * 8 hex digits - independent of the rules version, for anchors.
     */
    public static function textHash(string $text): string
    {
        $hash = 0x811c9dc5;
        $length = strlen($text);
        for ($i = 0; $i < $length; $i++) {
            $hash ^= ord($text[$i]);
            $hash = ($hash * 0x01000193) & 0xffffffff;
        }
        return sprintf('%08x', $hash);
    }

    /** referenceBody.ts bodyFingerprint(): FNV-1a 32 over UTF-8, 8 hex digits. */
    public static function fingerprint(array $body, string $context = ''): string
    {
        $links = implode("\u{2}", array_map(static fn(array $l): string => $l['start'] . ':' . $l['end'] . ':' . $l['href'], $body['links']));
        $spans = implode("\u{2}", array_map(static fn(array $s): string => $s['start'] . ':' . $s['end'] . ':' . $s['kind'], $body['spans']));
        $input = 'v' . self::version() . "\u{1}" . $body['text'] . "\u{1}" . $links . "\u{1}" . $spans
            . ($context !== '' ? "\u{1}" . $context : '');
        $hash = 0x811c9dc5;
        $length = strlen($input);
        for ($i = 0; $i < $length; $i++) {
            $hash ^= ord($input[$i]);
            $hash = ($hash * 0x01000193) & 0xffffffff;
        }
        return sprintf('%08x', $hash);
    }

    // ----------------------------------------------------------- identifiers

    /** referenceExtract.ts trimIdentifier(), shared via metcomponents_doi. */
    public static function trimIdentifier(string $value): string
    {
        return metcomponents_doi::trimIdentifier($value);
    }

    private static function validIsbn(string $raw): ?string
    {
        $digits = strtoupper(preg_replace('/[- ]/u', '', $raw) ?? '');
        if (strlen($digits) === 10) {
            $sum = 0;
            for ($i = 0; $i < 10; $i++) {
                $c = $digits[$i];
                if ($c === 'X' && $i === 9) {
                    $v = 10;
                } elseif (ctype_digit($c)) {
                    $v = (int) $c;
                } else {
                    return null;
                }
                $sum += $v * (10 - $i);
            }
            return $sum % 11 === 0 ? $digits : null;
        }
        if (strlen($digits) === 13 && ctype_digit($digits)) {
            $sum = 0;
            for ($i = 0; $i < 13; $i++) {
                $sum += (int) $digits[$i] * ($i % 2 ? 3 : 1);
            }
            return $sum % 10 === 0 ? $digits : null;
        }
        return null;
    }

    private static function validIssn(string $raw): ?string
    {
        $digits = strtoupper(str_replace('-', '', $raw));
        $sum = 0;
        for ($i = 0; $i < 7; $i++) {
            $sum += (int) $digits[$i] * (8 - $i);
        }
        $check = (11 - ($sum % 11)) % 11;
        $last = $digits[7] === 'X' ? 10 : (int) $digits[7];
        return $check === $last ? substr($digits, 0, 4) . '-' . substr($digits, 4) : null;
    }

    private static function normalizeDoi(string $value): ?string
    {
        $doi = metcomponents_doi::normalize($value);
        return $doi === '' ? null : $doi;
    }

    // --------------------------------------------------------------- authors

    private static function normalizeInitials(string $value): string
    {
        $text = self::clean($value);
        if (self::test('compactInitials', $text)) {
            return implode(' ', array_map(static fn(string $c): string => $c . '.', self::codePoints($text)));
        }
        $text = preg_replace('/\s*-\s*/u', '-', $text) ?? $text;
        $text = preg_replace('/(^|[\s-])(\p{Lu})(?=\s|-|$)/u', '$1$2.', $text) ?? $text;
        return preg_replace('/\.(?=\p{Lu})/u', '. ', $text) ?? $text;
    }

    private static function isInitialWord(string $word): bool
    {
        return preg_match(self::INITIAL_WORD, $word) === 1;
    }

    private static function isInitials(string $token): bool
    {
        if (self::test('compactInitials', $token)) {
            return true;
        }
        if (!self::test('initials', $token)) {
            return false;
        }
        foreach (explode(' ', $token) as $word) {
            if (!self::isInitialWord($word)) {
                return false;
            }
        }
        return true;
    }

    private static function isFamily(string $token): bool
    {
        $words = explode(' ', $token);
        $strip = static fn(string $w): string => preg_replace("/^(?:d|l|dell)['’]/u", '', $w) ?? $w;
        if (!self::test('familyWord', $strip($words[count($words) - 1]))) {
            return false;
        }
        // A bare initial is never a family name ("Doe A" is Vancouver's "Doe, A.").
        if (self::isInitialWord($words[count($words) - 1])) {
            return false;
        }
        // Nor are compact initials ("Doe AB" is Vancouver's "Doe, A. B.").
        if (self::test('compactInitials', $words[count($words) - 1])) {
            return false;
        }
        foreach ($words as $word) {
            if (!self::inList('particles', $word) && !self::test('familyWord', $strip($word))) {
                return false;
            }
        }
        return true;
    }

    /** referenceExtract.ts isThesisStatement(): a part only stating a degree. */
    private static function isThesisStatement(string $text): bool
    {
        if (!self::test('thesis', $text)) {
            return false;
        }
        return trim(preg_replace(self::pattern('thesis'), '', $text, 1) ?? '') === '';
    }

    private static function hasInstitutionWord(string $token): bool
    {
        foreach (explode(' ', preg_replace('/[(),.-]/u', ' ', $token) ?? '') as $word) {
            if (self::inList('institutionWords', $word)) {
                return true;
            }
        }
        return false;
    }

    private static function allMatch(array $words, callable $test): bool
    {
        foreach ($words as $word) {
            if (!$test($word)) {
                return false;
            }
        }
        return true;
    }

    /** @return array{0: string, 1: int}|null */
    private static function nameRule(string $rule, array $tokens, int $i): ?array
    {
        $token = $tokens[$i];
        $next = $tokens[$i + 1] ?? null;
        switch ($rule) {
            case 'institution':
                if (preg_match('/^\{(.+)\}$/u', $token, $m) === 1) {
                    return ['{' . $m[1] . '}', 1];
                }
                return self::hasInstitutionWord($token) ? ['{' . $token . '}', 1] : null;
            case 'naturalInitials':
                $words = explode(' ', $token);
                $k = 0;
                while ($k < count($words) && self::isInitialWord($words[$k])) {
                    $k++;
                }
                if ($k === 0 || $k === count($words)) {
                    return null;
                }
                $family = implode(' ', array_slice($words, $k));
                return self::isFamily($family) ? [$family . ', ' . self::normalizeInitials(implode(' ', array_slice($words, 0, $k))), 1] : null;
            case 'invertedInitials':
                if ($next === null || !self::isFamily($token) || !self::isInitials($next) || self::hasInstitutionWord($token)) {
                    return null;
                }
                return [$token . ', ' . self::normalizeInitials($next), 2];
            case 'invertedFull':
                if ($next === null || !self::isFamily($token)) {
                    return null;
                }
                $words = explode(' ', $next);
                if (!self::test('givenWord', $words[0])) {
                    return null;
                }
                if (!self::allMatch($words, static fn($w) => self::test('givenWord', $w) || self::isInitialWord($w))) {
                    return null;
                }
                $firstInitial = -1;
                foreach ($words as $index => $w) {
                    if (self::isInitialWord($w)) {
                        $firstInitial = $index;
                        break;
                    }
                }
                if ($firstInitial >= 0 && !self::allMatch(array_slice($words, $firstInitial), static fn($w) => self::isInitialWord($w))) {
                    return null;
                }
                if (self::hasInstitutionWord($token) || self::hasInstitutionWord($next)) {
                    return null;
                }
                return [$token . ', ' . self::normalizeInitials($next), 2];
            case 'compactInverted':
                $words = explode(' ', $token);
                $k = count($words);
                while ($k > 1 && self::isInitialWord($words[$k - 1])) {
                    $k--;
                }
                if ($k === count($words) && $k > 1 && self::test('compactInitials', $words[$k - 1])) {
                    $k--;
                }
                if ($k === count($words) || $k === 0) {
                    return null;
                }
                $familyWords = array_slice($words, 0, $k);
                $family = implode(' ', $familyWords);
                if (!self::isFamily($family) || !self::allMatch($familyWords, static fn($w) => !self::isInitialWord($w))) {
                    return null;
                }
                return [$family . ', ' . self::normalizeInitials(implode(' ', array_slice($words, $k))), 1];
            case 'naturalFull':
                if (self::hasInstitutionWord($token)) {
                    return null;
                }
                $words = explode(' ', $token);
                if (count($words) < 2 || !self::test('givenWord', $words[0])) {
                    return null;
                }
                $end = count($words) - 1;
                while ($end > 1 && self::inList('particles', $words[$end - 1])) {
                    $end--;
                }
                $given = array_slice($words, 0, $end);
                $family = implode(' ', array_slice($words, $end));
                // A bare initial is never a family name ("Doe A" is Vancouver's "Doe, A.").
                if (!self::allMatch($given, static fn($w) => self::test('givenWord', $w) || self::isInitialWord($w))
                    || !self::isFamily($family) || self::isInitialWord($family)) {
                    return null;
                }
                return [$family . ', ' . implode(' ', $given), 1];
        }
        return null;
    }

    private const NAME_RULES = ['institution', 'naturalInitials', 'invertedInitials', 'compactInverted', 'invertedFull', 'naturalFull'];

    /**
     * referenceExtract.ts parseAuthorRun(): ['names' => [...], 'incomplete' => bool],
     * ['ambiguous' => true], or null.
     */
    public static function parseAuthorRun(string $run, bool $tolerant = false): ?array
    {
        // "B. Poe, …, and Z. Zoe": names left out between named ones keep
        // their place (referenceExtract.ts AUTHOR_GAP).
        if (preg_match('/\s*[,;]?\s*(?:\[(?:\.\.\.|\x{2026})\]|\.\.\.|\x{2026})\s*[,;]?\s*(?:(?:and|&|und)\s+)?/u', $run, $gap, PREG_OFFSET_CAPTURE) === 1) {
            $left = substr($run, 0, $gap[0][1]);
            $right = substr($run, $gap[0][1] + strlen($gap[0][0]));
            if (preg_match('/\p{L}/u', $left) === 1 && preg_match('/\p{L}{2}/u', $right) === 1) {
                $before = self::parseAuthorRun($left, $tolerant);
                $after = self::parseAuthorRun($right, $tolerant);
                if ($before === null || $after === null) {
                    return null;
                }
                if (!empty($before['ambiguous']) || !empty($after['ambiguous'])) {
                    return ['ambiguous' => true];
                }
                return ['names' => array_merge($before['names'], ["\u{2026}"], $after['names']), 'incomplete' => true];
            }
        }
        $text = self::clean($run);
        $text = preg_replace('/[,;:]\s*$/u', '', $text) ?? $text;
        $text = preg_replace('/(\p{Lu}\.)(?=\p{Lu}\p{Ll})/u', '$1 ', $text) ?? $text;
        $incomplete = false;
        if (preg_match('/[,;]?\s*(?:et\s+al\.?|and\s+others|u\.\s?a\.|et\s+alii)\s*$/iu', $text, $m, PREG_OFFSET_CAPTURE) === 1) {
            $incomplete = true;
            $text = substr($text, 0, $m[0][1]);
        }
        $tokens = [];
        foreach (preg_split('/\s*[,;]\s*|\s+(?:and|&|und)\s+/u', $text) ?: [] as $raw) {
            $token = self::clean($raw);
            $token = preg_replace('/^(?:and|&|und)\s+/u', '', $token) ?? $token;
            $token = preg_replace('/(\p{Ll}{2,})\.$/u', '$1', $token) ?? $token;
            // "Grabowski WW.": a sentence period after Vancouver initials.
            $token = preg_replace('/(\s\p{Lu}{2,3})\.$/u', '$1', $token) ?? $token;
            if ($token === '...' || $token === "\u{2026}") {
                $incomplete = true;
                continue;
            }
            if ($token !== '') {
                $tokens[] = $token;
            }
        }
        $limits = self::rules()['limits'];
        if ($tokens === [] || count($tokens) > $limits['maxAuthorTokens']) {
            return null;
        }
        if (count($tokens) === 1 && preg_match('/^\p{Lu}{2,6}$/u', $tokens[0]) === 1) {
            return ['names' => ['{' . $tokens[0] . '}'], 'incomplete' => $incomplete];
        }
        $n = count($tokens);
        $parses = array_fill(0, $n + 1, []);
        $parses[$n] = [[]];
        for ($i = $n - 1; $i >= 0; $i--) {
            $found = [];
            $seen = [];
            foreach (self::NAME_RULES as $rule) {
                $match = self::nameRule($rule, $tokens, $i);
                if ($match === null) {
                    continue;
                }
                [$name, $used] = $match;
                $next = $tokens[$i + $used] ?? null;
                if ($next !== null && self::inList('suffixes', $next) && !str_starts_with($name, '{')) {
                    $name .= ', ' . $next;
                    $used++;
                    $next = $tokens[$i + $used] ?? null;
                }
                // "J. Bühl, J., and M. Radenz": initials written twice.
                if ($tolerant && $rule === 'naturalInitials' && $next !== null && self::isInitials($next)) {
                    $used++;
                }
                foreach ($parses[$i + $used] as $rest) {
                    $parse = array_merge([$name], $rest);
                    $key = implode('; ', $parse);
                    if (isset($seen[$key])) {
                        continue;
                    }
                    $seen[$key] = true;
                    if (count($found) < 2) {
                        $found[] = $parse;
                    }
                }
                if (count($found) >= 2) {
                    break;
                }
            }
            // "Myagkov, P. Seifert, ...": the first author's initials are missing.
            if ($tolerant && $i === 0 && $found === [] && self::isFamily($tokens[0]) && !self::isInitials($tokens[0])
                && ($n > 1 || $incomplete || !str_contains($tokens[0], ' '))) {
                foreach ($parses[1] as $rest) {
                    $found[] = array_merge([$tokens[0]], $rest);
                }
            }
            $parses[$i] = $found;
        }
        if ($parses[0] === []) {
            return null;
        }
        if (count($parses[0]) > 1) {
            return ['ambiguous' => true];
        }
        return ['names' => $parses[0][0], 'incomplete' => $incomplete];
    }

    /**
     * referenceExtract.ts tolerantAuthorRun(): an author list with a slip
     * in it - missing or repeated initials, "and co-authors", a group's
     * name after "et al.". Null when even that has no single reading.
     *
     * @return array{names: list<string>, incomplete: bool}|null
     */
    private static function tolerantAuthorRun(string $run): ?array
    {
        $text = self::clean($run);
        // "S., ..., M. Frech" has lost its commas by now ("S....,").
        $text = preg_replace('/\s*\.{3}(?!\.)\s*,?\s*/u', ", \u{2026}, ", $text) ?? $text;
        $text = preg_replace('/\bet\s+al\.?,?\s+[\p{L}\d].*$/u', 'et al.', $text) ?? $text;
        $text = preg_replace('/[,;]?\s*(?:and|&|und)\s+(?:co-?authors?|co-?workers|colleagues)\s*[,;.]?$/iu', ' et al.', $text) ?? $text;
        // "J. -N. Wells", "A-C. Roux".
        $text = preg_replace('/(?<!\p{L})(\p{Lu})\.?\s*-\s*(?=\p{Lu}\.)/u', '$1.-', $text) ?? $text;
        $parsed = self::parseAuthorRun($text, true);
        return isset($parsed['names']) ? $parsed : null;
    }

    /**
     * referenceExtract.ts openingName(): what an entry whose authors cannot
     * be read is cited by - the name it opens with ("Kuffour et al.",
     * "Scattering database"). Never part of the entry itself.
     */
    private static function openingName(string $text, int $end): string
    {
        $text = preg_replace('/^(?:\[\d+\]|\d+[.)])\s*/u', '', substr($text, 0, $end)) ?? '';
        if (preg_match('/^[^\p{L}\p{N}]*(\p{L}[^,;:.()\[\]@\/]*)(.*)$/su', $text, $m) !== 1 || str_starts_with($m[2], '@')) {
            return '';
        }
        $name = trim($m[1]);
        $others = false;
        if (preg_match('/^(.+?)\s+et\s+al$/u', $name, $al) === 1) {
            $name = $al[1];
            $others = true;
        } elseif (preg_match('/^[,.]\s*\p{Lu}{1,2}(?:[.\s,-]|$)(.*)$/su', $m[2], $rest) === 1) {
            $others = preg_match('/\p{Lu}\p{Ll}|\b(?:and|und|et\s+al)\b|&/u', $rest[1]) === 1;
        }
        if (self::cpLength($name) > 60) {
            $name = preg_replace('/\s+\S*$/u', '', mb_substr($name, 0, 60, 'UTF-8')) . "\u{2026}";
        }
        return $others ? $name . ' et al.' : $name;
    }

    // --------------------------------------------------------------- anchors

    private static function anchorDate(string $year, ?string $detail): ?string
    {
        if ($detail === null || $detail === '') {
            return null;
        }
        $month = null;
        $day = null;
        foreach (array_values(array_filter(explode(' ', str_replace(',', ' ', $detail)), 'strlen')) as $word) {
            $key = mb_strtolower(preg_replace('/\.$/u', '', $word) ?? $word, 'UTF-8');
            $m = self::rules()['months'][$key] ?? null;
            if ($m) {
                $month = (int) $m;
            } elseif (preg_match('/^\d{1,2}\.?$/u', $word) === 1) {
                $day = (int) $word;
            } else {
                return null;
            }
        }
        if (!$month) {
            return null;
        }
        $mm = sprintf('%02d', $month);
        return $day && $day <= 31 ? $year . '-' . $mm . '-' . sprintf('%02d', $day) : $year . '-' . $mm;
    }

    private static function findAnchors(string $text): array
    {
        $anchors = [];
        $max = self::rules()['limits']['maxAnchors'];
        foreach (['anchorMeteo', 'anchorApa', 'anchorStatus'] as $key) {
            preg_match_all(self::pattern($key), $text, $matches, PREG_SET_ORDER | PREG_OFFSET_CAPTURE | PREG_UNMATCHED_AS_NULL);
            foreach ($matches as $match) {
                if (count($anchors) >= $max * 3) {
                    break;
                }
                $index = $match[0][1];
                $length = strlen($match[0][0]);
                if ($key === 'anchorStatus') {
                    $word = mb_strtolower((string) $match[1][0], 'UTF-8');
                    $anchor = ['index' => $index, 'length' => $length, 'convention' => 'status'];
                    if (preg_match('/^n\.\s?d\.$/u', $word) === 1) {
                        $anchor['undated'] = true;
                    } else {
                        $anchor['status'] = self::rules()['statuses'][$word] ?? $word;
                    }
                    $anchors[] = $anchor;
                    continue;
                }
                $anchor = ['index' => $index, 'length' => $length, 'convention' => $key === 'anchorApa' ? 'apa' : 'meteo', 'year' => $match[1][0]];
                if (($match[2][0] ?? null) !== null && $match[2][0] !== '') {
                    $anchor['suffix'] = $match[2][0];
                }
                $detail = $key === 'anchorApa' ? ($match[3][0] ?? null) : null;
                $date = $key === 'anchorApa' ? self::anchorDate((string) $match[1][0], $detail) : null;
                if ($key === 'anchorApa' && $detail !== null && $detail !== '' && $date === null) {
                    continue;
                }
                if ($date !== null) {
                    $anchor['date'] = $date;
                }
                $anchors[] = $anchor;
            }
        }
        $anchors = array_values(array_filter($anchors, static fn(array $a): bool => $a['index'] > 0));
        usort($anchors, static fn(array $a, array $b): int => $a['index'] <=> $b['index'] ?: $b['length'] <=> $a['length']);
        return array_slice($anchors, 0, $max);
    }

    // ------------------------------------------------------------------ tail

    private static function isAbbreviation(string $word): bool
    {
        return preg_match('/^\p{Lu}\p{Ll}{0,8}\.$/u', $word) === 1
            && (self::inList('containerWords', $word) || preg_match('/^\p{Lu}\.$/u', $word) === 1);
    }

    /** @return list<array{text: string, sep: string}> */
    private static function splitParts(string $text): array
    {
        $parts = [];
        $depth = 0;
        $quoted = false;
        $current = '';
        $sep = '';
        $chars = self::codePoints($text);
        $count = count($chars);
        $straightPaired = count(array_filter($chars, static fn($c) => $c === '"')) % 2 === 0;
        for ($i = 0; $i < $count; $i++) {
            $c = $chars[$i];
            if (str_contains('([{', $c)) {
                $depth++;
            } elseif (str_contains(')]}', $c)) {
                $depth = max(0, $depth - 1);
            } elseif ($c === '“') {
                $quoted = true;
            } elseif ($c === '”') {
                $quoted = false;
            } elseif ($c === '"' && $straightPaired) {
                $quoted = !$quoted;
            }
            $boundary = $depth === 0 && !$quoted && ($chars[$i + 1] ?? null) === ' '
                && in_array($c, [',', ';', '.', '?', '!'], true);
            if ($boundary) {
                $currentWords = explode(' ', $current . $c);
                $lastWord = $currentWords[count($currentWords) - 1];
                $nextWord = explode(' ', implode('', array_slice($chars, $i + 2, 12)))[0];
                $words = explode(' ', $current);
                $previousWord = count($words) >= 2 ? $words[count($words) - 2] : '';
                $inAbbreviatedName = preg_match('/^\p{Lu}\p{Ll}{0,7}\.$/u', $lastWord) === 1
                    && (self::isAbbreviation($lastWord) || preg_match('/^\p{Lu}\p{Ll}{0,7}\.$/u', $previousWord) === 1)
                    // "Proc. SPIE": an acronym continues the name too.
                    && preg_match('/^\p{Lu}[\p{Lu}\p{Ll}]*\.?$/u', $nextWord) === 1;
                $locatorLabel = preg_match('/^(?:pp?|Vol|vol|No|no|Nr|Bd|Art|S|ed|eds|Eds|Ed)\.$/u', $lastWord) === 1;
                // "Ph.D. thesis", "e.g. rain": a dotted abbreviation before
                // a lowercase word ends no sentence.
                $dottedAbbreviation = preg_match('/\p{L}\.\p{L}/u', $lastWord) === 1 && preg_match('/^\p{Ll}/u', $nextWord) === 1;
                if ($c === '.' && (preg_match('/^\p{Lu}\.$/u', $lastWord) === 1 || $inAbbreviatedName || $locatorLabel || $dottedAbbreviation)) {
                    $current .= $c;
                    continue;
                }
                if ($c !== ',' && $c !== ';') {
                    $current .= $c;
                }
                $parts[] = ['text' => self::clean($current), 'sep' => $sep];
                $sep = ($c === ',' || $c === ';') ? ',' : '.';
                $current = '';
                $i++;
                continue;
            }
            $current .= $c;
        }
        if (self::clean($current) !== '') {
            $parts[] = ['text' => self::clean($current), 'sep' => $sep];
        }
        return array_values(array_filter($parts, static fn(array $p): bool => $p['text'] !== ''));
    }

    private static function joinParts(array $parts): string
    {
        $out = '';
        foreach (array_values($parts) as $i => $p) {
            $out .= $i === 0 ? $p['text'] : ($p['sep'] === ',' ? ', ' : ' ') . $p['text'];
        }
        return $out;
    }

    private static function lastWord(string $value): string
    {
        $words = explode(' ', $value);
        return $words[count($words) - 1];
    }

    private static function stripPeriod(string $value): string
    {
        return self::isAbbreviation(self::lastWord($value)) ? $value : (preg_replace('/\.$/u', '', $value) ?? $value);
    }

    private static function containerName(string $value): string
    {
        $words = explode(' ', $value);
        $last = $words[count($words) - 1];
        $abbreviated = self::isAbbreviation($last);
        if (!$abbreviated && preg_match('/^\p{Lu}\p{Ll}{0,12}\.$/u', $last) === 1) {
            foreach (array_slice($words, 0, -1) as $w) {
                if (preg_match('/^\p{Lu}\p{Ll}{0,8}\.$/u', $w) === 1) {
                    $abbreviated = true;
                    break;
                }
            }
        }
        return $abbreviated ? $value : (preg_replace('/\.$/u', '', $value) ?? $value);
    }

    private static function statusName(string $word): string
    {
        $key = mb_strtolower($word, 'UTF-8');
        return self::rules()['statuses'][$key] ?? $key;
    }

    private static function pagesRange(string $text): ?string
    {
        // "14 072–14 101": thousands grouped with a (thin) space.
        $text = preg_replace('/(?<=\d)[ \x{2009}\x{202F}](?=\d{3}(?!\d))/u', '', $text) ?? $text;
        if (!self::test('pagesRange', $text, $m)) {
            return null;
        }
        $start = $m[2];
        $end = $m[5];
        if (strlen($end) < strlen($start)) {
            $end = substr($start, 0, strlen($start) - strlen($end)) . $end;
        }
        if ((float) $end < (float) $start) {
            return null;
        }
        return preg_replace('/\s+/u', '', $text);
    }

    private static function publisherLike(string $text): bool
    {
        foreach (self::rules()['publisherWords'] as $word) {
            if (preg_match('~(?:^|\s)' . str_replace('.', '\.', $word) . '(?:$|\s|,)~u', $text) === 1) {
                return true;
            }
        }
        return false;
    }

    private static function classifyDetails(array $details, ?string $year = null): array
    {
        $fields = [];
        $result = ['recognised' => 0, 'unrecognised' => 0, 'residual' => [], 'cues' => [], 'firstIsLocator' => false];
        $details = array_values($details);
        // Places are the event's once the details date an event.
        $places = [];
        foreach ($details as $index => $part) {
            $text = preg_replace('/\.$/u', '', $part['text']) ?? $part['text'];
            $nextText = isset($details[$index + 1]) ? (preg_replace('/\.$/u', '', $details[$index + 1]['text']) ?? '') : null;
            if (self::inList('places', $text) || preg_match(self::ONLINE, $text) === 1 || ($nextText !== null && self::inList('places', $nextText) && preg_match(self::PLACE_NAME, $text) === 1)) {
                $result['recognised']++;
                $places[] = $part['text'];
                $result['residual'][] = $part['text'];
                continue;
            }
            $locator = false;
            $kept = true;
            $m = null;
            if (self::test('volumeLabel', $text, $m) && !isset($fields['volume'])) {
                $fields['volume'] = $m[1];
                $locator = true;
            } elseif (self::test('issueLabel', $text, $m) && !isset($fields['issue'])) {
                $fields['issue'] = $m[1];
                $locator = true;
            } elseif (self::test('pagesLabelled', $text, $m) && !isset($fields['pages'])) {
                $fields['pages'] = preg_replace('/\s+/u', '', $m[1]);
                $locator = true;
            } elseif (self::test('volumeIssue', $text, $m) && isset($m[2]) && !isset($fields['volume'])) {
                $fields['volume'] = $m[1];
                $fields['issue'] = $m[2];
                $locator = true;
            } elseif (self::pagesRange($text) !== null && !isset($fields['pages'])) {
                $fields['pages'] = self::pagesRange($text);
                $locator = true;
            } elseif (preg_match('/^(\d{1,4})(?:\s*\(([\w–-]+)\))?:\s*(.+)$/u', $text, $m) === 1 && self::pagesRange($m[3]) !== null
                && !isset($fields['volume']) && !isset($fields['pages'])) {
                // "124: 14072– 14101" (Vancouver: volume, issue, colon, pages).
                $fields['volume'] = $m[1];
                if ($m[2] !== '') {
                    $fields['issue'] = $m[2];
                }
                $fields['pages'] = self::pagesRange($m[3]);
                $locator = true;
            } elseif (preg_match('/^[\[(](preprint|in press|submitted|accepted|in review|under review)[\])]$/iu', $text, $m) === 1 && !isset($fields['status'])) {
                // "EGUsphere [preprint]": a status, not a note; the marker
                // stays with the residual text (referenceExtract.ts).
                $fields['status'] = self::statusName($m[1]);
                $locator = true;
                $kept = false;
            } elseif (preg_match('/^\d{4}$/u', $text) === 1 && $text === $year) {
                // The year repeated among the locators: never pages or a
                // volume (referenceExtract.ts).
            } elseif (preg_match('/\blicen[cs]e\b/iu', $text) === 1) {
                // "MIT license": how software is licensed.
                $kept = false;
            } elseif (self::test('bareNumber', $text) && strlen($text) <= 4 && !isset($fields['volume']) && !isset($fields['pages'])) {
                // Volumes run to four digits; "889002" is an article number.
                $fields['volume'] = $text;
                $locator = true;
            } elseif ((self::test('bareNumber', $text) || self::test('articleNumber', $text)) && !isset($fields['pages'])) {
                $fields['pages'] = self::test('articleNumber', $text, $am) ? $am[1] : $text;
                $locator = true;
            } elseif (self::test('reportNumber', $text, $m) && !isset($fields['number'])) {
                $fields['number'] = $m[2];
                if ($m[1] !== '') {
                    $fields['containerTitle'] = self::clean($m[1]);
                }
                $result['cues'][] = 'report';
            } elseif (self::test('reportCode', $text) && !isset($fields['number'])) {
                $fields['number'] = $text;
                $result['cues'][] = 'report';
            } elseif (preg_match(self::VERSION, $text) === 1 && !isset($fields['version'])) {
                $fields['version'] = $text;
            } elseif (preg_match(self::PROCESSING_LEVEL, $text) === 1 && !isset($fields['processingLevel'])) {
                $fields['processingLevel'] = $text;
                $result['cues'][] = 'dataset';
            } elseif (preg_match(self::pattern('eventDate'), $text) === 1 && !isset($fields['eventDate'])) {
                $fields['eventDate'] = $text;
                $result['cues'][] = 'event';
            } elseif (preg_match(self::PRESENTATION, $text) === 1 && !isset($fields['presentation'])) {
                $fields['presentation'] = $text;
                $result['cues'][] = 'event';
            } elseif (preg_match(self::STATUS_NOTE, $text, $m) === 1 && (($fields['status'] ?? 'preprint') === 'preprint')) {
                $fields['status'] = self::statusName($m[1]);
                // "Atmos. Chem. Phys., in press": a bare status stands where the
                // locators would, so it ends the container as they do ("submitted
                // to Tellus" names the container itself).
                $locator = ($m[2] ?? '') === '';
                if (($m[2] ?? '') !== '' && !isset($fields['containerTitle'])) {
                    $fields['containerTitle'] = self::clean($m[2]);
                }
            } elseif (self::test('thesis', $text)) {
                $result['cues'][] = 'thesis';
                // "Dissertation", "Ph.D. thesis": the kind of degree, a field.
                if (!isset($fields['genre']) && self::isThesisStatement(self::stripPeriod($text))) {
                    $fields['genre'] = self::stripPeriod($text);
                } else {
                    $kept = false;
                }
            } elseif (self::test('bracketNote', $text)) {
                $result['cues'][] = 'note';
                $kept = false;
            } elseif (self::publisherLike($text) && !isset($fields['publisher']) && !self::test('conference', $text) && preg_match('/^(?:19|20)\d\d\s/u', $text) !== 1) {
                // ("2018 IEEE" names a conference's year and society.)
                $fields['publisher'] = $text;
            } else {
                $result['unrecognised']++;
                $result['residual'][] = $part['text'];
                continue;
            }
            $result['recognised']++;
            if (!$kept) {
                $result['residual'][] = $part['text'];
            }
            if ($index === 0) {
                $result['firstIsLocator'] = $locator;
            }
        }
        if ($places !== [] && isset($fields['eventDate'])) {
            // Places written together ("Bonn, Germany") are one place.
            $fields['eventPlace'] = implode(', ', array_map(static fn(string $p): string => preg_replace('/\.$/u', '', $p) ?? $p, $places));
            foreach ($places as $place) {
                array_splice($result['residual'], (int) array_search($place, $result['residual'], true), 1);
            }
        }
        // A thesis names its school ("Ph.D. thesis, University of Bonn").
        if (in_array('thesis', $result['cues'], true) && !isset($fields['publisher'])) {
            foreach ($result['residual'] as $index => $part) {
                if (self::hasInstitutionWord($part)) {
                    $fields['publisher'] = preg_replace('/\.$/u', '', $part) ?? $part;
                    array_splice($result['residual'], $index, 1);
                    $result['unrecognised']--;
                    $result['recognised']++;
                    break;
                }
            }
        }
        $result['fields'] = $fields;
        return $result;
    }

    /** Whether a name holds a container word ("Journal", "Proc.", "Review"). */
    private static function containerWordsIn(string $name): bool
    {
        foreach (explode(' ', preg_replace('/[,:;]/u', ' ', $name) ?? '') as $w) {
            if ($w !== '' && (self::inList('containerWords', $w) || self::inList('containerWords', preg_replace('/\.$/u', '', $w) ?? $w))) {
                return true;
            }
        }
        return false;
    }

    private static function containerEvidence(string $container): int
    {
        $evidence = self::rules()['evidence'];
        $words = array_values(array_filter(explode(' ', preg_replace('/[,:;]/u', ' ', $container) ?? ''), 'strlen'));
        $score = 0;
        foreach ($words as $w) {
            if (self::inList('containerWords', $w) || self::inList('containerWords', preg_replace('/\.$/u', '', $w) ?? $w)) {
                $score += $evidence['containerLexicon'];
                break;
            }
        }
        $content = array_values(array_filter($words, static fn($w) => !in_array($w, self::FUNCTION_WORDS, true)));
        if (count($content) >= 2
            && self::allMatch($content, static fn($w) => preg_match('/^[\p{Lu}\d]/u', $w) === 1)
            && !self::allMatch($content, static fn($w) => preg_match('/^\p{Lu}\p{Ll}{0,7}\.$/u', $w) !== 1)) {
            $score += $evidence['containerAbbreviated'];
        }
        if ($content !== [] && self::allMatch($content, static fn($w) => preg_match('/^[\p{Lu}\d(]/u', $w) === 1)) {
            $score += $evidence['containerTitleCase'];
        }
        return $score;
    }

    private static function scoreCandidate(array $parts, int $titleEnd, int $containerEnd, string $convention, ?string $year): ?array
    {
        $evidence = self::rules()['evidence'];
        $titleParts = array_slice($parts, 0, $titleEnd + 1);
        $containerParts = array_slice($parts, $titleEnd + 1, $containerEnd - $titleEnd);
        // The year repeated among the locators is never part of a
        // container's name (referenceExtract.ts).
        if ($year !== null && $year !== '') {
            foreach ($containerParts as $p) {
                if ((preg_replace('/\.$/u', '', $p['text']) ?? '') === $year) {
                    return null;
                }
            }
        }
        $details = self::classifyDetails(array_slice($parts, $containerEnd + 1), $year);
        $lastTitleWord = $titleParts === [] ? '' : self::lastWord($titleParts[count($titleParts) - 1]['text']);
        $score = $details['recognised'] * $evidence['detailRecognised'] + $details['unrecognised'] * $evidence['detailUnrecognised'];
        foreach (array_slice($titleParts, 1) as $part) {
            if (self::classifyDetails([$part])['firstIsLocator'] || self::test('thesis', $part['text'])) {
                $score += $evidence['titleAbsorbsLocator'];
            }
            // A publisher sentence ends the work's title, it does not continue it.
            if (self::publisherLike($part['text'])) {
                $score += $evidence['titleAbsorbsPublisher'];
            }
            // "... Applications. LMU Munich": a short proper name as its own
            // sentence names who published the work, not more of its title.
            if ($part['sep'] === '.' && preg_match('/^\p{Lu}[\p{L}-]*(?: \p{Lu}[\p{L}-]*){0,2}\.?$/u', $part['text']) === 1
                && (preg_match('/\p{Lu}{2,}/u', $part['text']) === 1 || self::hasInstitutionWord($part['text']))) {
                $score += $evidence['titleAbsorbsPublisher'];
            }
            // "..., 23rd COSMO General Meeting": an ordinal event name ends the title.
            if (preg_match(self::EVENT_OPENING, $part['text']) === 1) {
                $score += $evidence['titleAbsorbsPublisher'];
            }
            // A sentence opening with "In" names where the work appeared.
            if ($part['sep'] === '.' && preg_match('/^In:?\s+\S/u', $part['text']) === 1) {
                $score += $evidence['titleAbsorbsPublisher'];
            }
        }
        $fields = $details['fields'];
        $fields['title'] = self::stripPeriod(self::joinParts($titleParts));
        $residual = $details['residual'];
        $cues = $details['cues'];
        // A trailing bracketed note ("[Data set]") describes the work; it
        // is not part of its title.
        // So does a trailing note on where it comes from ("(following ...)").
        if (preg_match('/^(.*\S)\s+(\[[^[\]]+\]|\((?:following|see|cf\.|based on|after)\s[^()]*\))$/iu', $fields['title'], $titleNote) === 1) {
            $fields['title'] = $titleNote[1];
            $residual[] = $titleNote[2];
            $cues[] = 'note';
        }
        if ($containerParts !== []) {
            $container = self::joinParts($containerParts);
            // So is a review note ("EGUsph. (rev. TC)").
            if (preg_match('/^(.*\S)\s+(\[[^[\]]+\]|\((?:rev|subm|acc)\.\s[^()]+\))$/u', $container, $note) === 1) {
                $container = $note[1];
                $residual[] = $note[2];
                $cues[] = 'note';
            }
            if (preg_match('/^(.*\S)\s+\((in press|forthcoming|accepted|submitted|in review|under review)(\s+(?:to|for|in)\s+[^()]+)?\)$/iu', $container, $status) === 1) {
                $container = $status[1];
                $fields['status'] = (($fields['status'] ?? 'preprint') === 'preprint') ? self::statusName($status[2]) : $fields['status'];
                // The destination ("to ACP") is left over, the status is a
                // field - never both (referenceExtract.ts).
                if (($status[3] ?? '') !== '') {
                    $residual[] = trim($status[3]);
                }
            }
            if (preg_match(self::STATUS_NOTE, $container, $statusNote) === 1 && ($statusNote[2] ?? '') !== '') {
                $fields['status'] = (($fields['status'] ?? 'preprint') === 'preprint') ? self::statusName($statusNote[1]) : $fields['status'];
                $container = $statusNote[2];
            }
            if (preg_match('/^(.*\S)\s+\(pp?\.\s*([\d–-]+)\)$/u', $container, $pagesNote) === 1 && !isset($fields['pages'])) {
                $container = $pagesNote[1];
                $fields['pages'] = $pagesNote[2];
            }
            // "In Journal of ...": a container introduced by "In" - a book's
            // title ("In Radar polarimetry for weather observations") unless
            // it names a journal or proceedings.
            $introduced = preg_match('/^In:?\s/u', $container) === 1;
            $container = self::containerName(preg_replace('/^In:?\s+/u', '', $container) ?? $container);
            // "Journal of Applied Meteorology 60 (8)", "Nature 597", "Geosci.
            // Model Dev. 15.1": the locators after the name (never a year).
            // "Atmos. Meas. Tech. 18.19 (2025)": the year repeated after them.
            if ($year !== null && $year !== '') {
                $container = preg_replace('/\s*\(' . preg_quote($year, '/') . '\)$/u', '', $container) ?? $container;
            }
            if (preg_match('/^(.*\D)\s+(\d{1,4})(?:\s*\(([\w-]+)\)|\.(\d{1,3}(?:[–-]\d{1,3})?))?$/u', $container, $trailing) === 1 && !isset($fields['volume']) && preg_match('/^(?:19|20)\d\d$/', $trailing[2]) !== 1) {
                $container = $trailing[1];
                $fields['volume'] = $trailing[2];
                $issue = ($trailing[3] ?? '') !== '' ? $trailing[3] : ($trailing[4] ?? '');
                if ($issue !== '') {
                    $fields['issue'] = $issue;
                }
            }
            // Authored italics over exactly the container are evidence that
            // it is one - evidence, not proof (referenceExtract.ts).
            if (isset(self::$italics[preg_replace('/[.,;:]$/u', '', $container) ?? $container]) || isset(self::$italics[$container])) {
                $score += $evidence['containerItalic'];
            }
            if ($introduced && !self::containerWordsIn($container)) {
                $cues[] = 'chapter';
            }
            // A thesis statement is never the name of a container, nor is a
            // licence, a bare parenthetical or a span holding a full date.
            if (self::test('thesis', $container) || preg_match('/\blicen[cs]e\b/iu', $container) === 1
                || preg_match('/^\([^()]*\)$/u', $container) === 1 || preg_match('/\b\d{1,2}\.\d{1,2}\.\d{4}\b/u', $container) === 1) {
                return null;
            }
            // "EGU21-13134": an abstract or report code, left over as written.
            if (preg_match('/^\p{Lu}{2,}\d*[-–]\d+$/u', $container) === 1) {
                $residual[] = $container;
                if (($fields['title'] ?? '') === '') {
                    return null;
                }
                return ['score' => $score + $evidence['titleEmptyContainer'], 'fields' => $fields, 'residual' => $residual, 'cues' => $cues];
            }
            // "International Telecommunication Union" with no locators: the
            // body that issued the work, not a container.
            if (preg_match('/\b(?:Union|Organi[sz]ation|Agency|Commission|Association|Administration|Council)$/u', $container) === 1
                && !self::containerWordsIn($container) && !isset($fields['volume']) && !isset($fields['issue']) && !isset($fields['pages'])
                && !isset($fields['publisher']) && !$introduced && !in_array('report', $cues, true)) {
                $fields['publisher'] = $container;
                if (($fields['title'] ?? '') === '') {
                    return null;
                }
                return ['score' => $score, 'fields' => $fields, 'residual' => $residual, 'cues' => $cues];
            }
            $score += self::containerEvidence($container);
            // "Cambridge University Press" names a publisher, not a container.
            if (self::publisherLike($container)) {
                $score += $evidence['containerPublisherLexicon'];
            }
            // "WG1 Radar Data Session": a session is part of an event.
            if (preg_match('/\b[Ss]ession$/u', $container) === 1) {
                $score += $evidence['containerPublisherLexicon'];
            }
            // In an event's tail an institution hosts or publishes; it does
            // not hold the work, nor does a container run on into one.
            $eventTail = false;
            foreach ($parts as $p) {
                if (preg_match(self::EVENT_OPENING, $p['text']) === 1 || self::test('conference', $p['text'])) {
                    $eventTail = true;
                }
            }
            if ($eventTail) {
                if (self::hasInstitutionWord($container) && !self::containerWordsIn($container)) {
                    $score += $evidence['containerPublisherLexicon'];
                }
                foreach (array_slice($containerParts, 1) as $p) {
                    if (self::hasInstitutionWord($p['text']) && !self::containerWordsIn($p['text'])) {
                        $score += $evidence['containerPublisherLexicon'];
                    }
                }
            }
            if (in_array(explode(' ', $container)[0], self::FUNCTION_WORDS, true)) {
                $score += $evidence['containerOpensWithFunctionWord'];
            }
            $score += $evidence['containerSpansComma'] * (count($containerParts) - 1);
            if ($details['firstIsLocator']) {
                $score += $evidence['containerBeforeDetails'];
            }
            $sep = $containerParts[0]['sep'];
            if ($convention === 'apa' ? $sep === '.' : ($sep === '.' || $sep === ',')) {
                $score += $evidence['conventionLayout'];
            }
            if ($lastTitleWord !== '' && self::isAbbreviation($lastTitleWord) && $sep === '.') {
                $score -= $evidence['containerLexicon'];
            }
            if (isset($fields['containerTitle'])) {
                $residual[] = $fields['containerTitle'];
            }
            $fields['containerTitle'] = $container;
        } else {
            $score += $evidence['titleEmptyContainer'];
        }
        if ($fields['title'] === '') {
            return null;
        }
        return ['score' => $score, 'fields' => $fields, 'residual' => $residual, 'cues' => $cues];
    }

    private const SEGMENT_FIELDS = ['title', 'containerTitle', 'volume', 'issue', 'pages', 'number', 'publisher'];

    /** "12th European Conference on ...": an ordinal event name (referenceExtract.ts EVENT_OPENING). */
    private const EVENT_OPENING = '/^\d{1,3}(?:st|nd|rd|th)\s+\S.*\b(?:[Cc]onference|[Ww]orkshop|[Mm]eeting|[Aa]ssembly|[Ss]ymposium|[Cc]ongress|[Cc]olloquium|[Cc]onvention|[Ss]chool)\b/u';

    /** "(ERAD 2024). Book of Extended Abstracts": one container (referenceExtract.ts joinEventBooks). */
    private static function joinEventBooks(array $parts): array
    {
        $out = [];
        foreach ($parts as $part) {
            $n = count($out);
            if ($n > 0 && $part['sep'] === '.' && preg_match('/^In\b/u', $out[$n - 1]['text']) !== 1
                && preg_match('/^(?:Book|Volume) of (?:Extended |Short )?Abstracts\b|^Proceedings\b/u', $part['text']) === 1
                && (preg_match(self::EVENT_OPENING, $out[$n - 1]['text']) === 1 || self::test('conference', $out[$n - 1]['text']))) {
                $out[$n - 1] = ['text' => (preg_replace('/\.$/u', '', $out[$n - 1]['text']) ?? '') . '. ' . $part['text'], 'sep' => $out[$n - 1]['sep']];
                continue;
            }
            $out[] = $part;
        }
        return $out;
    }

    /** A labelled editor list lifted out of the tail (referenceExtract.ts liftEditors). */
    private static function liftEditors(string $rest): array
    {
        if (preg_match('/(?:^|[,.;]\s+)(?:Editors?|Eds?\.)\s*:\s*/u', $rest, $m, PREG_OFFSET_CAPTURE) !== 1) {
            return ['rest' => $rest, 'editor' => null, 'issues' => []];
        }
        $start = $m[0][1] + strlen($m[0][0]);
        $after = substr($rest, $start);
        preg_match_all('/,\s+/u', $after, $cm, PREG_OFFSET_CAPTURE);
        $cuts = array_map(static fn ($c) => $c[1], $cm[0]);
        $cuts[] = strlen(preg_replace('/\.$/u', '', $after) ?? $after);
        foreach (array_reverse($cuts) as $cut) {
            $run = substr($after, 0, $cut);
            if (preg_match('/\p{Lu}[\p{Ll}-]*\.?$/u', $run) !== 1) {
                continue;
            }
            $names = self::parseAuthorRun($run);
            if ($names !== null && isset($names['names']) && !$names['incomplete']) {
                $braced = false;
                foreach ($names['names'] as $name) {
                    if (str_starts_with($name, '{')) {
                        $braced = true;
                    }
                }
                if (!$braced) {
                    return ['rest' => substr($rest, 0, $m[0][1]) . substr($after, $cut), 'editor' => implode('; ', $names['names']), 'issues' => []];
                }
            }
        }
        return ['rest' => $rest, 'editor' => null, 'issues' => ['editors-ambiguous']];
    }

    private static function parseTail(string $rest, string $convention, ?string $year = null): array
    {
        $lifted = self::liftEditors($rest);
        $tail = self::segmentTail($lifted['rest'], $convention, $year);
        if ($lifted['editor'] !== null && !isset($tail['fields']['editor'])) {
            $tail['fields']['editor'] = $lifted['editor'];
        }
        $tail['issues'] = array_merge($tail['issues'], $lifted['issues']);
        return $tail;
    }

    private static function segmentTail(string $rest, string $convention, ?string $year = null): array
    {
        $parts = self::joinEventBooks(self::splitParts($rest));
        if ($parts === []) {
            return ['fields' => [], 'residual' => [], 'issues' => [], 'cues' => []];
        }
        if (count($parts) > self::rules()['limits']['maxParts']) {
            return ['fields' => [], 'residual' => [$rest], 'issues' => ['tail-too-long'], 'cues' => []];
        }
        foreach ($parts as $i => $p) {
            if ($i > 0 && preg_match('/^In:?\s/u', $p['text']) === 1 && self::test('chapterIn', self::joinParts(array_slice($parts, $i)))) {
                return self::parseChapter($parts, $i);
            }
        }
        // "Title. Dissertation, University, Faculty, doi": a thesis statement
        // as its own sentence ends the title; the rest describes the degree.
        foreach ($parts as $i => $p) {
            if ($i > 0 && $p['sep'] === '.' && self::isThesisStatement(preg_replace('/\.$/u', '', $p['text']) ?? '')) {
                $details = self::classifyDetails(array_slice($parts, $i), $year);
                $details['fields']['title'] = self::stripPeriod(self::joinParts(array_slice($parts, 0, $i)));
                return ['fields' => $details['fields'], 'residual' => $details['residual'], 'issues' => [], 'cues' => $details['cues']];
            }
        }
        // "Title. Technical report, Institution": the kind of work, written
        // as its own sentence - neither the title's end nor a container.
        $kind = [];
        $segmented = [];
        foreach ($parts as $i => $p) {
            if ($i > 0 && preg_match('/^(?:(?:technical|scientific|internal|final|project)\s+)?report$/iu', preg_replace('/\.$/u', '', $p['text']) ?? '') === 1) {
                $kind[] = $p['text'];
            } else {
                $segmented[] = $p;
            }
        }
        $candidates = [];
        $n = count($segmented);
        for ($t = 0; $t < $n; $t++) {
            for ($c = $t; $c < $n; $c++) {
                $candidate = self::scoreCandidate($segmented, $t, $c, $convention, $year);
                if ($candidate !== null) {
                    $candidates[] = $candidate;
                }
            }
        }
        $result = self::decide(self::constrainedByHints($candidates));
        if ($kind !== []) {
            $result['residual'] = array_merge($kind, $result['residual']);
            $result['cues'][] = 'report';
        }
        return $result;
    }

    /** referenceExtract.ts corresponds(). */
    private static function corresponds(?string $explicit, ?string $value, string $key): bool
    {
        if ($explicit === null || $explicit === '') {
            return true;
        }
        if ($value === null || $value === '') {
            return false;
        }
        $a = metcomponents_bibresolve::fold($explicit);
        $b = metcomponents_bibresolve::fold($value);
        if ($a === $b) {
            return true;
        }
        if ($key === 'title') {
            return false;
        }
        $fa = explode(' ', $a)[0];
        $fb = explode(' ', $b)[0];
        $sameStart = str_starts_with($fa, $fb) || str_starts_with($fb, $fa);
        return $sameStart && (metcomponents_bibresolve::abbreviates($value, $explicit) || metcomponents_bibresolve::abbreviates($explicit, $value));
    }

    /** referenceExtract.ts constrainedByHints(). */
    private static function constrainedByHints(array $candidates): array
    {
        $title = self::$hints['title'] ?? null;
        $container = self::$hints['containerTitle'] ?? null;
        if (($title ?? '') === '' && ($container ?? '') === '') {
            return $candidates;
        }
        $fitting = array_values(array_filter($candidates, static fn(array $c): bool =>
            self::corresponds($title, $c['fields']['title'] ?? null, 'title')
            && self::corresponds($container, $c['fields']['containerTitle'] ?? null, 'containerTitle')));
        if ($fitting !== []) {
            return $fitting;
        }
        foreach (['containerTitle', 'title'] as $key) {
            $hint = self::$hints[$key] ?? null;
            if (($hint ?? '') === '') {
                continue;
            }
            $one = array_values(array_filter($candidates, static fn(array $c): bool => self::corresponds($hint, $c['fields'][$key] ?? null, $key)));
            if ($one !== []) {
                return $one;
            }
        }
        return $candidates;
    }

    private static function decide(array $candidates): array
    {
        if ($candidates === []) {
            return ['fields' => [], 'residual' => [], 'issues' => ['title-ambiguous'], 'cues' => []];
        }
        $best = max(array_column($candidates, 'score'));
        $margin = self::rules()['evidence']['ambiguityMargin'];
        $competitors = array_values(array_filter($candidates, static fn(array $c): bool => $best - $c['score'] < $margin));
        $winner = null;
        foreach ($competitors as $c) {
            if ($c['score'] === $best) {
                $winner = $c;
                break;
            }
        }
        $fields = $winner['fields'];
        $issues = [];
        $residual = $winner['residual'];
        // A container is named: one with no letter is a locator, and the
        // split that produced it is wrong (referenceExtract.ts decide()).
        // A phrase saying where the work can be had is not the name of
        // what holds it (referenceExtract.ts).
        $leadIn = isset($winner['fields']['containerTitle'])
            && preg_match('/\bavailable (?:online |electronically )?(?:from|at|via)\b/u', $winner['fields']['containerTitle']) === 1;
        $unnamed = isset($winner['fields']['containerTitle'])
            && preg_match('/\p{L}/u', (string) $winner['fields']['containerTitle']) !== 1;
        foreach (self::SEGMENT_FIELDS as $key) {
            $values = array_unique(array_map(static fn(array $c): string => (string) ($c['fields'][$key] ?? ''), $competitors));
            if (count($values) > 1 || ($unnamed && ($key === 'title' || $key === 'containerTitle'))
                || ($leadIn && $key === 'containerTitle')) {
                // The field is left unset, but its text stays on the page.
                $text = $winner['fields'][$key] ?? null;
                if (is_string($text) && $text !== '') {
                    $residual[] = $text;
                }
                unset($fields[$key]);
                $issues[] = 'ambiguous:' . $key;
            }
        }
        return ['fields' => $fields, 'residual' => $residual, 'issues' => $issues, 'cues' => $winner['cues']];
    }

    private static function parseChapter(array $parts, int $inIndex): array
    {
        $title = self::stripPeriod(self::joinParts(array_slice($parts, 0, $inIndex)));
        $after = self::joinParts(array_slice($parts, $inIndex));
        $fields = ['title' => $title];
        $issues = [];
        $residual = [];
        if (self::test('chapterIn', $after, $m)) {
            // "In: Clouds and Climate, A. Roe (Ed.), Springer": the book's
            // title leads its editors (referenceExtract.ts BOOK_BEFORE_EDITORS).
            $lead = preg_match('/^((?:(?!\b\p{Lu}\.)[^,])+?\s[^,]+?),\s+(\p{Lu}\.(?:\s?-?\p{Lu}\.)*\s+\p{Lu}.*)$/u', $m[1], $lm) === 1;
            $run = $lead ? $lm[2] : $m[1];
            $editors = self::parseAuthorRun($run);
            if ($editors !== null && isset($editors['names']) && !$editors['incomplete']) {
                $fields['editor'] = implode('; ', $editors['names']);
            } else {
                $issues[] = 'editors-ambiguous';
                $residual[] = $run;
            }
            $book = $lead ? $lm[1] . ', ' . $m[2] : $m[2];
        } else {
            $book = preg_replace('/^In:?\s+/u', '', $after) ?? $after;
        }
        $bookParts = self::splitParts($book);
        if ($bookParts === []) {
            $issues[] = 'ambiguous:containerTitle';
            return ['fields' => $fields, 'residual' => $residual, 'issues' => $issues, 'cues' => ['chapter']];
        }
        $container = self::containerName($bookParts[0]['text']);
        $details = self::classifyDetails(array_slice($bookParts, 1));
        // Key order as in referenceExtract.ts (the container before the
        // details): data-met-extracted must be byte-identical.
        $fields['containerTitle'] = $container;
        $fields = array_merge($fields, $details['fields'], ['containerTitle' => $container]);
        $residual = array_merge($residual, $details['residual']);
        return ['fields' => $fields, 'residual' => $residual, 'issues' => $issues, 'cues' => array_merge(['chapter'], $details['cues'])];
    }

    // ------------------------------------------------------------- inference

    private static function inferType(array $fields, array $cues, string $text): array
    {
        $container = $fields['containerTitle'] ?? '';
        $has = static fn(string $cue): bool => in_array($cue, $cues, true);
        foreach (self::rules()['types']['order'] as $basis) {
            $type = null;
            switch ($basis) {
                case 'incollection':
                    if ($has('chapter')) {
                        $type = self::test('conference', $container) ? 'inproceedings' : 'incollection';
                    }
                    break;
                case 'phdthesis':
                    if ($has('thesis') || self::test('thesis', $text)) {
                        $phrase = preg_match(self::pattern('thesis'), $text, $m) === 1 ? $m[0] : '';
                        $type = self::thesisType($phrase);
                    }
                    break;
                case 'techreport':
                    if ($has('report') || preg_match('/\b(?:Technical Report|Tech\. Rep\.|Technical Note)\b/u', $text) === 1) {
                        $type = 'techreport';
                    }
                    break;
                case 'repository':
                    // referenceExtract.ts: a repository DOI with no volume or
                    // pages is no article; "" abstains.
                    $prefix = isset($fields['doi']) ? explode('/', (string) $fields['doi'])[0] : '';
                    if ($prefix !== '' && in_array($prefix, self::rules()['repositoryDoiPrefixes']['prefixes'], true) && !isset($fields['volume']) && !isset($fields['pages'])) {
                        $type = isset($fields['version']) || isset($fields['processingLevel']) ? 'dataset' : '';
                    }
                    break;
                case 'dataset':
                    $type = self::test('dataset', $text) || $has('dataset') ? 'dataset' : null;
                    break;
                case 'software':
                    $type = self::test('software', $text) ? 'software' : null;
                    break;
                case 'preprint-cue':
                    $preprint = self::test('preprint', $text);
                    foreach (self::rules()['preprintContainers'] as $name) {
                        if (str_starts_with($container, $name)) {
                            $preprint = true;
                        }
                    }
                    $type = $preprint ? 'preprint' : null;
                    break;
                case 'inproceedings':
                    $type = $container !== '' && (self::test('conference', $container) || (isset($fields['eventDate']) && !isset($fields['volume']))) ? 'inproceedings' : null;
                    break;
                case 'article':
                    $type = $container !== '' && (isset($fields['volume']) || isset($fields['pages']) || isset($fields['doi'])) ? 'article' : null;
                    break;
                case 'preprint-identifier':
                    $type = isset($fields['arxiv']) && $container === '' ? 'preprint' : null;
                    break;
                case 'book':
                    // An event date: a talk or a proceedings paper, not a book.
                    $type = $container === '' && !isset($fields['eventDate']) && (isset($fields['isbn']) || isset($fields['publisher'])) ? 'book' : null;
                    break;
            }
            if ($type === '') {
                return [];
            }
            if ($type !== null) {
                // A container with only a DOI, or a bare publisher: generic
                // evidence (referenceExtract.ts inferType()).
                $weak = ($basis === 'article' && !isset($fields['volume']) && !isset($fields['pages']))
                    || ($basis === 'book' && !isset($fields['isbn']));
                return ['type' => $type, 'basis' => $basis] + ($weak ? ['weak' => true] : []);
            }
        }
        return [];
    }

    // ------------------------------------------------------------------ main

    /** referenceExtract.ts addressKey(): the DOI an address names, else the
     * URL without protocol, `www.` or trailing punctuation. */
    private static function addressKey(string $value): string
    {
        if (self::test('doi', $value, $m)) {
            return 'doi:' . mb_strtolower((string) self::normalizeDoi(self::trimIdentifier($m[1])), 'UTF-8');
        }
        $key = mb_strtolower(trim($value), 'UTF-8');
        $key = preg_replace('~^https?://~u', '', $key) ?? $key;
        $key = preg_replace('~^www\.~u', '', $key) ?? $key;
        $key = preg_replace('~^(?:dx\.)?doi\.org/~u', 'doi:', $key) ?? $key;
        $key = preg_replace('~^doi:\s*~u', 'doi:', $key) ?? $key;
        return preg_replace('~[/.,;]+$~u', '', $key) ?? $key;
    }

    /** referenceExtract.ts relatedRoleBefore(): the role a phrase right
     * before an address names ("..., Data: "), with where it starts. */
    private static function relatedRoleBefore(array $chars, int $at): ?array
    {
        static $pattern = null;
        static $roles = null;
        if ($pattern === null) {
            $roles = array_filter(self::rules()['relatedRoles'] ?? [], 'is_array');
            $words = array_merge(...array_values($roles));
            usort($words, static fn($a, $b) => mb_strlen($b, 'UTF-8') <=> mb_strlen($a, 'UTF-8'));
            $alternatives = array_map(static fn($w) => str_replace(' ', '\s+', preg_quote((string) $w, '~')), $words);
            $pattern = '~(^|[\s,.;(])((' . implode('|', $alternatives) . ')((?:\s+(?:is|are))?\s+(?:available|accessible|archived|deposited)\s+(?:at|from|on|in|via))?)(\s*:)?\s*$~iu';
        }
        $from = max(0, $at - 60);
        $before = implode('', array_slice($chars, $from, $at - $from));
        if (preg_match($pattern, $before, $m, PREG_OFFSET_CAPTURE | PREG_UNMATCHED_AS_NULL) !== 1 || (($m[4][0] ?? '') === '' && ($m[5][0] ?? '') === '')) {
            return null;
        }
        $label = $m[2][0];
        $folded = preg_replace('/\s+/u', ' ', mb_strtolower($m[3][0], 'UTF-8'));
        foreach ($roles as $role => $words) {
            if (in_array($folded, $words, true)) {
                return ['role' => $role, 'label' => $label, 'start' => $from + mb_strlen(substr($before, 0, $m[2][1]), 'UTF-8')];
            }
        }
        return null;
    }

    private static function liftIdentifiers(array $body, array &$fields, array &$residual, array &$issues = []): string
    {
        $chars = self::codePoints($body['text']);
        $drop = [];
        foreach ($body['links'] as $link) {
            $label = implode('', array_slice($chars, $link['start'], $link['end'] - $link['start']));
            $href = $link['href'];
            $doi = self::test('doiHref', $href, $dm);
            $arxiv = self::test('arxiv', $href, $am);
            // The label adds nothing to the destination: generic ("DOI",
            // "link", "PDF"), or the same address written out. An address
            // label naming somewhere else stays in the text.
            $labelIsAddress = preg_match('/^(?:doi|link|here|online|pdf|full ?text|url|web(?:site)?)$/iu', self::clean($label)) === 1
                || $label === $href
                || (preg_match('~^(?:https?://|www\.|doi:|10\.\d)~iu', $label) === 1 && self::addressKey($label) === self::addressKey($href));
            // "Data: https://...": a related link, its words kept.
            $related = $labelIsAddress ? self::relatedRoleBefore($chars, $link['start']) : null;
            // "..., code [[https://...]]": words run straight into the
            // address (referenceExtract.ts ADDRESS_LEAD_IN).
            if ($related === null && $labelIsAddress) {
                $from = max(0, $link['start'] - 40);
                $before = implode('', array_slice($chars, $from, $link['start'] - $from));
                if (preg_match('/\p{L}\s*$/u', $before) === 1 && preg_match('/(?:^|[\s(])(?:doi|url|online|see|available(?:\s+online)?\s+(?:at|from|via)|(?:retrieved|accessed|abgerufen)(?:\s+(?:online|on|am))?(?:\s+[\p{L}\d.]+,?){0,4}?\s+(?:from|at|via|von))\s*$/iu', $before) !== 1) {
                    $issues[] = 'address-introduced';
                }
            }
            if ($related !== null && preg_match('~^https?://~iu', $href) === 1) {
                $line = $related['role'] . "\t" . $related['label'] . "\t" . self::trimIdentifier($href);
                $fields['related'] = isset($fields['related']) ? $fields['related'] . "\n" . $line : $line;
                for ($i = $related['start']; $i < $link['end']; $i++) {
                    $drop[$i] = true;
                }
                continue;
            }
            if ($doi) {
                $value = self::normalizeDoi(self::trimIdentifier($dm[1]));
                if (!isset($fields['doi'])) {
                    if ($value !== null) {
                        $fields['doi'] = $value;
                    }
                } elseif (strtolower($fields['doi']) !== strtolower((string) $value)) {
                    $residual[] = 'link:' . $href;
                }
            } elseif ($arxiv) {
                $fields['arxiv'] ??= $am[1];
            } elseif (preg_match('~^https?://~iu', $href) === 1) {
                if (!isset($fields['url']) && $labelIsAddress) {
                    $fields['url'] = self::trimIdentifier($href);
                } else {
                    $residual[] = 'link:' . $href;
                }
            } else {
                $residual[] = 'link:' . $href;
                continue;
            }
            // A descriptive label linked to its DOI stays in the text (the title).
            if ($labelIsAddress) {
                for ($i = $link['start']; $i < $link['end']; $i++) {
                    $drop[$i] = true;
                }
            }
        }
        $kept = [];
        foreach ($chars as $i => $c) {
            if (!isset($drop[$i])) {
                $kept[] = $c;
            }
        }
        // "10.1007/s00703- 005- 0112- 4": a DOI broken at its hyphens by line
        // wrapping is one identifier.
        $text = implode('', $kept);
        do {
            $before = $text;
            $text = preg_replace('/(\b10\.\d{4,9}\/\S*-)\s+(?=\d)/u', '$1', $text, 1) ?? $text;
        } while ($text !== $before);
        $lift = static function (string $key, callable $take) use (&$text): void {
            if (self::test($key, $text, $m)) {
                $raw = $m[0];
                $offset = strpos($text, $raw);
                $taken = $take($m);
                if ($taken !== false) {
                    $removed = is_string($taken) ? $taken : $raw;
                    $text = substr($text, 0, $offset) . ' ' . substr($text, $offset + strlen($removed));
                }
            }
        };
        $lift('doi', static function (array $m) use (&$fields, &$residual) {
            $kept = self::trimIdentifier($m[1]);
            $value = self::normalizeDoi($kept);
            if (isset($fields['doi']) && strtolower($fields['doi']) !== strtolower((string) $value)) {
                $residual[] = 'doi:' . $value;
            }
            if (!isset($fields['doi']) && $value !== null) {
                $fields['doi'] = $value;
            }
            $raw = $m[0];
            $tail = substr($raw, strpos($raw, $m[1]) + strlen($kept));
            return substr($raw, 0, strlen($raw) - strlen($tail));
        });
        $lift('arxiv', static function (array $m) use (&$fields) {
            $fields['arxiv'] ??= $m[1];
            return true;
        });
        $lift('url', static function (array $m) use (&$fields, &$residual) {
            $url = self::trimIdentifier($m[0]);
            if (preg_match('~(?:dx\.|www\.)?doi\.org/~iu', $url) === 1) {
                return false;
            }
            // A landing page next to a DOI is kept as the URL (the entry
            // decides whether it can show it); a further one is content no
            // field holds.
            if (!isset($fields['url'])) {
                $fields['url'] = $url;
            } elseif ($fields['url'] !== $url) {
                $residual[] = 'url:' . $url;
            }
            return $url;
        });
        $lift('isbn', static function (array $m) use (&$fields) {
            $isbn = self::validIsbn($m[1]);
            if ($isbn !== null) {
                $fields['isbn'] = $isbn;
            }
            return $isbn !== null;
        });
        $lift('issn', static function (array $m) use (&$fields) {
            $issn = self::validIssn($m[1]);
            if ($issn !== null) {
                $fields['issn'] = $issn;
            }
            return $issn !== null;
        });
        $lift('pmid', static function (array $m) use (&$fields) {
            $fields['pmid'] = $m[1];
            return true;
        });
        $text = preg_replace(self::pattern('identifierLabel'), '', $text) ?? $text;
        $text = preg_replace('/\[\s*\]|\(\s*\)/u', '', $text) ?? $text;
        $text = preg_replace('/\s+([,.;:])/u', '$1', $text) ?? $text;
        $text = preg_replace('/([,;:])(?:\s*[,;:])+/u', '$1', $text) ?? $text;
        $text = preg_replace('/,\s*\./u', '.', $text) ?? $text;
        return preg_replace('/[\s,;:.]+$/u', '', self::clean($text)) ?? '';
    }

    private static function setAuthors(array &$fields, array &$issues, array $authors): void
    {
        $fields['authors'] = implode('; ', $authors['names']);
        if ($authors['incomplete']) {
            $fields['authorsIncomplete'] = true;
            $issues[] = 'authors-incomplete';
        }
    }

    /**
     * referenceExtract.ts extractReference(): a body model (or plain text)
     * -> ['fields', 'issues', 'residual', 'evidence'].
     *
     * @param string|array $input
     */
    /** Explicit metadata that informs segmentation (constrainedByHints()). */
    private static array $hints = [];
    /** The texts the authored body sets in italics (container evidence). */
    private static array $italics = [];

    public static function extract($input, array $hints = []): array
    {
        self::$hints = $hints;
        $body = is_string($input) ? self::bodyModel([['text' => $input]]) : $input;
        self::$italics = [];
        foreach ($body['spans'] ?? [] as $span) {
            if (($span['kind'] ?? '') === 'i') {
                $chars = mb_str_split($body['text'], 1, 'UTF-8');
                self::$italics[self::clean(implode('', array_slice($chars, $span['start'], $span['end'] - $span['start'])))] = true;
            }
        }
        $fields = [];
        $issues = [];
        $residual = [];
        $evidence = [];
        if ($body['text'] === '') {
            return ['fields' => [], 'issues' => ['empty'], 'residual' => [], 'evidence' => []];
        }
        if (self::cpLength($body['text']) > self::rules()['limits']['maxLength']) {
            return ['fields' => [], 'issues' => ['too-long'], 'residual' => [$body['text']], 'evidence' => []];
        }
        $text = self::liftIdentifiers($body, $fields, $residual, $issues);
        $done = static function (?array $tail) use (&$fields, &$issues, &$residual, &$evidence, $text): array {
            // A year in parentheses among the locators that differs from
            // the one read after the authors (referenceExtract.ts).
            if (isset($fields['year'], $fields['title']) && ($at = strpos($text, $fields['title'])) !== false) {
                $after = substr($text, $at + strlen($fields['title']));
                if (preg_match('/\((1[6-9]\d\d|20\d\d)\)/u', $after, $other) === 1 && $other[1] !== $fields['year']) {
                    $issues[] = 'ambiguous:year';
                }
            }
            // A second year written as the author-year separator inside
            // the title ("..., 2025: rest of title").
            if (isset($fields['year'], $fields['title'])
                && preg_match('/, (1[6-9]\d\d|20\d\d)[a-z]?: /u', $fields['title'], $inTitle) === 1
                && $inTitle[1] !== $fields['year']) {
                $issues[] = 'ambiguous:year';
            }
            // Type cue words count outside the title only: "A dataset of
            // ..." or "... of a preprint" names the subject, not the kind.
            // The entry's closing period took the abbreviation's; the authored
            // italics show it belongs to the name (referenceExtract.ts).
            if (isset($fields['containerTitle']) && !str_ends_with($fields['containerTitle'], '.') && isset(self::$italics[$fields['containerTitle'] . '.'])) {
                $fields['containerTitle'] .= '.';
            }
            $cueText = isset($fields['title']) ? self::replaceFirst($fields['title'], ' ', $text) : $text;
            $cues = $tail['cues'] ?? [];
            // "Level 0 data for: ...": the title names the processing level
            // and keeps it (referenceExtract.ts TITLE_LEVEL).
            if (isset($fields['title']) && !isset($fields['processingLevel']) && preg_match('~^(level[-\s]?\d[a-z]?)\s+data\s+(?:for|of)\b~iu', $fields['title'], $lm) === 1) {
                $fields['processingLevel'] = $lm[1];
                $cues[] = 'dataset';
            }
            // Specific evidence, then the collection's hint, then weak
            // generic evidence, then abstention (referenceExtract.ts).
            $type = self::inferType($fields, $cues, $cueText);
            if (isset($type['type']) && !empty($type['weak']) && (self::$hints['type'] ?? '') !== '') {
                $fields['type'] = self::$hints['type'];
                $evidence['typeBasis'] = 'hint';
            } elseif (isset($type['type'])) {
                $fields['type'] = $type['type'];
                $evidence['typeBasis'] = $type['basis'];
            } elseif ((self::$hints['type'] ?? '') !== '') {
                // The collection says what it holds; the entry says nothing else.
                $fields['type'] = self::$hints['type'];
                $evidence['typeBasis'] = 'hint';
            }
            // "..., University of Leipzig": a thesis's institution is its school.
            if (preg_match('/thesis$/u', (string) ($fields['type'] ?? '')) === 1 && !isset($fields['publisher'])
                && isset($fields['containerTitle']) && self::hasInstitutionWord($fields['containerTitle'])
                && !isset($fields['volume']) && !isset($fields['pages'])) {
                $fields['publisher'] = $fields['containerTitle'];
                unset($fields['containerTitle']);
            }
            return ['fields' => $fields, 'issues' => $issues, 'residual' => $residual, 'evidence' => $evidence];
        };

        $anchor = null;
        $authors = null;
        foreach (self::findAnchors($text) as $candidate) {
            $parsed = self::parseAuthorRun(substr($text, 0, $candidate['index']));
            if ($parsed !== null && isset($parsed['names'])) {
                $anchor = $candidate;
                $authors = $parsed;
                break;
            }
            if ($anchor === null) {
                $anchor = $candidate;
                $authors = $parsed;
            }
        }
        if (!isset($authors['names'])) {
            if (preg_match('/:\s/u', $text, $m, PREG_OFFSET_CAPTURE) === 1) {
                $run = self::parseAuthorRun(substr($text, 0, $m[0][1]));
                if ($run !== null && isset($run['names'])) {
                    $anchor = ['index' => $m[0][1], 'length' => 2, 'convention' => 'meteo'];
                    $authors = $run;
                }
            }
        }
        if ($anchor === null || !isset($authors['names'])) {
            if (self::test('vancouverTail', $text, $v)) {
                $head = $v[1];
                preg_match_all('/\.\s/u', $head, $cuts, PREG_OFFSET_CAPTURE);
                foreach ($cuts[0] as $cutMatch) {
                    $cut = $cutMatch[1] + 1;
                    $run = self::parseAuthorRun(substr($head, 0, $cut));
                    if ($run === null || !isset($run['names'])) {
                        continue;
                    }
                    $evidence['convention'] = 'vancouver';
                    self::setAuthors($fields, $issues, $run);
                    $fields['year'] = $v[2];
                    $tail = self::parseTail(
                        substr($head, $cut + 1) . ', ' . $v[3] . (($v[4] ?? '') !== '' ? '(' . $v[4] . ')' : '') . ', ' . $v[5],
                        'apa',
                    );
                    $fields = array_merge($fields, $tail['fields']);
                    $issues = array_merge($issues, $tail['issues']);
                    $residual = array_merge($residual, $tail['residual']);
                    return $done($tail);
                }
            }
        }
        // Slips no convention allows: read, but reported, so the entry
        // keeps its own wording (referenceExtract.ts).
        $irregular = false;
        if (!isset($authors['names'])) {
            foreach (self::findAnchors($text) as $candidate) {
                $parsed = self::tolerantAuthorRun(substr($text, 0, $candidate['index']));
                if ($parsed !== null) {
                    $anchor = $candidate;
                    $authors = $parsed;
                    $irregular = true;
                    break;
                }
            }
        }
        if ($anchor === null && self::test('anchorIrregular', $text, $m)) {
            $run = self::parseAuthorRun(substr($text, 0, strpos($text, $m[0])));
            if (isset($run['names'])) {
                $anchor = ['index' => strpos($text, $m[0]), 'length' => strlen($m[0]), 'convention' => 'meteo', 'year' => $m[1]]
                    + (($m[2] ?? '') !== '' ? ['suffix' => $m[2]] : []);
                $authors = $run;
                $issues[] = 'year-irregular';
            }
        }
        if ($anchor === null) {
            $issues[] = 'year-not-found';
            $residual[] = $text;
            $end = strlen($text);
            if (preg_match('/(?<![\d.\/\x{2010}-\x{2015}-])((?:1[5-9]|20)\d{2}[a-z]?)(?![\p{L}\d\/\x{2010}-\x{2015}-]|\.\d)/u', $text, $m, PREG_OFFSET_CAPTURE) === 1) {
                $evidence['openingYear'] = $m[1][0];
                $end = $m[1][1];
            }
            $name = self::openingName($text, $end);
            if ($name !== '') {
                $evidence['openingName'] = $name;
            }
            return $done(null);
        }
        $evidence['convention'] = $anchor['convention'];
        foreach (['year' => 'year', 'suffix' => 'yearSuffix', 'date' => 'date', 'status' => 'status'] as $from => $to) {
            if (isset($anchor[$from])) {
                $fields[$to] = $anchor[$from];
            }
        }
        if (!empty($anchor['undated'])) {
            $fields['undated'] = true;
        }
        if (isset($authors['names'])) {
            self::setAuthors($fields, $issues, $authors);
            if ($irregular) {
                $issues[] = 'authors-irregular';
            }
        } else {
            $issues[] = 'authors-ambiguous';
            $name = self::openingName($text, $anchor['index']);
            if ($name !== '') {
                $evidence['openingName'] = $name;
            }
        }
        $rest = preg_replace('/\.$/u', '', substr($text, $anchor['index'] + $anchor['length'])) ?? '';
        $tail = self::parseTail($rest, $anchor['convention'], $anchor['year'] ?? null);
        $fields = array_merge($fields, $tail['fields']);
        $issues = array_merge($issues, $tail['issues']);
        $residual = array_merge($residual, $tail['residual']);
        return $done($tail);
    }
}

<?php
/**
 * DOI and link text helpers - the PHP mirror of src/shared/doi.ts, held to
 * the same fixtures (tests/fixtures/bibliography/doi.json). A DOI is kept
 * decoded; only the link href is percent-encoded.
 */
final class metcomponents_doi
{
    private const UNSAFE_TEXT = '/[\p{C}\p{Z}\s]/u';
    private const URL_DELIMITERS = '#[%/?\#&=+;:@$,\[\]]#u';

    /** Decodes each run of %XX escapes that is valid UTF-8; unsafe (or $keep) characters in it stay escaped, an invalid run stays as written. */
    private static function decodeEscapes(string $value, ?string $keep = null): string
    {
        return preg_replace_callback('/(?:%[0-9A-Fa-f]{2})+/', static function (array $m) use ($keep): string {
            $decoded = rawurldecode($m[0]);
            if (preg_match('//u', $decoded) !== 1) {
                return $m[0];
            }
            $out = '';
            foreach (preg_split('//u', $decoded, -1, PREG_SPLIT_NO_EMPTY) ?: [] as $char) {
                $out .= preg_match(self::UNSAFE_TEXT, $char) === 1 || ($keep !== null && preg_match($keep, $char) === 1)
                    ? '%' . implode('%', str_split(strtoupper(bin2hex($char)), 2))
                    : $char;
            }
            return $out;
        }, $value) ?? $value;
    }

    /** The bare DOI from a DOI, a doi: form or a doi.org URL, escapes decoded; '' when empty. */
    public static function normalize(?string $value): string
    {
        $collapsed = trim(preg_replace('/\s+/u', ' ', (string) $value) ?? '');
        $bare = preg_replace('/^(?:urn:)?doi\s*:\s*/iu', '', $collapsed) ?? $collapsed;
        $bare = trim(preg_replace('#^(?:https?://)?(?:dx\.|www\.)?doi\.org/#iu', '', $bare) ?? $bare);
        // '%' itself stays %25, so a stored DOI is stable (doi.ts normalizeDoi()).
        return self::decodeEscapes($bare, '/%/u');
    }

    /** The doi.org link: rawurlencode() per path segment, kept %XX escapes passed through (doi.ts doiUrl()). */
    public static function url(string $doi): string
    {
        $segment = static function (string $part): string {
            $out = '';
            foreach (preg_split('/(%[0-9A-Fa-f]{2})/', $part, -1, PREG_SPLIT_DELIM_CAPTURE) ?: [] as $index => $piece) {
                $out .= $index % 2 === 1 ? $piece : rawurlencode($piece);
            }
            return $out;
        };
        return 'https://doi.org/' . implode('/', array_map($segment, explode('/', $doi)));
    }

    /** The doi.org address as a reader should see it. */
    public static function displayUrl(string $doi): string
    {
        return 'https://doi.org/' . $doi;
    }

    /** A URL as link text: ordinary escapes decoded, delimiters and unsafe characters kept encoded. */
    public static function displayLink(string $url): string
    {
        return self::decodeEscapes($url, self::URL_DELIMITERS);
    }

    /** doi.ts trimIdentifier(): sentence punctuation and an unpartnered closing bracket after an identifier, legitimate DOI punctuation kept. */
    public static function trimIdentifier(string $value): string
    {
        $out = $value;
        for (;;) {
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
}

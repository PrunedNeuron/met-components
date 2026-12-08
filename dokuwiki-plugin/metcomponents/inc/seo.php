<?php

/**
 * The SEO engine's pure core: values, URLs, ids, the JSON-LD graph (unique
 * `@id`s, merged duplicates, validated before it is emitted) and the head
 * tags (Open Graph, Twitter cards, Google Scholar, robots, canonical).
 *
 * Nothing here reads a DokuWiki global: callers pass everything in (see
 * seo-build.php, which turns a page's recorded metadata into a graph, and
 * action.php, which supplies the page context and writes the head). That
 * keeps every rule unit-testable and the whole thing PHP 7.4 compatible
 * (docs/COMPATIBILITY.md): no `match`, no named arguments, no `str_*`
 * helpers that the plugin has to polyfill.
 */
final class metcomponents_seo
{
    public const CONTEXT = 'https://schema.org';

    /** schema.org types that are organizations (a `name` is required). */
    public const ORGANIZATION_TYPES = ['Organization', 'ResearchProject', 'ResearchOrganization', 'EducationalOrganization', 'CollegeOrUniversity', 'NGO', 'GovernmentOrganization'];

    /** schema.org creative works a page can be "about" or cite. */
    public const WORK_TYPES = ['CreativeWork', 'Article', 'ScholarlyArticle', 'TechArticle', 'Report', 'Thesis', 'Book', 'Chapter', 'Dataset', 'SoftwareSourceCode', 'WebPage', 'Collection'];

    /** Page types `<met seo page-type>` accepts (schema.org WebPage subtypes). */
    public const PAGE_TYPES = ['WebPage', 'AboutPage', 'CollectionPage', 'ContactPage', 'ProfilePage', 'FAQPage', 'ItemPage', 'SearchResultsPage'];

    /** Entity types a page's main entity may be. */
    public const ENTITY_TYPES = ['ResearchProject', 'Organization', 'ResearchOrganization', 'EducationalOrganization', 'CollegeOrUniversity', 'Person', 'ScholarlyArticle', 'Article', 'TechArticle', 'Report', 'Thesis', 'Book', 'Dataset', 'SoftwareSourceCode', 'CreativeWork'];

    /** Image extensions every social crawler can fetch and show. */
    private const SOCIAL_IMAGE_TYPES = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif', 'webp' => 'image/webp'];

    /** Keys whose string values must be absolute http(s) URLs. */
    private const URL_KEYS = ['url', 'sameAs', 'logo', 'contentUrl', 'thumbnailUrl', 'license', 'isBasedOn', 'item', 'acquireLicensePage', 'embedUrl'];

    /** Keys whose string values must be ISO 8601 dates or date-times. */
    private const DATE_KEYS = ['datePublished', 'dateModified', 'dateCreated', 'foundingDate', 'dissolutionDate', 'startDate', 'endDate', 'uploadDate', 'expires'];

    // ------------------------------------------------------------------
    // Scalars
    // ------------------------------------------------------------------

    /** Trimmed, whitespace-collapsed text ('' for anything not scalar). */
    public static function clean($value): string
    {
        if (!is_scalar($value)) {
            return '';
        }
        $text = preg_replace('/\s+/u', ' ', (string) $value);
        return trim($text === null ? (string) $value : $text);
    }

    /**
     * A comma- (or other separator-) delimited list as trimmed, non-empty,
     * de-duplicated strings, at most `$max` of them.
     *
     * @return list<string>
     */
    public static function listOf($value, string $separator = ',', int $max = 50): array
    {
        $out = [];
        foreach (explode($separator, self::clean($value)) as $item) {
            $item = trim($item);
            if ($item !== '' && !in_array($item, $out, true)) {
                $out[] = $item;
            }
            if (count($out) >= $max) {
                break;
            }
        }
        return $out;
    }

    /** True for an absolute http(s) URL with a host, no whitespace or control characters. */
    public static function isHttpUrl($value): bool
    {
        if (!is_string($value) || preg_match('#^https?://[^\s/?\#]+#i', $value) !== 1
            || preg_match('/[\x00-\x20\x7f]/', $value) === 1) {
            return false;
        }
        return is_string(parse_url($value, PHP_URL_HOST));
    }

    /**
     * An ISO 8601 date (`2024`, `2024-05`, `2024-05-17`) or date-time, as
     * schema.org and Google accept it, else null. A date-time keeps its
     * offset; a bare `Z` or none is read as UTC.
     */
    public static function isoDate($value): ?string
    {
        $value = self::clean($value);
        if (preg_match('/^\d{4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/', $value) === 1) {
            return $value;
        }
        if (preg_match('/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)(Z|[+-]\d{2}:?\d{2})?$/', $value, $m) === 1) {
            $zone = $m[3] ?? 'Z';
            if (strlen($zone) === 5) {
                $zone = substr($zone, 0, 3) . ':' . substr($zone, 3);
            }
            $time = strlen($m[2]) === 5 ? $m[2] . ':00' : $m[2];
            return self::isoDate($m[1]) === null ? null : $m[1] . 'T' . $time . $zone;
        }
        return null;
    }

    /** A Unix timestamp as an ISO 8601 UTC date-time, null for 0 or less. */
    public static function timestamp(int $time): ?string
    {
        return $time > 0 ? gmdate('c', $time) : null;
    }

    /** A BCP 47-shaped language tag (`en`, `de-DE`), else null. */
    public static function language($value): ?string
    {
        $value = str_replace('_', '-', self::clean($value));
        return preg_match('/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/', $value) === 1 ? $value : null;
    }

    /** Lower-case, dash-separated, URL-safe slug of any text. */
    public static function slug($value): string
    {
        $text = strtolower(self::clean($value));
        $text = preg_replace('/[^\p{L}\p{N}]+/u', '-', $text);
        return trim($text === null ? '' : $text, '-');
    }

    /**
     * The member of `$allowed` a value names, ignoring case and spacing
     * (`researchproject`, `Research Project`), else `$default`.
     *
     * @param list<string> $allowed
     */
    public static function oneOf($value, array $allowed, ?string $default = null): ?string
    {
        $needle = strtolower(preg_replace('/[\s_-]+/', '', self::clean($value)) ?? '');
        foreach ($allowed as $candidate) {
            if (strtolower($candidate) === $needle) {
                return $candidate;
            }
        }
        return $default;
    }

    /** Whether a boolean-ish attribute value is on ("", "true", "1", "yes", "on"). */
    public static function truthy($value, bool $default = true): bool
    {
        $value = strtolower(self::clean($value));
        if ($value === '') {
            return $default;
        }
        return preg_match('/^(?:true|1|yes|on)$/', $value) === 1;
    }

    // ------------------------------------------------------------------
    // Ids
    // ------------------------------------------------------------------

    /**
     * A node id inside the page: `<page>#/schema/<kind>/<slug>`. A path-like
     * fragment no authored element id (a heading, a tab, a figure) can take,
     * so graph ids never collide with each other or with page anchors.
     */
    public static function nodeId(string $pageUrl, string $kind, string $key): string
    {
        return $pageUrl . '#/schema/' . $kind . '/' . rawurlencode($key);
    }

    /** `{"@id": …}`, the reference form of a node. */
    public static function ref(string $id): array
    {
        return ['@id' => $id];
    }

    /** A bare reference (an array whose only key is `@id`). */
    public static function isRef($value): bool
    {
        return is_array($value) && count($value) === 1 && isset($value['@id']) && is_string($value['@id']);
    }

    // ------------------------------------------------------------------
    // Structured agents ("Name <url>; Name 2 <orcid>")
    // ------------------------------------------------------------------

    /**
     * Parses a list of people or organizations: `;`-separated, each
     * `Name`, `Name | https://…` or `Name | 0000-0002-1825-0097` (an ORCID
     * iD; `Name <…>` works from code). A BibTeX-style `{World Meteorological Organization}` and the
     * obvious institutional names are organizations. Returns one node per
     * agent, each with a stable `@id` (the ORCID URL when given, else a
     * page-scoped one).
     *
     * @return list<array<string, mixed>>
     */
    public static function agents($value, string $pageUrl, string $defaultType = 'Person', int $max = 30): array
    {
        $out = [];
        foreach (self::listOf($value, ';', $max) as $entry) {
            $url = null;
            // `Name | https://…` (a wiki attribute value cannot hold `<…>`:
            // it is stripped as markup), or `Name <https://…>` from code.
            if (preg_match('/^(.*?)\s*(?:\|\s*|<)([^<>|]+?)>?\s*$/u', $entry, $m) === 1 && trim($m[2]) !== '') {
                $entry = trim($m[1]);
                $url = trim($m[2]);
            }
            $name = trim($entry, " \t{}");
            if ($name === '') {
                continue;
            }
            $type = $defaultType;
            if ($defaultType === 'Person' && (preg_match('/^\{.*\}$/u', $entry) === 1 || self::looksOrganizational($name))) {
                $type = 'Organization';
            }
            $node = ['@type' => $type, 'name' => $name];
            $orcid = null;
            if ($url !== null) {
                $orcid = self::orcid($url);
                if ($orcid !== null) {
                    $node['sameAs'] = 'https://orcid.org/' . $orcid;
                } elseif (self::isHttpUrl($url)) {
                    $node['url'] = $url;
                }
            }
            if ($type === 'Person' && strpos($name, ',') !== false) {
                $parts = array_map('trim', explode(',', $name, 2));
                if ($parts[0] !== '' && $parts[1] !== '') {
                    $node['familyName'] = $parts[0];
                    $node['givenName'] = $parts[1];
                    $node['name'] = $parts[1] . ' ' . $parts[0];
                }
            }
            $node['@id'] = $orcid !== null
                ? 'https://orcid.org/' . $orcid
                : self::nodeId($pageUrl, strtolower($type) === 'person' ? 'person' : 'organization', self::slug($name) !== '' ? self::slug($name) : $name);
            $out[] = $node;
        }
        return $out;
    }

    /** An ORCID iD (`0000-0002-1825-0097`) from a bare iD or an orcid.org URL, else null. */
    public static function orcid(string $value): ?string
    {
        if (preg_match('#^(?:https?://orcid\.org/)?(\d{4}-\d{4}-\d{4}-\d{3}[\dX])$#i', trim($value), $m) === 1) {
            return strtoupper($m[1]);
        }
        return null;
    }

    /** Names that are organizations even without BibTeX braces. */
    private static function looksOrganizational(string $name): bool
    {
        return preg_match('/\b(?:university|universit(?:y|\x{00e4}t)|institute|institut|consortium|agency|organi[sz]ation|association|society|council|service|centre|center|laboratory|foundation|committee|group|team|collaboration|department|ministry|WMO|DWD|NOAA|NASA|ECMWF|DFG)\b/iu', $name) === 1;
    }

    /**
     * A schema.org `PropertyValue` for an identifier. A prefix names the
     * scheme (`GEPRIS 408011764`, `ror:03yrm5c26`, `doi:10.1/x`); a bare
     * value stays a plain string.
     *
     * @return array<string, mixed>|string
     */
    public static function identifier(string $value)
    {
        $value = self::clean($value);
        if (preg_match('/^(doi|ror|orcid|isni|grid|arxiv|pmid|isbn|issn|gepris|grant|wikidata)\s*[:\s]\s*(\S.*)$/i', $value, $m) === 1) {
            return ['@type' => 'PropertyValue', 'propertyID' => strlen($m[1]) <= 5 ? strtoupper($m[1]) : ucfirst(strtolower($m[1])), 'value' => trim($m[2])];
        }
        return $value;
    }

    /** Absolute DOI URL from a DOI, `doi:` form or doi.org URL; null when it is not one. */
    public static function doiUrl($value): ?string
    {
        $doi = preg_replace('#^(?:https?://(?:dx\.)?doi\.org/|doi:)#i', '', self::clean($value));
        if (!is_string($doi) || preg_match('#^10\.\d{4,9}/\S+$#', $doi) !== 1) {
            return null;
        }
        return 'https://doi.org/' . implode('/', array_map('rawurlencode', explode('/', $doi)));
    }

    /** The bare DOI (`10.1000/xyz`), or null. */
    public static function doi($value): ?string
    {
        $url = self::doiUrl($value);
        return $url === null ? null : rawurldecode(substr($url, strlen('https://doi.org/')));
    }

    /**
     * A licence as schema.org wants it: a URL stays one; an SPDX-like name
     * (`CC BY 4.0`, `CC-BY-SA-4.0`, `CC0`) is mapped to its deed URL;
     * anything else is statement text for `copyrightNotice`.
     *
     * @return array{url: ?string, text: ?string}
     */
    public static function license($value): array
    {
        $text = self::clean($value);
        if ($text === '') {
            return ['url' => null, 'text' => null];
        }
        if (self::isHttpUrl($text)) {
            return ['url' => $text, 'text' => null];
        }
        $norm = strtolower(preg_replace('/[\s_]+/', '-', $text) ?? $text);
        if (preg_match('/^cc0(?:-1\.0)?$/', $norm) === 1 || $norm === 'cc-zero' || $norm === 'public-domain-dedication') {
            return ['url' => 'https://creativecommons.org/publicdomain/zero/1.0/', 'text' => null];
        }
        if (preg_match('/^(?:cc-)?(by(?:-nc)?(?:-nd|-sa)?)(?:-(\d\.\d))?$/', $norm, $m) === 1) {
            return ['url' => 'https://creativecommons.org/licenses/' . $m[1] . '/' . ($m[2] ?? '4.0') . '/', 'text' => null];
        }
        if (preg_match('/^(?:mit|apache-2\.0|gpl-3\.0|bsd-3-clause|bsd-2-clause)$/', $norm) === 1) {
            return ['url' => 'https://spdx.org/licenses/' . ($norm === 'mit' ? 'MIT' : ($norm === 'apache-2.0' ? 'Apache-2.0' : ($norm === 'gpl-3.0' ? 'GPL-3.0-only' : ($norm === 'bsd-3-clause' ? 'BSD-3-Clause' : 'BSD-2-Clause')))) . '.html', 'text' => null];
        }
        return ['url' => null, 'text' => $text];
    }

    // ------------------------------------------------------------------
    // Images
    // ------------------------------------------------------------------

    /** The lower-case file extension of a URL or media id, also from `?media=ns:file.png`. */
    public static function imageExtension(string $url): string
    {
        $path = (string) parse_url($url, PHP_URL_PATH);
        $query = (string) parse_url($url, PHP_URL_QUERY);
        if ($query !== '') {
            parse_str($query, $params);
            if (is_string($params['media'] ?? null)) {
                $path = $params['media'];
            }
        }
        return strtolower(pathinfo(preg_replace('/[?#].*$/', '', $path) ?? $path, PATHINFO_EXTENSION));
    }

    /** Social crawlers' MIME type for an image URL, or null when they would not show it (SVG, AVIF, …). */
    public static function socialImageType(string $url): ?string
    {
        return self::SOCIAL_IMAGE_TYPES[self::imageExtension($url)] ?? null;
    }

    // ------------------------------------------------------------------
    // Graph
    // ------------------------------------------------------------------

    /**
     * Prunes a node: null, empty strings and empty arrays removed at every
     * depth (zero and false stay), lists re-indexed.
     *
     * @param mixed $value
     * @return mixed
     */
    public static function prune($value)
    {
        if (!is_array($value)) {
            return is_string($value) ? trim($value) : $value;
        }
        $out = [];
        $isList = array_keys($value) === range(0, count($value) - 1);
        foreach ($value as $key => $item) {
            $item = self::prune($item);
            if ($item === null || $item === '' || $item === []) {
                continue;
            }
            if ($isList) {
                $out[] = $item;
            } else {
                $out[$key] = $item;
            }
        }
        return $out;
    }

    /**
     * Merges two nodes sharing an `@id`: keys only one has are kept; a key
     * both have keeps the first value, except lists, which are united.
     *
     * @param array<string, mixed> $a
     * @param array<string, mixed> $b
     * @return array<string, mixed>
     */
    public static function mergeNodes(array $a, array $b): array
    {
        foreach ($b as $key => $value) {
            if (!array_key_exists($key, $a) || $a[$key] === null || $a[$key] === '' || $a[$key] === []) {
                $a[$key] = $value;
                continue;
            }
            if ($key === '@type' && $a[$key] !== $value) {
                $types = array_values(array_unique(array_merge((array) $a[$key], (array) $value)));
                if (count($types) > 1) {
                    // A generic type adds nothing next to a specific one.
                    $types = array_values(array_diff($types, ['CreativeWork', 'Thing']));
                }
                $a[$key] = count($types) === 1 ? $types[0] : $types;
                continue;
            }
            if (is_array($a[$key]) && is_array($value) && array_keys($a[$key]) === range(0, count($a[$key]) - 1)
                && array_keys($value) === range(0, count($value) - 1)) {
                foreach ($value as $item) {
                    $present = false;
                    foreach ($a[$key] as $existing) {
                        if ($existing == $item) {
                            $present = true;
                            break;
                        }
                    }
                    if (!$present) {
                        $a[$key][] = $item;
                    }
                }
            }
        }
        return $a;
    }

    /**
     * The conventional property order: context, type, id, then the rest as
     * written - readable output, stable diffs.
     *
     * @param array<string, mixed> $node
     * @return array<string, mixed>
     */
    public static function orderKeys(array $node): array
    {
        $out = [];
        foreach (['@context', '@type', '@id'] as $key) {
            if (isset($node[$key])) {
                $out[$key] = $node[$key];
            }
        }
        foreach ($node as $key => $value) {
            if (!isset($out[$key])) {
                $out[$key] = $value;
            }
        }
        return $out;
    }

    /**
     * The nodes of a finished graph, validated and cross-checked:
     *
     *  - values that must be URLs, dates or language tags and are not are
     *    removed (never emitted half-valid);
     *  - nodes missing what their type requires are dropped, or - a Dataset
     *    without a description - downgraded to a plain CreativeWork;
     *  - references to nodes that do not exist are removed;
     *  - `@id`s are unique (duplicates were merged on `add`).
     *
     * @param array<string, array<string, mixed>> $nodes by `@id`
     * @param list<string> $problems out: what was removed and why (debugging)
     * @return list<array<string, mixed>>
     */
    public static function validate(array $nodes, array &$problems = []): array
    {
        $clean = [];
        foreach ($nodes as $id => $node) {
            $node = self::sanitize(self::prune($node), (string) $id, $problems);
            $node = self::requireProperties($node, (string) $id, $problems);
            if ($node !== null) {
                $clean[$id] = $node;
            }
        }
        // Nodes are dropped before references are checked, and references
        // removed afterwards can empty a node (a list of only dangling refs).
        for ($pass = 0; $pass < 2; $pass++) {
            foreach ($clean as $id => $node) {
                $node = self::prune(self::dropDanglingRefs($node, $clean, (string) $id, $problems));
                $node = self::requireProperties($node, (string) $id, $problems);
                if ($node === null) {
                    unset($clean[$id]);
                } else {
                    $clean[$id] = $node;
                }
            }
        }
        return array_values(array_map([self::class, 'orderKeys'], $clean));
    }

    /**
     * @param array<string, mixed> $node
     * @param list<string> $problems
     * @return array<string, mixed>
     */
    private static function sanitize(array $node, string $id, array &$problems): array
    {
        foreach ($node as $key => $value) {
            if (is_array($value)) {
                if ($key === 'sameAs' || $key === 'image' || $key === 'logo') {
                    // A list of URLs (or objects, for image/logo).
                    $kept = [];
                    $wasList = array_keys($value) === range(0, count($value) - 1);
                    $items = $wasList ? $value : [$value];
                    foreach ($items as $item) {
                        if (is_string($item)) {
                            if (self::isHttpUrl($item)) {
                                $kept[] = $item;
                            } else {
                                $problems[] = $id . ': ' . $key . ' is not an absolute URL: ' . $item;
                            }
                        } elseif (is_array($item)) {
                            $kept[] = self::sanitize($item, $id . '/' . $key, $problems);
                        }
                    }
                    $node[$key] = $kept === [] ? null : (count($kept) === 1 && (!$wasList || !is_array($kept[0])) ? $kept[0] : $kept);
                    continue;
                }
                if (array_keys($value) === range(0, count($value) - 1)) {
                    $node[$key] = array_map(static function ($item) use ($id, $key, &$problems) {
                        return is_array($item) ? self::sanitize($item, $id . '/' . $key, $problems) : $item;
                    }, $value);
                } else {
                    $node[$key] = self::sanitize($value, $id . '/' . $key, $problems);
                }
                continue;
            }
            if (!is_string($value)) {
                continue;
            }
            if (in_array($key, self::URL_KEYS, true) && !self::isHttpUrl($value)) {
                $problems[] = $id . ': ' . $key . ' is not an absolute URL: ' . $value;
                $node[$key] = null;
            } elseif (in_array($key, self::DATE_KEYS, true) && self::isoDate($value) === null) {
                $problems[] = $id . ': ' . $key . ' is not an ISO 8601 date: ' . $value;
                $node[$key] = null;
            } elseif ($key === 'inLanguage' && self::language($value) === null) {
                $problems[] = $id . ': inLanguage is not a language tag: ' . $value;
                $node[$key] = null;
            } elseif ($key === '@id' && !self::isHttpUrl($value)) {
                $problems[] = 'a node @id is not an absolute URL: ' . $value;
                $node[$key] = null;
            }
        }
        return self::prune($node);
    }

    /**
     * What each type must carry to be worth emitting; null drops the node.
     *
     * @param array<string, mixed> $node
     * @param list<string> $problems
     * @return array<string, mixed>|null
     */
    private static function requireProperties(?array $node, string $id, array &$problems): ?array
    {
        if ($node === null || !isset($node['@type'])) {
            return null;
        }
        $types = (array) $node['@type'];
        $type = (string) $types[0];
        $has = static function (string ...$keys) use ($node): bool {
            foreach ($keys as $key) {
                if (isset($node[$key]) && $node[$key] !== '' && $node[$key] !== []) {
                    return true;
                }
            }
            return false;
        };
        $reject = static function (string $why) use ($id, $type, &$problems): ?array {
            $problems[] = $type . ' ' . $id . ' dropped: ' . $why;
            return null;
        };
        if ($type === 'ImageObject') {
            return $has('contentUrl') ? $node : $reject('no contentUrl');
        }
        if ($type === 'WebSite') {
            return $has('name', 'url') ? $node : $reject('no name or url');
        }
        if (in_array($type, self::PAGE_TYPES, true)) {
            return $has('url') ? $node : $reject('no url');
        }
        if (in_array($type, self::ORGANIZATION_TYPES, true) || $type === 'Person') {
            return $has('name') ? $node : $reject('no name');
        }
        if ($type === 'Dataset') {
            if (!$has('name')) {
                return $reject('no name');
            }
            if (!$has('description')) {
                $problems[] = 'Dataset ' . $id . ' has no description: downgraded to CreativeWork';
                $node['@type'] = 'CreativeWork';
            }
            return $node;
        }
        if (in_array($type, self::WORK_TYPES, true) || $type === 'ImageGallery' || $type === 'Table' || $type === 'WebPageElement') {
            return $has('name', 'headline', 'url', 'associatedMedia') ? $node : $reject('no name');
        }
        if ($type === 'ItemList') {
            return $has('itemListElement') ? $node : $reject('no items');
        }
        if ($type === 'BreadcrumbList') {
            $items = $node['itemListElement'] ?? [];
            return is_array($items) && count($items) >= 2 ? $node : $reject('fewer than two items');
        }
        if ($type === 'MonetaryGrant') {
            return $has('identifier', 'funder', 'name') ? $node : $reject('no identifier or funder');
        }
        return $node;
    }

    /**
     * @param mixed $value
     * @param array<string, array<string, mixed>> $nodes
     * @param list<string> $problems
     * @return mixed
     */
    private static function dropDanglingRefs($value, array $nodes, string $owner, array &$problems)
    {
        if (!is_array($value)) {
            return $value;
        }
        if (self::isRef($value)) {
            if (isset($nodes[$value['@id']])) {
                return $value;
            }
            $problems[] = $owner . ': reference to a missing node ' . $value['@id'];
            return null;
        }
        // A list stays a list when entries are removed (no sparse keys).
        $isList = $value === [] || array_keys($value) === range(0, count($value) - 1);
        $out = [];
        foreach ($value as $key => $item) {
            $item = self::dropDanglingRefs($item, $nodes, $owner, $problems);
            if ($item !== null) {
                $out[$key] = $item;
            }
        }
        return $isList ? array_values($out) : $out;
    }

    /** The JSON-LD text of a graph: `</script>`-proof, never silently dropped. */
    public static function encode(array $data): ?string
    {
        $flags = JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE;
        if (defined('JSON_INVALID_UTF8_SUBSTITUTE')) {
            $flags |= JSON_INVALID_UTF8_SUBSTITUTE;
        }
        $json = json_encode($data, $flags);
        return is_string($json) ? $json : null;
    }

    // ------------------------------------------------------------------
    // Head tags
    // ------------------------------------------------------------------

    /**
     * Open Graph, Twitter and article tags for a page, as ordered
     * `[attribute, key, value]` triples - the caller writes each into the
     * head unless a template or plugin already did (keys in
     * {@see self::repeatableKeys()} may repeat).
     *
     * `$facts`: url, title, description, siteName, locale, localeAlternate[],
     * type (website|article|profile), image {url, secureUrl?, width?,
     * height?, alt?, isLogo?}, published, modified, tags[], authors[] (profile
     * URLs), twitter {card?, site?, creator?}.
     *
     * @param array<string, mixed> $facts
     * @return list<array{0: string, 1: string, 2: string}>
     */
    public static function socialTags(array $facts): array
    {
        $tags = [];
        $add = static function (string $attr, string $key, $value) use (&$tags): void {
            $value = self::clean($value);
            if ($value !== '') {
                $tags[] = [$attr, $key, $value];
            }
        };
        $type = in_array($facts['type'] ?? '', ['website', 'article', 'profile'], true) ? $facts['type'] : 'article';
        $add('property', 'og:type', $type);
        $add('property', 'og:url', $facts['url'] ?? '');
        $add('property', 'og:title', $facts['title'] ?? '');
        $add('property', 'og:description', $facts['description'] ?? '');
        $add('property', 'og:site_name', $facts['siteName'] ?? '');
        $add('property', 'og:locale', $facts['locale'] ?? '');
        foreach ((array) ($facts['localeAlternate'] ?? []) as $locale) {
            $add('property', 'og:locale:alternate', $locale);
        }
        $image = is_array($facts['image'] ?? null) ? $facts['image'] : null;
        if ($image !== null && self::isHttpUrl($image['url'] ?? null)) {
            $add('property', 'og:image', $image['url']);
            if (stripos($image['url'], 'https://') === 0) {
                $add('property', 'og:image:secure_url', $image['url']);
            }
            $mime = self::socialImageType($image['url']);
            $add('property', 'og:image:type', $mime);
            if (!empty($image['width']) && !empty($image['height'])) {
                $add('property', 'og:image:width', (string) (int) $image['width']);
                $add('property', 'og:image:height', (string) (int) $image['height']);
            }
            $add('property', 'og:image:alt', $image['alt'] ?? '');
            $add('name', 'twitter:image', $image['url']);
            $add('name', 'twitter:image:alt', $image['alt'] ?? '');
        }
        if ($type === 'article') {
            $add('property', 'article:published_time', $facts['published'] ?? '');
            $add('property', 'article:modified_time', $facts['modified'] ?? '');
            foreach (array_slice((array) ($facts['authors'] ?? []), 0, 10) as $author) {
                if (self::isHttpUrl($author)) {
                    $add('property', 'article:author', $author);
                }
            }
            foreach (array_slice((array) ($facts['tags'] ?? []), 0, 10) as $tag) {
                $add('property', 'article:tag', $tag);
            }
        }
        if (!empty($facts['modified'])) {
            $add('property', 'og:updated_time', $facts['modified']);
        }
        $twitter = is_array($facts['twitter'] ?? null) ? $facts['twitter'] : [];
        $large = $image !== null && empty($image['isLogo']) && (empty($image['width']) || (int) $image['width'] >= 300);
        $card = in_array($twitter['card'] ?? '', ['summary', 'summary_large_image'], true) ? $twitter['card'] : ($large ? 'summary_large_image' : 'summary');
        $add('name', 'twitter:card', $card);
        $add('name', 'twitter:title', $facts['title'] ?? '');
        $add('name', 'twitter:description', $facts['description'] ?? '');
        $site = self::twitterHandle($twitter['site'] ?? '');
        $creator = self::twitterHandle($twitter['creator'] ?? '');
        $add('name', 'twitter:site', $site);
        $add('name', 'twitter:creator', $creator);
        return $tags;
    }

    /** `@handle` from `handle`, `@handle` or a twitter.com / x.com URL; '' for anything else. */
    public static function twitterHandle($value): string
    {
        $value = self::clean($value);
        if (preg_match('#^(?:https?://(?:www\.)?(?:twitter|x)\.com/)?@?([A-Za-z0-9_]{1,15})/?$#', $value, $m) === 1) {
            return '@' . $m[1];
        }
        return '';
    }

    /** Head tag keys that legitimately occur more than once. */
    public static function repeatableKeys(): array
    {
        return ['og:locale:alternate', 'article:tag', 'article:author', 'citation_author', 'citation_reference', 'citation_keywords'];
    }

    /**
     * Google Scholar (Highwire Press) `citation_*` tags for a scholarly page
     * - what Scholar needs to index it as a paper - or [] when the minimum
     * (title, an author, a publication date) is missing: Scholar ignores
     * incomplete sets, so none are written.
     *
     * `$paper`: title, authors[], date (ISO), doi, journal, volume, issue,
     * firstpage, lastpage, abstractUrl, pdfUrl, language, keywords[],
     * references[] (each: title, authors[], date, journal, volume, issue,
     * firstpage, lastpage, doi).
     *
     * @param array<string, mixed> $paper
     * @return list<array{0: string, 1: string, 2: string}>
     */
    public static function scholarTags(array $paper): array
    {
        $authors = array_values(array_filter(array_map([self::class, 'clean'], (array) ($paper['authors'] ?? [])), 'strlen'));
        $date = self::scholarDate($paper['date'] ?? '');
        $title = self::clean($paper['title'] ?? '');
        if ($title === '' || $authors === [] || $date === null) {
            return [];
        }
        $tags = [['name', 'citation_title', $title]];
        foreach ($authors as $author) {
            $tags[] = ['name', 'citation_author', $author];
        }
        $tags[] = ['name', 'citation_publication_date', $date];
        $map = ['journal' => 'citation_journal_title', 'volume' => 'citation_volume', 'issue' => 'citation_issue', 'firstpage' => 'citation_firstpage', 'lastpage' => 'citation_lastpage', 'doi' => 'citation_doi', 'abstractUrl' => 'citation_abstract_html_url', 'pdfUrl' => 'citation_pdf_url', 'language' => 'citation_language'];
        foreach ($map as $key => $name) {
            $value = self::clean($paper[$key] ?? '');
            if ($value !== '') {
                $tags[] = ['name', $name, $value];
            }
        }
        $keywords = array_values(array_filter(array_map([self::class, 'clean'], (array) ($paper['keywords'] ?? [])), 'strlen'));
        if ($keywords !== []) {
            $tags[] = ['name', 'citation_keywords', implode('; ', array_slice($keywords, 0, 20))];
        }
        foreach (array_slice((array) ($paper['references'] ?? []), 0, 200) as $reference) {
            if (!is_array($reference) || self::clean($reference['title'] ?? '') === '') {
                continue;
            }
            $parts = ['citation_title=' . self::scholarText($reference['title'])];
            foreach ((array) ($reference['authors'] ?? []) as $author) {
                $parts[] = 'citation_author=' . self::scholarText($author);
            }
            $referenceDate = self::scholarDate($reference['date'] ?? '');
            if ($referenceDate !== null) {
                $parts[] = 'citation_publication_date=' . $referenceDate;
            }
            foreach (['journal' => 'citation_journal_title', 'volume' => 'citation_volume', 'issue' => 'citation_issue', 'firstpage' => 'citation_firstpage', 'lastpage' => 'citation_lastpage', 'doi' => 'citation_doi'] as $key => $name) {
                if (self::clean($reference[$key] ?? '') !== '') {
                    $parts[] = $name . '=' . self::scholarText($reference[$key]);
                }
            }
            $tags[] = ['name', 'citation_reference', implode('; ', $parts)];
        }
        return $tags;
    }

    /** Scholar's date form: `YYYY/MM/DD`, `YYYY/MM` or `YYYY`. */
    private static function scholarDate($value): ?string
    {
        $iso = self::isoDate($value);
        if ($iso === null) {
            return null;
        }
        return str_replace('-', '/', substr($iso, 0, 10));
    }

    /** A value inside a `citation_reference` string: the `;` separator is not allowed in it. */
    private static function scholarText($value): string
    {
        return trim(str_replace(';', ',', self::clean($value)));
    }
}

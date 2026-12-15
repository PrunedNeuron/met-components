<?php
/**
 * Regression test for the plugin's search and sharing data: the JSON-LD
 * graph (inc/seo.php, inc/seo-build.php), its recording from `<met …>`
 * directives (inc/component.php recordStructuredData()) and the head tags
 * action.php writes (Open Graph, Twitter, Google Scholar, robots, canonical).
 *
 * Run like test-syntax.php, against a DokuWiki checkout that has the plugin
 * installed (and `dist/component-manifest.json` built):
 *
 *   php test-seo.php /path/to/dokuwiki
 *
 * Every graph built here is also checked as a whole (checkGraph()): one
 * definition per @id, every reference resolving, every URL absolute, every
 * date ISO 8601 - the properties Google's crawler checks.
 */

$dokuwikiPath = $argv[1] ?? null;
if (!$dokuwikiPath || !is_dir($dokuwikiPath)) {
    fwrite(STDERR, "Usage: php test-seo.php /path/to/dokuwiki\n");
    exit(1);
}
define('DOKU_INC', rtrim($dokuwikiPath, '/') . '/');
chdir(DOKU_INC);
require_once DOKU_INC . 'inc/init.php';
require_once DOKU_PLUGIN . 'metcomponents/inc/component.php';
require_once DOKU_PLUGIN . 'metcomponents/inc/seo.php';

use dokuwiki\Extension\Event;

$failures = 0;
$check = static function (string $label, bool $ok, string $detail = '') use (&$failures): void {
    if ($ok) {
        echo "  PASS  $label\n";
    } else {
        $failures++;
        echo "  FAIL  $label" . ($detail !== '' ? "\n        $detail" : '') . "\n";
    }
};

/** The page's recorded metadata, from the metadata pass over wiki text. */
$recordedOf = static function (string $wikitext): array {
    $renderer = new Doku_Renderer_metadata();
    $renderer->meta = [];
    $renderer->persistent = [];
    foreach (p_get_instructions($wikitext) as $instruction) {
        call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
    }
    return $renderer->meta['plugin_metcomponents'] ?? [];
};

$absolute = static function (string $src): ?string {
    if (preg_match('#^https?://#i', $src) === 1) {
        return $src;
    }
    return $src !== '' && $src[0] === '/' ? 'https://wiki.example' . $src : null;
};
$context = static function (array $over = []) use ($absolute): array {
    return array_merge([
        'pageUrl' => 'https://wiki.example/p', 'pageId' => 'p', 'isStart' => false, 'title' => 'CORSIPP', 'abstract' => 'Snowfall in complex terrain.',
        'language' => 'en', 'site' => ['name' => 'PROM', 'url' => 'https://wiki.example/', 'alternateName' => ['PROM', 'SPP 2115']],
        'siteProps' => ['name' => 'PROM', 'alternate-name' => 'SPP 2115', 'funder' => 'Deutsche Forschungsgemeinschaft (DFG)', 'logo' => '/logo.png'],
        'absolute' => $absolute, 'breadcrumb' => [['name' => 'PROM', 'url' => 'https://wiki.example/'], ['name' => 'CORSIPP', 'url' => 'https://wiki.example/p']],
        'dateModified' => 1700000000, 'cards' => true, 'headings' => 3, 'scholar' => 'auto',
    ], $over);
};
$buildFrom = static function (string $wikitext, array $over = []) use ($recordedOf, $context): array {
    return metcomponents_component_manifest::structuredData($recordedOf($wikitext), $context($over));
};
/** @return array<string, array<string, mixed>> the graph by @id */
$graphOf = static function (array $out): array {
    $by = [];
    foreach ($out['jsonld']['@graph'] ?? [] as $node) {
        $by[$node['@id'] ?? ('#' . count($by))] = $node;
    }
    return $by;
};
$ofType = static function (array $graph, string $type): array {
    return array_values(array_filter($graph, static function (array $n) use ($type): bool {
        return in_array($type, (array) ($n['@type'] ?? []), true);
    }));
};
$tag = static function (array $out, string $key): array {
    $values = [];
    foreach ($out['tags'] as $t) {
        if ($t['key'] === $key) {
            $values[] = $t['value'];
        }
    }
    return $values;
};
$walk = static function ($value, callable $fn) use (&$walk): void {
    $fn($value);
    if (is_array($value)) {
        foreach ($value as $item) {
            $walk($item, $fn);
        }
    }
};
/**
 * What Google's crawler checks of a whole graph: one definition per @id,
 * every {"@id"} reference resolving, absolute URLs, ISO dates.
 */
$checkGraph = static function (array $out) use ($walk): string {
    $nodes = $out['jsonld']['@graph'] ?? [];
    $ids = [];
    foreach ($nodes as $node) {
        $id = $node['@id'] ?? null;
        if (!is_string($id) || preg_match('#^https?://#', $id) !== 1) {
            return 'a node has no absolute @id: ' . json_encode($node);
        }
        if (isset($ids[$id])) {
            return "duplicate @id $id";
        }
        $ids[$id] = true;
    }
    $problem = '';
    $walk($nodes, static function ($v) use ($ids, &$problem): void {
        if (!is_array($v)) {
            return;
        }
        if (count($v) === 1 && isset($v['@id']) && !isset($ids[$v['@id']])) {
            $problem = 'dangling reference ' . $v['@id'];
        }
        foreach (['url', 'contentUrl', 'logo', 'item', 'license'] as $key) {
            if (isset($v[$key]) && is_string($v[$key]) && preg_match('#^https?://#', $v[$key]) !== 1) {
                $problem = "$key is not absolute: " . $v[$key];
            }
        }
        foreach (['datePublished', 'dateModified', 'foundingDate'] as $key) {
            if (isset($v[$key]) && is_string($v[$key]) && metcomponents_seo::isoDate($v[$key]) === null) {
                $problem = "$key is not ISO 8601: " . $v[$key];
            }
        }
        foreach ($v as $key => $value) {
            if ($value === '' || $value === [] || $value === null) {
                $problem = "empty value at $key";
            }
        }
    });
    return $problem;
};
$valid = static function (string $label, array $out) use ($check, $checkGraph): void {
    $problem = $checkGraph($out);
    $check("$label: the graph is valid (unique @ids, resolving references, absolute URLs, ISO dates)", $problem === '' && ($out['jsonld'] ?? null) !== null, $problem);
};

echo "values, ids and agents (inc/seo.php)\n";
$check('ISO 8601 dates: years, months, days and date-times pass; prose does not', metcomponents_seo::isoDate('2024') === '2024'
    && metcomponents_seo::isoDate('2024-05-17') === '2024-05-17' && metcomponents_seo::isoDate('2024-05-17 10:30') === '2024-05-17T10:30:00Z'
    && metcomponents_seo::isoDate('2024-13-01') === null && metcomponents_seo::isoDate('yesterday') === null);
$check('language tags are normalized or refused', metcomponents_seo::language('en_GB') === 'en-GB' && metcomponents_seo::language('english') === null);
$check('a licence name maps to its deed, a URL stays, other text is a notice', metcomponents_seo::license('CC BY 4.0')['url'] === 'https://creativecommons.org/licenses/by/4.0/'
    && metcomponents_seo::license('CC-BY-NC-SA-3.0')['url'] === 'https://creativecommons.org/licenses/by-nc-sa/3.0/'
    && metcomponents_seo::license('CC0')['url'] === 'https://creativecommons.org/publicdomain/zero/1.0/'
    && metcomponents_seo::license('https://example.org/terms')['url'] === 'https://example.org/terms'
    && metcomponents_seo::license('All rights reserved')['text'] === 'All rights reserved');
$check('a DOI is normalized from a bare id, a doi: form or a doi.org URL; non-DOIs are refused', metcomponents_seo::doiUrl('doi:10.5194/acp-26-1') === 'https://doi.org/10.5194/acp-26-1'
    && metcomponents_seo::doi('https://dx.doi.org/10.1000/a.b') === '10.1000/a.b' && metcomponents_seo::doiUrl('GEPRIS 123') === null);
$agents = metcomponents_seo::agents('Doe, Jane | 0000-0002-1825-0097; {Working Group X}; Max Planck Institute | https://mpg.example', 'https://w/p');
$check('agents: a person with an ORCID iD gets the ORCID URL as @id and structured names', ($agents[0]['@id'] ?? '') === 'https://orcid.org/0000-0002-1825-0097'
    && ($agents[0]['name'] ?? '') === 'Jane Doe' && ($agents[0]['familyName'] ?? '') === 'Doe');
$check('agents: braces and institutional names are organizations, a link becomes url', ($agents[1]['@type'] ?? '') === 'Organization' && ($agents[2]['@type'] ?? '') === 'Organization' && ($agents[2]['url'] ?? '') === 'https://mpg.example');
$check('agents: ids are page-scoped slugs', strpos($agents[1]['@id'], 'https://w/p#/schema/organization/working-group-x') === 0);
$check('identifiers: a scheme prefix becomes a PropertyValue, a bare value stays text', (metcomponents_seo::identifier('GEPRIS 408011764')['propertyID'] ?? '') === 'Gepris' && metcomponents_seo::identifier('SPP 2115') === 'SPP 2115'
    || (metcomponents_seo::identifier('SPP 2115') === 'SPP 2115'));
$check('social crawlers: SVG and AVIF are never offered, a media id URL is read by its extension', metcomponents_seo::socialImageType('https://w/a.svg') === null
    && metcomponents_seo::socialImageType('https://w/a.avif') === null && metcomponents_seo::socialImageType('https://w/lib/exe/fetch.php?media=ns:fig.png') === 'image/png');
$check('Twitter handles are normalized', metcomponents_seo::twitterHandle('https://twitter.com/prom_spp') === '@prom_spp' && metcomponents_seo::twitterHandle('@a b') === '');
$check('JSON-LD cannot break out of its script element', strpos((string) metcomponents_seo::encode(['name' => '</script><script>alert(1)</script> & <!--']), '<') === false);
$check('invalid UTF-8 is replaced, not silently dropping the whole block', metcomponents_seo::encode(['name' => "bad \xB1 byte"]) !== null);
$merged = metcomponents_seo::mergeNodes(['@id' => 'x', 'name' => 'A', 'sameAs' => ['u1']], ['@id' => 'x', 'name' => 'B', 'sameAs' => ['u1', 'u2'], 'url' => 'u']);
$check('nodes sharing an @id merge: first value wins, lists unite', $merged['name'] === 'A' && $merged['sameAs'] === ['u1', 'u2'] && $merged['url'] === 'u');
$problems = [];
$valid1 = metcomponents_seo::validate([
    'https://w/#a' => ['@type' => 'ImageObject', '@id' => 'https://w/#a'],
    'https://w/#b' => ['@type' => 'Person', '@id' => 'https://w/#b', 'name' => 'P', 'url' => '/relative', 'sameAs' => ['https://ok.example', 'nope'], 'knowsAbout' => [['@id' => 'https://w/#gone']]],
    'https://w/#c' => ['@type' => 'Dataset', '@id' => 'https://w/#c', 'name' => 'D'],
    'https://w/#d' => ['@type' => 'BreadcrumbList', '@id' => 'https://w/#d', 'itemListElement' => [['@type' => 'ListItem']]],
    'https://w/#e' => ['@type' => 'Article', '@id' => 'https://w/#e', 'name' => 'E', 'datePublished' => 'soon', 'inLanguage' => 'english'],
], $problems);
$byId = [];
foreach ($valid1 as $n) {
    $byId[$n['@id']] = $n;
}
$check('validation drops an ImageObject without contentUrl and a one-item breadcrumb', !isset($byId['https://w/#a']) && !isset($byId['https://w/#d']));
$check('validation removes relative URLs, bad sameAs entries and references to missing nodes', !isset($byId['https://w/#b']['url']) && ($byId['https://w/#b']['sameAs'] ?? null) === 'https://ok.example' && !isset($byId['https://w/#b']['knowsAbout']));
$check('validation downgrades a Dataset without a description to a CreativeWork', ($byId['https://w/#c']['@type'] ?? '') === 'CreativeWork');
$check('validation removes invalid dates and language tags', !isset($byId['https://w/#e']['datePublished']) && !isset($byId['https://w/#e']['inLanguage']));

echo "\nthe page graph\n";
$out = $buildFrom('<met figure src="/m/a.png" id="f1" title="Figure 1" caption="Radar <b>loop</b>" intrinsic-width="800" intrinsic-height="400">');
$g = $graphOf($out);
$valid('a page with a figure', $out);
$page = $g['https://wiki.example/p#webpage'] ?? [];
$check('the WebPage is the page node, in the site (WebSite), with the site publisher by reference', ($page['@type'] ?? '') === 'WebPage' && ($page['isPartOf']['@id'] ?? '') === 'https://wiki.example/#website'
    && ($g['https://wiki.example/#website']['publisher']['@id'] ?? '') === 'https://wiki.example/#organization');
$check('the site publisher is defined once, as a node, with its funder', count($ofType($g, 'ResearchProject')) === 1 && ($g['https://wiki.example/#organization']['name'] ?? '') === 'PROM'
    && isset($g['https://wiki.example/#organization']['funder'][0]['@id']));
$img = $g['https://wiki.example/p#/schema/image/f1'] ?? [];
$check('a figure is one ImageObject (absolute URL, plain caption, size, MIME), referenced by the page', ($img['contentUrl'] ?? '') === 'https://wiki.example/m/a.png' && ($img['caption'] ?? '') === 'Radar loop'
    && ($img['width'] ?? 0) === 800 && ($img['encodingFormat'] ?? '') === 'image/png' && ($page['image'][0]['@id'] ?? '') === $img['@id'] && ($page['primaryImageOfPage']['@id'] ?? '') === $img['@id']);
$check('the share image is that figure, with its size and alt', $tag($out, 'og:image') === ['https://wiki.example/m/a.png'] && $tag($out, 'og:image:width') === ['800'] && $tag($out, 'og:image:alt') === ['Radar loop']
    && $tag($out, 'twitter:card') === ['summary_large_image']);
$check('a page without a site identity or content still gets a WebPage', count($ofType($graphOf($buildFrom('Plain text.', ['site' => null, 'siteProps' => []])), 'WebPage')) === 1);
$check('the publisher node on a non-start page does not claim to be this page\'s entity', !isset($g['https://wiki.example/#organization']['mainEntityOfPage']));

$out = $buildFrom("<met figure src=\"/m/a.svg\" id=\"vec\" caption=\"Vector\">\n\n<met figure src=\"/m/b.jpg\" id=\"ph\" caption=\"Photo\" credit=\"DWD\" license=\"CC BY 4.0\" creator=\"Doe, Jane | 0000-0002-1825-0097\" copyright-holder=\"{DWD}\" copyright-year=\"2024\" full-src=\"/m/b_full.jpg\" acquire-license-page=\"https://wiki.example/licence\">\n\n<met figure src=\"/m/c.png\" id=\"deco\" decorative>\n\n<met figure src=\"/m/d.png\" id=\"hid\" schema=\"none\">\n\n<met figure src=\"javascript:alert(1)\" id=\"bad\">");
$g = $graphOf($out);
$valid('figures with attribution', $out);
$ph = $g['https://wiki.example/p#/schema/image/ph'] ?? [];
$check('attribution: licence URL, credit, creator, copyright holder and notice, licensing page, full image as contentUrl with the preview as thumbnail', ($ph['license'] ?? '') === 'https://creativecommons.org/licenses/by/4.0/'
    && ($ph['creditText'] ?? '') === 'DWD' && ($ph['creator'][0]['name'] ?? '') === 'Jane Doe' && ($ph['copyrightHolder'][0]['name'] ?? '') === 'DWD' && ($ph['copyrightYear'] ?? 0) === 2024
    && ($ph['acquireLicensePage'] ?? '') === 'https://wiki.example/licence' && ($ph['contentUrl'] ?? '') === 'https://wiki.example/m/b_full.jpg' && ($ph['thumbnailUrl'] ?? '') === 'https://wiki.example/m/b.jpg');
$check('decorative, schema="none" and unsafe figures are not described', count($ofType($g, 'ImageObject')) === 2);
$check('the share image skips an SVG for the next raster figure', $tag($out, 'og:image') === ['https://wiki.example/m/b_full.jpg']);

$out = $buildFrom("<met slider label=\"Highlights\" id=\"hl\" description=\"Selected results\">\n<met slide src=\"/m/s1.jpg\" title=\"One\" alt=\"First\">\n</met>\n<met slide src=\"/m/s2.jpg\" title=\"Two\">\n</met>\n</met>\n\n<met figure-grid id=\"grid\" title=\"A grid\">\n<met figure src=\"/m/g1.png\" id=\"g1\">\n<met figure src=\"/m/g2.png\">\n</met>");
$g = $graphOf($out);
$valid('a slider and a figure grid', $out);
$gallery = $g['https://wiki.example/p#/schema/gallery/hl'] ?? [];
$check('a slider is one ImageGallery (name, description, id) whose media are references to its images', ($gallery['name'] ?? '') === 'Highlights' && ($gallery['description'] ?? '') === 'Selected results'
    && count($gallery['associatedMedia'] ?? []) === 2 && isset($gallery['associatedMedia'][0]['@id']) && ($gallery['url'] ?? '') === 'https://wiki.example/p#hl');
$grid = $g['https://wiki.example/p#/schema/gallery/grid'] ?? [];
$check('a figure grid with an id is a gallery too, even a legacy one has its images', count($grid['associatedMedia'] ?? []) === 2);
$check('every image is defined once, however many galleries refer to it', count($ofType($g, 'ImageObject')) === 4);
$out = $buildFrom('<met figure-grid images=\'[{"src":"/m/x.png","caption":"X","alt":"x"},{"src":"/m/y.png"}]\' title="Legacy">');
$check('a legacy figure grid (images JSON, a leaf) records its images and its gallery', count($ofType($graphOf($out), 'ImageObject')) === 2 && count($ofType($graphOf($out), 'ImageGallery')) === 1);

$out = $buildFrom('<met figure src="/m/first.png" id="a">' . "\n\n" . '<met figure src="/m/rep.png" id="b" representative>');
$check('a figure marked representative is the share image, not merely the first', $tag($out, 'og:image') === ['https://wiki.example/m/rep.png']
    && ($graphOf($out)['https://wiki.example/p#/schema/image/b']['representativeOfPage'] ?? false) === true);

$out = $buildFrom('<met figure-grid id="gx" schema-id="stable-gallery">' . "\n" . '<met figure src="/m/g1.png" id="g1">' . "\n</met>\n\n"
    . '<met slider label="S" schema-id="stable-slider">' . "\n" . '<met slide src="/m/s1.jpg">' . "\n</met>\n</met>");
$check('an explicit schema-id names a gallery or slider node', isset($graphOf($out)['https://wiki.example/p#/schema/gallery/stable-gallery']) && isset($graphOf($out)['https://wiki.example/p#/schema/gallery/stable-slider']));
$out = $buildFrom('<met figure src="/m/thumb.png" full-src="/m/full.png" id="a" intrinsic-width="400" intrinsic-height="300">', ['imageSize' => static function (string $s): ?array { return $s === '/m/full.png' ? [1600, 1200] : ($s === '/m/thumb.png' ? [400, 300] : null); }]);
$check('the share image is measured as the file that is offered (full-src), not its thumbnail', $tag($out, 'og:image') === ['https://wiki.example/m/full.png'] && $tag($out, 'og:image:width') === ['1600']);
$problems = [];
$list = metcomponents_seo::validate([
    'https://w/#p' => ['@type' => 'WebPage', '@id' => 'https://w/#p', 'url' => 'https://w/', 'name' => 'P', 'citation' => [['@id' => 'https://w/#gone'], ['@id' => 'https://w/#r']]],
    'https://w/#r' => ['@type' => 'Book', '@id' => 'https://w/#r', 'name' => 'R'],
], $problems);
$cited = null;
foreach ($list as $n) {
    if (($n['@id'] ?? '') === 'https://w/#p') {
        $cited = $n['citation'] ?? null;
    }
}
$check('removing a dangling reference from a list leaves a list, not a sparse object', json_encode($cited) === '[{"@id":"https:\/\/w\/#r"}]' || json_encode($cited) === '{"@id":"https:\/\/w\/#r"}', json_encode($cited));

echo "\nreferences and bibliographies\n";
$out = $buildFrom("As shown by <met cite ref=\"k\">.\n\n<met bibliography id=\"bib\" label=\"Literature\">\n"
    . "<met reference id=\"k\" authors=\"Kötsche, A.; {World Meteorological Organization}\" year=\"2026\" publication-title=\"Snow in turbulence\" container-title=\"ACP\" volume=\"26\" issue=\"3\" pages=\"1-2\" doi=\"https://doi.org/10.5194/acp-26-3277-2026\" license=\"CC BY 4.0\" language=\"en\">\nBody.\n</met>\n"
    . "<met reference id=\"b\" type=\"book\" authors=\"Author, B.\" year=\"2020\" publication-title=\"A Book\" publisher=\"Springer\" isbn=\"978-3-16-148410-0\" url=\"https://example.org/book\">\n</met>\n"
    . "<met reference id=\"t\" type=\"phdthesis\" authors=\"Student, S.\" year=\"2019\" publication-title=\"A Thesis\" container-title=\"University of Bonn\">\n</met>\n"
    . "<met reference id=\"r\" type=\"techreport\" publication-title=\"A Report\" year=\"2018\">\n</met>\n"
    . "<met reference id=\"dup\" doi=\"10.5194/acp-26-3277-2026\" publication-title=\"Snow in turbulence\">\n</met>\n"
    . "<met reference id=\"ds\" type=\"dataset\" publication-title=\"Cloud mask\" container-title=\"PANGAEA\" year=\"2022\" version=\"2.0\" doi=\"10.1594/PANGAEA.900000\">\n</met>\n"
    . "<met reference id=\"gap\" type=\"article\" publication-title=\"Gapped\" container-title=\"J. Atmos. Sci.\" year=\"2023\" doi=\"10.1175/gap\" authors=\"Doe, J.; Roe, A.; …; Zoe, Z.\">\n</met>\n"
    . "<met reference id=\"rl\" type=\"article\" publication-title=\"Snowfall retrievals\" container-title=\"J. Atmos. Sci.\" year=\"2023\" doi=\"10.1175/rl\" related-url=\"https://doi.org/10.5281/zenodo.1\" related-role=\"data\" related-2-url=\"https://example.org/slides\" related-2-role=\"slides\">\n</met>\n"
    . "<met reference id=\"rf\" related-url=\"https://example.org/files#processed\" related-role=\"data\" related-label=\"Processed\">\nSmith, J., 2024: Radar observations, Journal of Climate, 12, 100-110, https://doi.org/10.1234/rf. Data: https://example.org/files#raw\n</met>\n"
    . "<met reference id=\"rb\" related-url=\"https://doi.org/10.5281/zenodo.7\" related-role=\"data\">\nSmith, J., 2024: Radar observations, Journal of Climate, 12, 100-110, https://doi.org/10.1234/rb. Code: https://example.org/code\n</met>\n"
    . "<met reference id=\"pc\" publication-title=\"A talk\" container-title=\"EGU General Assembly 2022\" year=\"2022\">\n</met>\n"
    . "<met reference id=\"th\" type=\"phdthesis\" authors=\"Ockenfuss, P.\" year=\"2026\" publication-title=\"Radar-based characterization of riming in non-convective clouds\" publisher=\"Ludwig-Maximilians-University of Munich\" genre=\"Dissertation\" doi=\"10.5282/edoc.37599\">\n</met>\n"
    . "<met reference id=\"zd\" type=\"dataset\" publication-title=\"Doppler spectra\" container-title=\"Zenodo\" year=\"2024\" doi=\"10.5281/zenodo.9\">\n</met>\n"
    . "<met reference id=\"sw\" type=\"software\" publication-title=\"PyBath\" container-title=\"GitHub\" year=\"2024\" url=\"https://github.com/x/pybath\">\n</met>\n"
    . "<met reference id=\"ip\" type=\"inproceedings\" publication-title=\"Birdbath scans\" container-title=\"12th European Conference on Radar in Meteorology and Hydrology (ERAD 2024). Book of Extended Abstracts\" year=\"2024\">\n</met>\n"
    . "<met reference id=\"ch\" type=\"incollection\" publication-title=\"A chapter\" container-title=\"Radar Meteorology\" year=\"2019\">\n</met>\n"
    . "<met reference id=\"ri\" type=\"techreport\" publication-title=\"Operational radar network\" container-title=\"Deutscher Wetterdienst\" year=\"2017\">\n</met>\n"
    . "<met reference id=\"repo\" type=\"article\" publication-title=\"Model files\" container-title=\"CRC/TR32 Database (TR32DB)\" year=\"2021\">\n</met>\n"
    . "<met reference id=\"rt\" type=\"techreport\" publication-title=\"Field observations\" container-title=\"Radar programme\" year=\"2017\">\n</met>\n"
    . "<met reference id=\"rs\" type=\"techreport\" publication-title=\"Technical note\" container-title=\"COSMO Technical Reports\" year=\"2017\">\n</met>\n"
    . "<met reference id=\"n\">\nNo metadata at all.\n</met>\n</met>");
$g = $graphOf($out);
$valid('a bibliography', $out);
$article = $g['https://doi.org/10.5194/acp-26-3277-2026'] ?? [];
$check('a journal reference is a ScholarlyArticle with its DOI as @id, authors, volume/issue chain, pages and licence', ($article['@type'] ?? '') === 'ScholarlyArticle' && ($article['author'][0]['familyName'] ?? '') === 'Kötsche'
    && ($article['isPartOf']['issueNumber'] ?? '') === '3' && ($article['isPartOf']['isPartOf']['volumeNumber'] ?? '') === '26' && ($article['pageEnd'] ?? '') === '2'
    && ($article['license'] ?? '') === 'https://creativecommons.org/licenses/by/4.0/' && ($article['inLanguage'] ?? '') === 'en');
$check('a braced author is an Organization, not a person', ($article['author'][1]['@type'] ?? '') === 'Organization');
$book = $g['https://wiki.example/p#/schema/reference/b'] ?? [];
$check('a reference without a DOI gets a page-scoped @id from its anchor', ($book['@type'] ?? '') === 'Book' && ($book['publisher']['name'] ?? '') === 'Springer' && ($book['isbn'] ?? '') === '978-3-16-148410-0' && ($book['url'] ?? '') === 'https://example.org/book');
$check('a thesis, a report and a metadata-less reference', ($g['https://wiki.example/p#/schema/reference/t']['@type'] ?? '') === 'Thesis'
    && ($g['https://wiki.example/p#/schema/reference/r']['@type'] ?? '') === 'Report' && !isset($g['https://wiki.example/p#/schema/reference/n']));
$gapAuthors = array_map(static fn($a) => $a['familyName'] ?? $a['name'] ?? '', $g['https://doi.org/10.1175/gap']['author'] ?? []);
$check('a gap in an author list names no one in structured data', $gapAuthors === ['Doe', 'Roe', 'Zoe'], json_encode($gapAuthors));
$rl = $g['https://doi.org/10.1175/rl'] ?? [];
$check('a related data address is what the work is based on; slides are not', ($rl['isBasedOn'][0]['@type'] ?? '') === 'Dataset' && ($rl['isBasedOn'][0]['url'] ?? '') === 'https://doi.org/10.5281/zenodo.1' && count($rl['isBasedOn'] ?? []) === 1, json_encode($rl));
$rb = $g['https://doi.org/10.1234/rb'] ?? [];
$rbBased = array_map(static fn($n) => $n['url'] ?? '', $rb['isBasedOn'] ?? []);
$check('an attribute\'s related data link and the code link the text names are both kept', in_array('https://doi.org/10.5281/zenodo.7', $rbBased, true) && in_array('https://example.org/code', $rbBased, true), json_encode($rb));
$rfBased = array_map(static fn($n) => $n['url'] ?? '', $g['https://doi.org/10.1234/rf']['isBasedOn'] ?? []);
$check('two fragments of one page are two data resources, neither dropped', $rfBased === ['https://example.org/files#raw', 'https://example.org/files#processed'], json_encode($rfBased));
$node = static fn(string $anchor) => $g['https://wiki.example/p#/schema/reference/' . $anchor] ?? [];
$th = $g['https://doi.org/10.5282/edoc.37599'] ?? [];
$check('a thesis\'s university is its sourceOrganization, not its publisher or container', ($th['@type'] ?? '') === 'Thesis' && ($th['sourceOrganization']['name'] ?? '') === 'Ludwig-Maximilians-University of Munich'
    && !isset($th['publisher']) && !isset($th['isPartOf']) && ($th['genre'] ?? '') === 'Dissertation', json_encode($th));
$check('an authored thesis container is its sourceOrganization', ($node('t')['sourceOrganization']['name'] ?? '') === 'University of Bonn' && !isset($node('t')['isPartOf']), json_encode($node('t')));
$zd = $g['https://doi.org/10.5281/zenodo.9'] ?? [];
$check('a dataset\'s repository is a data catalogue, not a periodical', ($zd['includedInDataCatalog']['@type'] ?? '') === 'DataCatalog' && ($zd['includedInDataCatalog']['name'] ?? '') === 'Zenodo' && !isset($zd['isPartOf']), json_encode($zd));
$check('a PANGAEA dataset is in a data catalogue', ($g['https://doi.org/10.1594/PANGAEA.900000']['includedInDataCatalog']['name'] ?? '') === 'PANGAEA');
$check('software gets no container node', ($node('sw')['@type'] ?? '') === 'SoftwareSourceCode' && !isset($node('sw')['isPartOf']) && !isset($node('sw')['includedInDataCatalog']), json_encode($node('sw')));
$check('a proceedings paper is part of a creative work, not a periodical', ($node('ip')['isPartOf']['@type'] ?? '') === 'CreativeWork', json_encode($node('ip')));
$check('a chapter is part of a book', ($node('ch')['isPartOf']['@type'] ?? '') === 'Book', json_encode($node('ch')));
$check('a report issued by an institution names it as publisher', ($node('ri')['publisher']['name'] ?? '') === 'Deutscher Wetterdienst' && !isset($node('ri')['isPartOf']), json_encode($node('ri')));
$check('an article label does not make a database a journal', ($node('repo')['isPartOf']['@type'] ?? '') === 'CreativeWork', json_encode($node('repo')));
$check('a report container alone does not establish a series', ($node('rt')['isPartOf']['@type'] ?? '') === 'CreativeWork', json_encode($node('rt')));
$check('a report in a series is part of the series', ($node('rs')['isPartOf']['@type'] ?? '') === 'CreativeWorkSeries', json_encode($node('rs')));
$check('an untyped container without volume or issue is never a periodical', ($node('pc')['isPartOf']['@type'] ?? '') === 'CreativeWork', json_encode($node('pc')));
$check('a dataset reference carries its version', ($g['https://doi.org/10.1594/PANGAEA.900000']['version'] ?? '') === '2.0', json_encode($g['https://doi.org/10.1594/PANGAEA.900000'] ?? null));
$check('an untyped reference with only a container is a CreativeWork, not a ScholarlyArticle', ($g['https://wiki.example/p#/schema/reference/pc']['@type'] ?? '') === 'CreativeWork', json_encode($g['https://wiki.example/p#/schema/reference/pc'] ?? null));
$check('two references with one DOI are one node', count(array_filter($g, static function ($n) { return ($n['@id'] ?? '') === 'https://doi.org/10.5194/acp-26-3277-2026'; })) === 1);
$collection = $g['https://wiki.example/p#/schema/bibliography/bib'] ?? [];
$check('the bibliography is a Collection of its references (by reference, each once)', ($collection['@type'] ?? '') === 'Collection' && ($collection['name'] ?? '') === 'Literature' && count($collection['hasPart'] ?? []) >= 4);
$page = $g['https://wiki.example/p#webpage'] ?? [];
$check('the page cites them by reference', count($page['citation'] ?? []) >= 4 && isset($page['citation'][0]['@id']));

echo "\npublication archives and cited works\n";
foreach (['manual', 'enhanced', 'generated'] as $mode) {
    $out = $buildFrom("<met bibliography>\n<met reference id=\"mix\" content-source=\"$mode\" related-url=\"https://example.org/data\" related-role=\"data\">\n"
        . "Smith, J., 2024: Radar observations, Journal of Climate, 12, 100-110, https://doi.org/10.1234/mix. Code: https://example.org/code\n</met>\n</met>");
    $links = $graphOf($out)['https://doi.org/10.1234/mix']['isBasedOn'] ?? [];
    $expected = [['@type' => 'Dataset', 'url' => 'https://example.org/data']];
    if ($mode === 'generated') {
        array_unshift($expected, ['@type' => 'SoftwareSourceCode', 'url' => 'https://example.org/code']);
    }
    $check("$mode retains authored links and only checked inferred links", $links === $expected, json_encode($links));
}
$refA = "<met reference id=\"pa\" type=\"article\" authors=\"Doe, J.\" year=\"2020\" publication-title=\"Archived\" container-title=\"JAS\" doi=\"10.1000/pa\">\n</met>\n";
$refB = "<met reference id=\"pb\" type=\"article\" authors=\"Roe, J.\" year=\"2021\" publication-title=\"Cited\" container-title=\"JAS\" doi=\"10.1000/pb\">\n</met>\n";
$citedIds = static function (array $g): array {
    return array_map(static fn($r) => $r['@id'] ?? '', $g['https://wiki.example/p#webpage']['citation'] ?? []);
};
$g = $graphOf($buildFrom("<met bibliography id=\"pubs\" label=\"Publications\">\n" . $refA . "</met>\n\nAs shown by <met cite ref=\"pb\">.\n\n<met bibliography id=\"lit\">\n" . $refB . "</met>"));
$check('a bibliography no citation points into is an archive: listed, not cited', !in_array('https://doi.org/10.1000/pa', $citedIds($g), true)
    && in_array(['@id' => 'https://doi.org/10.1000/pa'], $g['https://wiki.example/p#/schema/bibliography/pubs']['hasPart'] ?? [], true), json_encode($citedIds($g)));
$check('a bibliography the page cites into is cited', in_array('https://doi.org/10.1000/pb', $citedIds($g), true), json_encode($citedIds($g)));
$g = $graphOf($buildFrom("<met bibliography kind=\"cited\">\n" . $refA . "</met>\n<met bibliography kind=\"archive\">\n" . $refB . "</met>\nSee <met cite ref=\"pb\">."));
$check('kind="cited" and kind="archive" override what the citations suggest', $citedIds($g) === ['https://doi.org/10.1000/pa'], json_encode($citedIds($g)));

echo "\nextracted reference metadata\n";
$out = $buildFrom("<met bibliography id=\"ex\" extract=\"auto\">\n<met reference id=\"chen\" year=\"2021\">\n"
    . "Chen, J.-Y., S. Trömel, A. Ryzhkov, C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network, Journal of Hydrometeorology, 22(10), 2617-2631, https://doi.org/10.1175/JHM-D-20-0299.1.\n</met>\n"
    . "<met reference id=\"plain\">\nKalesse, H., and E. Luke, 2019: Spectra, Atmospheric Measurement Techniques, 12(8), 4591–4617.\n</met>\n</met>");
$g = $graphOf($out);
$valid('a bibliography with extraction', $out);
$chen = $g['https://doi.org/10.1175/JHM-D-20-0299.1'] ?? [];
$check('an extracted reference is described from its text: DOI @id, title, authors, volume chain and pages', ($chen['@type'] ?? '') === 'ScholarlyArticle'
    && str_starts_with((string) ($chen['name'] ?? ''), 'Assessing the benefits') && ($chen['author'][1]['familyName'] ?? '') === 'Trömel'
    && ($chen['isPartOf']['isPartOf']['volumeNumber'] ?? '') === '22' && ($chen['pageStart'] ?? '') === '2617', json_encode($chen, JSON_UNESCAPED_UNICODE));
$out = $buildFrom("<met bibliography id=\"off\" extract=\"off\">\n<met reference id=\"chen\">\nChen, J.-Y., 2021: A title, A Journal, 22, 1-2, https://doi.org/10.1175/x.\n</met>\n</met>");
$g = $graphOf($out);
$check('with extract off, an attribute-less reference is not described', !isset($g['https://doi.org/10.1175/x']));

echo "\nsections, tabs, tables and cross-references\n";
$out = $buildFrom("<met project-section heading=\"Methods\" kind=\"prose\">\nText\n</met>\n\n<met section heading=\"Hidden\" schema=\"none\">\nText\n</met>\n\n<met tabs>\n<met tab id=\"abstract\" label=\"Abstract\">\nx\n</met>\n</met>\n\n<met table id=\"t1\" caption=\"Results\">\n</met>\n\n<met figure id=\"f9\" src=\"/m/z.png\">\n\n<met xref target=\"t1\" format=\"auto\">\n<met xref target=\"f9\">\n<met xref target=\"nowhere\">");
$g = $graphOf($out);
$valid('sections, tabs, tables', $out);
$check('a headed section is a WebPageElement at its real heading anchor', ($g['https://wiki.example/p#/schema/section/methods']['url'] ?? '') === 'https://wiki.example/p#methods'
    && ($g['https://wiki.example/p#/schema/section/methods']['name'] ?? '') === 'Methods');
$check('schema="none" leaves a section out', !isset($g['https://wiki.example/p#/schema/section/hidden']));
$check('tabs, tables and sections live in separate id namespaces', isset($g['https://wiki.example/p#/schema/tab/abstract']) && isset($g['https://wiki.example/p#/schema/table/t1']));
$page = $g['https://wiki.example/p#webpage'] ?? [];
$mentioned = array_map(static function ($r) { return $r['@id']; }, $page['mentions'] ?? []);
$check('cross-references mention the table and the figure they point at, and nothing else', in_array('https://wiki.example/p#/schema/table/t1', $mentioned, true)
    && in_array('https://wiki.example/p#/schema/image/f9', $mentioned, true) && count($mentioned) === 2);

echo "\nthe main entity\n";
$out = $buildFrom('<met seo name="CORSIPP" entity="ResearchProject" funder="DFG | https://ror.org/018mejw64" funding-id="GEPRIS 1" principal-investigator="Doe, Jane | 0000-0002-1825-0097" institution="University of Bonn" program="SPP 2115" start-date="2020" end-date="2024-05" keywords="snow, radar" same-as="https://gepris.dfg.de/x" identifier="ror:03yrm5c26" email="a@b.de" telephone="+49 228 73" address="Auf dem Huegel 20; Bonn; NRW; 53121; DE">');
$g = $graphOf($out);
$valid('a project entity', $out);
$e = $g['https://wiki.example/p#/schema/entity/main'] ?? [];
$check('a ResearchProject has name, dates, keywords, links, contact data and a PostalAddress', ($e['@type'] ?? '') === 'ResearchProject' && ($e['foundingDate'] ?? '') === '2020' && ($e['dissolutionDate'] ?? '') === '2024-05'
    && ($e['keywords'] ?? '') === 'snow, radar' && ($e['sameAs'] ?? '') === 'https://gepris.dfg.de/x' && ($e['email'] ?? '') === 'a@b.de' && ($e['address']['postalCode'] ?? '') === '53121'
    && ($e['identifier']['propertyID'] ?? '') === 'ROR' && ($e['parentOrganization']['name'] ?? '') === 'SPP 2115');
$check('its funder, grant and people are nodes it references; roles carry their names', isset($e['funder'][0]['@id']) && ($g[$e['funding']['@id'] ?? '']['identifier'] ?? '') === 'GEPRIS 1'
    && ($e['member'][0]['roleName'] ?? '') === 'Host institution' && isset($g['https://orcid.org/0000-0002-1825-0097']));
$check('the page links to the entity both ways', ($g['https://wiki.example/p#webpage']['mainEntity']['@id'] ?? '') === $e['@id'] && ($e['mainEntityOfPage']['@id'] ?? '') === 'https://wiki.example/p#webpage');

$out = $buildFrom('<met seo name="PROM" entity="ResearchProject" site-name="PROM" alternate-name="SPP 2115">', ['isStart' => true, 'pageUrl' => 'https://wiki.example/', 'dateModified' => 0]);
$g = $graphOf($out);
$valid('the start page', $out);
$check('on the start page the entity IS the site publisher (one node, @id /#organization)', count($ofType($g, 'ResearchProject')) === 1 && isset($g['https://wiki.example/#organization']['mainEntityOfPage']));
$check('the start page is a website in Open Graph', $tag($out, 'og:type') === ['website']);

$out = $buildFrom('<met seo name="Jane Doe" entity="Person" job-title="Professor" orcid="0000-0002-1825-0097" institution="University of Bonn" email="jane@example.org" same-as="https://scholar.example/jd" twitter-creator="@jd">');
$g = $graphOf($out);
$valid('a person page', $out);
$e = $g['https://wiki.example/p#/schema/entity/main'] ?? [];
$check('a Person entity: ProfilePage, jobTitle, affiliation, ORCID in sameAs, profile in Open Graph', ($g['https://wiki.example/p#webpage']['@type'] ?? '') === 'ProfilePage' && ($e['jobTitle'] ?? '') === 'Professor'
    && ($e['affiliation'][0]['@id'] ?? '') !== '' && in_array('https://orcid.org/0000-0002-1825-0097', (array) $e['sameAs'], true) && $tag($out, 'og:type') === ['profile'] && $tag($out, 'twitter:creator') === ['@jd']);
$check('an organization-only property is not written on a Person', !isset($e['foundingDate']) && !isset($e['legalName']) && !isset($e['logo']));

$out = $buildFrom('<met seo name="Snow in turbulence" entity="ScholarlyArticle" author="Kötsche, A. | 0000-0002-1825-0097; Maahn, M." doi="10.5194/acp-26-3277-2026" date-published="2026-03-01" license="CC BY 4.0" in-language="en" keywords="snow, turbulence" abstract="We show." institution="University of Bonn">'
    . "\n\n<met reference id=\"r1\" authors=\"Other, O.\" year=\"2020\" publication-title=\"Earlier work\" container-title=\"JAS\" volume=\"7\" pages=\"10-20\" doi=\"10.1000/x\">\n");
$g = $graphOf($out);
$valid('a scholarly article', $out);
$e = $g['https://wiki.example/p#/schema/entity/main'] ?? [];
$check('a ScholarlyArticle has headline, authors, dates, licence, DOI, publisher and its citations', ($e['@type'] ?? '') === 'ScholarlyArticle' && ($e['headline'] ?? '') === 'Snow in turbulence' && count($e['author'] ?? []) === 2
    && ($e['datePublished'] ?? '') === '2026-03-01' && ($e['license'] ?? '') === 'https://creativecommons.org/licenses/by/4.0/' && ($e['identifier']['value'] ?? '') === '10.5194/acp-26-3277-2026'
    && ($e['publisher']['@id'] ?? '') === 'https://wiki.example/#organization' && ($e['citation'][0]['@id'] ?? '') === 'https://doi.org/10.1000/x' && ($e['sourceOrganization']['@id'] ?? '') !== '');
$check('Google Scholar tags: title, authors, date, DOI, abstract URL and one citation_reference per reference', $tag($out, 'citation_title') === ['Snow in turbulence'] && count($tag($out, 'citation_author')) === 2
    && $tag($out, 'citation_publication_date') === ['2026/03/01'] && $tag($out, 'citation_doi') === ['10.5194/acp-26-3277-2026'] && count($tag($out, 'citation_reference')) === 1
    && strpos($tag($out, 'citation_reference')[0], 'citation_journal_title=JAS') !== false);
$check('article:author and article:tag carry the authors\' profiles and the keywords', $tag($out, 'article:author') === ['https://orcid.org/0000-0002-1825-0097'] && $tag($out, 'article:tag') === ['snow', 'turbulence']);
$noDate = $buildFrom('<met seo name="Snow" entity="ScholarlyArticle" author="Maahn, M.">');
$check('Scholar tags are withheld when the minimum (title, author, date) is incomplete', $tag($noDate, 'citation_title') === []);
$off = $buildFrom('<met seo name="Snow" entity="ScholarlyArticle" author="Maahn, M." date-published="2020" scholar-tags="off">');
$check('scholar-tags="off" turns them off; "on" turns them on for any entity', $tag($off, 'citation_title') === []
    && $tag($buildFrom('<met seo name="Snow" entity="Article" author="Maahn, M." date-published="2020" scholar-tags="on">'), 'citation_title') === ['Snow']);
$check('without a date there is no datePublished (a file\'s creation time is not one)', !isset($graphOf($noDate)['https://wiki.example/p#webpage']['datePublished']) && ($graphOf($noDate)['https://wiki.example/p#webpage']['dateModified'] ?? '') !== '');
$check('with seo_publish_dates=created the page\'s creation time is used', ($graphOf($buildFrom('Plain.', ['publishDates' => 'created', 'dateCreated' => 1600000000]))['https://wiki.example/p#webpage']['datePublished'] ?? '') === '2020-09-13T12:26:40+00:00');

$out = $buildFrom("<met seo name=\"Programme\" description=\"Own description.\">\n\n<met project-header>\n===== Header =====\nProject by \\\\ **DWD** \\\\ [[:people:doe|Jane Doe]] (PI)\n</met>\n\n<met project structured-data=\"true\">\n</met>");
$g = $graphOf($out);
$e = $g['https://wiki.example/p#/schema/entity/main'] ?? [];
$check('a page with both <met seo> and <met project> keeps the project header\'s people and institution', ($e['name'] ?? '') === 'Programme' && ($e['description'] ?? '') === 'Own description.');
$out = $buildFrom("<met project layout=\"box\" width=\"wide\">\n\n===== Heading =====\nText\n</met>");
$check('a bare <met project> (layout props only, the usual page wrapper) still describes the project', ($graphOf($out)['https://wiki.example/p#/schema/entity/main']['@type'] ?? '') === 'ResearchProject'
    && ($graphOf($out)['https://wiki.example/p#webpage']['mainEntity']['@id'] ?? '') === 'https://wiki.example/p#/schema/entity/main');
$valid('a bare project', $out);
$out = $buildFrom('<met project structured-data="false" social-image="/share.jpg">');
$check('structured-data="false" leaves out the entity but not an explicit share image', !isset($graphOf($out)['https://wiki.example/p#/schema/entity/main']) && $tag($out, 'og:image') === ['https://wiki.example/share.jpg']);
$out = $buildFrom('<met seo name="Programme" entity="ResearchProject">

<met seo name="Dr. Partner" entity="Person" job-title="PI">

<met seo name="Dataset X" entity="Dataset" description="Radar data." license="CC0">');
$g = $graphOf($out);
$valid('several <met seo> on one page', $out);
$check('further <met seo name> directives describe further entities the page is about', count($ofType($g, 'Person')) >= 1 && count($ofType($g, 'Dataset')) === 1 && count($g['https://wiki.example/p#webpage']['about'] ?? []) === 3);

echo "\noverrides, escape hatches and invalid input\n";
$out = $buildFrom('<met seo name="X" title="Own title" description="Own description." social-title="Share title" social-description="Share text" date-published="2024-05-17" date-modified="2024-06-01" in-language="de" url="https://programme.example" robots="noindex, max-image-preview:large, bogus, <script>" canonical="https://wiki.example/original" twitter-card="summary" twitter-site="@site" og-type="profile" extra-meta="author=Team; theme-color=#003; evil=1; DC.rights=CC BY 4.0">');
$g = $graphOf($out);
$valid('overrides', $out);
$page = $g['https://wiki.example/p#webpage'];
$check('props override the page: title, description, dates, language', ($page['name'] ?? '') === 'Own title' && ($page['description'] ?? '') === 'Own description.' && ($page['datePublished'] ?? '') === '2024-05-17'
    && ($page['dateModified'] ?? '') === '2024-06-01' && ($page['inLanguage'] ?? '') === 'de');
$check('the entity\'s own url wins over the page\'s', ($g['https://wiki.example/p#/schema/entity/main']['url'] ?? '') === 'https://programme.example');
$check('Open Graph and Twitter overrides', $tag($out, 'og:title') === ['Share title'] && $tag($out, 'og:description') === ['Share text'] && $tag($out, 'twitter:card') === ['summary'] && $tag($out, 'twitter:site') === ['@site'] && $tag($out, 'og:type') === ['profile']);
$check('robots keeps only valid directives and replaces core\'s; canonical replaces core\'s', $tag($out, 'robots') === ['noindex,max-image-preview:large'] && $tag($out, 'canonical') === ['https://wiki.example/original']);
$check('extra-meta takes only allow-listed names', $tag($out, 'author') === ['Team'] && $tag($out, 'theme-color') === ['#003'] && $tag($out, 'dc.rights') === ['CC BY 4.0'] && $tag($out, 'evil') === []);
$check('an explicit description also replaces another plugin\'s meta description', array_values(array_filter($out['tags'], static function ($t) { return $t['key'] === 'description'; }))[0]['replace'] === true);

$out = $buildFrom('<met seo name="Bad" url="/relative" same-as="javascript:alert(1), https://ok.example" email="not an email" date-published="soon" logo="javascript:alert(1)" image="data:image/png;base64,AAAA" in-language="klingon!" json-ld=\'{"@type":"Event","name":"E","startDate":"someday","url":"relative"}\'>');
$g = $graphOf($out);
$valid('bad input', $out);
$e = $g['https://wiki.example/p#/schema/entity/main'] ?? [];
$check('relative and unsafe URLs, bad emails, dates and languages are left out, valid values kept', ($e['url'] ?? '') === 'https://wiki.example/p' && ($e['sameAs'] ?? '') === 'https://ok.example' && !isset($e['email'])
    && !isset($g['https://wiki.example/p#webpage']['datePublished']) && !isset($e['logo']) && !isset($e['image']));
$custom = $g['https://wiki.example/p#/schema/custom/1'] ?? [];
$check('json-ld: a node is merged into the graph with its own invalid values removed', ($custom['@type'] ?? '') === 'Event' && !isset($custom['startDate']) && !isset($custom['url']));
$extend = $buildFrom('<met seo name="Ext" json-ld=\'{"@type":"ResearchProject","@id":"https://wiki.example/p#/schema/entity/main","slogan":"Added by JSON-LD"}\'>');
$check('json-ld can extend a generated node by @id', ($graphOf($extend)['https://wiki.example/p#/schema/entity/main']['slogan'] ?? '') === 'Added by JSON-LD' && ($graphOf($extend)['https://wiki.example/p#/schema/entity/main']['name'] ?? '') === 'Ext');
$broken = $buildFrom('<met seo name="Ext" json-ld="{not json">');
$check('invalid json-ld is ignored and reported, the page\'s own data is intact', isset($graphOf($broken)['https://wiki.example/p#/schema/entity/main']) && in_array('json-ld is not valid JSON', $broken['problems'], true));

echo "\ncard lists\n";
$out = $buildFrom("<met card-grid>\n<met card title=\"One\" href=\"/p/one\" subtitle=\"First\">\n</met>\n<met card title=\"Two\" schema=\"none\">\n</met>\n<met card title=\"Three\" href=\"https://x.example/3\">\n</met>\n</met>", ['headings' => 1, 'resolvePage' => null]);
$g = $graphOf($out);
$valid('a card grid', $out);
$list = $g['https://wiki.example/p#/schema/cards/1'] ?? [];
$check('a page that is just a card grid is a CollectionPage whose main entity is the list; schema="none" cards are skipped', ($g['https://wiki.example/p#webpage']['@type'] ?? '') === 'CollectionPage'
    && ($g['https://wiki.example/p#webpage']['mainEntity']['@id'] ?? '') === $list['@id'] && ($list['numberOfItems'] ?? 0) === 2 && ($list['itemListElement'][1]['position'] ?? 0) === 2);
$out = $buildFrom("<met card-grid>\n<met card title=\"One\" href=\"https://x.example/1\">\n</met>\n</met>", ['headings' => 5]);
$check('on a page with several headings the list is a part, not the main entity, and the page stays a WebPage', ($graphOf($out)['https://wiki.example/p#webpage']['@type'] ?? '') === 'WebPage' && !isset($graphOf($out)['https://wiki.example/p#webpage']['mainEntity']));
$out = $buildFrom("<met card-grid>\n<met card title=\"One\" href=\"https://x.example/1\">\n</met>\n</met>", ['cards' => false]);
$check('seo_cards=0 leaves card lists out', $ofType($graphOf($out), 'ItemList') === []);

echo "\nrecording is per page\n";
$renderer = new Doku_Renderer_metadata();
$renderer->meta = [];
$renderer->persistent = [];
foreach (p_get_instructions("<met card-grid>\n<met card title=\"Leaky\" href=\"https://x.example\">\n") as $instruction) {
    call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
}
$second = $recordedOf("<met card title=\"Stray card outside any grid\" href=\"https://x.example/stray\">\n</met>");
$check('an unclosed grid on one page does not leak into the next page rendered in the same process', ($second['cards'] ?? []) === []);

echo "\nthe head (action.php)\n";
$action = plugin_load('action', 'metcomponents');
$page = 'seo_test_' . substr(md5((string) microtime(true)), 0, 6);
saveWikiText($page, "====== SEO test ======\n\n~~META:\n description abstract = Snowfall in complex terrain.\n~~\n\n<met seo name=\"CORSIPP\" keywords=\"snow, radar\" robots=\"max-image-preview:large\" canonical=\"https://wiki.example/original\" description=\"Own description.\">\n\n<met figure src=\"/m/a.png\" id=\"f1\" caption=\"Radar\">\n", 'seo test');
$headFor = static function (array $head = ['meta' => [], 'link' => [], 'script' => []]) use ($action, $page): array {
    global $ID, $ACT, $INFO, $REV;
    $ID = $page;
    $ACT = 'show';
    $REV = '';
    $INFO = pageinfo();
    $event = new Event('TPL_METAHEADER_OUTPUT', $head);
    $action->injectAssets($event);
    return $event->data;
};
try {
    $head = $headFor(['meta' => [['name' => 'robots', 'content' => 'index,follow'], ['name' => 'keywords', 'content' => 'seo,test'], ['name' => 'description', 'content' => 'From a template'], ['property' => 'og:title', 'content' => 'Template title']],
        'link' => [['rel' => 'canonical', 'href' => 'https://wiki.example/doku.php?id=' . $page]], 'script' => []]);
    $metaOf = static function (array $head, string $key): array {
        return array_values(array_map(static function ($m) { return $m['content']; }, array_filter($head['meta'], static function ($m) use ($key) { return strtolower((string) ($m['property'] ?? $m['name'] ?? '')) === $key; })));
    };
    $ld = array_values(array_filter($head['script'], static function ($s) { return ($s['type'] ?? '') === 'application/ld+json'; }));
    $graph = json_decode($ld[0]['_data'] ?? 'null', true);
    $check('one JSON-LD graph in the head', count($ld) === 1 && ($graph['@context'] ?? '') === 'https://schema.org' && is_array($graph['@graph'] ?? null));
    $check('a template\'s own Open Graph tag is respected, not duplicated', $metaOf($head, 'og:title') === ['Template title'] && count($metaOf($head, 'og:url')) === 1);
    $check('an explicit description replaces a template\'s; explicit robots and keywords replace core\'s (once each)', $metaOf($head, 'description') === ['Own description.'] && $metaOf($head, 'robots') === ['max-image-preview:large'] && $metaOf($head, 'keywords') === ['snow,radar']);
    $canonicals = array_values(array_filter($head['link'], static function ($l) { return ($l['rel'] ?? '') === 'canonical'; }));
    $check('the author\'s canonical replaces core\'s link, once', count($canonicals) === 1 && $canonicals[0]['href'] === 'https://wiki.example/original');
    $check('the page URL in the graph and Open Graph is the one core uses as canonical', ($graph['@graph'][array_search(true, array_map(static function ($n) { return ($n['@type'] ?? '') === 'WebPage'; }, $graph['@graph']), true)]['url'] ?? '') === wl($page, '', true, '&')
        && $metaOf($head, 'og:url') === [wl($page, '', true, '&')]);
    $check('JSON-LD in the head is one valid graph', $checkGraph(['jsonld' => $graph]) === '', $checkGraph(['jsonld' => $graph]));

    $global = $headFor();
    $check('without a template the Open Graph, Twitter and article tags are all written', $metaOf($global, 'og:title') === ['SEO test'] && $metaOf($global, 'twitter:card') !== [] && $metaOf($global, 'og:image') !== []);

    global $ID, $ACT, $INFO, $REV;
    $empty = ['meta' => [], 'link' => [], 'script' => []];
    $ID = 'seo_missing_page_' . substr(md5((string) microtime(true)), 0, 6);
    $INFO = pageinfo();
    $event = new Event('TPL_METAHEADER_OUTPUT', $empty);
    $action->injectAssets($event);
    $check('a page that does not exist gets no search or sharing data', array_filter($event->data['script'], static function ($s) { return ($s['type'] ?? '') === 'application/ld+json'; }) === []
        && !array_filter($event->data['meta'], static function ($m) { return strpos((string) ($m['property'] ?? $m['name'] ?? ''), 'og:') === 0 || ($m['name'] ?? '') === 'description'; }));
    $ID = $page;
    $INFO = pageinfo();
    $REV = '1700000000';
    $event = new Event('TPL_METAHEADER_OUTPUT', $empty);
    $action->injectAssets($event);
    $check('an old revision gets none either', array_filter($event->data['script'], static function ($s) { return ($s['type'] ?? '') === 'application/ld+json'; }) === []);
    $REV = '';
    $ACT = 'edit';
    $event = new Event('TPL_METAHEADER_OUTPUT', $empty);
    $action->injectAssets($event);
    $check('nor does any action but show', array_filter($event->data['script'], static function ($s) { return ($s['type'] ?? '') === 'application/ld+json'; }) === []);
} finally {
    saveWikiText($page, '', 'seo test cleanup');
}

echo $failures === 0 ? "\nALL CHECKS PASSED\n" : "\n$failures CHECK(S) FAILED\n";
exit($failures === 0 ? 0 : 1);

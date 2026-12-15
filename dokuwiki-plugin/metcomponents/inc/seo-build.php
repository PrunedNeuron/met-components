<?php

require_once __DIR__ . '/seo.php';

/**
 * Turns a page's recorded metadata (component.php recordStructuredData())
 * into its search and sharing data: one schema.org `@graph` (every node
 * defined once under a unique `@id`, connected by references) and the head
 * tags (Open Graph, Twitter, Google Scholar, robots, author, keywords).
 *
 * One resolver, so every field comes from the same place whatever consumes
 * it. Precedence, first that has a value: the explicit prop on the
 * component (`<met seo>`, then the component's own prop) > the page's own
 * DokuWiki metadata (`~~META~~` title and abstract) > what the page's
 * content gives (first heading, figures, references) > the site's
 * defaults > nothing. Nothing is invented: a field nobody supplied is left
 * out rather than guessed.
 */
final class metcomponents_seo_build
{
    /** Types a person-like entity page uses `profile` for in Open Graph. */
    private const SCHOLARLY_TYPES = ['ScholarlyArticle', 'Report', 'Thesis', 'Book', 'TechArticle'];

    /** `<meta name>`s an author may set through `extra-meta`. */
    private const EXTRA_META_NAMES = '/^(?:author|application-name|theme-color|color-scheme|publisher|rating|referrer|dc\.[a-z.]+|dcterms\.[a-z]+)$/i';

    /**
     * @param array<string, mixed> $recorded the page's `plugin_metcomponents` metadata
     * @param array<string, mixed> $ctx page context (see action.php pageContext())
     * @return array{jsonld: ?array<string, mixed>, tags: list<array<string, mixed>>, problems: list<string>}
     */
    public static function build(array $recorded, array $ctx): array
    {
        $b = new self($recorded, $ctx);
        return $b->run();
    }

    /** @var array<string, mixed> */
    private $rec;
    /** @var array<string, mixed> */
    private $ctx;
    /** @var array<string, array<string, mixed>> nodes by @id */
    private $nodes = [];
    /** @var string */
    private $pageUrl;
    /** @var callable */
    private $abs;
    /** @var string */
    private $lang;
    /** @var list<string> */
    private $problems = [];
    /** @var array<int, string> recorded image index => node @id */
    private $imageIds = [];
    /** @var array<string, string> authored element id => node @id (for cross references) */
    private $targets = [];

    private function __construct(array $recorded, array $ctx)
    {
        $this->rec = $recorded;
        $this->ctx = $ctx;
        $this->pageUrl = (string) $ctx['pageUrl'];
        $this->abs = $ctx['absolute'];
        $this->lang = (string) (metcomponents_seo::language($ctx['language'] ?? '') ?? '');
    }

    /** The base ids of agents are built on: the page, or - for the site's own entity - the site. */
    private function scope(bool $site): string
    {
        return $site ? rtrim((string) ($this->ctx['site']['url'] ?? $this->pageUrl), '/') . '/' : $this->pageUrl;
    }

    /** Add a node, merging with one of the same @id; returns its @id. */
    private function add(array $node): ?string
    {
        $id = $node['@id'] ?? null;
        if (!is_string($id)) {
            return null;
        }
        $this->nodes[$id] = isset($this->nodes[$id]) ? metcomponents_seo::mergeNodes($this->nodes[$id], $node) : $node;
        return $id;
    }

    private function url(string $source): ?string
    {
        return metcomponents_component_manifest::structuredImageUrl($source, $this->abs);
    }

    /** A page-level text prop: '' when unset. */
    private static function text(array $props, string $key): string
    {
        return metcomponents_seo::clean($props[$key] ?? '');
    }

    /** @return array{jsonld: ?array<string, mixed>, tags: list<array<string, mixed>>, problems: list<string>} */
    private function run(): array
    {
        $ctx = $this->ctx;
        $rec = $this->rec;
        $seo = is_array($rec['seo']['props'] ?? null) ? $rec['seo']['props'] : [];
        $proj = is_array($rec['project']['props'] ?? null) ? $rec['project']['props'] : [];
        // A page with both: the explicit `<met seo>` wins field by field, the
        // project's remaining props and its header still apply.
        $props = array_merge($proj, array_filter($seo, static function ($v) { return $v !== ''; }));
        // A bare `<met project>` (no entity props at all) still describes the page's project.
        $hasEntity = isset($rec['seo']) || isset($rec['project']);
        $optOut = $hasEntity && !isset($rec['seo']) && array_key_exists('structured-data', $proj)
            && preg_match('/^(false|0|no|off)$/i', (string) $proj['structured-data']) === 1;
        $header = is_array($rec['project']['header'] ?? null) ? $rec['project']['header'] : [];

        $title = self::text($props, 'title') !== '' ? self::text($props, 'title') : (string) ($ctx['title'] ?? '');
        $abstract = (string) ($ctx['abstract'] ?? '');
        $description = self::text($props, 'description') !== ''
            ? self::text($props, 'description')
            : metcomponents_component_manifest::metaDescription($abstract, 300);

        $entityType = metcomponents_seo::oneOf($props['entity'] ?? '', metcomponents_seo::ENTITY_TYPES, 'ResearchProject');
        $pageType = metcomponents_seo::oneOf($props['page-type'] ?? '', metcomponents_seo::PAGE_TYPES);
        $explicitPageType = $pageType !== null;
        if ($pageType === null) {
            $pageType = $entityType === 'Person' && $hasEntity ? 'ProfilePage' : 'WebPage';
        }

        $site = $this->siteNodes();
        $images = $this->imageNodes();
        $galleries = $this->galleryNodes();
        $parts = array_merge($galleries, $this->tableNodes(), $this->tabNodes(), $this->sectionNodes());
        // Works the page cites; a publication archive lists its works
        // (bibliographyNodes()) without citing them.
        $citations = array_diff_key($this->referenceNodes(), $this->archivedReferences());
        $parts = array_merge($parts, $this->bibliographyNodes());
        $lists = ($ctx['cards'] ?? true) === false ? [] : $this->cardLists();

        $entityId = null;
        $isMain = $hasEntity && !$optOut;
        if ($isMain) {
            $entityId = $this->entityNode($props, $entityType, $header, $title, $description, $images, $citations);
        }
        foreach (array_slice(is_array($rec['seo']['extra'] ?? null) ? $rec['seo']['extra'] : [], 0, 10) as $extra) {
            if (is_array($extra)) {
                $extraType = metcomponents_seo::oneOf($extra['entity'] ?? '', metcomponents_seo::ENTITY_TYPES, 'Organization');
                $extraId = $this->entityNode($extra, $extraType, [], '', '', [], [], false);
                if ($extraId !== null) {
                    $this->extraEntities[] = $extraId;
                }
            }
        }

        $primary = $this->primaryImage($props, $images);
        $pageId = $this->pageUrl . '#webpage';
        $page = ['@type' => $pageType, '@id' => $pageId, 'url' => $this->pageUrl, 'name' => $title, 'description' => $description];
        if ($site['website'] !== null) {
            $page['isPartOf'] = metcomponents_seo::ref($site['website']);
        }
        if ($site['publisher'] !== null && $entityId !== $site['publisher']) {
            $page['publisher'] = metcomponents_seo::ref($site['publisher']);
        }
        $inLanguage = metcomponents_seo::language($props['in-language'] ?? '') ?? $this->lang;
        $page['inLanguage'] = $inLanguage;
        if ($images !== []) {
            $page['image'] = array_map([metcomponents_seo::class, 'ref'], array_values($images));
            $page['primaryImageOfPage'] = metcomponents_seo::ref($primary['nodeId'] ?? array_values($images)[0]);
        }
        if (isset($primary['pageImageId'])) {
            $page['primaryImageOfPage'] = metcomponents_seo::ref($primary['pageImageId']);
            $page['image'] = array_merge($page['image'] ?? [], [metcomponents_seo::ref($primary['pageImageId'])]);
        }
        if ($citations !== []) {
            $page['citation'] = array_map([metcomponents_seo::class, 'ref'], array_values($citations));
        }
        if ($parts !== []) {
            $page['hasPart'] = array_map([metcomponents_seo::class, 'ref'], $parts);
        }
        $mentions = $this->mentions();
        if ($mentions !== []) {
            $page['mentions'] = array_map([metcomponents_seo::class, 'ref'], $mentions);
        }
        if ($this->extraEntities !== []) {
            $page['about'] = array_map([metcomponents_seo::class, 'ref'], $this->extraEntities);
        }

        // Card lists: a page that is nothing but a list of cards is a
        // collection page with the list as its main entity.
        $collection = !$isMain && !$explicitPageType && (int) ($ctx['headings'] ?? 0) <= 1;
        $mainLists = [];
        foreach ($lists as $list) {
            $listId = $this->add($list['node']);
            if ($listId !== null && $collection && $list['main']) {
                $mainLists[] = $listId;
            } elseif ($listId !== null) {
                $page['hasPart'] = array_merge($page['hasPart'] ?? [], [metcomponents_seo::ref($listId)]);
            }
        }
        if ($mainLists !== []) {
            $page['@type'] = 'CollectionPage';
            $page['mainEntity'] = count($mainLists) === 1 ? metcomponents_seo::ref($mainLists[0]) : array_map([metcomponents_seo::class, 'ref'], $mainLists);
        }
        if ($entityId !== null) {
            $page['mainEntity'] = metcomponents_seo::ref($entityId);
            $page['about'] = array_merge([metcomponents_seo::ref($entityId)], $page['about'] ?? []);
        }

        $crumbs = $this->breadcrumbNode($props);
        if ($crumbs !== null) {
            $page['breadcrumb'] = metcomponents_seo::ref($crumbs);
        }
        $dates = $this->dates($props);
        $page['datePublished'] = $dates['published'];
        $page['dateModified'] = $dates['modified'];
        if (($props['is-accessible-for-free'] ?? '') !== '') {
            $page['isAccessibleForFree'] = metcomponents_seo::truthy($props['is-accessible-for-free']);
        }
        $licence = metcomponents_seo::license($props['license'] ?? '');
        $page['license'] = $licence['url'];
        if (self::text($props, 'speakable') !== '') {
            $page['speakable'] = ['@type' => 'SpeakableSpecification', 'cssSelector' => metcomponents_seo::listOf($props['speakable'], ',', 10)];
        }
        $this->add($page);

        foreach ($this->customJsonLd($props) as $custom) {
            $this->add($custom);
        }
        $jsonld = null;
        $nodes = metcomponents_seo::validate($this->nodes, $this->problems);
        // A graph holding only the site's own identity says nothing about
        // this page; a page with nothing else to say still has its WebPage.
        if ($nodes !== []) {
            $jsonld = ['@context' => metcomponents_seo::CONTEXT, '@graph' => $nodes];
        }
        return [
            'jsonld' => $jsonld,
            'tags' => $this->headTags($props, $entityType, $isMain, $title, $description, $abstract, $primary, $dates, $citations, $inLanguage),
            'problems' => $this->problems,
        ];
    }

    /** @var list<string> */
    private $extraEntities = [];

    // ------------------------------------------------------------------
    // The site
    // ------------------------------------------------------------------

    /** @return array{website: ?string, publisher: ?string} */
    private function siteNodes(): array
    {
        $site = $this->ctx['site'] ?? null;
        if (!is_array($site) || ($site['name'] ?? '') === '') {
            return ['website' => null, 'publisher' => null];
        }
        $origin = rtrim((string) $site['url'], '/');
        $websiteId = $origin . '/#website';
        $publisherId = null;
        $siteProps = is_array($this->ctx['siteProps'] ?? null) ? $this->ctx['siteProps'] : [];
        if (metcomponents_seo::clean($siteProps['name'] ?? '') !== '') {
            $type = metcomponents_seo::oneOf($siteProps['entity'] ?? '', metcomponents_seo::ORGANIZATION_TYPES, 'ResearchProject');
            $publisherId = $origin . '/#organization';
            // On the start page the page's own entity node is this node and
            // merges with it by @id; elsewhere it is the site's identity.
            $this->entityNode($siteProps, $type, [], '', '', [], [], true, $publisherId, true);
        }
        $alternate = array_values(array_filter(
            is_array($site['alternateName'] ?? null) ? $site['alternateName'] : [],
            static function ($n) use ($site): bool { return is_string($n) && $n !== '' && $n !== $site['name']; }
        ));
        $this->add([
            '@type' => 'WebSite', '@id' => $websiteId, 'name' => $site['name'], 'url' => $site['url'],
            'alternateName' => $alternate === [] ? null : (count($alternate) === 1 ? $alternate[0] : $alternate),
            'inLanguage' => $this->lang,
            'publisher' => $publisherId === null ? null : metcomponents_seo::ref($publisherId),
        ]);
        return ['website' => $websiteId, 'publisher' => $publisherId];
    }

    // ------------------------------------------------------------------
    // Media
    // ------------------------------------------------------------------

    /**
     * Each recorded figure or slide as an ImageObject.
     *
     * @return array<int, string> recorded index => node @id
     */
    private function imageNodes(): array
    {
        $ids = [];
        $used = [];
        $n = 0;
        foreach (is_array($this->rec['images'] ?? null) ? $this->rec['images'] : [] as $i => $image) {
            if (!is_array($image) || !empty($image['decorative']) || ($image['schema'] ?? '') === 'none') {
                continue;
            }
            $full = isset($image['fullSrc']) ? $this->url((string) $image['fullSrc']) : null;
            $thumb = $this->url((string) ($image['src'] ?? ''));
            $content = $full ?? $thumb;
            if ($content === null) {
                continue;
            }
            $n++;
            $key = (string) ($image['schemaId'] ?? $image['id'] ?? ('n' . $n));
            while (isset($used[$key])) {
                $key .= '-' . $n;
            }
            $used[$key] = true;
            $id = metcomponents_seo::nodeId($this->pageUrl, 'image', $key);
            $node = ['@type' => 'ImageObject', '@id' => $id, 'contentUrl' => $content, 'url' => $content];
            if ($full !== null && $thumb !== null && $thumb !== $full) {
                $node['thumbnailUrl'] = $thumb;
            }
            $mime = metcomponents_seo::socialImageType($content);
            $node['encodingFormat'] = $mime ?? (metcomponents_seo::imageExtension($content) === 'svg' ? 'image/svg+xml' : null);
            $node['name'] = $image['title'] ?? null;
            $caption = $image['caption'] ?? $image['alt'] ?? null;
            $node['caption'] = $caption;
            $node['description'] = $image['alt'] ?? $caption;
            $node['creditText'] = $image['credit'] ?? ($image['source'] ?? null);
            $node['creator'] = $this->inlineAgents($image['creator'] ?? '');
            $licence = metcomponents_seo::license($image['licenseUrl'] ?? ($image['license'] ?? ''));
            $node['license'] = $licence['url'];
            $holder = $this->inlineAgents($image['copyrightHolder'] ?? '');
            $node['copyrightHolder'] = $holder;
            $year = metcomponents_seo::clean($image['copyrightYear'] ?? '');
            $node['copyrightYear'] = preg_match('/^\d{4}$/', $year) === 1 ? (int) $year : null;
            $notice = $licence['text'];
            if ($notice === null && $holder !== null && $year !== '') {
                $notice = '© ' . $year . ' ' . ($holder[0]['name'] ?? '');
            }
            $node['copyrightNotice'] = $notice;
            $node['acquireLicensePage'] = isset($image['acquireLicensePage']) ? (string) $image['acquireLicensePage'] : null;
            $node['isBasedOn'] = $image['sourceUrl'] ?? null;
            $node['keywords'] = $image['keywords'] ?? null;
            $node['dateCreated'] = metcomponents_seo::isoDate($image['dateCreated'] ?? '');
            $node['inLanguage'] = $this->lang;
            $node['width'] = $image['width'] ?? null;
            $node['height'] = $image['height'] ?? null;
            if (!empty($image['representative'])) {
                $node['representativeOfPage'] = true;
            }
            $this->add($node);
            if (isset($image['id'])) {
                $this->targets[(string) $image['id']] = $id;
            }
            $ids[$i] = $id;
        }
        $this->imageIds = $ids;
        return $ids;
    }

    /**
     * Inline people or organizations (no node of their own) for creator /
     * copyright-holder style properties.
     *
     * @return list<array<string, mixed>>|null
     */
    private function inlineAgents($value): ?array
    {
        $agents = metcomponents_seo::agents($value, $this->pageUrl, 'Person', 10);
        if ($agents === []) {
            return null;
        }
        return array_map(static function (array $agent): array {
            unset($agent['@id']);
            return $agent;
        }, $agents);
    }

    /** @return list<string> gallery node ids */
    private function galleryNodes(): array
    {
        $out = [];
        $used = [];
        foreach (is_array($this->rec['galleries'] ?? null) ? $this->rec['galleries'] : [] as $n => $gallery) {
            if (!is_array($gallery) || ($gallery['schema'] ?? '') === 'none') {
                continue;
            }
            $media = [];
            foreach (is_array($gallery['images'] ?? null) ? $gallery['images'] : [] as $index) {
                if (isset($this->imageIds[$index])) {
                    $media[] = metcomponents_seo::ref($this->imageIds[$index]);
                }
            }
            if ($media === []) {
                continue;
            }
            $key = (string) ($gallery['schemaId'] ?? $gallery['id'] ?? ('n' . ($n + 1)));
            while (isset($used[$key])) {
                $key .= '-' . ($n + 1);
            }
            $used[$key] = true;
            $id = metcomponents_seo::nodeId($this->pageUrl, 'gallery', $key);
            $this->add([
                '@type' => 'ImageGallery', '@id' => $id,
                'name' => $gallery['title'] ?? ($gallery['label'] ?? null),
                'description' => $gallery['caption'] ?? ($gallery['description'] ?? null),
                'url' => isset($gallery['id']) ? $this->pageUrl . '#' . rawurlencode((string) $gallery['id']) : null,
                'associatedMedia' => $media,
                'inLanguage' => $this->lang,
            ]);
            if (isset($gallery['id'])) {
                $this->targets[(string) $gallery['id']] = $id;
            }
            $out[] = $id;
        }
        return $out;
    }

    /** @return list<string> */
    private function tableNodes(): array
    {
        $out = [];
        $used = [];
        foreach (is_array($this->rec['tables'] ?? null) ? $this->rec['tables'] : [] as $n => $table) {
            if (!is_array($table) || ($table['schema'] ?? '') === 'none') {
                continue;
            }
            $name = trim(($table['title'] ?? '') . ' ' . ($table['caption'] ?? ''));
            $key = (string) ($table['id'] ?? ('n' . ($n + 1)));
            while (isset($used[$key])) {
                $key .= '-' . ($n + 1);
            }
            $used[$key] = true;
            $id = metcomponents_seo::nodeId($this->pageUrl, 'table', $key);
            $this->add([
                '@type' => 'Table', '@id' => $id,
                'name' => $name !== '' ? $name : ($table['description'] ?? null),
                'description' => $table['description'] ?? null,
                'url' => isset($table['id']) ? $this->pageUrl . '#' . rawurlencode((string) $table['id']) : null,
            ]);
            if (isset($table['id'])) {
                $this->targets[(string) $table['id']] = $id;
            }
            $out[] = $id;
        }
        return $out;
    }

    /** @return list<string> */
    private function tabNodes(): array
    {
        $out = [];
        foreach (is_array($this->rec['tabs'] ?? null) ? $this->rec['tabs'] : [] as $tab) {
            if (!is_array($tab) || !is_string($tab['id'] ?? null) || !is_string($tab['label'] ?? null)) {
                continue;
            }
            $id = metcomponents_seo::nodeId($this->pageUrl, 'tab', $tab['id']);
            if (isset($this->nodes[$id])) {
                continue;
            }
            // `[id="..."]`, not `#...`: production tab ids are years, and an
            // id selector may not start with a digit.
            $this->add([
                '@type' => 'WebPageElement', '@id' => $id, 'name' => $tab['label'],
                'url' => $this->pageUrl . '#' . rawurlencode($tab['id']),
                'cssSelector' => '[id="' . addcslashes($tab['id'], '"\\') . '"]',
            ]);
            $this->targets[$tab['id']] = $id;
            $out[] = $id;
        }
        return $out;
    }

    /**
     * Headed sections (`<met section>`, `<met project-section>` and kin) as
     * named, deep-linkable parts of the page.
     *
     * @return list<string>
     */
    private function sectionNodes(): array
    {
        $out = [];
        foreach (is_array($this->rec['sections'] ?? null) ? $this->rec['sections'] : [] as $section) {
            if (!is_array($section) || !is_string($section['id'] ?? null) || !is_string($section['name'] ?? null)
                || ($section['schema'] ?? '') === 'none') {
                continue;
            }
            $id = metcomponents_seo::nodeId($this->pageUrl, 'section', $section['id']);
            if (isset($this->nodes[$id])) {
                continue;
            }
            $node = [
                '@type' => 'WebPageElement', '@id' => $id, 'name' => $section['name'],
                'url' => $this->pageUrl . '#' . rawurlencode($section['id']),
                'cssSelector' => '[id="' . addcslashes($section['id'], '"\\') . '"]',
            ];
            if (($section['kind'] ?? '') === 'references') {
                $node['additionalType'] = 'https://schema.org/Collection';
            }
            $this->add($node);
            $this->targets[$section['id']] = $id;
            $out[] = $id;
        }
        return $out;
    }

    // ------------------------------------------------------------------
    // Scholarly works
    // ------------------------------------------------------------------

    /** @var array<int, string> recorded reference index => node @id */
    private $referenceIds = [];

    /** Schema.org type supported by the work and container metadata. */
    private static function referenceType(array $ref): string
    {
        $type = strtolower(preg_replace('/[^a-z]/i', '', (string) ($ref['type'] ?? '')) ?? '');
        $map = [
            'article' => 'ScholarlyArticle', 'journal' => 'ScholarlyArticle', 'journalarticle' => 'ScholarlyArticle',
            'inproceedings' => 'ScholarlyArticle', 'conference' => 'ScholarlyArticle', 'proceedings' => 'ScholarlyArticle',
            'book' => 'Book', 'inbook' => 'Chapter', 'incollection' => 'Chapter', 'chapter' => 'Chapter',
            'phdthesis' => 'Thesis', 'mastersthesis' => 'Thesis', 'thesis' => 'Thesis',
            'techreport' => 'Report', 'report' => 'Report',
            'dataset' => 'Dataset', 'data' => 'Dataset',
            'software' => 'SoftwareSourceCode', 'code' => 'SoftwareSourceCode',
            'online' => 'WebPage', 'webpage' => 'WebPage', 'electronic' => 'WebPage', 'www' => 'WebPage',
        ];
        // Untyped: a container with a volume or issue is a journal's
        // article; a container alone (a proceedings, a report series, a
        // data repository) says nothing reliable about the kind of work.
        if ($type === '') {
            return isset($ref['container-title']) && (isset($ref['volume']) || isset($ref['issue'])) ? 'ScholarlyArticle' : 'CreativeWork';
        }
        return $map[$type] ?? 'CreativeWork';
    }

    /**
     * Where a cited work appeared, as its type allows - never guessed: a
     * journal (Periodical > Volume > Issue) only for an article, or an
     * untyped work with a volume or issue; proceedings and book series as
     * plain creative works; a chapter's book; a dataset's repository as a
     * data catalogue. A thesis's university is its sourceOrganization and
     * software's repository is no container, so neither gets one here.
     */
    private function referenceContainer(array &$work, array $ref, string $type): void
    {
        $name = $ref['container-title'];
        $bibType = strtolower(preg_replace('/[^a-z]/i', '', (string) ($ref['type'] ?? '')) ?? '');
        $journal = in_array($bibType, ['article', 'journal', 'journalarticle'], true)
            || ($bibType === '' && (isset($ref['volume']) || isset($ref['issue'])));
        if ($type === 'Thesis' || $type === 'SoftwareSourceCode') {
            return;
        }
        if ($type === 'Dataset') {
            $work['includedInDataCatalog'] = ['@type' => 'DataCatalog', 'name' => $name];
            return;
        }
        if ($type === 'Chapter') {
            $work['isPartOf'] = ['@type' => 'Book', 'name' => $name];
            return;
        }
        if ($type === 'Report') {
            // A report's container is its issuing institution, or a series.
            if (preg_match('/\b(?:Institut[a-z]*|Universit[\p{L}]*|Laborator[a-z]*|Agency|Service|Centre|Center|Office|Organi[sz]ation|Administration|Wetterdienst|Survey)\b/iu', $name) === 1) {
                $work['publisher'] ??= ['@type' => 'Organization', 'name' => $name];
            } else {
                $series = preg_match('/\b(?:series|reports|notes|papers)\b/iu', $name) === 1;
                $work['isPartOf'] = ['@type' => $series ? 'CreativeWorkSeries' : 'CreativeWork', 'name' => $name];
            }
            return;
        }
        // A volume or article label alone cannot turn a repository or
        // institution into a journal. Keep uncertain containers generic.
        if (!$journal || preg_match('/^(?:Zenodo|PANGAEA|GitHub|GitLab|University of |Universität )|\b(?:database|repository|data catalog|data catalogue)\b/iu', $name) === 1) {
            $work['isPartOf'] = ['@type' => 'CreativeWork', 'name' => $name];
            return;
        }
        $container = ['@type' => 'Periodical', 'name' => $name];
        if (isset($ref['issn'])) {
            $container['issn'] = $ref['issn'];
        }
        if (isset($ref['volume'])) {
            $container = ['@type' => 'PublicationVolume', 'volumeNumber' => $ref['volume'], 'isPartOf' => $container];
        }
        if (isset($ref['issue'])) {
            $container = ['@type' => 'PublicationIssue', 'issueNumber' => $ref['issue'], 'isPartOf' => $container];
        }
        $work['isPartOf'] = $container;
    }

    /**
     * Each recorded reference as a cited work. A reference's identity is its
     * DOI URL (search engines merge every page citing it), else a page-scoped
     * id from its anchor - the one citations link to.
     *
     * @return array<int, string> recorded index => node @id
     */
    private function referenceNodes(): array
    {
        $ids = [];
        foreach (is_array($this->rec['references'] ?? null) ? $this->rec['references'] : [] as $i => $ref) {
            if (!is_array($ref) || ($ref['schema'] ?? '') === 'none') {
                continue;
            }
            $doiUrl = metcomponents_seo::doiUrl($ref['doi'] ?? '');
            $anchor = isset($ref['id']) ? (string) $ref['id'] : null;
            $id = $doiUrl ?? metcomponents_seo::nodeId($this->pageUrl, 'reference', $anchor ?? ('n' . ($i + 1)));
            $type = self::referenceType($ref);
            $work = ['@type' => $type, '@id' => $id];
            $work['name'] = $ref['publication-title'] ?? null;
            if ($type === 'ScholarlyArticle' || $type === 'Chapter' || $type === 'Thesis') {
                $work['headline'] = $ref['publication-title'] ?? null;
            }
            $authors = [];
            foreach (metcomponents_seo::listOf($ref['authors'] ?? '', ';', 50) as $author) {
                $parsed = metcomponents_seo::agents($author, $this->pageUrl, 'Person', 1);
                if ($parsed !== []) {
                    unset($parsed[0]['@id']);
                    $authors[] = $parsed[0];
                }
            }
            $work['author'] = $authors;
            $editors = [];
            foreach (metcomponents_seo::agents($ref['editor'] ?? '', $this->pageUrl, 'Person', 20) as $editor) {
                unset($editor['@id']);
                $editors[] = $editor;
            }
            $work['editor'] = $editors;
            $date = metcomponents_seo::isoDate($ref['date'] ?? '');
            if ($date === null && preg_match('/^\d{4}$/', (string) ($ref['year'] ?? '')) === 1) {
                $date = $ref['year'];
            }
            $work['datePublished'] = $date;
            // A thesis's university grants it (sourceOrganization, below);
            // it is not the thesis's publisher.
            if (isset($ref['publisher']) && $type !== 'Thesis') {
                $work['publisher'] = ['@type' => 'Organization', 'name' => $ref['publisher']];
            }
            if (isset($ref['version'])) {
                $work['version'] = $ref['version'];
            }
            // The data and code a work rests on (related-role data/code).
            $basedOn = [];
            foreach (explode("\n", (string) ($ref['related'] ?? '')) as $line) {
                $parts = explode("\t", $line);
                if (count($parts) === 3 && in_array($parts[0], ['data', 'code'], true) && metcomponents_seo::isHttpUrl($parts[2])) {
                    $basedOn[] = ['@type' => $parts[0] === 'data' ? 'Dataset' : 'SoftwareSourceCode', 'url' => $parts[2]];
                }
            }
            if ($basedOn !== []) {
                $work['isBasedOn'] = $basedOn;
            }
            if (isset($ref['genre']) || isset($ref['presentation'])) {
                $work['genre'] = $ref['genre'] ?? $ref['presentation'];
            }
            if (isset($ref['container-title'])) {
                $this->referenceContainer($work, $ref, $type);
            }
            if (isset($ref['pages'])) {
                $work['pagination'] = $ref['pages'];
                if (preg_match('/^\s*(\w+)\s*[-\x{2013}\x{2014}]+\s*(\w+)\s*$/u', $ref['pages'], $range) === 1) {
                    $work['pageStart'] = $range[1];
                    $work['pageEnd'] = $range[2];
                }
            }
            if ($doiUrl !== null) {
                $work['identifier'] = ['@type' => 'PropertyValue', 'propertyID' => 'DOI', 'value' => metcomponents_seo::doi($ref['doi'])];
                $work['sameAs'] = $doiUrl;
            }
            if (isset($ref['isbn']) && ($type === 'Book' || $type === 'Chapter')) {
                $work['isbn'] = $ref['isbn'];
            }
            if (isset($ref['arxiv'])) {
                $work['sameAs'] = array_values(array_filter([$work['sameAs'] ?? null, 'https://arxiv.org/abs/' . rawurlencode(preg_replace('/^arxiv:\s*/i', '', $ref['arxiv']))]));
            }
            if (isset($ref['pmid']) && preg_match('/^\d+$/', $ref['pmid']) === 1) {
                $work['sameAs'] = array_values(array_filter(array_merge((array) ($work['sameAs'] ?? []), ['https://pubmed.ncbi.nlm.nih.gov/' . $ref['pmid'] . '/'])));
            }
            if (isset($ref['url']) && metcomponents_seo::isHttpUrl($ref['url'])) {
                $work['url'] = $ref['url'];
            }
            $work['abstract'] = $ref['abstract'] ?? null;
            $work['inLanguage'] = metcomponents_seo::language($ref['language'] ?? '');
            $licence = metcomponents_seo::license($ref['license'] ?? '');
            $work['license'] = $licence['url'];
            $work['keywords'] = isset($ref['keywords']) ? implode(', ', metcomponents_seo::listOf($ref['keywords'], ',', 20)) : null;
            // The university a thesis was written at: the extracted
            // publisher, else an authored container.
            $institution = $ref['publisher'] ?? $ref['container-title'] ?? null;
            if ($type === 'Thesis' && $institution !== null) {
                $work['sourceOrganization'] = ['@type' => 'Organization', 'name' => $institution];
            }
            $this->add($work);
            if ($anchor !== null) {
                $this->targets[$anchor] = $id;
            }
            $ids[$i] = $id;
        }
        $this->referenceIds = $ids;
        return $ids;
    }

    /**
     * The references held by publication archives: bibliographies marked
     * `kind="archive"`, or (`auto`) that no citation on the page points
     * into. Keyed by reference index.
     *
     * @return array<int, true>
     */
    private function archivedReferences(): array
    {
        $cites = array_flip(array_map('strval', is_array($this->rec['cites'] ?? null) ? $this->rec['cites'] : []));
        $references = is_array($this->rec['references'] ?? null) ? $this->rec['references'] : [];
        $out = [];
        foreach (is_array($this->rec['bibliographies'] ?? null) ? $this->rec['bibliographies'] : [] as $bibliography) {
            $refs = is_array($bibliography['refs'] ?? null) ? $bibliography['refs'] : [];
            $kind = $bibliography['kind'] ?? 'auto';
            if ($kind === 'auto') {
                $cited = false;
                foreach ($refs as $index) {
                    if (isset($references[$index]['id'], $cites[(string) $references[$index]['id']])) {
                        $cited = true;
                        break;
                    }
                }
                $kind = $cited ? 'cited' : 'archive';
            }
            if ($kind === 'archive') {
                foreach ($refs as $index) {
                    $out[(int) $index] = true;
                }
            }
        }
        return $out;
    }

    /**
     * Bibliographies as collections of the references they hold.
     *
     * @return list<string>
     */
    private function bibliographyNodes(): array
    {
        $out = [];
        foreach (is_array($this->rec['bibliographies'] ?? null) ? $this->rec['bibliographies'] : [] as $n => $bibliography) {
            if (!is_array($bibliography) || ($bibliography['schema'] ?? '') === 'none') {
                continue;
            }
            $parts = [];
            foreach (is_array($bibliography['refs'] ?? null) ? $bibliography['refs'] : [] as $index) {
                if (isset($this->referenceIds[$index])) {
                    $parts[] = metcomponents_seo::ref($this->referenceIds[$index]);
                }
            }
            if ($parts === []) {
                continue;
            }
            $key = (string) ($bibliography['id'] ?? ('n' . ($n + 1)));
            $id = metcomponents_seo::nodeId($this->pageUrl, 'bibliography', $key);
            $this->add([
                '@type' => 'Collection', '@id' => $id,
                'name' => $bibliography['label'] ?? 'References',
                'url' => isset($bibliography['id']) ? $this->pageUrl . '#' . rawurlencode((string) $bibliography['id']) : null,
                'hasPart' => $parts,
            ]);
            if (isset($bibliography['id'])) {
                $this->targets[(string) $bibliography['id']] = $id;
            }
            $out[] = $id;
        }
        return $out;
    }

    /**
     * What the page's cross-references (`<met xref>`) point at that the
     * graph describes, deduplicated.
     *
     * @return list<string>
     */
    private function mentions(): array
    {
        $out = [];
        foreach (is_array($this->rec['xrefs'] ?? null) ? $this->rec['xrefs'] : [] as $target) {
            $id = is_string($target) ? ($this->targets[$target] ?? null) : null;
            if ($id !== null && !in_array($id, $out, true)) {
                $out[] = $id;
            }
        }
        return array_slice($out, 0, 50);
    }

    // ------------------------------------------------------------------
    // Card lists, breadcrumb, dates
    // ------------------------------------------------------------------

    /** @return list<array{main: bool, node: array<string, mixed>}> */
    private function cardLists(): array
    {
        $resolve = $this->ctx['resolvePage'] ?? null;
        $lists = [];
        foreach (is_array($this->rec['card_lists'] ?? null) ? $this->rec['card_lists'] : [] as $n => $list) {
            $items = [];
            foreach (is_array($list['cards'] ?? null) ? $list['cards'] : [] as $index) {
                $card = $this->rec['cards'][$index] ?? null;
                if (!is_array($card)) {
                    continue;
                }
                $item = ['@type' => 'ListItem', 'name' => $card['title'] ?? null, 'description' => $card['subtitle'] ?? null];
                $url = metcomponents_component_manifest::cardItemUrl((string) ($card['href'] ?? ''), $this->abs, $resolve);
                $item['url'] = $url;
                if (isset($card['image'])) {
                    $item['image'] = $this->url((string) $card['image']);
                }
                if (isset($item['name']) || $url !== null) {
                    $items[] = $item;
                }
            }
            if ($items === []) {
                continue;
            }
            foreach ($items as $i => $item) {
                $items[$i]['position'] = $i + 1;
            }
            $lists[] = [
                'main' => (bool) ($list['main'] ?? true),
                'node' => [
                    '@type' => 'ItemList',
                    '@id' => metcomponents_seo::nodeId($this->pageUrl, 'cards', (string) ($n + 1)),
                    'numberOfItems' => count($items),
                    'itemListElement' => $items,
                ],
            ];
        }
        return $lists;
    }

    private function breadcrumbNode(array $props): ?string
    {
        $items = [];
        $crumbs = is_array($this->ctx['breadcrumb'] ?? null) ? $this->ctx['breadcrumb'] : [];
        foreach ($crumbs as $i => $crumb) {
            if (!is_array($crumb) || ($crumb['name'] ?? '') === '' || ($crumb['url'] ?? '') === '') {
                continue;
            }
            $name = $crumb['name'];
            if ($i === count($crumbs) - 1 && self::text($props, 'breadcrumb-name') !== '') {
                $name = self::text($props, 'breadcrumb-name');
            }
            $items[] = ['@type' => 'ListItem', 'position' => count($items) + 1, 'name' => $name, 'item' => $crumb['url']];
        }
        if (count($items) < 2) {
            return null;
        }
        return $this->add(['@type' => 'BreadcrumbList', '@id' => metcomponents_seo::nodeId($this->pageUrl, 'breadcrumb', 'trail'), 'itemListElement' => $items]);
    }

    /**
     * Publication and modification dates. Modification is the page's last
     * edit; publication only what the author states (`date-published`, or
     * - with the site setting - the page's creation time): a file's
     * creation time is not a publication date.
     *
     * @return array{published: ?string, modified: ?string}
     */
    private function dates(array $props): array
    {
        $modified = metcomponents_seo::isoDate($props['date-modified'] ?? '') ?? metcomponents_seo::timestamp((int) ($this->ctx['dateModified'] ?? 0));
        $published = metcomponents_seo::isoDate($props['date-published'] ?? '');
        if ($published === null && ($this->ctx['publishDates'] ?? 'explicit') === 'created') {
            $published = metcomponents_seo::timestamp((int) ($this->ctx['dateCreated'] ?? 0));
        }
        return ['published' => $published, 'modified' => $modified];
    }

    // ------------------------------------------------------------------
    // The page's main entity
    // ------------------------------------------------------------------

    /**
     * Builds an entity (the page's main entity, an additional one, or the
     * site's publisher) from its props and adds it, with the people,
     * organizations and grants it names, to the graph.
     *
     * @param array<string, string> $p the entity props
     * @param array<string, mixed> $header `<met project-header>` data (title, people, institution)
     * @param array<int, string> $images image node ids
     * @param array<int, string> $citations reference node ids
     * @return string|null the entity's @id
     */
    private function entityNode(array $p, string $type, array $header, string $title, string $description, array $images, array $citations, bool $page = true, ?string $forceId = null, bool $site = false): ?string
    {
        $isOrg = in_array($type, metcomponents_seo::ORGANIZATION_TYPES, true);
        $isPerson = $type === 'Person';
        $isWork = !$isOrg && !$isPerson;
        $name = self::text($p, 'name') !== '' ? self::text($p, 'name') : (string) ($header['title'] ?? $title);
        if ($name === '') {
            return null;
        }
        $isStartEntity = $page && $isOrg && !empty($this->ctx['isStart']) && is_array($this->ctx['site'] ?? null);
        // The site's own entity (and the start page's, which is the same
        // one) names its people and organizations site-wide, not per page.
        $scopeSite = $site || $isStartEntity;
        $id = $forceId;
        if ($id === null) {
            $id = $isStartEntity
                ? rtrim((string) $this->ctx['site']['url'], '/') . '/#organization'
                : metcomponents_seo::nodeId($this->pageUrl, 'entity', $page ? 'main' : metcomponents_seo::slug($name));
        }
        $url = metcomponents_seo::isHttpUrl($p['url'] ?? '') ? $p['url'] : ($site ? (string) ($this->ctx['site']['url'] ?? $this->pageUrl) : $this->pageUrl);
        $node = ['@type' => $type, '@id' => $id, 'name' => $name, 'url' => $url];
        if ($page && !$site) {
            $node['mainEntityOfPage'] = metcomponents_seo::ref($this->pageUrl . '#webpage');
        }
        $desc = self::text($p, 'description') !== '' ? self::text($p, 'description') : $description;
        $node['description'] = $desc;
        $alternate = metcomponents_seo::listOf($p['alternate-name'] ?? '', ',', 20);
        $node['alternateName'] = array_values(array_filter($alternate, static function ($a) use ($name): bool { return $a !== $name; }));
        $node['slogan'] = $p['slogan'] ?? null;
        if ($isOrg) {
            $node['legalName'] = $p['legal-name'] ?? null;
        }
        $email = self::text($p, 'email');
        $node['email'] = preg_match('/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/', $email) === 1 ? $email : null;
        $phone = self::text($p, 'telephone');
        $node['telephone'] = preg_match('/^\+?[\d\s().\/-]{5,}$/', $phone) === 1 ? $phone : null;
        $node['address'] = $this->address(self::text($p, 'address'));
        $node['jobTitle'] = $isPerson ? ($p['job-title'] ?? null) : null;
        $node['inLanguage'] = $isWork ? metcomponents_seo::language($p['in-language'] ?? '') : null;

        // Links and identifiers.
        $sameAs = [];
        foreach (metcomponents_seo::listOf($p['same-as'] ?? '', ',', 10) as $link) {
            if (metcomponents_seo::isHttpUrl($link)) {
                $sameAs[] = $link;
            }
        }
        $identifiers = [];
        if (self::text($p, 'identifier') !== '') {
            $identifiers[] = metcomponents_seo::identifier($p['identifier']);
        }
        $ror = self::text($p, 'ror');
        if (preg_match('#^(?:https?://ror\.org/)?([0-9a-z]{9})$#i', $ror, $m) === 1) {
            $sameAs[] = 'https://ror.org/' . strtolower($m[1]);
            $identifiers[] = ['@type' => 'PropertyValue', 'propertyID' => 'ROR', 'value' => strtolower($m[1])];
        }
        $orcid = metcomponents_seo::orcid(self::text($p, 'orcid'));
        if ($orcid !== null) {
            $sameAs[] = 'https://orcid.org/' . $orcid;
            $identifiers[] = ['@type' => 'PropertyValue', 'propertyID' => 'ORCID', 'value' => $orcid];
        }
        if (preg_match('/^Q\d+$/', self::text($p, 'wikidata')) === 1) {
            $sameAs[] = 'https://www.wikidata.org/entity/' . $p['wikidata'];
        }
        $doi = metcomponents_seo::doiUrl($p['doi'] ?? '');
        if ($doi !== null) {
            $sameAs[] = $doi;
            $identifiers[] = ['@type' => 'PropertyValue', 'propertyID' => 'DOI', 'value' => metcomponents_seo::doi($p['doi'])];
        }
        $node['sameAs'] = array_values(array_unique($sameAs));
        $node['identifier'] = count($identifiers) === 1 ? $identifiers[0] : $identifiers;
        if (self::text($p, 'isbn') !== '' && $type === 'Book') {
            $node['isbn'] = $p['isbn'];
        }
        $keywords = metcomponents_seo::listOf($p['keywords'] ?? '', ',', 20);
        $node['keywords'] = $keywords === [] ? null : implode(', ', $keywords);

        // Imagery.
        $logo = isset($p['logo']) ? $this->url($p['logo']) : null;
        $image = isset($p['image']) ? $this->url($p['image']) : null;
        if ($isOrg) {
            $node['logo'] = $logo;
        }
        if ($image === null && $images !== [] && !$site) {
            $first = $this->nodes[array_values($images)[0]]['contentUrl'] ?? null;
            $image = is_string($first) ? $first : null;
        }
        $node['image'] = $image;

        // Dates.
        if ($isOrg) {
            $node['foundingDate'] = metcomponents_seo::isoDate($p['start-date'] ?? '');
            $node['dissolutionDate'] = metcomponents_seo::isoDate($p['end-date'] ?? '');
        }
        if ($isWork) {
            $node['datePublished'] = metcomponents_seo::isoDate($p['date-published'] ?? '');
            $node['dateModified'] = metcomponents_seo::isoDate($p['date-modified'] ?? '') ?? metcomponents_seo::timestamp((int) ($this->ctx['dateModified'] ?? 0));
            $node['dateCreated'] = metcomponents_seo::isoDate($p['date-created'] ?? '');
            $node['headline'] = self::text($p, 'headline') !== '' ? self::text($p, 'headline') : (in_array($type, ['ScholarlyArticle', 'Article', 'TechArticle', 'Report'], true) ? self::cut($name, 110) : null);
            $node['abstract'] = $p['abstract'] ?? null;
            $node['genre'] = $p['genre'] ?? null;
            $node['about'] = $this->things($p['about'] ?? '');
            $node['mentions'] = $this->things($p['mentions'] ?? '');
            if (($p['is-accessible-for-free'] ?? '') !== '') {
                $node['isAccessibleForFree'] = metcomponents_seo::truthy($p['is-accessible-for-free']);
            }
            $licence = metcomponents_seo::license($p['license'] ?? '');
            $node['license'] = $licence['url'];
            $holder = metcomponents_seo::agents($p['copyright-holder'] ?? '', $this->scope($scopeSite), 'Organization', 5);
            if ($holder !== []) {
                $node['copyrightHolder'] = $this->addAgents($holder)[0] ?? null;
            }
            $year = self::text($p, 'copyright-year');
            $node['copyrightYear'] = preg_match('/^\d{4}$/', $year) === 1 ? (int) $year : null;
            $node['copyrightNotice'] = $licence['text'];
        }

        // Funding.
        $funders = $this->addAgents(metcomponents_seo::agents($p['funder'] ?? '', $this->scope($scopeSite), 'Organization', 10));
        if ($funders !== []) {
            $node['funder'] = $funders;
        }
        if (self::text($p, 'funding-id') !== '' && $isOrg) {
            $grantId = $this->add([
                '@type' => 'MonetaryGrant', '@id' => metcomponents_seo::nodeId($this->scope($scopeSite), 'grant', $site ? 'site' : ($page ? 'main' : metcomponents_seo::slug($name))),
                'name' => $name . ' grant', 'identifier' => $p['funding-id'], 'funder' => $funders,
            ]);
            $node['funding'] = $grantId === null ? null : metcomponents_seo::ref($grantId);
        }
        $sponsors = $this->addAgents(metcomponents_seo::agents($p['sponsor'] ?? '', $this->scope($scopeSite), 'Organization', 10));
        if ($sponsors !== [] && !$isPerson) {
            $node['sponsor'] = $sponsors;
        }

        // The institution and the programme.
        $institutionText = self::text($p, 'institution') !== '' ? $p['institution'] : (string) ($header['institution'] ?? '');
        $institutions = $this->addAgents(metcomponents_seo::agents($institutionText, $this->scope($scopeSite), 'Organization', 10));
        $members = [];
        if ($isOrg) {
            foreach ($institutions as $institution) {
                $members[] = ['@type' => 'OrganizationRole', 'roleName' => 'Host institution', 'member' => $institution];
            }
            if (self::text($p, 'program') !== '') {
                $node['parentOrganization'] = ['@type' => 'ResearchProject', 'name' => $p['program']];
            }
        } elseif ($isPerson && $institutions !== []) {
            $node['affiliation'] = $institutions;
        } elseif ($isWork && $institutions !== []) {
            $node['sourceOrganization'] = $institutions[0];
        }

        // People: roles on an organization, direct properties on a work.
        $roles = ['author' => 'Author', 'creator' => 'Creator', 'contributor' => 'Contributor', 'editor' => 'Editor', 'principal-investigator' => 'Principal investigator', 'maintainer' => 'Maintainer'];
        foreach ($roles as $attr => $label) {
            $agents = $this->addAgents(metcomponents_seo::agents($p[$attr] ?? '', $this->scope($scopeSite), 'Person', 30));
            if ($agents === []) {
                continue;
            }
            if ($isWork) {
                $property = $attr === 'principal-investigator' ? 'contributor' : $attr;
                $node[$property] = array_merge((array) ($node[$property] ?? []), $agents);
            } elseif ($isOrg) {
                foreach ($agents as $agent) {
                    $members[] = ['@type' => 'OrganizationRole', 'roleName' => $label, 'member' => $agent];
                }
            }
        }
        if ($isOrg) {
            $resolve = $this->ctx['resolvePage'] ?? null;
            foreach (is_array($header['people'] ?? null) ? $header['people'] : [] as $person) {
                if (!is_array($person) || !is_string($person['name'] ?? null)) {
                    continue;
                }
                $personNode = ['@type' => 'Person', '@id' => metcomponents_seo::nodeId($this->scope($scopeSite), 'person', metcomponents_seo::slug($person['name'])), 'name' => $person['name']];
                $personUrl = is_callable($resolve) && is_string($person['id'] ?? null) ? $resolve($person['id']) : null;
                if (is_string($personUrl) && $personUrl !== '') {
                    $personNode['url'] = $personUrl;
                }
                if (is_string($person['orcid'] ?? null) && metcomponents_seo::orcid($person['orcid']) !== null) {
                    $personNode['sameAs'] = 'https://orcid.org/' . metcomponents_seo::orcid($person['orcid']);
                }
                $personId = $this->add($personNode);
                $reference = $personId === null ? $personNode : metcomponents_seo::ref($personId);
                $members[] = isset($person['role'])
                    ? ['@type' => 'OrganizationRole', 'roleName' => $person['role'], 'member' => $reference]
                    : $reference;
            }
            if ($members !== []) {
                $node['member'] = $members;
            }
        }
        if ($page && !$site && $citations !== [] && !$isPerson) {
            $node['citation'] = array_map([metcomponents_seo::class, 'ref'], array_values($citations));
        }
        if ($page && !$site && $isWork && !empty($this->ctx['siteProps']) && is_array($this->ctx['site'] ?? null)) {
            $origin = rtrim((string) $this->ctx['site']['url'], '/');
            if (metcomponents_seo::clean($this->ctx['siteProps']['name'] ?? '') !== '') {
                $node['publisher'] = metcomponents_seo::ref($origin . '/#organization');
            }
        }
        return $this->add($node);
    }

    /**
     * Adds agent nodes to the graph; returns their references.
     *
     * @param list<array<string, mixed>> $agents
     * @return list<array{'@id': string}>
     */
    private function addAgents(array $agents): array
    {
        $refs = [];
        foreach ($agents as $agent) {
            $id = $this->add($agent);
            if ($id !== null) {
                $refs[] = metcomponents_seo::ref($id);
            }
        }
        return $refs;
    }

    /** "street; locality; region; postal code; country", from the right when shorter. */
    private function address(string $value): ?array
    {
        $parts = metcomponents_seo::listOf($value, ';', 5);
        if ($parts === []) {
            return null;
        }
        $keys = ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry'];
        $address = ['@type' => 'PostalAddress'];
        foreach ($parts as $i => $part) {
            $address[$keys[$i]] = $part;
        }
        return $address;
    }

    /** @return list<array<string, string>>|null named things (`about`, `mentions`) */
    private function things(string $value): ?array
    {
        $out = [];
        foreach (metcomponents_seo::listOf($value, ',', 20) as $name) {
            $out[] = ['@type' => 'Thing', 'name' => $name];
        }
        return $out === [] ? null : $out;
    }

    private static function cut(string $text, int $length): string
    {
        return function_exists('mb_substr') && mb_strlen($text) > $length ? rtrim(mb_substr($text, 0, $length - 1)) . '…' : $text;
    }

    /**
     * Author-supplied JSON-LD (`json-ld`): one node or a list, merged into
     * the graph by @id so it can extend a built node. Only well-formed
     * objects with a `@type` are taken; the context is ours.
     *
     * @return list<array<string, mixed>>
     */
    private function customJsonLd(array $props): array
    {
        $raw = trim((string) ($props['json-ld'] ?? ''));
        if ($raw === '' || strlen($raw) > 20000) {
            return [];
        }
        $data = json_decode(html_entity_decode($raw, ENT_QUOTES | ENT_HTML5, 'UTF-8'), true, 12);
        if (!is_array($data)) {
            $this->problems[] = 'json-ld is not valid JSON';
            return [];
        }
        $items = isset($data['@type']) || isset($data['@graph']) ? [$data] : $data;
        $out = [];
        foreach ($items as $item) {
            foreach (isset($item['@graph']) && is_array($item['@graph']) ? $item['@graph'] : [$item] as $node) {
                if (!is_array($node) || !isset($node['@type'])) {
                    continue;
                }
                unset($node['@context']);
                if (!isset($node['@id'])) {
                    $node['@id'] = metcomponents_seo::nodeId($this->pageUrl, 'custom', (string) (count($out) + 1));
                }
                $out[] = $node;
            }
        }
        return array_slice($out, 0, 20);
    }

    // ------------------------------------------------------------------
    // Head tags
    // ------------------------------------------------------------------

    /**
     * The page's primary share image: `social-image`, then `image`, then the
     * page's first figure a crawler can show (never an SVG), then the
     * site's logo as a small card.
     *
     * @param array<int, string> $images image node ids
     * @return array<string, mixed> url, width, height, alt, isLogo, nodeId, pageImageId
     */
    private function primaryImage(array $props, array $images): array
    {
        $alt = self::text($props, 'social-image-alt');
        $explicit = self::text($props, 'social-image') !== '' ? $props['social-image'] : self::text($props, 'image');
        if ($explicit !== '') {
            $url = $this->url($explicit);
            if ($url !== null) {
                $size = $this->size($explicit);
                $node = ['@type' => 'ImageObject', '@id' => metcomponents_seo::nodeId($this->pageUrl, 'image', 'social'), 'contentUrl' => $url, 'url' => $url, 'caption' => $alt, 'width' => $size[0] ?? null, 'height' => $size[1] ?? null, 'inLanguage' => $this->lang];
                $this->add($node);
                return ['url' => $url, 'width' => $size[0] ?? null, 'height' => $size[1] ?? null, 'alt' => $alt, 'pageImageId' => $node['@id']];
            }
        }
        // A figure marked `representative` is tried before the others.
        $ordered = [];
        foreach ($images as $i => $id) {
            if (!empty($this->rec['images'][$i]['representative'])) {
                $ordered[$i] = $id;
            }
        }
        $ordered += $images;
        foreach ($ordered as $i => $id) {
            $node = $this->nodes[$id] ?? [];
            $url = (string) ($node['thumbnailUrl'] ?? $node['contentUrl'] ?? '');
            $content = (string) ($node['contentUrl'] ?? '');
            $candidate = metcomponents_seo::socialImageType($content) !== null ? $content : (metcomponents_seo::socialImageType($url) !== null ? $url : '');
            if ($candidate !== '') {
                $image = $this->rec['images'][$i] ?? [];
                // Measure the file that is offered, not the preview next to it.
                $isFull = $candidate === $content && isset($image['fullSrc']);
                $size = $this->size((string) ($isFull ? $image['fullSrc'] : ($image['src'] ?? '')));
                return [
                    'url' => $candidate,
                    'width' => $size[0] ?? ($isFull ? null : ($node['width'] ?? null)),
                    'height' => $size[1] ?? ($isFull ? null : ($node['height'] ?? null)),
                    'alt' => $alt !== '' ? $alt : (string) ($node['description'] ?? $node['caption'] ?? $node['name'] ?? ''),
                    'nodeId' => $id,
                ];
            }
        }
        $site = is_array($this->ctx['siteProps'] ?? null) ? $this->ctx['siteProps'] : [];
        $logo = isset($site['logo']) ? $this->url((string) $site['logo']) : null;
        if ($logo !== null && metcomponents_seo::socialImageType($logo) !== null) {
            return ['url' => $logo, 'alt' => (string) ($this->ctx['site']['name'] ?? ''), 'isLogo' => true];
        }
        return [];
    }

    /** @return array{0: int, 1: int}|null */
    private function size(string $source): ?array
    {
        $callable = $this->ctx['imageSize'] ?? null;
        $size = is_callable($callable) ? $callable($source) : null;
        return is_array($size) && ($size[0] ?? 0) > 0 && ($size[1] ?? 0) > 0 ? [(int) $size[0], (int) $size[1]] : null;
    }

    /**
     * @param array<string, string> $props
     * @param array<string, mixed> $primary
     * @param array<string, ?string> $dates
     * @param array<int, string> $citations
     * @return list<array<string, mixed>> head tags: attr, key, value, replace
     */
    private function headTags(array $props, string $entityType, bool $isMain, string $title, string $description, string $abstract, array $primary, array $dates, array $citations, string $inLanguage): array
    {
        $ctx = $this->ctx;
        $tags = [];
        $push = static function (array $triples, bool $replace = false) use (&$tags): void {
            foreach ($triples as $t) {
                $tags[] = ['attr' => $t[0], 'key' => $t[1], 'value' => $t[2], 'replace' => $replace];
            }
        };
        $socialTitle = self::text($props, 'social-title') !== '' ? $props['social-title'] : $title;
        $socialDescription = self::text($props, 'social-description') !== '' ? $props['social-description'] : $description;
        $type = ($ctx['isStart'] ?? false) ? 'website' : ($entityType === 'Person' && $isMain ? 'profile' : 'article');
        $ogType = self::text($props, 'og-type');
        if (preg_match('/^(?:website|article|profile|book|music\.song|video\.other)$/', $ogType) === 1) {
            $type = $ogType === 'book' || strpos($ogType, '.') !== false ? $type : $ogType;
        }
        $locale = metcomponents_seo::language($ctx['language'] ?? '');
        $facts = [
            'url' => $this->pageUrl,
            'title' => $socialTitle,
            'description' => $socialDescription,
            'siteName' => (string) ($ctx['site']['name'] ?? ''),
            'locale' => $locale === null ? '' : str_replace('-', '_', $locale),
            'type' => $type,
            'image' => $primary === [] ? null : [
                'url' => $primary['url'] ?? '', 'width' => $primary['width'] ?? null, 'height' => $primary['height'] ?? null,
                'alt' => $primary['alt'] ?? '', 'isLogo' => !empty($primary['isLogo']),
            ],
            'published' => $dates['published'],
            'modified' => $dates['modified'],
            'tags' => $isMain ? metcomponents_seo::listOf($props['keywords'] ?? '', ',', 10) : [],
            'authors' => $this->authorUrls($props),
            'twitter' => [
                'card' => self::text($props, 'twitter-card'),
                'site' => self::text($props, 'twitter-site') !== '' ? $props['twitter-site'] : (string) ($ctx['twitterSite'] ?? ''),
                'creator' => self::text($props, 'twitter-creator'),
            ],
        ];
        $push(metcomponents_seo::socialTags($facts));

        // The meta description: an explicit one replaces another plugin's.
        $meta = metcomponents_component_manifest::metaDescription(self::text($props, 'description') !== '' ? $props['description'] : $abstract);
        if ($meta !== '') {
            $push([['name', 'description', $meta]], self::text($props, 'description') !== '');
        }
        // Robots: the author's directive replaces core's.
        $robots = self::robots($props['robots'] ?? '');
        if ($robots !== null) {
            $push([['name', 'robots', $robots]], true);
        }
        if (self::text($props, 'keywords') !== '' && $isMain) {
            $push([['name', 'keywords', implode(',', metcomponents_seo::listOf($props['keywords'], ',', 20))]], true);
        }
        $names = [];
        foreach (['author', 'creator'] as $attr) {
            foreach (metcomponents_seo::agents($props[$attr] ?? '', $this->pageUrl, 'Person', 10) as $agent) {
                $names[] = $agent['name'];
            }
        }
        if ($names !== []) {
            $push([['name', 'author', implode(', ', array_values(array_unique($names)))]]);
        }
        foreach (metcomponents_seo::listOf($props['extra-meta'] ?? '', ';', 20) as $pair) {
            $parts = explode('=', $pair, 2);
            if (count($parts) === 2 && preg_match(self::EXTRA_META_NAMES, trim($parts[0])) === 1 && trim($parts[1]) !== '') {
                $push([['name', strtolower(trim($parts[0])), trim($parts[1])]]);
            }
        }
        // Canonical: only the author's own (core always writes the page's).
        if (metcomponents_seo::isHttpUrl($props['canonical'] ?? '')) {
            $tags[] = ['attr' => 'canonical', 'key' => 'canonical', 'value' => $props['canonical'], 'replace' => true];
        }
        $push($this->scholar($props, $entityType, $isMain, $title, $abstract, $dates, $citations, $inLanguage));
        return $tags;
    }

    /** @return list<string> profile URLs of the page's authors, for `article:author`. */
    private function authorUrls(array $props): array
    {
        $out = [];
        foreach (['author', 'creator'] as $attr) {
            foreach (metcomponents_seo::agents($props[$attr] ?? '', $this->pageUrl, 'Person', 10) as $agent) {
                $url = $agent['url'] ?? $agent['sameAs'] ?? null;
                if (is_string($url)) {
                    $out[] = $url;
                }
            }
        }
        return $out;
    }

    /** A `robots` directive from an allow-list of tokens, or null. */
    private static function robots($value): ?string
    {
        $tokens = [];
        foreach (metcomponents_seo::listOf($value, ',', 12) as $token) {
            $token = strtolower(str_replace(' ', '', $token));
            if (preg_match('/^(?:all|none|index|noindex|follow|nofollow|noarchive|nosnippet|notranslate|noimageindex|max-snippet:-?\d+|max-video-preview:-?\d+|max-image-preview:(?:none|standard|large))$/', $token) === 1) {
                $tokens[] = $token;
            }
        }
        return $tokens === [] ? null : implode(',', array_values(array_unique($tokens)));
    }

    /**
     * Google Scholar tags: for a scholarly entity page (`scholar-tags`
     * `auto`), or whenever `scholar-tags="on"`.
     *
     * @return list<array{0: string, 1: string, 2: string}>
     */
    private function scholar(array $props, string $entityType, bool $isMain, string $title, string $abstract, array $dates, array $citations, string $inLanguage): array
    {
        $mode = strtolower(self::text($props, 'scholar-tags'));
        $setting = (string) ($this->ctx['scholar'] ?? 'auto');
        if ($mode === 'off' || ($mode === '' && $setting === 'off')) {
            return [];
        }
        $wanted = $mode === 'on' || ($mode === '' && $setting === 'on') || in_array($entityType, self::SCHOLARLY_TYPES, true);
        if (!$wanted || !$isMain) {
            return [];
        }
        $authors = [];
        foreach (['author', 'creator'] as $attr) {
            foreach (metcomponents_seo::agents($props[$attr] ?? '', $this->pageUrl, 'Person', 30) as $agent) {
                $authors[] = (string) $agent['name'];
            }
        }
        $references = [];
        foreach ($citations as $i => $id) {
            $ref = $this->rec['references'][$i] ?? null;
            if (!is_array($ref)) {
                continue;
            }
            $pages = metcomponents_seo::clean($ref['pages'] ?? '');
            $first = $pages;
            $last = '';
            if (preg_match('/^\s*(\w+)\s*[-\x{2013}\x{2014}]+\s*(\w+)\s*$/u', $pages, $range) === 1) {
                $first = $range[1];
                $last = $range[2];
            }
            $refAuthors = [];
            foreach (metcomponents_seo::listOf($ref['authors'] ?? '', ';', 30) as $a) {
                $refAuthors[] = trim($a, '{}');
            }
            $references[] = [
                'title' => $ref['publication-title'] ?? '', 'authors' => $refAuthors,
                'date' => metcomponents_seo::isoDate($ref['date'] ?? '') ?? ($ref['year'] ?? ''),
                'journal' => $ref['container-title'] ?? '', 'volume' => $ref['volume'] ?? '', 'issue' => $ref['issue'] ?? '',
                'firstpage' => $first, 'lastpage' => $last, 'doi' => metcomponents_seo::doi($ref['doi'] ?? '') ?? '',
            ];
        }
        return metcomponents_seo::scholarTags([
            'title' => self::text($props, 'headline') !== '' ? $props['headline'] : (self::text($props, 'name') !== '' ? $props['name'] : $title),
            'authors' => $authors,
            'date' => $dates['published'] ?? '',
            'doi' => metcomponents_seo::doi($props['doi'] ?? '') ?? '',
            'abstractUrl' => $this->pageUrl,
            'language' => $inLanguage,
            'keywords' => metcomponents_seo::listOf($props['keywords'] ?? '', ',', 20),
            'references' => $references,
        ]);
    }
}

<?php

use dokuwiki\Extension\ActionPlugin;
use dokuwiki\Extension\EventHandler;
use dokuwiki\Extension\Event;

/**
 * Injects the single met-components.js bundle into the <head> of every
 * page, plus the runtime-config pipeline (design.md's runtime-config
 * pipeline, implementation.md Phase 9): a site admin can drop a JSON file
 * at DOKU_INC/conf/metcomponents.json to override component defaults/theme
 * tokens (`src/config/runtimeConfig.schema.ts`'s shape) without touching
 * this plugin's own files (which a future plugin update would overwrite).
 * The actual components live entirely in the separate met-components repo
 * and are built there - deploying a new version is just: build the repo,
 * then rsync its dist/ folder into this plugin's dist/ folder on the
 * server. Nothing here ever needs to change for that.
 */
class action_plugin_metcomponents extends ActionPlugin
{
    public function register(EventHandler $controller): void
    {
        // A high sort value: run after the template's and other plugins' head
        // tags are in the list, so de-duplication never depends on hook order.
        $controller->register_hook('TPL_METAHEADER_OUTPUT', 'BEFORE', $this, 'injectAssets', null, 1000);
        $controller->register_hook('AJAX_CALL_UNKNOWN', 'BEFORE', $this, 'serveRuntimeConfig');
        $controller->register_hook('PARSER_HANDLER_DONE', 'AFTER', $this, 'repairUnclosedScopes');
        $controller->register_hook('MEDIA_SENDFILE', 'BEFORE', $this, 'allowCrossOriginMediaRead');
        $controller->register_hook('RENDERER_CONTENT_POSTPROCESS', 'AFTER', $this, 'prioritizeFirstImage');
        // Responsive images (inc/image/): AVIF/WebP derivatives are served
        // through core's fetch.php, and follow their source's lifecycle.
        $controller->register_hook('MEDIA_RESIZE', 'BEFORE', $this, 'serveImageDerivative');
        $controller->register_hook('MEDIA_UPLOAD_FINISH', 'AFTER', $this, 'purgeReplacedImage');
        $controller->register_hook('MEDIA_DELETE_FILE', 'AFTER', $this, 'purgeDeletedImage');
        $controller->register_hook('PARSER_CACHE_USE', 'BEFORE', $this, 'dependOnPageMedia');
    }

    /**
     * `fetch.php?media=..&w=..&f=avif|webp&tok=..`: swaps in the cached
     * derivative (encoding it on the first request). Core has already
     * checked the media ACL and the resize token and still sends the file,
     * so conditional requests, ranges, cache headers and X-Sendfile all
     * behave as for any media file. When there is no derivative core serves
     * the ordinary resize or the original - see
     * metcomponents_image_handler::resize().
     */
    public function serveImageDerivative(Event $event): void
    {
        global $INPUT;
        // Every media request passes here: do nothing unless a format is asked for.
        if (!is_array($event->data) || $INPUT->str('f') === '' || !$this->loadImages()) {
            return;
        }
        if (metcomponents_image_handler::resize($event->data)) {
            $event->preventDefault();
        }
    }

    /** A media file was uploaded over (or restored): its derivatives are stale. */
    public function purgeReplacedImage(Event $event): void
    {
        $id = is_array($event->data) ? ($event->data[2] ?? null) : null;
        if (is_string($id) && $this->loadImages()) {
            metcomponents_image_handler::purge($id);
        }
    }

    /** A media file was deleted: so are its derivatives. */
    public function purgeDeletedImage(Event $event): void
    {
        $id = is_array($event->data) ? ($event->data['id'] ?? null) : null;
        if (is_string($id) && $this->loadImages()) {
            metcomponents_image_handler::purge($id);
        }
    }

    /**
     * A page's cached HTML carries the size and candidate widths of the
     * images it shows, so it must be rendered again when one is replaced:
     * the page cache depends on those media files (recorded in the page's
     * metadata when it was last rendered - component.php recordMedia()).
     * A page with math likewise carries pre-rendered MathML, so it depends
     * on the math cache (scripts/prerender-math.mjs, run after pages
     * change) and on the configuration it was built for.
     */
    public function dependOnPageMedia(Event $event): void
    {
        $cache = $event->data;
        if (!is_object($cache) || ($cache->mode ?? null) !== 'xhtml' || !is_string($cache->page ?? null)) {
            return;
        }
        $media = p_get_metadata($cache->page, 'plugin_metcomponents media', METADATA_DONT_RENDER);
        foreach (is_array($media) ? array_keys($media) : [] as $id) {
            $cache->depends['files'][] = mediaFN((string) $id);
        }
        $tags = p_get_metadata($cache->page, 'plugin_metcomponents tags', METADATA_DONT_RENDER);
        if (is_array($tags) && isset($tags['met-math'])) {
            foreach (['math-cache.json', 'math-config.json'] as $file) {
                $path = __DIR__ . '/dist/' . $file;
                if (is_file($path)) {
                    $cache->depends['files'][] = $path;
                }
            }
        }
    }

    /**
     * Loads inc/image/ (PHP 8.1+) - just that, not the 160 KB component
     * renderer, since media requests are the hottest path of the site.
     * False where it cannot be loaded.
     */
    private function loadImages(): bool
    {
        require_once __DIR__ . '/inc/image/load.php';
        return class_exists('metcomponents_image_handler', false);
    }

    /**
     * The lightbox's download button fetch()es the image so it can save it
     * under its real filename - which a browser only allows across origins
     * (a page on another host or port showing this wiki's media) when the
     * response carries Access-Control-Allow-Origin. Without it, fetch() is
     * blocked and the button can only open the image in a new tab.
     *
     * Only for media anonymous users may read (`ispublic`): a cross-origin
     * fetch() sends no cookies, so this exposes nothing anyone couldn't
     * already open directly, and ACL-protected media stays same-origin only.
     */
    public function allowCrossOriginMediaRead(Event $event): void
    {
        if (!empty($event->data['ispublic']) && !headers_sent()) {
            header('Access-Control-Allow-Origin: *');
        }
    }

    /**
     * An unclosed container reaches the renderer with no EXIT instruction, so
     * a scope that swapped the render buffer on ENTER would never restore it
     * and the page output before it would be lost. Appends the missing EXITs
     * - see metcomponents_component_manifest::repairUnclosedScopes().
     */
    public function repairUnclosedScopes(Event $event): void
    {
        $handler = $event->data;
        if (!is_object($handler) || !isset($handler->calls) || !is_array($handler->calls)) {
            return;
        }
        require_once __DIR__ . '/inc/component.php';
        metcomponents_component_manifest::repairUnclosedScopes($handler->calls);
        metcomponents_project::apply($handler->calls);
        metcomponents_component_manifest::ingestBibliographyLists($handler->calls);
        metcomponents_citation::resolve($handler->calls);
        metcomponents_component_manifest::nameXrefs($handler->calls);
        metcomponents_component_manifest::annotateTabsPreviews($handler->calls);
    }

    /**
     * Every server-rendered fallback image is `loading="lazy"` unless its
     * author asked for a priority (component.php fallbackImage()) - right
     * for the many figures further down a project page, but the page's
     * FIRST image is usually its largest above-the-fold content (the LCP
     * element), and lazy-loading that one only delays it: the browser
     * waits for layout before even requesting it. So, once per rendered
     * page, the first fallback image that carries no authored priority
     * loads eagerly instead. Everything else is unchanged. The docs
     * compiler applies the same pass (compile.ts prioritizeFirstImage()).
     */
    public function prioritizeFirstImage(Event $event): void
    {
        if (($event->data[0] ?? null) !== 'xhtml' || !is_string($event->data[1] ?? null)) {
            return;
        }
        require_once __DIR__ . '/inc/component.php';
        $event->data[1] = metcomponents_component_manifest::prioritizeFirstImage($event->data[1]);
    }

    /**
     * The page's search and sharing data, written into the head: one
     * schema.org JSON-LD `@graph`, Open Graph and Twitter tags, the meta
     * description, Google Scholar tags and the author's robots / canonical
     * overrides. Only on a normal view of an existing, indexable page - not
     * a missing page, an old revision, a hidden page or any other action.
     * All the rules are in inc/seo.php and inc/seo-build.php.
     */
    private function injectSeo(Event $event): void
    {
        global $ID, $ACT, $REV, $INFO;
        if (($ACT ?? '') !== 'show' || !is_string($ID ?? null) || !function_exists('p_get_metadata') || !empty($REV)) {
            return;
        }
        $exists = is_array($INFO ?? null) && array_key_exists('exists', $INFO) ? (bool) $INFO['exists'] : page_exists($ID);
        if (!$exists || (function_exists('isHiddenPage') && isHiddenPage($ID))) {
            return;
        }
        $recorded = p_get_metadata($ID, 'plugin_metcomponents');
        $allPages = (bool) $this->getConf('seo_all_pages');
        if (!is_array($recorded)) {
            if (!$allPages) {
                return;
            }
            $recorded = [];
        }
        if (!$allPages && empty($recorded['present']) && empty($recorded['tags'])) {
            return;
        }
        $result = metcomponents_component_manifest::structuredData($recorded, $this->pageContext($ID));
        $this->applyTags($event, $result['tags']);
        if ($result['jsonld'] !== null) {
            $json = metcomponents_seo::encode($result['jsonld']);
            if ($json !== null) {
                $event->data['script'][] = ['type' => 'application/ld+json', '_data' => $json];
            }
        }
        if ($this->getConf('seo_debug') && $result['problems'] !== []) {
            // What the validator removed and why, for the page source.
            $event->data['script'][] = ['type' => 'application/json', 'id' => 'met-seo-problems', '_data' => (string) json_encode($result['problems'], JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)];
        }
    }

    /**
     * The canonical URL of a page, the one core writes into
     * `<link rel="canonical">`: the start page is the site root.
     */
    private function pageUrl(string $id): string
    {
        global $conf;
        return is_string($conf['start'] ?? null) && $id === $conf['start'] ? DOKU_URL : wl($id, '', true, '&');
    }

    /**
     * What the builder needs to know about this page and wiki and cannot
     * read from the page's recorded metadata.
     *
     * @return array<string, mixed>
     */
    private function pageContext(string $id): array
    {
        global $conf;
        $origin = preg_match('#^(https?://[^/]+)#i', DOKU_URL, $m) === 1 ? $m[1] : '';
        $scheme = strtolower((string) parse_url(DOKU_URL, PHP_URL_SCHEME));
        $absolute = static function (string $src) use ($origin, $scheme): ?string {
            $src = trim($src);
            if (preg_match('#^https?://#i', $src) === 1) {
                return $src;
            }
            if ($origin === '') {
                return null;
            }
            if (strpos($src, '//') === 0) {
                return ($scheme === 'https' ? 'https:' : 'http:') . $src;
            }
            if ($src !== '' && $src[0] === '/') {
                return $origin . $src;
            }
            // A bare media id (`projects:fig.png`): the original file, never a resized copy.
            if (preg_match('#^[\w.-]+(?::[\w.-]+)+$#', $src) === 1) {
                return ml($src, '', true, '&', true);
            }
            // A relative path: from the wiki's root, never up out of it.
            if ($src === '' || strpos($src, '..') !== false || preg_match('#^[\w][\w./%~+-]*$#', $src) !== 1) {
                return null;
            }
            return DOKU_URL . preg_replace('#^\./#', '', $src);
        };
        $imageSize = static function (string $src): ?array {
            $media = null;
            if (preg_match('#^[\w.-]+(?::[\w.-]+)+$#', $src) === 1) {
                $media = $src;
            } elseif (preg_match('#[?&]media=([^&\#]+)#', $src, $m) === 1) {
                $media = rawurldecode($m[1]);
            }
            if ($media === null || !function_exists('mediaFN')) {
                return null;
            }
            $file = mediaFN(cleanID($media));
            $size = is_file($file) ? @getimagesize($file) : false;
            return is_array($size) && $size[0] > 0 && $size[1] > 0 ? [$size[0], $size[1]] : null;
        };
        $identity = $this->siteIdentity($absolute);
        $start = is_string($conf['start'] ?? null) ? $conf['start'] : 'start';
        $title = (string) (p_get_metadata($id, 'title') ?? '');
        $pageUrl = $this->pageUrl($id);
        return [
            'pageId' => $id,
            'pageUrl' => $pageUrl,
            'isStart' => $id === $start,
            'title' => $title,
            'abstract' => (string) (p_get_metadata($id, 'description abstract') ?? ''),
            'language' => is_string($conf['lang'] ?? null) ? $conf['lang'] : '',
            'site' => $identity['site'],
            'siteProps' => $identity['props'],
            'absolute' => $absolute,
            'imageSize' => $imageSize,
            'breadcrumb' => $this->breadcrumbTrail($id, $title),
            'cards' => (bool) $this->getConf('seo_cards'),
            'scholar' => (string) $this->getConf('seo_scholar_tags'),
            'publishDates' => (string) $this->getConf('seo_publish_dates'),
            'twitterSite' => (string) $this->getConf('seo_twitter_site'),
            'dateModified' => (int) (p_get_metadata($id, 'date modified') ?? 0),
            'dateCreated' => (int) (p_get_metadata($id, 'date created') ?? 0),
            'headings' => count(is_array($toc = p_get_metadata($id, 'description tableofcontents')) ? $toc : []),
            'resolvePage' => static function (string $link) use ($id): ?string {
                [$page, $hash] = array_pad(explode('#', $link, 2), 2, '');
                if (class_exists('\\dokuwiki\\File\\PageResolver')) {
                    $page = (new \dokuwiki\File\PageResolver($id))->resolveId($page);
                }
                if ($page === '' || !page_exists($page)) {
                    return null;
                }
                return wl($page, '', true, '&') . ($hash !== '' ? '#' . rawurlencode(sectionID($hash, $unused)) : '');
            },
        ];
    }

    /**
     * Writes the builder's head tags. Every tag is added once, and only when
     * nothing else (the template, another plugin, core) already wrote it -
     * unless the author's own value is explicit (`replace`), which then
     * takes the other's place. Tags that may legitimately repeat
     * (`article:tag`, `citation_author`, …) are never merged with a
     * template's.
     *
     * @param list<array<string, mixed>> $tags
     */
    private function applyTags(Event $event, array $tags): void
    {
        $keyOf = static function (array $meta): string {
            return strtolower((string) ($meta['property'] ?? $meta['name'] ?? ''));
        };
        $foreign = [];
        foreach ($event->data['meta'] ?? [] as $meta) {
            if ($keyOf($meta) !== '') {
                $foreign[$keyOf($meta)] = true;
            }
        }
        $repeatable = metcomponents_seo::repeatableKeys();
        $written = [];
        foreach ($tags as $tag) {
            $key = (string) $tag['key'];
            $value = (string) $tag['value'];
            if ($key === 'canonical') {
                $replaced = false;
                foreach ($event->data['link'] ?? [] as $i => $link) {
                    if (($link['rel'] ?? '') === 'canonical') {
                        $event->data['link'][$i]['href'] = $value;
                        $replaced = true;
                    }
                }
                if (!$replaced) {
                    $event->data['link'][] = ['rel' => 'canonical', 'href' => $value];
                }
                continue;
            }
            $isRepeatable = in_array($key, $repeatable, true);
            if (!empty($tag['replace']) && isset($foreign[$key])) {
                $event->data['meta'] = array_values(array_filter($event->data['meta'] ?? [], static function ($meta) use ($key, $keyOf): bool {
                    return $keyOf($meta) !== $key;
                }));
                unset($foreign[$key]);
            }
            if (isset($foreign[$key]) || (!$isRepeatable && isset($written[$key])) || isset($written[$key . "\0" . $value])) {
                continue;
            }
            $event->data['meta'][] = [(string) $tag['attr'] => $key, 'content' => $value];
            $written[$key] = true;
            $written[$key . "\0" . $value] = true;
        }
    }

    /**
     * The site's identity: the wiki (name, URL, alternate names) and the
     * props of the start page's `<met seo>`, from which the builder makes the
     * organization that publishes it - declared once there, referenced by
     * one @id from every page.
     *
     * @return array{site: ?array<string, mixed>, props: array<string, string>}
     */
    private function siteIdentity(callable $absolute): array
    {
        global $conf;
        $start = is_string($conf['start'] ?? null) ? $conf['start'] : 'start';
        $props = p_get_metadata($start, 'plugin_metcomponents seo props');
        $props = is_array($props) ? $props : [];
        $plain = static function (string $key) use ($props): string {
            return trim((string) ($props[$key] ?? ''));
        };
        $siteName = $plain('site-name') !== '' ? $plain('site-name') : (is_string($conf['title'] ?? null) ? trim($conf['title']) : '');
        if ($siteName === '') {
            return ['site' => null, 'props' => []];
        }
        $site = ['name' => $siteName, 'url' => DOKU_URL];
        if ($plain('name') !== '') {
            $alternate = metcomponents_seo::listOf($plain('alternate-name'), ',', 20);
            $site['alternateName'] = array_values(array_unique(array_merge([$plain('name')], $alternate)));
        }
        return ['site' => $site, 'props' => $props];
    }

    /**
     * The page's place in the wiki as a breadcrumb trail for structured
     * data: the start page, each namespace that has its own start page,
     * and the page itself. Namespace and page names are their first
     * heading where DokuWiki knows one. URLs are the canonical ones.
     *
     * @return list<array{name: string, url: string}>
     */
    private function breadcrumbTrail(string $id, string $title): array
    {
        global $conf;
        $start = is_string($conf['start'] ?? null) ? $conf['start'] : 'start';
        $heading = static function (string $page, string $fallback): string {
            $first = function_exists('p_get_first_heading') ? (string) (p_get_first_heading($page) ?? '') : '';
            return trim($first) !== '' ? trim($first) : $fallback;
        };
        $siteName = is_string($conf['title'] ?? null) && trim($conf['title']) !== '' ? trim($conf['title']) : 'Home';
        $trail = [];
        if ($id !== $start && page_exists($start)) {
            $trail[] = ['name' => $siteName, 'url' => $this->pageUrl($start)];
        }
        $ns = '';
        $parts = explode(':', $id);
        array_pop($parts);
        foreach ($parts as $part) {
            $ns = $ns === '' ? $part : $ns . ':' . $part;
            // A namespace's own page: ns:start, else ns:ns, else a page named ns.
            foreach ([$ns . ':' . $start, $ns . ':' . $part, $ns] as $candidate) {
                if ($candidate !== $id && page_exists($candidate)) {
                    $trail[] = ['name' => $heading($candidate, ucfirst(str_replace('_', ' ', $part))), 'url' => $this->pageUrl($candidate)];
                    break;
                }
            }
        }
        $trail[] = ['name' => $title !== '' ? $title : $heading($id, noNS($id)), 'url' => $this->pageUrl($id)];
        return $trail;
    }

    public function injectAssets(Event $event): void
    {
        // A cached page view renders no syntax at all, so nothing else may
        // have loaded the shared helper class (and its PHP 7.4 polyfills)
        // that the head entries below use.
        require_once __DIR__ . '/inc/component.php';
        require_once __DIR__ . '/inc/seo.php';
        $this->injectStylesheets($event);
        $this->injectSeo($event);
        // `math_delimiters=off` turns delimiter math off in the browser too
        // (src/shared/delimiterMath.ts reads this), not only in the syntax
        // mode, so script-inserted or formatted text is left alone as well.
        if ((string) $this->getConf('math_delimiters') === 'off') {
            $event->data['meta'][] = ['name' => 'met-math-delimiters', 'content' => 'off'];
        }

        $bundle = DOKU_BASE . 'lib/plugins/metcomponents/dist/met-components.js';

        // A cache-busting query param, so editors never have to think about
        // browser caching after a deploy. This ONLY covers the loader script
        // itself (a fixed, un-hashed filename by design - see
        // vite.config.ts) - every component chunk it dynamically imports
        // has its own content hash instead, so a changed chunk gets a brand
        // new URL automatically.
        $version = $this->assetVersion('met-components.js');
        $this->injectModulePreloads($event);

        // The site's runtime-config override (conf/metcomponents.json),
        // inlined as data in a classic, non-deferred script - which runs
        // synchronously as parsed, so the global is set before the module
        // script below (deferred, like every module script) executes; read
        // by src/bootstrap.ts. Components defer their first render until
        // the config is applied (so they never flash built-in defaults),
        // and inlining keeps that off the network: the previous design
        // made every page fetch lib/exe/ajax.php?call=metcomponents_config
        // (a whole second DokuWiki request, up to an 8 s timeout) before
        // any component could paint - even when no config file existed.
        // This method already read the file on every page view to
        // version that URL, so inlining costs nothing extra.
        //
        // Not shape-validated here (the client validates and fails open,
        // see serveRuntimeConfig()); only well-formed JSON is emitted, and
        // nothing at all when there is no usable file - components then
        // render immediately with their built-in defaults. JSON_HEX_* keep
        // `</script>`, `<!--` and quotes inert inside the inline script.
        $configPath = DOKU_INC . 'conf/metcomponents.json';
        $config = null;
        if (is_readable($configPath)) {
            $configRaw = file_get_contents($configPath);
            if ($configRaw !== false) {
                $config = json_decode($configRaw);
            }
        }
        if ($config !== null) {
            $configJson = json_encode(
                $config,
                JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE,
            );
            if ($configJson !== false) {
                $event->data['script'][] = [
                    'type'  => 'text/javascript',
                    '_data' => 'window.__MET_COMPONENTS_CONFIG__ = ' . $configJson . ';',
                ];
            }
        }

        $event->data['script'][] = [
            // type="module" (not the previous "text/javascript") - the
            // loader uses dynamic import() to fetch only whichever
            // components a given page actually needs (see
            // src/bootstrap.ts), which requires real module context; a
            // classic script can't use import() as a lazy per-page loader
            // the same way. Module scripts are deferred by default per
            // the HTML spec, so no `defer` attribute is needed (it has no
            // effect on a module script).
            'type'  => 'module',
            'src'   => $bundle . '?v=' . $version,
            '_data' => '',
        ];

        // Without JavaScript nothing will ever upgrade `<met-tabs>`, so its
        // pre-upgrade look (fallback.css: a tab strip over one panel, held
        // by CSS animations) must not even start - readers get every
        // panel stacked under its own heading, as before.
        $noscript = @file_get_contents(DOKU_PLUGIN . 'metcomponents/inc/noscript.css');
        // ...and text and links on cards and figures (component.php
        // fallbackText()) are shown. Slider slides already render their
        // final markup. No-JS only: never part of
        // the `style` copy of noscript.css below.
        $noscriptContent = @file_get_contents(DOKU_PLUGIN . 'metcomponents/inc/noscript-content.css');
        if ($noscriptContent !== false) {
            // Inlined into every page: comments and indentation dropped.
            $noscriptContent = preg_replace(['#/\*.*?\*/#s', '/\s*\n\s*/'], ['', ' '], $noscriptContent) ?? '';
        }
        if ($noscript !== false || $noscriptContent !== false) {
            $event->data['noscript'][] = ['_data' => '<style>'
                . trim((string) $noscript) . "\n" . trim((string) $noscriptContent) . '</style>'];
        }
        if ($noscript !== false) {
            // The same when the site's own defaults give tabs a layout the
            // strip does not reproduce (tabsPreviewMatches()): checked here,
            // per request, because pages are rendered and cached without
            // the site config, which can change at any time.
            $tabsDefaults = $config->components->tabs ?? null;
            if (is_object($tabsDefaults)
                && !metcomponents_component_manifest::tabsPreviewMatches(array_map('strval', array_filter(
                    (array) $tabsDefaults,
                    'is_string',
                )))) {
                $event->data['style'][] = ['type' => 'text/css', '_data' => trim($noscript)];
            }
        }
    }

    /**
     * Components whose chunks are preloaded when a page uses them: only
     * `<met-tabs>`, whose upgrade is what makes the page interactive. Every
     * other component already shows its final layout from server-rendered
     * fallbacks (fallback.css), and preloading them too was measured to
     * cost first paint and image loading more than it gained (Chromium,
     * throttled cold load: first paint 796 ms with Tabs only vs 940 ms with
     * every layout component, tabs interactive 3.4 s vs 3.8 s).
     */
    private const PRELOADED_TAGS = ['met-tabs'];

    /** dist/asset-map.json (scripts/generate-asset-map.mjs), or [] without a build. */
    private function assetMap(): array
    {
        static $map = [];
        static $loadedFor = null;
        $path = DOKU_PLUGIN . 'metcomponents/dist/asset-map.json';
        clearstatcache(true, $path);
        $stat = is_file($path) ? filemtime($path) . '-' . filesize($path) : '';
        if ($stat !== $loadedFor) {
            $decoded = $stat === '' ? null : json_decode((string) @file_get_contents($path), true);
            $map = is_array($decoded) ? $decoded : [];
            $loadedFor = $stat;
        }
        return $map;
    }

    /**
     * The `?v=` of a fixed-name dist/ file: its content hash from the asset
     * map, so the URL changes exactly when the content does - an mtime can
     * stay the same across a rebuild (same second, or a deploy that
     * preserves timestamps) or change without one. Without a map (an older
     * build), the file's mtime and size.
     */
    private function assetVersion(string $file): string
    {
        $version = $this->assetMap()['versions'][$file] ?? null;
        if (is_string($version) && preg_match('/^[0-9a-f]{8,64}$/', $version) === 1) {
            return $version;
        }
        $path = DOKU_PLUGIN . 'metcomponents/dist/' . $file;
        return is_file($path) ? filemtime($path) . '-' . filesize($path) : (string) time();
    }

    /**
     * `<link rel="modulepreload">` for the loader's own static imports and
     * for the chunks of the PRELOADED_TAGS components this page uses
     * (recorded in its metadata by the syntax plugins - see
     * recordComponent()). Without them, a component's chunks are found one
     * round trip at a time, and only after the whole HTML is parsed and
     * the loader has run; with them, the browser starts fetching them
     * while it is still reading the `<head>`. The loader keeps loading
     * everything itself either way (a preload only warms the module map),
     * so a page with no metadata yet simply gets no component preloads.
     */
    private function injectModulePreloads(Event $event): void
    {
        global $ID, $ACT;
        $map = $this->assetMap();
        $files = is_array($map['entryImports'] ?? null) ? $map['entryImports'] : [];
        $used = ($ACT ?? '') === 'show' && is_string($ID ?? null) && function_exists('p_get_metadata')
            ? p_get_metadata($ID, 'plugin_metcomponents tags')
            : null;
        if (is_array($used)) {
            foreach (self::PRELOADED_TAGS as $tag) {
                if (!empty($used[$tag]) && is_array($map['tags'][$tag] ?? null)) {
                    array_push($files, ...$map['tags'][$tag]);
                }
            }
        }
        foreach (array_unique($files) as $file) {
            if (is_string($file) && preg_match('#^chunks/[A-Za-z0-9_.-]+\.js$#', $file) === 1) {
                $event->data['link'][] = [
                    'rel' => 'modulepreload',
                    'href' => DOKU_BASE . 'lib/plugins/metcomponents/dist/' . $file,
                ];
            }
        }
    }

    /**
     * The plugin's page-level stylesheets (`inc/stylesheets.json`, in
     * cascade order): `fallback.css` (the pre-upgrade/no-JS structure) and
     * the light-DOM component styles (`text.css`, `project.css`, ...),
     * which an `adoptedStyleSheets` shadow root can never reach.
     *
     * Delivered as ONE stylesheet - `dist/met-components.css`, the bundle
     * the build minifies from those files (scripts/build-plugin-css.mjs) -
     * cached by browsers and proxies instead of ~80 KB inlined into every
     * page view, and render-blocking in `<head>` like the inline CSS it
     * replaces (so the no-JS fallback still applies before first paint).
     *
     * It is `@import`ed from a `style` entry rather than added as a `link`:
     * DokuWiki prints every `link` before every `script` and `style`, so a
     * link would move these rules ahead of other plugins' inline styles,
     * which it previously followed in plugin order - an equal-specificity
     * conflict would then resolve the other way. The import keeps the exact
     * cascade position of the inline CSS (after core, template, plugin
     * `style.css` and `userstyle.css` in `lib/exe/css.php`), and the
     * matching `preload` link starts the download as early as a plain
     * stylesheet link would. The bundle keeps the files' order. Without a
     * build (a plain checkout), the source files are inlined, as before.
     */
    private function injectStylesheets(Event $event): void
    {
        if ($this->injectPageStylesheets($event)) {
            return;
        }
        $bundle = DOKU_PLUGIN . 'metcomponents/dist/met-components.css';
        if (is_readable($bundle)) {
            $href = DOKU_BASE . 'lib/plugins/metcomponents/dist/met-components.css?v=' . $this->assetVersion('met-components.css');
            $event->data['link'][] = ['rel' => 'preload', 'as' => 'style', 'href' => $href];
            $event->data['style'][] = [
                'type'  => 'text/css',
                '_data' => '@import url("' . $href . '");',
            ];
            return;
        }
        $list = json_decode((string) @file_get_contents(DOKU_PLUGIN . 'metcomponents/inc/stylesheets.json'), true);
        foreach (is_array($list) ? $list : [] as $filename) {
            $path = DOKU_PLUGIN . 'metcomponents/inc/' . basename((string) $filename);
            $css = is_readable($path) ? file_get_contents($path) : false;
            if ($css !== false) {
                $event->data['style'][] = ['type' => 'text/css', '_data' => $css];
            }
        }
    }

    /**
     * Only the stylesheets this page needs (dist/css-map.json, written by
     * scripts/build-plugin-css.mjs): the core sheets every page gets
     * (tokens, the pre-upgrade fallback, text) plus the sheet of each
     * light-DOM component the page renders - a page without a table never
     * blocks on the table's CSS. Each file is content-hashed in
     * dist/chunks/ (cached for a year, shared across pages) and keeps its
     * place in the cascade order of stylesheets.json. Sheets of at most
     * INLINE_STYLESHEET_MAX_BYTES are inlined (no render-blocking request);
     * larger ones are `@import`ed, like the full bundle, with matching
     * preloads.
     *
     * A page also shows content it does not own: pages it includes
     * (`{{page>}}`/`{{section>}}`, the include plugin) and the template's
     * own page slots (sidebar, navbar, page header/footer, ...). Their
     * recorded components count too (pageComponentTags()). Any remaining
     * component sheet - for content rendered some other way this cannot
     * see - is still loaded, but without blocking rendering
     * (`media="print"` switched on load), so nothing is ever left
     * unstyled.
     *
     * Returns false - the caller then uses the full bundle - when there is
     * no build map or the page's component list is unknown (another
     * action, or a page whose metadata predates the plugin).
     */
    /**
     * Per-page stylesheets at most this large (minified bytes) are inlined
     * rather than requested - see injectPageStylesheets().
     */
    private const INLINE_STYLESHEET_MAX_BYTES = 12288;

    private function injectPageStylesheets(Event $event): bool
    {
        global $ID, $ACT;
        if (($ACT ?? '') !== 'show' || !is_string($ID ?? null) || !function_exists('p_get_metadata')) {
            return false;
        }
        $used = $this->pageComponentTags($ID);
        $map = json_decode((string) @file_get_contents(DOKU_PLUGIN . 'metcomponents/dist/css-map.json'), true);
        if ($used === null || !is_array($map['sheets'] ?? null)) {
            return false;
        }
        // Small sheets are inlined: on HTTP/1.1 each extra render-blocking
        // request costs a round trip on one of only six connections, which
        // outweighs caching a few kilobytes. Larger sheets stay separate,
        // cached files. Each run of inlined or imported sheets is its own
        // `style` entry (an @import must precede every rule in its sheet),
        // so the cascade order of stylesheets.json is kept exactly.
        $styles = [];
        $deferred = [];
        foreach ($map['sheets'] as $sheet) {
            $href = is_array($sheet) ? (string) ($sheet['href'] ?? '') : '';
            if (preg_match('#^chunks/met-css-[a-z0-9-]+\.css$#', $href) !== 1) {
                return false;
            }
            $url = DOKU_BASE . 'lib/plugins/metcomponents/dist/' . $href;
            $tags = $sheet['tags'] ?? null;
            if (is_array($tags) && array_intersect($tags, $used) === []) {
                $deferred[] = $url;
                continue;
            }
            $path = DOKU_PLUGIN . 'metcomponents/dist/' . $href;
            $size = is_readable($path) ? filesize($path) : false;
            $css = $size !== false && $size <= self::INLINE_STYLESHEET_MAX_BYTES ? file_get_contents($path) : false;
            if ($css !== false) {
                $kind = 'inline';
                $text = $css;
            } else {
                $event->data['link'][] = ['rel' => 'preload', 'as' => 'style', 'href' => $url];
                $kind = 'import';
                $text = '@import url("' . $url . '");';
            }
            $last = array_key_last($styles);
            if ($last !== null && $styles[$last][0] === $kind) {
                $styles[$last][1] .= ($kind === 'inline' ? "\n" : '') . $text;
            } else {
                $styles[] = [$kind, $text];
            }
        }
        foreach ($styles as [, $text]) {
            $event->data['style'][] = ['type' => 'text/css', '_data' => $text];
        }
        foreach ($deferred as $url) {
            $event->data['link'][] = [
                'rel' => 'stylesheet',
                'href' => $url,
                'media' => 'print',
                'onload' => "this.media='all'",
                'fetchpriority' => 'low',
            ];
        }
        return true;
    }

    /** Template page slots whose content appears on every page that has them. */
    private const TEMPLATE_PAGE_SLOTS = [
        'navbar', 'topheader', 'header', 'pageheader', 'pagefooter', 'footer',
        'rightsidebar', 'sidebarheader', 'sidebarfooter',
    ];

    /**
     * The component tags rendered on a page view: the page's own (its
     * metadata), those of the pages it includes (recursively, a few levels)
     * and those of the template's page slots (the sidebar and the others
     * above, found the way templates find them). Null when the page itself
     * has no recorded component list.
     *
     * @return list<string>|null
     */
    private function pageComponentTags(string $id): ?array
    {
        global $conf;
        // `tags` (custom elements) and `styles` (native-element components
        // - see recordComponent()) both name a stylesheet the page needs.
        $used = static function (string $page): ?array {
            $meta = p_get_metadata($page, 'plugin_metcomponents');
            if (!is_array($meta) || (!is_array($meta['tags'] ?? null) && !is_array($meta['styles'] ?? null) && empty($meta['present']))) {
                return null;
            }
            $tags = is_array($meta['tags'] ?? null) ? $meta['tags'] : [];
            $styles = is_array($meta['styles'] ?? null) ? $meta['styles'] : [];
            return array_keys(array_filter(array_merge($tags, $styles)));
        };
        $tags = $used($id);
        if ($tags === null) {
            return null;
        }
        $pages = [];
        $queue = [[$id, 0]];
        while ($queue !== []) {
            [$page, $depth] = array_shift($queue);
            if ($depth >= 4) {
                continue;
            }
            $include = p_get_metadata($page, 'plugin_include');
            foreach (is_array($include['pages'] ?? null) ? $include['pages'] : [] as $included) {
                $child = is_array($included) ? (string) ($included['id'] ?? '') : '';
                if ($child !== '' && !isset($pages[$child])) {
                    $pages[$child] = true;
                    $queue[] = [$child, $depth + 1];
                }
            }
        }
        if (function_exists('page_findnearest')) {
            $slots = self::TEMPLATE_PAGE_SLOTS;
            if (is_string($conf['sidebar'] ?? null) && $conf['sidebar'] !== '') {
                $slots[] = $conf['sidebar'];
            }
            foreach ($slots as $slot) {
                $found = page_findnearest($slot);
                if (is_string($found) && $found !== '') {
                    $pages[$found] = true;
                }
            }
        }
        foreach (array_keys($pages) as $page) {
            $tags = array_merge($tags, $used($page) ?? []);
        }
        return array_values(array_unique($tags));
    }

    /**
     * Serves the site's runtime-config override as JSON at
     * lib/exe/ajax.php?call=metcomponents_config. Pages no longer request it
     * (injectAssets() inlines the same data); it stays for embeddings that
     * set `window.__MET_COMPONENTS_CONFIG_URL__` themselves, which
     * src/bootstrap.ts still fetches and validates client-side
     * (`shared/runtimeConfigStore.ts` via `runtimeConfig.schema.ts`'s
     * Valibot schema); this endpoint itself does no shape validation at
     * all, deliberately - the client already fails open (keeps whatever
     * config it already had) on anything that doesn't validate, so
     * duplicating that check here would only add a second, divergent
     * place it could go wrong. Missing/unreadable/empty file -> `{}` (no
     * override at all - every component simply keeps using its built-in
     * defaults), not an error response; a config file is optional, not a
     * deployment requirement.
     */
    public function serveRuntimeConfig(Event $event): void
    {
        if ($event->data !== 'metcomponents_config') {
            return;
        }
        $event->preventDefault();
        $event->stopPropagation();

        $path = DOKU_INC . 'conf/metcomponents.json';
        $json = '{}';
        if (is_readable($path)) {
            $raw = file_get_contents($path);
            // A quick well-formedness check only - not schema validation
            // (see this method's own doc comment) - so a corrupt file
            // still degrades to "no override" instead of forwarding
            // broken bytes with a 200 status.
            if ($raw !== false && json_decode($raw) !== null) {
                $json = $raw;
            }
        }

        header('Content-Type: application/json; charset=utf-8');
        // Revalidated on every use: this URL is no longer versioned by the
        // page (injectAssets() inlines the config instead), so a long-lived
        // cache entry could keep serving a superseded config.
        header('Cache-Control: no-cache');
        echo $json;
    }
}

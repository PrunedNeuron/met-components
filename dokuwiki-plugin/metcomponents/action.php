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
        $controller->register_hook('TPL_METAHEADER_OUTPUT', 'BEFORE', $this, 'injectAssets');
        $controller->register_hook('AJAX_CALL_UNKNOWN', 'BEFORE', $this, 'serveRuntimeConfig');
        $controller->register_hook('PARSER_HANDLER_DONE', 'AFTER', $this, 'repairUnclosedScopes');
        $controller->register_hook('MEDIA_SENDFILE', 'BEFORE', $this, 'allowCrossOriginMediaRead');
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
    }

    public function injectAssets(Event $event): void
    {
        $this->injectStylesheet($event, 'fallback.css');
        $this->injectStylesheet($event, 'text.css');
        $this->injectStylesheet($event, 'project.css');
        $this->injectStylesheet($event, 'table.css');
        $this->injectStylesheet($event, 'card-grid.css');
        $this->injectStylesheet($event, 'card-section.css');

        $bundle = DOKU_BASE . 'lib/plugins/metcomponents/dist/met-components.js';

        // A cache-busting query param based on file mtime, so editors never
        // have to think about browser caching after a deploy. This ONLY
        // covers the loader script itself (a fixed, un-hashed filename by
        // design - see vite.config.ts) - every component chunk it
        // dynamically imports has its own content hash instead, so a
        // changed chunk gets a brand new URL automatically; nothing here
        // needs to know their names, let alone cache-bust them manually.
        $path = DOKU_PLUGIN . 'metcomponents/dist/met-components.js';
        $version = file_exists($path) ? filemtime($path) : time();

        // A plain global (not a query param the module script itself reads,
        // and not a data-* attribute - document.currentScript is null for
        // module scripts per spec) - set by a classic, non-deferred inline
        // script, which runs synchronously as parsed and so is guaranteed
        // to already be set by the time the module script below (deferred
        // by default, like every module script) actually executes. Read by
        // src/bootstrap.ts. json_encode both because DOKU_BASE can contain
        // characters JS string literal syntax needs escaped (a subdirectory
        // install path) and as a matter of course for any PHP value
        // embedded into inline JS.
        //
        // The `v` query param is the SAME cache-busting technique as the
        // bundle URL above, applied to conf/metcomponents.json instead -
        // deterministic, not a fixed timeout: editing the config file
        // changes this URL, which a browser/proxy has never cached
        // before, so an admin's edit is visible immediately rather than
        // after serveRuntimeConfig()'s own Cache-Control window. A
        // content hash (not filemtime(), used here previously) -
        // filemtime()'s own resolution is whole seconds, so two edits
        // landing within the same second (a script rewriting the file
        // twice in a row, a deployment step that touches it more than
        // once) could otherwise produce the identical `v` value despite
        // genuinely different content, and since the response below is
        // marked `immutable` for a year, a client/proxy that already
        // cached the first version would then never revalidate and could
        // keep serving stale config for up to that entire year. A content
        // hash can't collide for different content the way a coarse
        // timestamp can. `0` (not a hash of nothing) when the file
        // doesn't exist at all - "no config file" is a stable, common
        // state (the file is optional), not a per-request condition, and
        // hashing per-request here would defeat caching entirely for that
        // entire common case by changing the URL on every single request.
        $configPath = DOKU_INC . 'conf/metcomponents.json';
        $configVersion = 0;
        if (is_readable($configPath)) {
            $configRaw = file_get_contents($configPath);
            $configVersion = $configRaw === false ? 0 : substr(md5($configRaw), 0, 12);
        }
        $configUrl = DOKU_BASE . 'lib/exe/ajax.php?call=metcomponents_config&v=' . $configVersion;
        $event->data['script'][] = [
            'type'  => 'text/javascript',
            '_data' => 'window.__MET_COMPONENTS_CONFIG_URL__ = ' . json_encode($configUrl) . ';',
        ];

        $event->data['script'][] = [
            // type="module" (not the previous "text/javascript") - the
            // loader uses dynamic import() to fetch only whichever
            // components a given page actually needs (see
            // src/bootstrap.ts), which requires real module context; a
            // classic script can't use import() as a lazy per-page loader
            // the same way. Module scripts are deferred by default per
            // the HTML spec (same effect the explicit defer attribute
            // below already had), so page rendering is unaffected either
            // way.
            'type'  => 'module',
            'src'   => $bundle . '?v=' . $version,
            'defer' => 'defer',
            '_data' => '',
        ];
    }

    /**
     * Inlines a plain, hand-authored stylesheet from `inc/` (e.g.
     * `fallback.css`, `text.css` - see each file's own header comment) as
     * a `<style>` tag - the only CSS this plugin injects, since
     * `adoptedStyleSheets` only ever reaches an ALREADY-upgraded custom
     * element's shadow root, structurally too late for the pre-upgrade/
     * no-JS state `fallback.css` exists to cover, and `<met-text>`
     * (`text.css`) has no shadow root to adopt one into at all (see
     * `defineMetLightElement.ts`'s own comment). Inlined rather than
     * linked as a separate stylesheet request - each file is a handful of
     * bytes, not worth a second render-blocking request on every page.
     * Missing/unreadable file degrades to injecting nothing at all
     * (fail-open, matching this plugin's own established policy elsewhere
     * - see metcomponents_component_manifest::load()'s own comment)
     * rather than a fatal error - a page with the JS bundle intact still
     * enhances normally either way; only that one file's own presentation
     * would be affected.
     */
    private function injectStylesheet(Event $event, string $filename): void
    {
        $path = DOKU_PLUGIN . 'metcomponents/inc/' . $filename;
        if (!is_readable($path)) {
            return;
        }
        $css = file_get_contents($path);
        if ($css === false) {
            return;
        }
        $event->data['style'][] = [
            'type'  => 'text/css',
            '_data' => $css,
        ];
    }

    /**
     * Serves the site's runtime-config override as JSON at
     * lib/exe/ajax.php?call=metcomponents_config - src/bootstrap.ts fetches
     * this once per page load and validates it client-side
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
        // Long-lived and "immutable" is correct (not just a longer fixed
        // timeout) BECAUSE the URL itself is already mtime-versioned
        // (injectAssets()'s own `v` query param, built from this exact
        // file's mtime) - the same "hashed/versioned URL -> cache
        // forever" pattern this plugin's own JS chunks already use for
        // the identical reason. A config edit changes the file's mtime,
        // which changes the URL a freshly-rendered page requests, which a
        // browser/proxy has never cached before - immediate visibility,
        // not a stale-until-timeout window, while a genuinely unchanged
        // config still caches as aggressively as content-addressed
        // assets normally do.
        header('Cache-Control: public, max-age=31536000, immutable');
        echo $json;
    }
}

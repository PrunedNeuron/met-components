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
    }

    public function injectAssets(Event $event): void
    {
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
        $configUrl = DOKU_BASE . 'lib/exe/ajax.php?call=metcomponents_config';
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
        // This is site-admin-controlled config, not per-request/per-user
        // content - safe (and useful) for a browser/proxy to cache
        // briefly rather than re-fetching on every single page view.
        header('Cache-Control: public, max-age=300');
        echo $json;
    }
}

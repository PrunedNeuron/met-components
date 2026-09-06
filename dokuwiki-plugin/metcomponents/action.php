<?php

use dokuwiki\Extension\ActionPlugin;
use dokuwiki\Extension\EventHandler;
use dokuwiki\Extension\Event;

/**
 * Injects the single met-components.js bundle into the <head> of every
 * page. This is the ONLY thing this plugin does - the actual components
 * live entirely in the separate met-components repo and are built there.
 *
 * Deploying a new version of the components is just: build the repo, then
 * rsync its dist/ folder into this plugin's dist/ folder on the server.
 * Nothing here ever needs to change for that.
 */
class action_plugin_metcomponents extends ActionPlugin
{
    public function register(EventHandler $controller): void
    {
        $controller->register_hook('TPL_METAHEADER_OUTPUT', 'BEFORE', $this, 'injectAssets');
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
}

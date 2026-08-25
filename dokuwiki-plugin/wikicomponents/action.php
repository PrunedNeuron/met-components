<?php

use dokuwiki\Extension\ActionPlugin;
use dokuwiki\Extension\EventHandler;
use dokuwiki\Extension\Event;

/**
 * Injects the single wiki-components.js bundle into the <head> of every
 * page. This is the ONLY thing this plugin does - the actual components
 * live entirely in the separate wiki-components repo and are built there.
 *
 * Deploying a new version of the components is just: build the repo, then
 * rsync its dist/ folder into this plugin's dist/ folder on the server.
 * Nothing here ever needs to change for that.
 */
class action_plugin_wikicomponents extends ActionPlugin
{
    public function register(EventHandler $controller): void
    {
        $controller->register_hook('TPL_METAHEADER_OUTPUT', 'BEFORE', $this, 'injectAssets');
    }

    public function injectAssets(Event $event): void
    {
        $bundle = DOKU_BASE . 'lib/plugins/wikicomponents/dist/wiki-components.js';

        // A cache-busting query param based on file mtime, so editors never
        // have to think about browser caching after a deploy.
        $path = DOKU_PLUGIN . 'wikicomponents/dist/wiki-components.js';
        $version = file_exists($path) ? filemtime($path) : time();

        $event->data['script'][] = [
            'type'  => 'text/javascript',
            'src'   => $bundle . '?v=' . $version,
            'defer' => 'defer',
            '_data' => '',
        ];
    }
}

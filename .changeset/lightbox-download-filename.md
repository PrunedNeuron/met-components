---
"met-components": patch
---

The lightbox's download button now saves images under their real filename. An image served by DokuWiki through `lib/exe/fetch.php?media=…` is saved as the media file's own name, such as `figure.png`, instead of a mangled name like `fetch.php_media=projects_figure.png`. For other images the name comes from the URL path, ignoring query strings and fragments.

The button now also downloads wiki images shown on a page from another origin (another host or port) instead of opening them in a new tab: the plugin adds `Access-Control-Allow-Origin: *` to `fetch.php` responses for media anonymous users may read. When a download still has to fall back to a new tab, the browser console says why.

Pages no longer log dozens of blocked `chunks/*.js` module requests ("disallowed MIME type text/html"): the bundle's preload hints now resolve relative to the plugin's own `dist/` folder instead of the site root.

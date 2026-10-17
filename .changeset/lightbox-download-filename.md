---
"met-components": patch
---

The lightbox's download button now saves images under their real filename. An image served by DokuWiki through `lib/exe/fetch.php?media=…` is saved as the media file's own name, such as `figure.png`, instead of a mangled name like `fetch.php_media=projects_figure.png`. For other images the name comes from the URL path, ignoring query strings and fragments.

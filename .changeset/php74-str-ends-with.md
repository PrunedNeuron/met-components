---
'met-components': patch
---

Fix PHP 7.4 support: pages with figures (such as project pages) no longer fail with `Call to undefined function str_ends_with()`. The plugin now polyfills `str_ends_with()` alongside `str_starts_with()`, and the polyfills follow PHP 8's own results exactly.

---
"met-components": patch
---

Components no longer wait on a separate request before their first render. The DokuWiki plugin now writes the site's `conf/metcomponents.json` straight into the page as data instead of making every page fetch it from `lib/exe/ajax.php?call=metcomponents_config`, a second full DokuWiki request (with an 8-second timeout) that ran even when no config file existed. Configured defaults still apply from the first paint, with no flash of built-in defaults. The AJAX endpoint remains available for other embeddings and is now served with `Cache-Control: no-cache`.

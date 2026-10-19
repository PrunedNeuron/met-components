---
"met-components": patch
---

The plugin's page CSS is now one cached stylesheet instead of about 80 KB inlined into the `<head>` of every DokuWiki page. `pnpm run build` bundles and minifies the six stylesheets into `dist/met-components.css` (about 32 KB), which the plugin imports with the same cache-busting as the JavaScript bundle. It still loads before first paint, so content without JavaScript looks the same, and it keeps the exact cascade position of the old inline CSS, including relative to other plugins' inline styles. Without a build, the plugin inlines the source files as before.

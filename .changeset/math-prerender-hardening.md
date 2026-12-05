---
"met-components": patch
---

Pre-rendered math is now safe to serve whatever TeX an editor writes: `\mmlToken` (which could attach `href`, `style`, `class` or `id` to the output) is neutralised in the browser and at build time; the pre-render rebuilds every expression from a MathML element/attribute allowlist; and the DokuWiki plugin re-validates each cached entry against the same allowlist before writing it into a page. The cache now records the math configuration it was built for (macros, packages, numbering) and the plugin ignores a cache built for a different one; pages with math are re-rendered when the cache changes. Cache keys follow the plugin's own attribute parsing exactly (raw TeX, ASCII-whitespace trim, the same `display` truthiness), so no expression silently misses the cache.

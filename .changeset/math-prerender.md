---
"met-components": minor
---

Build-time math pre-render: `node scripts/prerender-math.mjs <wiki pages dir>` converts every `<met math tex>` in the pages to MathML (same MathJax TeX configuration and macros as the browser) into `dist/math-cache.json`. The DokuWiki plugin then writes real MathML into the page HTML for crawlers and readers without JavaScript; a missing cache or an expression MathJax rejects keeps the previous TeX-source fallback. Also loads MathJax's `configmacros` package so `math.macros` actually takes effect.

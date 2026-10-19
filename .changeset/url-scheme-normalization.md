---
"met-components": patch
---

URL attributes are now checked the way browsers read them. The DokuWiki plugin, the browser runtime and the Storybook documentation compiler share one rule: leading or trailing spaces and control characters are stripped and tabs and newlines removed before the scheme is read, so values such as `href=" javascript:alert(1)"`, `href="java<TAB>script:…"` or `href="javascript:12/alert(1)"` are dropped instead of reaching the page as links. Caption links, `srcset` candidates and `images` entries follow the same rule, and `<met-figure>` now also refuses unsafe `src`, `full-src` and `srcset` values set from HTML or JavaScript.

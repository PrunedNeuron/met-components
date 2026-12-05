---
"met-components": minor
---

`met-math`: site-wide TeX macros via `math.macros` in `build.config.yaml` (validated at build time; no code/URL/HTML/CSS extensions can be reached), `tag` (display equation label, sanitized) and `align` (`start|center|end`) props, and TeX syntax mistakes now also fire `met-math-error` (previously only engine failures did) and mark the host with `data-error`.

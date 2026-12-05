---
"met-components": minor
---

`met-card` gains four optional, orthogonal axes: `appearance` (`filled|outlined|elevated|flat|minimal`), `density` (`compact|normal|comfortable`), `text-align` (`start|center|end`) and `clickable` (stretched link over the whole card, still a single real `<a>`). All are configurable via `card-defaults`; unset values reproduce the previous rendering exactly (no extra attributes or CSS apply), and explicit `background`/`shadow`/`border-*`/`padding` props still win.

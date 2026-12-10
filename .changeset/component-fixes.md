---
"met-components": minor
---

Tabs show their real strip on first paint for every variant, size,
alignment and orientation, so they no longer appear after a delay. The
active marker is one shared indicator that slides between tabs. Four new
variants arrive: `floating`, `ghost`, `contained` and `rail`. The sticky
dock is a frosted bar with a reading-progress line, and `sticky-variant`
picks `solid`, `minimal`, `floating`, `compact` or `inherit` instead.

`<met figure-grid>` takes a `gap` (a preset or any CSS length), which every
layout honors. A citation that wraps across two lines now opens its
preview beside the line under the pointer. Project sections take the same
`variant`, `shadow`, `padding` and `align` props as `<met section>`. A
nested section now defaults to the next heading level down.

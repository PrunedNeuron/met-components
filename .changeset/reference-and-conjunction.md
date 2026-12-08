---
"met-components": minor
---

Generated references read like the department's style, and figure body captions accept the same inline HTML as `caption`:

- Generated reference entries put "and" before the last author with the serial comma (`Seifert, A., F. Jakub, C. Siewert, L. von Terzi, and S. Kneifel, 2026`; two authors read `A and B`). New `author-conjunction` (`and`, `ampersand`, `none`) on `<met bibliography>` and `<met reference>`; a reference overrides its bibliography. Use `none` for the previous plain comma list.
- `content-source` now defaults to `generated`: a reference with metadata shows the generated entry, and its authored body is the fallback when there is no metadata. Set `content-source="auto"` or `manual` on the bibliography (or a reference) to keep authored bodies.
- A figure's body caption keeps `class`, `title` and text-only `style` on its inline tags (`<span style="text-decoration:underline">`) and on links, as the `caption` attribute does; event handlers, unknown attributes and non-text CSS are dropped. Before, the styled opening tag was shown as literal text.

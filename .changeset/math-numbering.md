---
"met-components": minor
---

Equation numbering and cross-references, page-wide in document order like LaTeX: with the default `math.numbering: ams`, `equation`, `align`, `gather`... are numbered (starred forms and `aligned` are not), and `\label` / `\eqref` / `\ref` work across separate `<met-math>` elements, including forward references. Numbers update when equations are added, removed or moved. Each numbered equation gets an `eq-<label>` id, so `#eq-...` links and `<met-xref target="eq-...">` ("Eq. (3)") reach it; `\eqref` links scroll to and highlight their equation. A new `numbered` attribute forces an equation in (`true`) or out (`false`) of the sequence, and a label used twice fires `met-math-error` with `kind: "duplicate-label"`. The numbering code loads only on pages that use it. MathJax only.

---
"met-components": minor
---

Add `<met table>` (`<met-table>`): a responsive table component with a unified caption-and-table shell, four variants (`modern`, `academic`, `matrix`, `contrast`; `grid` and `bands` remain aliases) and independent `striped`, `column-lines`, `font-family`, `density`, radius, border, shadow, color and caption modifiers, plus per-column widths and alignment. Author it with nested `<met table-head|table-body|table-foot>`, `<met table-row>` and `<met table-cell>` parts (colspan, rowspan, scope, per-cell alignment and colors, inline formatting, links and LaTeX), which the DokuWiki plugin compiles to valid native table HTML on the server; native DokuWiki table syntax inside `<met table>` keeps working. Table cells, headers and captions share a new reusable `RichText` module (links, auto-URLs, formatting, sub/superscript, MathJax math and copy-as-LaTeX).

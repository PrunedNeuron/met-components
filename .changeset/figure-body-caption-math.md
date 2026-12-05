---
"met-components": patch
---

Math and rich text in figure body captions and card titles:

- Delimited math (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`) in a figure's body caption (`<met figure ...>caption</met>`) now renders, server-side and in the browser, as it already did in the `caption` attribute. `<code>` stays literal and `math_delimiters=off` is honored.
- A figure with a body caption now works inside a figure grid and other containers; it is dropped where a figure is not allowed, like the self-closing form.
- Inside a component, a self-closing figure followed only by whitespace and the component's `</met>` (the last figure of a grid or tab) no longer takes that closing tag as an empty caption.
- Delimited math in a card's `title` and `subtitle` renders as `<met-math>`; the rest stays plain text.

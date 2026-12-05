---
"met-components": minor
---

met-math: rendered math now exposes a visually hidden MathML alternative (visual glyphs are `aria-hidden`), and copying a selection containing standalone `<met-math>` pastes the original LaTeX (the copy handler previously registered only when a caption or table cell contained math).

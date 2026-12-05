---
"met-components": minor
---

`<met-math>` supports chemistry (`mhchem`: `\ce`, `\pu`), `cancel`, `color`, units (`gensymb`: `\degree`, `\celsius`, `\micro`, as KaTeX writes them) and `\boldsymbol`, plus the opt-in `physics` package (`\dv`, `\pdv`, `\bra`/`\ket`, `\qty`, ...). Each package is downloaded only by a page whose math uses one of its commands, from its own chunk; mhchem's arrow glyphs come from MathJax's mhchem font extension, also loaded on demand. Configure with `math.packages` in build.config.yaml; physics is off by default because it redefines standard macros (`\div`, `\Re`, `\Im`, auto-bracing `\sin(x)`). An unknown command still renders as red text but now also fires `met-math-error`.

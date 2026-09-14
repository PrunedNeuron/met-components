---
"met-components": minor
---

# FigureGrid redesign, per-image prop parity, and configurable component defaults

Redesign FigureGrid so every image in `images` accepts every prop a standalone `<met-figure>` does (fit, ratio, href, variant/modifiers, captionOverlay, hoverEffect, per-item styling tokens, per-item lightbox opt-out, etc.), falling back to whatever `<met-figure-grid>` itself sets - the same relationship as CSS inheritance. Fixed a real inconsistency where FigureGrid's gallery lightbox caption showed by default while Figure's own hid it by default; both now match. Added a `gap` prop for per-instance spacing, and fixed `columns` silently capping at 6 regardless of the prop's actual value.

Changed Figure/FigureGrid's baseline defaults so `<met figure src caption title>` alone is already the complete experience: `fit="responsive"`, `caption-align="left"`, `load-animation="fade-up"`, `zoomable`, and `lightbox` are now the default (previously off/unset) - set any of them explicitly to opt back out. These defaults, and every other prop default, are now configurable in `build.config.yaml`'s new `defaults:` section, and optionally overridable at runtime (no rebuild) via a deployed `config.yaml` next to the built assets - see `docs/ARCHITECTURE.md` §10.

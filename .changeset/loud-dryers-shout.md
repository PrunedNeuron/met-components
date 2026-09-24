---
"met-components": minor
---

Fix `<met-project>`'s composition to match the CORSIPP prototype's full article structure, not just its outer card. Adds a `layout="article" | "box"` prop (`article` is now the default): a project-scoped hero gutter, a direct `<met-tabs>` child integrated edge-to-edge and bounded by exactly one divider line above and below, prototype-equivalent panel padding, and a centered 930px reading column - all driven by the project's own available width via a container query, with a documented `--met-project-article-inline` / `--met-project-article-pane-inline` / `--met-project-reading-width` escape hatch. `layout="box"` preserves the previous plain generic-card behavior.

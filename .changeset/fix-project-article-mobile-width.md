---
"met-components": patch
---

Fix `<met-project layout="article">` rendering far narrower than intended on a real mobile DokuWiki page (the surrounding Bootstrap3/`.page` template chrome was compounding with the card's own gutter, producing a ~310px card on a ~402px viewport). `<met-project>` now breaks out of that known ancestor padding when nested inside DokuWiki's own `.page`/`#dokuwiki__content` wrapper, using nearly the full mobile content column. Also replaces several fixed/breakpoint-based `layout="article"` spacing rules with continuous, container-query-driven (`cqi`) formulas, and the reading-column measure with a `rem`-based one - same desktop appearance, smoother scaling at in-between widths. New public CSS custom properties: `--met-project-dokuwiki-gutter`, `--met-project-dokuwiki-outer-gutter`, `--met-project-article-pane-top`, `--met-project-article-pane-bottom`.

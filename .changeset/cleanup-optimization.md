---
"met-components": minor
---

Cleanup and modernization, with no change to how pages look or behave.

- **Math:** MathJax v4 is now the only engine. KaTeX was only reachable
  through `build.config.yaml`'s `math.font: null` and was already pruned from
  the deployed build, so pages download the same bytes. `math.font` now
  defaults to `mathjax-newcm`, and `null` fails the build with an
  explanation. `--met-math-size` is deprecated: it only ever affected KaTeX.
- **Faster first paint:** a page's small stylesheets (12 KB or less) are
  inlined instead of being separate render-blocking requests. On an
  HTTP/1.1 server, each one cost a round trip.
- **Icons:** a shared, framework-independent icon registry
  (`src/shared/icons/`). React-free elements draw the same icons as plain
  SVG.
- **Smaller runtime:** the entrance animation calls the native Web
  Animations API directly (same keyframes, easing and timing), so `motion`
  is no longer bundled.
- **Tooling:** Storybook 11. lefthook, rumdl and typos replace
  simple-git-hooks, markdownlint-cli2 and cspell. Dependencies are updated.

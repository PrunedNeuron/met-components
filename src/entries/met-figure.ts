// One file per custom element tag NAME (not per component folder name -
// they don't always match, e.g. Math's tag is "met-math", not "met-math-tex")
// - see bootstrap.ts for why this file's own NAME is what matters here, not
// its content. The only job of this file is the side-effect import that
// actually registers the custom element.
//
// "met-figure" is the canonical tag. "wiki-figure" (entries/wiki-figure.ts)
// is a SEPARATE entry file importing the SAME .element.ts module, so
// bootstrap.ts's page scan correctly discovers and loads this component
// regardless of which tag name a given page actually uses - see
// Figure.element.ts and shared/r2wcWithStyles.ts's defineElementWithAliases
// for how both tag names end up registered from that one shared module.
import "../components/figure/Figure.element";

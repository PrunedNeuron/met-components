// Legacy alias entry - kept so bootstrap.ts still recognizes and loads
// the component for any already-published page (or raw HTML-embedded
// tag) still using the pre-migration "wiki-figure" name. See
// entries/met-figure.ts and Figure.element.ts for the full rationale.
import "../components/figure/Figure.element";

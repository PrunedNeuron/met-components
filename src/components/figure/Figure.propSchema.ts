import { contractToPropSchema } from "../../contracts/componentContract";
import { figureContract } from "../../contracts/figure.contract";

/**
 * The r2wc attribute-type schema for <met-figure>/<wiki-figure> - the
 * single source of truth passed to defineElementWithAliases() in
 * Figure.element.ts AND consumed (read-only, no side effects) by the docs
 * layer's componentSchemas.ts to render generated HTML/JSX code samples.
 * Split out of Figure.element.ts, which has import-time side effects
 * (customElements.define, eager CSS) that docs pages must not pay for
 * just to read this object.
 *
 * Generated from `figureContract` (src/contracts/figure.contract.ts),
 * the canonical machine-readable component contract - see
 * docs/ARCHITECTURE.md.
 */
export const FIGURE_PROP_SCHEMA = contractToPropSchema(figureContract);

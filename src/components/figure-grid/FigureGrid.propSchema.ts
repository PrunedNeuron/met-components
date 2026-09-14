import { contractToPropSchema } from "../../contracts/componentContract";
import { figureGridContract } from "../../contracts/figure-grid.contract";

/**
 * The r2wc attribute-type schema for <met-figure-grid>/<wiki-figure-grid> -
 * the single source of truth passed to defineElementWithAliases() in
 * FigureGrid.element.ts AND consumed (read-only, no side effects) by the
 * docs layer's componentSchemas.ts to render generated HTML/JSX code
 * samples. Split out of FigureGrid.element.ts, which has import-time side
 * effects (customElements.define, eager CSS) that docs pages must not pay
 * for just to read this object.
 *
 * Generated from `figureGridContract`
 * (src/contracts/figure-grid.contract.ts), the canonical machine-readable
 * component contract - see docs/ARCHITECTURE.md.
 */
export const FIGURE_GRID_PROP_SCHEMA = contractToPropSchema(figureGridContract);

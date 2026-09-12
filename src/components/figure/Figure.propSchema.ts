import { FRAME_PROP_SCHEMA } from "../../shared/frameProps";

/**
 * The r2wc attribute-type schema for <met-figure>/<wiki-figure> - the
 * single source of truth passed to defineElementWithAliases() in
 * Figure.element.ts AND consumed (read-only, no side effects) by the docs
 * layer's componentSchemas.ts to render generated HTML/JSX code samples.
 * Split out of Figure.element.ts, which has import-time side effects
 * (customElements.define, eager CSS) that docs pages must not pay for
 * just to read this object.
 */
export const FIGURE_PROP_SCHEMA = {
  src: "string",
  alt: "string",
  title: "string",
  caption: "string",
  width: "number",
  ratio: "string",
  href: "string",
  fullSrc: "string",
  srcset: "string",
  sizes: "string",
  fetchPriority: "string",
  source: "string",
  credit: "string",
  license: "string",
  lightboxCaption: "string",
  hideLightboxCaption: "boolean",
  showLightboxCaption: "boolean",
  fit: "string",
  position: "string",
  captionOverlay: "string",
  ...FRAME_PROP_SCHEMA,
} as const;

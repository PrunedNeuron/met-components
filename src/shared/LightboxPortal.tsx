import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Renders `children` into a dedicated container appended directly to
 * document.body, and separately makes `css` available there as a real
 * (non-shadow-scoped) stylesheet - both are necessary for the SAME
 * reason: a lightbox needs `position: fixed` to resolve relative to the
 * TRUE browser viewport, but that's only guaranteed if NO ancestor
 * between the lightbox and the document root has a `transform`,
 * `filter`, `will-change: transform`, or `contain` property set - ANY of
 * those makes fixed positioning resolve relative to THAT ancestor's own
 * box instead (a well-documented, standard CSS behavior, not a bug).
 * Confirmed this was the actual cause of a real, reported bug via a
 * direct test: a "fixed, centered" element inside a 3000px-tall ancestor
 * with `transform` set rendered at y=1479 (centered in the 3000px
 * ancestor), not y=350 (centered in a 700px viewport) - exactly matching
 * symptoms of a lightbox whose content renders far below the visible
 * area, with a page-level (not lightbox-level) scrollbar, only "fixed"
 * by zooming the browser out enough to change the effective viewport
 * math. This can happen from CSS the wiki page's own theme/editor
 * applies (e.g. a sticky toolbar or split-pane view) that this project
 * has no control over - the only real fix is to never be a descendant of
 * that ancestor in the first place.
 *
 * The container element itself is deliberately outside ANY shadow root,
 * so `css` (each caller's lightbox-relevant styles, normally
 * shadow-scoped) is injected as a real <style> tag in document.head
 * instead - shadow DOM encapsulation means a shadow root's own <style>
 * wouldn't reach content portaled outside it. This is safe to do
 * globally: the class selectors involved (met-lightbox, met-figure__..., a
 * few others) are specific enough that they only ever match the
 * lightbox's own portaled markup, never anything else on the host page,
 * and injecting a component's FULL css string (not just the
 * lightbox-relevant subset) is harmless - the non-lightbox selectors
 * simply never match anything outside that component's own shadow root,
 * which is untouched by this.
 *
 * CSS custom properties (the design tokens, and each prop-driven
 * override like --met-figure-bg) are ALSO no longer inherited once
 * portaled - inheritance follows the real DOM tree, not React's virtual
 * one, and the portal container sits outside the original wrapper that
 * carried those overrides as inline styles. Callers are responsible for
 * re-applying that same style object directly to their lightbox's own
 * root element (see Figure.tsx/FigureGrid.tsx) so those variables
 * resolve correctly at the new location too.
 */
const PORTAL_ATTR = "data-met-lightbox-portal-root";
const PORTAL_SELECTOR = `[${PORTAL_ATTR}]`;

const injectedStyleKeys = new Set<string>();

function ensureGlobalStyle(key: string, css: string) {
  if (injectedStyleKeys.has(key)) return;
  const style = document.createElement("style");
  style.setAttribute("data-met-lightbox-portal", key);
  // `:host` only ever matches a shadow root's own host element - once
  // portaled outside any shadow root, it matches nothing at all, which
  // would silently leave every shared design token (radius, easing,
  // durations, etc.) undefined. Swapping it for a concrete selector that
  // matches the portal container itself is what lets those tokens
  // resolve correctly there instead. Purely a text substitution on an
  // already-generated stylesheet string, not a live selector - safe even
  // if ":host" also happens to appear inside a comment somewhere, since
  // comments don't affect runtime behavior either way.
  style.textContent = css.replaceAll(":host", PORTAL_SELECTOR);
  document.head.appendChild(style);
  injectedStyleKeys.add(key);
}

let portalContainer: HTMLDivElement | null = null;
function getPortalContainer(): HTMLDivElement {
  if (portalContainer?.isConnected) return portalContainer;
  const el = document.createElement("div");
  el.setAttribute(PORTAL_ATTR, "");
  document.body.appendChild(el);
  portalContainer = el;
  return el;
}

export function LightboxPortal({
  styleKey,
  css,
  children,
}: {
  /** Unique per component (e.g. "figure", "figure-grid") - dedupes so
   * multiple instances of the same component on one page don't inject
   * the same stylesheet repeatedly. */
  styleKey: string;
  css: string;
  children: React.ReactNode;
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    ensureGlobalStyle(styleKey, css);
    setContainer(getPortalContainer());
  }, [styleKey, css]);

  if (!container) return null;
  return createPortal(children, container);
}

/**
 * Strips `display: "contents"` from a component's own custom-property
 * style object (figureStyle/gridStyle) before reusing the REST of it (the
 * actual --met-figure-* variable overrides) on the portaled lightbox's own
 * root element. That `display: "contents"` value is specifically for the
 * on-page wrapper - it exists so that wrapper doesn't generate a box of
 * its own, letting its custom properties pass through invisibly to real
 * children. Reusing the object as-is on the lightbox would be actively
 * harmful, not just redundant: inline styles always win over class rules
 * regardless of specificity, so `display: contents` would silently
 * override `.met-lightbox`'s own `display: flex` - meaning the lightbox
 * would generate no box at all, making its position:fixed/inset:0/
 * centering entirely meaningless. Confirmed this was a real mistake in an
 * earlier version of this exact portal wiring, not a hypothetical risk -
 * jsdom's unit tests didn't catch it since jsdom doesn't implement real
 * CSS layout, only a real browser check would show the lightbox
 * failing to actually display as an overlay at all.
 */
export function withoutDisplayContents(
  style: React.CSSProperties,
): React.CSSProperties {
  const { display: _display, ...rest } = style;
  return rest;
}

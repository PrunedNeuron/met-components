import r2wcCore, { type R2WCOptions } from "@r2wc/core";
import type { ComponentType } from "react";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

type Context<Props> = { root: Root; Component: ComponentType<Props> };

/**
 * A drop-in replacement for `@r2wc/react-to-web-component`'s default
 * export, with exactly one addition: `shadowRoot.adoptedStyleSheets` is
 * set to the given shared, pre-parsed stylesheets (see
 * shared/stylesheets.ts) before React ever renders into it - replacing
 * the previous pattern of each component injecting its own `<style>`
 * tags into its own shadow root on every instance.
 *
 * `@r2wc/react-to-web-component`'s own public API doesn't expose a hook
 * for this - its mount/update/unmount renderer is hard-coded internally,
 * only two arguments (component, options) are ever exposed to callers.
 * But it's a thin wrapper around `@r2wc/core` (already an installed
 * dependency of it), whose OWN `r2wc(Component, options, renderer)`
 * function DOES accept a custom renderer directly - confirmed by reading
 * both packages' actual source (they're each only a few dozen lines).
 * This replicates that internal renderer almost exactly (mount/update/
 * unmount are the same three lines of createRoot/render/unmount), with
 * the one line for stylesheet adoption inserted at the right point -
 * rather than reimplementing the custom-element/attribute/shadow-DOM
 * machinery @r2wc/core already provides and this project has no reason
 * to duplicate.
 */
export function r2wcWithStyles<Props extends object>(
  ReactComponent: ComponentType<Props>,
  options: R2WCOptions<Props>,
  sheets: CSSStyleSheet[],
): CustomElementConstructor {
  return r2wcCore<Props, Context<Props>>(ReactComponent, options, {
    mount(container, Component, props) {
      if (container instanceof ShadowRoot) {
        container.adoptedStyleSheets = sheets;
      }
      const root = createRoot(container);
      root.render(createElement(Component, props));
      return { root, Component };
    },
    update({ root, Component }, props) {
      root.render(createElement(Component, props));
    },
    unmount({ root }) {
      root.unmount();
    },
  });
}

/**
 * Registers the SAME component under one or more Custom Element tag
 * names - the mechanism behind the `met-*` naming migration's legacy
 * compatibility layer (see PROJECT_PLAN.md §5 Phase 1): `<met-figure>`
 * is the new canonical tag, `<wiki-figure>` keeps working indefinitely
 * as an alias for any already-published page (or raw HTML-embedded old
 * tag) that still uses it, both backed by the identical implementation.
 *
 * A Custom Elements constructor can only ever be passed to
 * `customElements.define()` ONCE - reusing the same class reference for
 * a second tag name throws `NotSupportedError` at the platform level, so
 * this calls `r2wcWithStyles` freshly per tag name rather than trying to
 * share one constructor across names. The `customElements.get()` guard
 * makes this safe to call unconditionally even if the underlying
 * `.element.ts` module happens to execute more than once in a page that
 * loads both an old- and new-tag entry chunk at the same time (expected
 * NOT to happen in practice - Vite/Rollup de-duplicates a module shared
 * by multiple entry points into one shared chunk - but the guard removes
 * any dependence on that being true, at negligible cost).
 */
export function defineElementWithAliases<Props extends object>(
  tagNames: string[],
  ReactComponent: ComponentType<Props>,
  options: R2WCOptions<Props>,
  sheets: CSSStyleSheet[],
): void {
  for (const tagName of tagNames) {
    if (customElements.get(tagName)) continue;
    customElements.define(
      tagName,
      r2wcWithStyles(ReactComponent, options, sheets),
    );
  }
}

import r2wcCore, { type R2WCOptions } from "@r2wc/core";
import type { ComponentType } from "react";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

type Context<Props> = { root: Root; Component: ComponentType<Props> };

/**
 * A drop-in replacement for `@r2wc/react-to-web-component`'s default
 * export, adding one thing: `shadowRoot.adoptedStyleSheets` is set to the
 * given shared, pre-parsed stylesheets (see stylesheets.ts) before React
 * renders, instead of each instance injecting its own `<style>` tag.
 *
 * `@r2wc/react-to-web-component`'s public API hard-codes its renderer, so
 * this calls `@r2wc/core` directly instead - its default export's third
 * parameter, `R2WCRenderer<Props, Context>`, is a public, typed extension
 * point (see its own `core.d.ts`), not an internals bypass: `@r2wc/core`
 * exists as the separate, lower-level package specifically so a custom
 * renderer like this one doesn't need to reimplement the
 * custom-element/shadow-DOM machinery it already provides. This replicates
 * the default mount/update/unmount with one extra line for stylesheet
 * adoption.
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
 * Registers the same component under one or more Custom Element tag
 * names - `<met-figure>` is canonical, `<wiki-figure>` is a permanent
 * alias for already-published pages, both backed by the identical
 * implementation.
 *
 * A Custom Elements constructor can only be passed to
 * `customElements.define()` once (a second call throws), so this calls
 * `r2wcWithStyles` freshly per tag name rather than sharing a
 * constructor. The `customElements.get()` guard makes this safe to call
 * more than once even if the module executes twice.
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

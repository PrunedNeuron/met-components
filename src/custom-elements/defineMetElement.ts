import type { ComponentType } from "react";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ComponentDefaultsConfig } from "../config/config.types";
import {
  autoInjectableDefaultKeys,
  type ComponentContract,
  type PropContractEntry,
} from "../contracts/componentContract";
import {
  getRuntimeConfig,
  subscribeRuntimeConfig,
} from "../shared/runtimeConfigStore";
import { buildRuntimeThemeCss } from "../shared/runtimeTheme";
import { RUNTIME_THEME_SHEET_KEY } from "../shared/runtimeThemeSheet";
import { getSheet } from "../shared/stylesheets";
import { parseAttributeValue, stringifyPropValue } from "./propCoercion";
import { upgradeProperty } from "./upgradeProperty";

/**
 * The project-owned React-to-custom-element adapter (design.md Part
 * XV §69 / implementation.md Phase 2). Every `*.element.ts` module
 * calls only this - no component depends on `@r2wc/core` (or any other
 * bridge library) directly, so the bridge itself stays replaceable.
 *
 * This reimplements the small subset of custom-element machinery
 * `@r2wc/core` previously provided, rather than wrapping it, because its
 * `attributeChangedCallback`/constructor parsing gates on attribute-value
 * *truthiness* instead of *presence* - see propCoercion.ts's own header
 * comment for the exact upstream bug and why that specifically breaks
 * both native bare-boolean attributes and explicitly empty string
 * values. Reimplementing this ~150-line surface directly gives full,
 * testable control over that contract instead of reaching into
 * `@r2wc/core`'s undocumented internals to patch around it.
 *
 * Guarantees (see design.md §9, verified by
 * defineMetElement.test.ts and the Playwright contract tests in
 * tests/browser/):
 *
 * - native bare-boolean attribute semantics (`<met-figure lightbox>`);
 * - removing a boolean attribute means false/absent;
 * - property setters update React and reflect to the attribute;
 * - attribute updates update React;
 * - values assigned before upgrade are preserved and replayed through
 *   the element's real property setters (see upgradeProperty.ts);
 * - canonical and alias tags behave identically (same constructor
 *   factory logic, one fresh instance per tag - a
 *   `CustomElementConstructor` can only be passed to
 *   `customElements.define()` once);
 * - disconnect/reconnect does not leak React roots.
 *
 * Also where `shared/runtimeConfigStore.ts`'s runtime config actually
 * reaches a component (design.md's runtime-config pipeline,
 * implementation.md Phase 9): every `configurableDefault: true` prop the
 * contract does NOT flag `contextDependent` gets its runtime-config value
 * substituted in at render time whenever the prop itself is absent
 * (`undefined`) - indistinguishable, from the component's own
 * perspective, from that value having been authored directly, which is
 * exactly what "runtime sits between builtin and explicit" means (design.md
 * §20). A `contextDependent` prop (Figure's `lightbox`/`captionAlign` -
 * see componentContract.ts's own comment on that field) is deliberately
 * left alone here and handled by the component itself instead, via the
 * `runtimeDefaults` prop injected unconditionally below (same pattern as
 * `container`). Every connected instance also subscribes to config
 * changes and re-renders on one - an instance's first render very likely
 * already happened, against the built-in default, before an async
 * `loadRuntimeConfig()` fetch had any chance to resolve.
 */
export function defineMetElement<Props extends object>(
  contract: ComponentContract<Props>,
  // Deliberately just `Props & { container?: ShadowRoot }` here, NOT also
  // `runtimeDefaults` - adding a second optional field to this
  // intersection (tried directly) makes TS's cross-parameter inference of
  // `Props` itself collapse every prop's type to `unknown` (empirically,
  // not just in theory - see git history for the reverted attempts). A
  // component that wants `runtimeDefaults` (currently only Figure.tsx,
  // for its two `contextDependent` props - see componentContract.ts's own
  // comment on that field) simply declares it as its own extra optional
  // field on ITS OWN prop type beyond what this signature requires -
  // still perfectly sound and still type-checks, since TS already allows
  // a function whose parameter type has MORE optional fields than a
  // target parameter type demands (exactly how `container?` itself has
  // always worked: every component declares it locally, even though nothing
  // here calls it out beyond this one shared `container` field). The
  // `renderProps` object `#render()` actually constructs below includes
  // `runtimeDefaults` regardless of whether a given component declares it.
  ReactComponent: ComponentType<Props & { container?: ShadowRoot }>,
  sheets: readonly CSSStyleSheet[],
  options?: { shadow?: "open" | "closed" },
): void {
  const shadowMode = options?.shadow ?? "open";
  const tags = [contract.tag, ...(contract.aliases ?? [])];
  for (const tag of tags) {
    if (customElements.get(tag)) continue;
    customElements.define(
      tag,
      createMetElementConstructor(contract, ReactComponent, sheets, shadowMode),
    );
  }
}

function createMetElementConstructor<Props extends object>(
  contract: ComponentContract<Props>,
  ReactComponent: ComponentType<Props & { container?: ShadowRoot }>,
  sheets: readonly CSSStyleSheet[],
  shadowMode: "open" | "closed" | undefined,
): CustomElementConstructor {
  const propEntries = Object.entries(contract.props) as [
    string,
    PropContractEntry,
  ][];
  const reflectedEntries = propEntries.filter(
    ([, entry]) => entry.attribute !== false,
  );
  const propToAttr = new Map(
    reflectedEntries.map(([key, entry]) => [key, entry.attribute as string]),
  );
  const attrToProp = new Map(
    reflectedEntries.map(([key, entry]) => [entry.attribute as string, key]),
  );
  const observedAttributes = [...attrToProp.keys()];
  const autoInjectKeys = autoInjectableDefaultKeys(contract);
  // Appended after `sheets` so it wins the equal-specificity source-order
  // tiebreak against each component's own base `:host` token defaults -
  // see runtimeTheme.ts's own comment. The SAME cached CSSStyleSheet
  // instance (shared/stylesheets.ts's getSheet, keyed by
  // RUNTIME_THEME_SHEET_KEY) every component adopts, so
  // runtimeConfigStore.ts's later `updateSheet` call reaches every one of
  // them at once, live, with no re-adoption needed.
  const allSheets: CSSStyleSheet[] = [
    ...sheets,
    getSheet(
      RUNTIME_THEME_SHEET_KEY,
      buildRuntimeThemeCss(getRuntimeConfig().theme),
    ),
  ];

  class MetElement extends HTMLElement {
    static get observedAttributes(): string[] {
      return observedAttributes;
    }

    #container: ShadowRoot | HTMLElement;
    #props: Record<string, unknown> = {};
    #root: Root | null = null;
    #connected = false;
    #unsubscribeRuntimeConfig: (() => void) | null = null;

    constructor() {
      super();
      this.#container = shadowMode
        ? this.attachShadow({ mode: shadowMode })
        : this;
      if (this.#container instanceof ShadowRoot) {
        this.#container.adoptedStyleSheets = allSheets;
      }
      // Injected unconditionally, matching @r2wc/core's own prior
      // behavior - see shared/hostEvents.ts, which reads it back out to
      // dispatch host-level CustomEvents.
      this.#props.container = this.#container;

      // Authoritative initial read: presence-gated (see propCoercion.ts),
      // not relying on the browser also calling attributeChangedCallback
      // during upgrade for already-present attributes - that ordering is
      // spec-guaranteed but not worth depending on across jsdom/Playwright/
      // real browsers when reading directly here is just as simple.
      for (const [attrName, propName] of attrToProp) {
        if (this.hasAttribute(attrName)) {
          const entry = contract.props[propName as keyof Props] as unknown as
            | PropContractEntry
            | undefined;
          if (entry) {
            this.#props[propName] = parseAttributeValue(
              entry.kind,
              this.getAttribute(attrName),
            );
          }
        }
      }

      // Every prop gets a real accessor property, defined per-instance
      // (not on the class prototype) so these closures - lexically
      // inside the class body/constructor - can reach the #private
      // fields above directly; a module-level helper function could not.
      for (const [propName, entry] of propEntries) {
        const attrName = propToAttr.get(propName);
        const preUpgradeValue = upgradeProperty(this, propName);

        Object.defineProperty(this, propName, {
          enumerable: true,
          configurable: true,
          get: (): unknown => this.#props[propName],
          set: (value: unknown): void => {
            this.#props[propName] = value;
            if (attrName) {
              const stringified = stringifyPropValue(entry.kind, value);
              if (this.getAttribute(attrName) !== stringified) {
                // Reflecting the attribute triggers
                // attributeChangedCallback, which re-parses and
                // re-renders - no separate render call needed here.
                if (stringified === null) this.removeAttribute(attrName);
                else this.setAttribute(attrName, stringified);
                return;
              }
            }
            this.#render();
          },
        });

        // Pre-upgrade replay (design.md §11): a value assigned as a
        // plain own property before this class was defined must survive
        // - reassign it now through the accessor just installed above,
        // so it's threaded into #props/attribute-reflection/render
        // exactly like a normal post-upgrade assignment.
        if (preUpgradeValue !== undefined) {
          (this as unknown as Record<string, unknown>)[propName] =
            preUpgradeValue;
        }
      }
    }

    connectedCallback(): void {
      this.#connected = true;
      // Re-renders on every future runtime-config load, not just this
      // one subscription callback firing once - a page's config may load
      // after this element already connected and rendered against the
      // built-in default (the common case: the fetch is async, this
      // custom element upgrades synchronously as soon as it's parsed).
      this.#unsubscribeRuntimeConfig = subscribeRuntimeConfig(() =>
        this.#render(),
      );
      this.#render();
    }

    disconnectedCallback(): void {
      this.#connected = false;
      this.#unsubscribeRuntimeConfig?.();
      this.#unsubscribeRuntimeConfig = null;
      this.#root?.unmount();
      this.#root = null;
    }

    attributeChangedCallback(
      name: string,
      _oldValue: string | null,
      newValue: string | null,
    ): void {
      const propName = attrToProp.get(name);
      if (!propName) return;
      const entry = contract.props[propName as keyof Props] as unknown as
        | PropContractEntry
        | undefined;
      if (!entry) return;
      this.#props[propName] = parseAttributeValue(entry.kind, newValue);
      this.#render();
    }

    #render(): void {
      if (!this.#connected) return;
      if (!this.#root) {
        this.#root = createRoot(this.#container);
      }
      // A fresh object per render, built from #props - never mutates
      // #props itself, which stays the authoritative record of what the
      // author/JS actually set (backing every property getter above);
      // injecting a runtime default straight into #props would make
      // `element.someProp` read back a value nobody ever actually
      // assigned, breaking that accessor's own contract.
      const runtimeDefaults = getRuntimeConfig().components[
        contract.name as keyof ComponentDefaultsConfig
      ] as Record<string, unknown> | undefined;
      const renderProps: Record<string, unknown> = {
        ...this.#props,
        runtimeDefaults,
      };
      if (runtimeDefaults) {
        for (const key of autoInjectKeys) {
          if (
            renderProps[key] === undefined &&
            runtimeDefaults[key] !== undefined
          ) {
            renderProps[key] = runtimeDefaults[key];
          }
        }
      }
      this.#root.render(createElement(ReactComponent, renderProps as Props));
    }
  }

  return MetElement;
}

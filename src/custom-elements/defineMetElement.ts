import type { ComponentType } from "react";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type {
  ComponentContract,
  PropContractEntry,
} from "../contracts/componentContract";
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
 */
export function defineMetElement<Props extends object>(
  contract: ComponentContract<Props>,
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

  class MetElement extends HTMLElement {
    static get observedAttributes(): string[] {
      return observedAttributes;
    }

    #container: ShadowRoot | HTMLElement;
    #props: Record<string, unknown> = {};
    #root: Root | null = null;
    #connected = false;

    constructor() {
      super();
      this.#container = shadowMode
        ? this.attachShadow({ mode: shadowMode })
        : this;
      if (this.#container instanceof ShadowRoot && sheets.length > 0) {
        this.#container.adoptedStyleSheets = sheets as CSSStyleSheet[];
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
      this.#render();
    }

    disconnectedCallback(): void {
      this.#connected = false;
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
      this.#root.render(createElement(ReactComponent, this.#props as Props));
    }
  }

  return MetElement;
}

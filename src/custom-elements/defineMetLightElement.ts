import {
  type ComponentContract,
  type PropContractEntry,
  shouldReflectToAttribute,
} from "../contracts/componentContract";
import {
  coerceAssignedValue,
  parseAttributeValue,
  stringifyPropValue,
} from "./propCoercion";
import { upgradeProperty } from "./upgradeProperty";

/**
 * A small, tightly-scoped sibling of `defineMetElement.ts` for a
 * contract-described custom element that needs correct, typed/coerced
 * attribute<->property behavior but renders NOTHING of its own - no
 * React, no Shadow DOM, no render step at all. Used by `<met-tab>`,
 * `<met-text>` and `<met-table>`; only `<met-table>` passes the optional
 * `createBehavior` hook (it enhances its own authored light DOM in place -
 * still no shadow root, no React).
 *
 * WHY THIS EXISTS INSTEAD OF JUST CALLING `defineMetElement` WITH A
 * HEADLESS REACT COMPONENT (the pattern every other "data-only child"
 * component in this project uses, e.g. `<met-carousel-slide>`):
 * `defineMetElement.ts`'s constructor UNCONDITIONALLY attaches a shadow
 * root (`options?.shadow ?? "open"` - there is no way to opt out). A
 * component like `CarouselSlide` gets away with this because it renders
 * `null` behind `:host { display: none }` and has no visible light-DOM
 * children of its own to project. `<met-tab>` is the opposite: its
 * light-DOM children - the server-rendered no-JS fallback heading, the
 * actual authored panel content (paragraphs, nested figures, MathJax/
 * KaTeX state) - ARE the entire point (TABS.md §5's "never React-render
 * scientific content"). If `<met-tab>` attached a shadow root with
 * nothing projecting into it, those children would stop being part of
 * the RENDERED tree the instant it upgrades - a real visual regression
 * exactly when JS successfully loads, directly contradicting the
 * progressive-enhancement guarantee. This helper attaches no shadow root
 * at all, so `<met-tab>`'s visual output is bit-for-bit identical before
 * and after its custom element registers.
 *
 * Reuses the exact same `parseAttributeValue`/`stringifyPropValue`
 * (`propCoercion.ts`) and `upgradeProperty` (`upgradeProperty.ts`)
 * primitives `defineMetElement.ts` does, so a light element's props get
 * the identical native-boolean-attribute semantics, pre-upgrade-value
 * replay, and attribute<->property sync as every other component - the
 * "attribute/property correctness" this helper exists to provide, with
 * none of the render machinery. No `container` prop injection (nothing
 * here ever reads it - a light element renders nothing), no runtime-config
 * auto-injection (nothing here ever has a `configurableDefault: true`
 * prop to inject - a light element's props are always the same class of
 * inherently-per-instance authoring choice `active`/`label` already are
 * on `<met-tabs>` itself), no adopted stylesheets.
 *
 * A contract prop named `id` is deliberately skipped entirely (no custom
 * accessor, not observed) - `Element.id` is already a correct, native
 * IDL accessor every `HTMLElement` has (attribute reflection,
 * `document.getElementById()`, MutationObserver `attributes` filtering,
 * all already correct out of the box); shadowing it with an own-property
 * accessor routed through this helper's own `#props` bookkeeping would
 * add indirection for a case the platform already solves, for a contract
 * entry that exists purely so `id` is fully documented as part of the
 * component's real public authoring API (generated docs, Storybook,
 * the DokuWiki manifest) - not because it needs this helper's own
 * coercion machinery.
 */
export function defineMetLightElement<Props extends object>(
  contract: ComponentContract<Props>,
  createBehavior?: (host: HTMLElement) => LightElementBehavior,
): void {
  const tags = [contract.tag, ...(contract.aliases ?? [])];
  for (const tag of tags) {
    if (customElements.get(tag)) continue;
    customElements.define(
      tag,
      createMetLightElementConstructor(contract, createBehavior),
    );
  }
}

/**
 * Optional imperative behavior for a light element that must enhance its
 * own authored light-DOM content (e.g. `<met-table>` wrapping its table
 * and generating a caption). Props are read from the host's own typed
 * accessors. `update` runs on every observed attribute change and once on
 * each connect, `connected`/`disconnected` on the matching lifecycle
 * callbacks.
 */
export type LightElementBehavior = {
  connected?(): void;
  disconnected?(): void;
  update?(): void;
};

function createMetLightElementConstructor<Props extends object>(
  contract: ComponentContract<Props>,
  createBehavior?: (host: HTMLElement) => LightElementBehavior,
): CustomElementConstructor {
  const propEntries = (
    Object.entries(contract.props) as [string, PropContractEntry][]
  ).filter(([, entry]) => entry.attribute !== "id");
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

  class MetLightElement extends HTMLElement {
    static get observedAttributes(): string[] {
      return observedAttributes;
    }

    #props: Record<string, unknown> = {};
    #behavior: LightElementBehavior | undefined;
    // See defineMetElement.ts's identical field.
    #parsedAttributes = new Map<string, string | null>();

    constructor() {
      super();

      // Authoritative initial read - see defineMetElement.ts's own
      // identical comment on why this doesn't rely on
      // attributeChangedCallback firing during upgrade for already-
      // present attributes.
      for (const [attrName, propName] of attrToProp) {
        this.#parsedAttributes.set(attrName, this.getAttribute(attrName));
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

      for (const [propName, entry] of propEntries) {
        const attrName = propToAttr.get(propName);
        const preUpgradeValue = upgradeProperty(this, propName);

        Object.defineProperty(this, propName, {
          enumerable: true,
          configurable: true,
          get: (): unknown => this.#props[propName],
          set: (assigned: unknown): void => {
            const value = coerceAssignedValue(entry.kind, assigned);
            this.#props[propName] = value;
            if (attrName && shouldReflectToAttribute(entry)) {
              const stringified = stringifyPropValue(entry.kind, value);
              if (this.getAttribute(attrName) !== stringified) {
                // attributeChangedCallback re-parses and updates.
                if (stringified === null) this.removeAttribute(attrName);
                else this.setAttribute(attrName, stringified);
                return;
              }
            } else if (attrName) {
              this.#parsedAttributes.delete(attrName);
            }
            // A prop that does not reflect (or whose attribute already
            // matches) never reaches attributeChangedCallback, so the
            // behavior is told here - otherwise the assignment would be
            // silently ignored.
            if (this.isConnected) this.#behavior?.update?.();
          },
        });

        if (preUpgradeValue !== undefined) {
          (this as unknown as Record<string, unknown>)[propName] =
            preUpgradeValue;
        }
      }

      this.#behavior = createBehavior?.(this);
    }

    connectedCallback(): void {
      this.#behavior?.connected?.();
      this.#behavior?.update?.();
    }

    disconnectedCallback(): void {
      this.#behavior?.disconnected?.();
    }

    attributeChangedCallback(
      name: string,
      _oldValue: string | null,
      newValue: string | null,
    ): void {
      const propName = attrToProp.get(name);
      if (!propName) return;
      if (
        this.#parsedAttributes.has(name) &&
        this.#parsedAttributes.get(name) === newValue
      )
        return;
      this.#parsedAttributes.set(name, newValue);
      const entry = contract.props[propName as keyof Props] as unknown as
        | PropContractEntry
        | undefined;
      if (!entry) return;
      this.#props[propName] = parseAttributeValue(entry.kind, newValue);
      if (this.isConnected) this.#behavior?.update?.();
    }
  }

  return MetLightElement;
}

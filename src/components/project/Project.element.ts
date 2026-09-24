import type { PropContractEntry } from "../../contracts/componentContract";
import { projectContract } from "../../contracts/project.contract";
import {
  parseAttributeValue,
  stringifyPropValue,
} from "../../custom-elements/propCoercion";
import { upgradeProperty } from "../../custom-elements/upgradeProperty";

/**
 * `<met-project>` is registered as its own small bespoke element rather
 * than through `defineMetLightElement` (unlike `<met-tab>`/`<met-text>`),
 * for exactly one reason: `maxWidth` is a numeric prop whose effect
 * (an exact pixel `max-width`) can't be expressed by a plain CSS
 * attribute-selector stylesheet the way every enum prop in
 * `project.css` can - CSS has no way to say "read this attribute's
 * numeric value and use it as a length" for an arbitrary, unbounded
 * range of values (unlike a small fixed `values` list, which
 * `project.css`'s own `met-project[width="wide"]`-style selectors handle
 * fine). This element's only genuinely bespoke behavior is keeping the
 * `--met-project-max-width` inline custom property in sync with the
 * `max-width` attribute/`maxWidth` property; every other prop reuses the
 * exact same `parseAttributeValue`/`stringifyPropValue`/`upgradeProperty`
 * primitives `defineMetLightElement.ts` does, for identical attribute/
 * property correctness - see that file's own header comment for why a
 * light element (no shadow root at all) is the right shape here too:
 * this wraps arbitrary authored project content, which must stay part of
 * the rendered tree before and after upgrade.
 *
 * Kept local to this one component rather than generalizing
 * `defineMetLightElement` itself with some "props that also set a CSS
 * custom property" mechanism - no other light element in this project
 * needs that, and `<met-project>`'s numeric-prop-to-inline-style mapping
 * is a one-off, not the start of a pattern.
 *
 * Progressive enhancement: before this registers (or with JS disabled
 * entirely), `max-width` has no effect and `<met-project>` simply uses
 * whatever its `width` preset resolves to (`project.css`'s own
 * `--met-project-width-resolved`) - a fully reasonable default, not a
 * missing/broken one.
 */
const propEntries = Object.entries(projectContract.props) as [
  string,
  PropContractEntry,
][];
const propToAttr = new Map(
  propEntries.map(([key, e]) => [key, e.attribute as string]),
);
const attrToProp = new Map(
  propEntries.map(([key, e]) => [e.attribute as string, key]),
);
const observedAttributes = [...attrToProp.keys()];

const MAX_WIDTH_CSS_PROPERTY = "--met-project-max-width";

class MetProjectElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return observedAttributes;
  }

  #props: Record<string, unknown> = {};

  constructor() {
    super();

    for (const [attrName, propName] of attrToProp) {
      if (this.hasAttribute(attrName)) {
        const entry =
          projectContract.props[propName as keyof typeof projectContract.props];
        this.#props[propName] = parseAttributeValue(
          entry.kind,
          this.getAttribute(attrName),
        );
      }
    }
    this.#syncMaxWidthStyle();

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
              if (stringified === null) this.removeAttribute(attrName);
              else this.setAttribute(attrName, stringified);
            }
          }
          if (propName === "maxWidth") this.#syncMaxWidthStyle();
        },
      });

      if (preUpgradeValue !== undefined) {
        (this as unknown as Record<string, unknown>)[propName] =
          preUpgradeValue;
      }
    }
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null,
  ): void {
    const propName = attrToProp.get(name);
    if (!propName) return;
    const entry =
      projectContract.props[propName as keyof typeof projectContract.props];
    this.#props[propName] = parseAttributeValue(entry.kind, newValue);
    if (propName === "maxWidth") this.#syncMaxWidthStyle();
  }

  /**
   * A valid (positive, finite) `maxWidth` sets the inline
   * `--met-project-max-width` custom property, which `project.css`'s
   * `max-width: var(--met-project-max-width, ...)` prefers over the
   * `width` preset. An absent/invalid value removes it entirely, falling
   * back to that preset - never a stale/incorrect override left behind.
   */
  #syncMaxWidthStyle(): void {
    const value = this.#props.maxWidth;
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      this.style.setProperty(MAX_WIDTH_CSS_PROPERTY, `${value}px`);
    } else {
      this.style.removeProperty(MAX_WIDTH_CSS_PROPERTY);
    }
  }
}

if (!customElements.get(projectContract.tag)) {
  customElements.define(projectContract.tag, MetProjectElement);
}

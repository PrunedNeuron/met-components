import type { PropContractEntry } from "../../contracts/componentContract";
import { projectContract } from "../../contracts/project.contract";
import {
  coerceAssignedValue,
  parseAttributeValue,
  stringifyPropValue,
} from "../../custom-elements/propCoercion";
import { upgradeProperty } from "../../custom-elements/upgradeProperty";
import { toMaxWidth } from "../../shared/cssLength";
import { addUrlBreaks } from "../../shared/urlBreaks";

/**
 * `<met-project>` is registered as its own small bespoke element rather
 * than through `defineMetLightElement` (unlike `<met-tab>`/`<met-text>`),
 * for exactly one reason: `maxWidth` is a free-form length prop whose
 * effect (an exact `max-width` - pixels for a bare number, or any CSS
 * length/`min()`-style expression) can't be expressed by a plain CSS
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
 * Writes to `--met-project-max-width-attr` (a private, undocumented
 * name), never to the public `--met-project-max-width` escape hatch
 * itself - `project.css`'s own `max-width` declaration reads the public
 * name first and this private one second (`var(--met-project-max-width,
 * var(--met-project-max-width-attr, ...))`). Writing straight to the
 * public name would make an attribute-derived value win over an author's
 * own `met-project { --met-project-max-width: ... }` stylesheet
 * override - backwards from this component's own documented precedence
 * (explicit CSS custom property always outranks a prop) - and would
 * clobber a value a caller had already set on that same public property
 * for any unrelated reason the moment `max-width` upgrades.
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

const MAX_WIDTH_CSS_PROPERTY = "--met-project-max-width-attr";

/**
 * The `maxWidth` PROPERTY value for a raw `max-width` attribute string.
 * Backward compatible with the original numeric prop: a plain number
 * (including a negative or zero one, which `#syncMaxWidthStyle()` then
 * ignores) is still exposed as a `number`; a value carrying a unit or a
 * CSS function is exposed as the trimmed string when it is a usable
 * length, and anything else is `undefined` - exactly as an unparseable
 * number was before.
 */
function parseMaxWidth(raw: string | null): number | string | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return toMaxWidth(trimmed) !== null ? trimmed : undefined;
}

/** The property value for an assigned `maxWidth` (number or string). */
function coerceMaxWidth(assigned: unknown): number | string | undefined {
  if (assigned === undefined || assigned === null) return undefined;
  if (typeof assigned === "number")
    return Number.isFinite(assigned) ? assigned : undefined;
  return parseMaxWidth(String(assigned));
}

function parseProp(propName: string, raw: string | null): unknown {
  if (propName === "maxWidth") return parseMaxWidth(raw);
  const entry =
    projectContract.props[propName as keyof typeof projectContract.props];
  return parseAttributeValue(entry.kind, raw);
}

class MetProjectElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return observedAttributes;
  }

  #props: Record<string, unknown> = {};

  constructor() {
    super();

    for (const [attrName, propName] of attrToProp) {
      if (this.hasAttribute(attrName)) {
        this.#props[propName] = parseProp(
          propName,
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
        set: (assigned: unknown): void => {
          const value =
            propName === "maxWidth"
              ? coerceMaxWidth(assigned)
              : coerceAssignedValue(entry.kind, assigned);
          this.#props[propName] = value;
          if (attrName) {
            const stringified =
              propName === "maxWidth"
                ? value === undefined
                  ? null
                  : String(value)
                : stringifyPropValue(entry.kind, value);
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

  /**
   * Long bare-URL links anywhere in the project page (body text, a plain
   * DokuWiki reference list) get invisible break opportunities, so a URL
   * never forces a stretched or half-empty line - see shared/urlBreaks.ts.
   * A microtask: the element can upgrade while its content is still
   * being parsed.
   */
  connectedCallback(): void {
    queueMicrotask(() => addUrlBreaks(this));
  }

  attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    const propName = attrToProp.get(name);
    if (!propName || oldValue === newValue) return;
    this.#props[propName] = parseProp(propName, newValue);
    if (propName === "maxWidth") this.#syncMaxWidthStyle();
  }

  /**
   * A valid `maxWidth` (a positive, finite number - pixels - or a usable
   * CSS length/expression, see `toMaxWidth()`) sets the private
   * `--met-project-max-width-attr` inline custom property (see this
   * class's own header comment for why not the public
   * `--met-project-max-width` name directly). An absent/invalid value
   * removes it entirely, falling back to the `width` preset - never a
   * stale/incorrect override left behind.
   */
  #syncMaxWidthStyle(): void {
    const resolved = toMaxWidth(
      this.#props.maxWidth as number | string | undefined,
    );
    if (resolved !== null) {
      this.style.setProperty(MAX_WIDTH_CSS_PROPERTY, resolved);
    } else {
      this.style.removeProperty(MAX_WIDTH_CSS_PROPERTY);
    }
  }
}

if (!customElements.get(projectContract.tag)) {
  customElements.define(projectContract.tag, MetProjectElement);
}

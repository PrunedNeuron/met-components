import type {
  ComponentContract,
  PropContractEntry,
} from "../contracts/componentContract";
import { parseAttributeValue } from "./propCoercion";

/**
 * The attribute <-> prop tables both element adapters
 * (`defineMetElement`, `defineMetLightElement`) build from a contract -
 * one implementation instead of two copies that could drift.
 *
 * `id` is excluded: `HTMLElement.id` is already the correct native
 * property, so `getElementById()`, fragment navigation and native
 * reflection stay authoritative. Attribute aliases
 * (`PropContractEntry.attributeAliases`) are observed too, mapping to the
 * same prop, but are never reflected back.
 */
export type ContractAttributeTable = {
  /** Every prop except `id`, as `[propName, entry]`. */
  propEntries: [string, PropContractEntry][];
  /** propName -> its canonical attribute. */
  propToAttr: Map<string, string>;
  /** canonical attribute -> propName. */
  attrToProp: Map<string, string>;
  /** alias attribute -> canonical attribute. */
  aliasToAttr: Map<string, string>;
  observedAttributes: string[];
};

export function buildContractAttributeTable(
  contract: ComponentContract<object>,
): ContractAttributeTable {
  const propEntries = (
    Object.entries(contract.props) as [string, PropContractEntry][]
  ).filter(([, entry]) => entry.attribute !== "id");
  const propToAttr = new Map<string, string>();
  const attrToProp = new Map<string, string>();
  const aliasToAttr = new Map<string, string>();
  for (const [key, entry] of propEntries) {
    if (entry.attribute === false) continue;
    propToAttr.set(key, entry.attribute);
    attrToProp.set(entry.attribute, key);
    for (const alias of entry.attributeAliases ?? []) {
      aliasToAttr.set(alias, entry.attribute);
    }
  }
  return {
    propEntries,
    propToAttr,
    attrToProp,
    aliasToAttr,
    observedAttributes: [...attrToProp.keys(), ...aliasToAttr.keys()],
  };
}

/**
 * The raw attribute value a prop reads: its canonical attribute, else the
 * first alias attribute present, else `null` (absent).
 */
export function readContractAttribute(
  el: Element,
  attribute: string,
  entry: PropContractEntry,
): string | null {
  if (el.hasAttribute(attribute)) return el.getAttribute(attribute);
  for (const alias of entry.attributeAliases ?? []) {
    if (el.hasAttribute(alias)) return el.getAttribute(alias);
  }
  return null;
}

const warned = new Set<string>();

/**
 * Parses an attribute value into its prop value (`parseAttributeValue`),
 * then, for an enum, resolves a declared alias to its canonical value and
 * warns once per tag/attribute/value about a value the contract does not
 * know. The unknown value itself is still passed through unchanged:
 * every component already has its own graceful fallback for it, and the
 * project's policy is to degrade, never throw.
 */
export function parseContractAttribute(
  tag: string,
  attribute: string,
  entry: PropContractEntry,
  raw: string | null,
): unknown {
  const value = parseAttributeValue(entry.kind, raw);
  if (entry.kind !== "enum" || typeof value !== "string") return value;
  const trimmed = value.trim();
  if (entry.aliases && Object.hasOwn(entry.aliases, trimmed))
    return entry.aliases[trimmed];
  if (
    entry.values &&
    trimmed !== "" &&
    !(entry.values as readonly unknown[]).includes(trimmed)
  ) {
    const key = `${tag}|${attribute}|${trimmed}`;
    if (!warned.has(key)) {
      warned.add(key);
      console.warn(
        `<${tag}>: ${attribute}="${trimmed}" is not a recognized value (expected one of: ${entry.values.join(", ")}). The default is used instead.`,
      );
    }
  }
  return value;
}

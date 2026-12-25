import type {
  ComponentContract,
  PropContractEntry,
} from "../../contracts/componentContract";
import { inferControl } from "./descriptors/types";
import { typeLabel } from "./typeLabel";

/**
 * Minimal shape of a Storybook `ArgTypes` entry this file actually
 * produces - not the full `@storybook/csf` `ArgTypes` type (avoids a
 * dependency on Storybook's own types here), but structurally compatible
 * with it, so `meta.argTypes = contractToArgTypes(contract)` type-checks
 * wherever a `*.stories.tsx` file spreads it into a real `Meta<...>`.
 */
export type GeneratedArgType = {
  description: string;
  control:
    | { type: "boolean" }
    | { type: "number"; min?: number; max?: number }
    | { type: "select"; labels?: Record<string, string> }
    | { type: "text" }
    | { type: "color" }
    | { type: "object" };
  options?: readonly unknown[];
  table: {
    category: string;
    type: { summary: string };
    defaultValue?: { summary: string };
  };
};

function controlFor(
  prop: string,
  entry: PropContractEntry,
): GeneratedArgType["control"] {
  // The same rule the builder uses, so both offer a picker for the same props.
  if (inferControl({ prop, entry }).type === "color") return { type: "color" };
  switch (entry.kind) {
    case "boolean":
      return { type: "boolean" };
    case "number":
      return { type: "number", min: entry.min, max: entry.max };
    case "enum":
      return { type: "select" };
    case "json":
      return { type: "object" };
    case "numberOrAuto":
      // Still free text - "auto" plus any number isn't a clean `select`
      // or bounded `number` control, and this docs layer doesn't need a
      // custom Storybook control type just for FigureGrid's one prop.
      return { type: "text" };
    default:
      return { type: "text" };
  }
}

/**
 * Derives Storybook `ArgTypes` metadata (descriptions, control widgets,
 * enum options, min/max bounds, formatted default/type summaries) from a
 * `ComponentContract`, so no story keeps a second copy of them.
 * Storybook's docgen is off: nothing is inferred from TSDoc. Props marked `attribute: false` (browser-property-only, no
 * HTML attribute) still get a full entry here - they're real public
 * JS-settable props, just not reflected to an attribute; that distinction
 * only matters to the DokuWiki/custom-element layer, not to Storybook.
 */
export function contractToArgTypes<Props extends object>(
  contract: ComponentContract<Props>,
): Record<string, GeneratedArgType> {
  const argTypes: Record<string, GeneratedArgType> = {};
  for (const [propName, rawEntry] of Object.entries(contract.props)) {
    const entry = rawEntry as PropContractEntry;
    const category = entry.deprecated
      ? "Deprecated"
      : entry.configurableDefault
        ? "Configurable"
        : "Props";
    argTypes[propName] = {
      description: entry.deprecated
        ? `${entry.description} Deprecated — use \`${entry.deprecated}\` instead.`
        : entry.description,
      control: controlFor(propName, entry),
      ...(entry.kind === "enum" && entry.values
        ? { options: entry.values }
        : {}),
      table: {
        category,
        type: { summary: typeLabel(contract.name, propName, entry) },
        ...(entry.default !== undefined
          ? { defaultValue: { summary: JSON.stringify(entry.default) } }
          : {}),
      },
    };
  }
  return argTypes;
}

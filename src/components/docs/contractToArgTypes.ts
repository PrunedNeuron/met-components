import type {
  ComponentContract,
  PropContractEntry,
} from "../../contracts/componentContract";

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
    | { type: "object" };
  options?: readonly unknown[];
  table: {
    category: string;
    // Omitted (not just an empty string) for `kind: "json"` - see
    // typeSummary's own comment on why.
    type?: { summary: string };
    defaultValue?: { summary: string };
  };
};

function controlFor(entry: PropContractEntry): GeneratedArgType["control"] {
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
 * `undefined` for `kind: "json"` specifically (every other kind always
 * returns a real summary) - a contract entry's `kind` only ever coarsens
 * a structured prop's real shape to the generic bucket "json" (see
 * `PropCoercion`'s own comment); it was never meant to be a precise type,
 * unlike `react-docgen-typescript`'s own inference, which DOES know a
 * prop's exact TypeScript type (e.g. FigureGrid's `images: FigureSpec[]`).
 * Returning `undefined` here (rather than the coarser `"unknown"` this
 * used to return) lets `contractToArgTypes`'s caller omit `table.type`
 * entirely for that prop, so Storybook's Controls panel keeps showing
 * docgen's own more precise inferred type instead of this override
 * silently hiding it.
 */
function typeSummary(entry: PropContractEntry): string | undefined {
  switch (entry.kind) {
    case "enum":
      return (
        (entry.values ?? []).map((v) => JSON.stringify(v)).join(" | ") ||
        "string"
      );
    case "numberOrAuto":
      return 'number | "auto"';
    case "json":
      return undefined;
    default:
      return entry.kind;
  }
}

/**
 * Derives Storybook `ArgTypes` metadata (descriptions, control widgets,
 * enum options, min/max bounds, formatted default/type summaries) from a
 * `ComponentContract` - the generated equivalent of the reference tables
 * `scripts/generate-editor-metadata.mjs` already derives for CEM/VS Code
 * tooling, applied to Storybook's own Controls panel instead. Every
 * component's `*.stories.tsx` `meta.argTypes` spreads this rather than
 * hand-maintaining a second copy of each prop's description/type/default -
 * exactly the layer design.md's "TypeScript props + ComponentContract ->
 * generated Controls/ArgTypes/API reference -> human-written
 * examples/recipes" maintenance flow calls for.
 *
 * Deliberately narrow: only what Storybook's Controls panel and the
 * `<ComponentReference>` table (see that file) can't already get for free
 * from `react-docgen-typescript`'s own inference (control widget choice,
 * enum `options`, numeric bounds, a `description`/`defaultValue` sourced
 * from the ONE canonical contract rather than a possibly-stale TSDoc
 * comment). Props marked `attribute: false` (browser-property-only, no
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
    const typeSum = typeSummary(entry);
    argTypes[propName] = {
      description: entry.deprecated
        ? `${entry.description} Deprecated — use \`${entry.deprecated}\` instead.`
        : entry.description,
      control: controlFor(entry),
      ...(entry.kind === "enum" && entry.values
        ? { options: entry.values }
        : {}),
      table: {
        category,
        ...(typeSum !== undefined ? { type: { summary: typeSum } } : {}),
        ...(entry.default !== undefined
          ? { defaultValue: { summary: JSON.stringify(entry.default) } }
          : {}),
      },
    };
  }
  return argTypes;
}

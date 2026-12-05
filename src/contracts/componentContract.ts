import * as v from "valibot";

/**
 * TypeScript-first, machine-readable metadata for a component's public
 * contract - the single source that will drive custom-element attribute
 * coercion, the DokuWiki component manifest, runtime-config validation,
 * Storybook controls, generated docs tables, `custom-elements.json`, and
 * HTML editor metadata (see docs/ARCHITECTURE.md and the architecture
 * overhaul design/implementation plan).
 *
 * The ordinary TypeScript prop type (e.g. `FigureProps`) stays the
 * source of truth for shape/inference; a contract only *describes* it.
 * `defineComponentContract<Props>()({ props: { ... } })` requires
 * metadata for every key of `Props` (via a mapped type), so a renamed
 * or removed prop fails to compile here instead of silently drifting
 * out of sync with its contract.
 */

/**
 * How a prop's HTML attribute value is coerced into its JS value.
 * `"numberOrAuto"` is a deliberately narrow addition for FigureGrid's
 * `columns` specifically - a number for almost every value, but also
 * accepting the literal string `"auto"` (see figure-grid.contract.ts's
 * own comment). Not a general "number or any string" escape hatch -
 * anything else unparseable as a number still drops to `undefined`, the
 * same as plain `"number"`.
 */
export type PropCoercion =
  | "string"
  | "number"
  | "boolean"
  | "json"
  | "enum"
  | "numberOrAuto";

/**
 * How sensitive/untrusted external input in this prop is handled.
 * `"image-url"`/`"navigation-url"`/`"srcset"` get URL-scheme validation;
 * `"rich-text"` goes through HTML sanitization; `"structured"` is JSON
 * parsed then validated against its own schema (e.g. FigureGrid's
 * `images`); `"plain-text"` and `"none"` need no special handling beyond
 * ordinary HTML-attribute escaping.
 */
export type PropSecurityCategory =
  | "image-url"
  | "navigation-url"
  | "srcset"
  | "rich-text"
  | "structured"
  | "plain-text"
  | "none";

export type PropContractEntry<TValue = unknown> = {
  /**
   * kebab-case HTML attribute name. `false` marks a browser-property-only
   * prop with no attribute reflection at all, in EITHER direction (e.g. a
   * value only ever assigned from JavaScript) - see `reflect` below for a
   * prop that still parses FROM an attribute but shouldn't reflect BACK
   * to one.
   */
  attribute: string | false;
  kind: PropCoercion;
  /**
   * Whether assigning this prop from JavaScript (`el.images = [...]`)
   * reflects the new value back to its HTML attribute. Defaults to
   * `kind !== "json"` when omitted (see `custom-elements/defineMetElement.ts`'s
   * `shouldReflectToAttribute`) - a structured value round-tripping
   * through `JSON.stringify`/`JSON.parse` on every JS-side update changes
   * its own object identity for no benefit (nothing reads the attribute
   * back to notice), can be lossy for anything JSON itself can't
   * represent exactly (`undefined` values, `NaN`, a `Date`, ...), and
   * costs real work for a large array on every update - none of which
   * apply to a plain string/number/boolean/enum prop, where reflecting
   * is cheap and correct. Reading FROM an attribute (the initial
   * pre-upgrade read, and `attributeChangedCallback`) is never affected
   * by this field either way - author-provided markup must always be
   * able to set a prop's initial value, `json`-kind included.
   */
  reflect?: boolean;
  /**
   * Overrides the TypeScript type of this attribute in the generated JSX
   * declarations (`met-components.d.ts`) when the kind alone would be
   * narrower than what the attribute really accepts - e.g. `<met-project
   * max-width>`, a `string` (any CSS length) that historically also took
   * a plain number, which typed callers must keep being able to pass.
   */
  jsxType?: string;
  /**
   * Named presets of a free-form `kind: "string"` prop that ALSO accepts
   * exact values (e.g. Bibliography's `gap`: `"sm"` or `"0.4em"`). Not a
   * restriction - the documentation builder offers them as one-click
   * choices beside its text field, and editor tooling as completions.
   */
  presets?: readonly string[];
  /** Allowed values - only meaningful for `kind: "enum"`. */
  values?: readonly TValue[];
  /**
   * Accepted spellings that resolve to a canonical value of `values`
   * before the component sees them (e.g. FigureGrid's `layout="column"`
   * is `"grid"`). Resolved in the custom-element adapter, so every
   * component, the docs and the editor metadata agree. An enum value
   * that is neither a value nor an alias is still passed through (each
   * component keeps its own fallback) but logs one authoring warning.
   */
  aliases?: Readonly<Record<string, TValue>>;
  /**
   * Other attribute names that set this prop when the canonical one is
   * absent (e.g. `row-height` for `target-row-height`). Never reflected:
   * the canonical attribute always wins when both are present.
   */
  attributeAliases?: readonly string[];
  /**
   * The prop's genuine built-in default, when it has one expressed as a
   * fixed literal. Deliberately omitted for values whose real default is
   * a design token (e.g. `radius`, `hoverDuration`) rather than a fixed
   * number/string - those resolve through the theme/config system
   * instead of this contract.
   */
  default?: TValue;
  /** Whether `config.yaml`'s `runtime.components.<name>.defaults` may override the built-in default. */
  configurableDefault: boolean;
  /**
   * Only meaningful together with `configurableDefault: true`. This
   * prop's own built-in fallback isn't a fixed value - it depends on
   * another prop too (e.g. Figure's `lightbox` defaulting to `!href`,
   * `captionAlign` defaulting to `"center"` only when the `center-text`
   * modifier is present). `custom-elements/defineMetElement.ts`'s generic
   * runtime-default auto-fill (which otherwise substitutes an absent
   * `configurableDefault` prop with its runtime-config value before the
   * component ever sees it) skips any prop flagged here - substituting a
   * flat value there would silently bypass the component's own
   * conditional logic. The component itself threads the runtime value
   * into that logic instead, via its injected `runtimeDefaults` prop -
   * see Figure.tsx's own `lightbox`/`captionAlign` resolution.
   */
  contextDependent?: boolean;
  /** Whether a collection default mechanism (e.g. FigureGrid's `figureDefaults`) may set this prop on behalf of its owner. */
  inheritable: boolean;
  /** Numeric bounds - only meaningful for `kind: "number"`. */
  min?: number;
  max?: number;
  /** This prop is a deprecated alias; names the prop that replaces it. Still fully supported. */
  deprecated?: string;
  security: PropSecurityCategory;
  /** One-line doc description, mirrors the prop's own TSDoc. */
  description: string;
};

export type ComponentEventContract = {
  /** Event name, e.g. `"met-figure-open"`. */
  name: string;
  description: string;
  /** Whether `event.preventDefault()` has an effect. */
  cancelable?: boolean;
  /** Description of `event.detail`'s shape, if any. */
  detail?: string;
};

export type ComponentSlotContract = {
  /** Slot name; `""` is the default (unnamed) slot. */
  name: string;
  description: string;
};

export type ComponentCssPartContract = {
  /** `::part()` name. */
  name: string;
  description: string;
};

export type ComponentCssPropertyContract = {
  /** Custom property name, e.g. `"--met-figure-accent"`. */
  name: string;
  description: string;
  default?: string;
};

export type DokuWikiContentModel =
  | "leaf"
  | "components"
  | "rich"
  | "flow"
  | "phrasing";
export type DokuWikiParagraphType = "normal" | "block" | "stack";

export type ComponentDokuWikiContract = {
  content: DokuWikiContentModel;
  /**
   * DokuWiki's paragraph-handling category for this component's syntax
   * mode. The misspelled `substition` DokuWiki type itself is not named
   * here - this only distinguishes the paragraph shape (see
   * docs/ARCHITECTURE.md's DokuWiki grammar section for the full
   * syntax-group table).
   */
  paragraph: DokuWikiParagraphType;
  /**
   * Top-level attributes whose presence switches a component that
   * supports both a container form and a legacy leaf/data form into that
   * legacy leaf form (e.g. FigureGrid's `images`).
   */
  legacyLeafDiscriminators?: readonly string[];
  /**
   * For `content: "components"`: allowed child component names, curated
   * per consumer (e.g. Carousel only nests `carousel-slide`). `"rich"`
   * never has any - its body is rich text/HTML only, never nested
   * met-components. `"flow"` never sets this either, for the opposite
   * reason: genuine flow content admits every manifest-declared
   * met-component generally (see `syntax/flow.php`'s own
   * `acceptedModes()`), not a curated per-consumer list - a tab panel may
   * nest a figure, a figure grid, inline math, even another tabs
   * container, without each "flow" component needing to enumerate them.
   */
  allowedChildren?: readonly string[];
  /**
   * The component this one is a structural part of (e.g. `table-row` is a
   * part of `table`). A part has no browser custom element of its own - the
   * DokuWiki plugin compiles it straight to native HTML - and its
   * documentation lives on the parent's page.
   */
  partOf?: string;
  /**
   * Native HTML tag the DokuWiki plugin emits instead of `met-<name>`
   * (e.g. `thead` for `table-head`). Only meaningful for a component with
   * no custom element of its own.
   */
  element?: string;
  /**
   * A page-metadata directive (e.g. `seo`): the DokuWiki plugin records
   * its attributes for the document head (JSON-LD, Open Graph) and emits
   * nothing in the page body - no element, no custom element, no chunk.
   */
  metadata?: boolean;
  /**
   * Component names this one may appear directly inside. Checked against
   * the nearest valid enclosing container (must be a `components`
   * container with a listed name) - the mirror image of `allowedChildren`,
   * for parts whose parent is a `flow` component that cannot enumerate
   * its children.
   */
  allowedParents?: readonly string[];
  /**
   * What the plugin does with an instance that is not a legal child of
   * its enclosing container: `"unwrap"` (default) drops only its own tag
   * and still renders its content; `"suppress"` discards its entire
   * subtree - required for parts whose content is only valid inside them.
   */
  onInvalid?: "unwrap" | "suppress";
  /**
   * A second authoring form chosen when the tag's first child is one of
   * these components (a `flow` component whose children can alternatively
   * be written as explicit nested components, e.g. `table`).
   */
  composedWhenFirstChild?: readonly string[];
  /** In the composed form: children that must be present at least once. */
  requiredChildren?: readonly string[];
};

export type ComponentContract<Props> = {
  /** Manifest/config identifier, e.g. `"figure"`. */
  name: string;
  /** Canonical browser custom-element tag, e.g. `"met-figure"`. */
  tag: `met-${string}`;
  /** Permanent legacy tag aliases, e.g. `["wiki-figure"]`. */
  aliases?: readonly string[];
  dokuwiki?: ComponentDokuWikiContract;
  props: {
    [K in keyof Props]-?: PropContractEntry<Exclude<Props[K], undefined>>;
  };
  events?: readonly ComponentEventContract[];
  slots?: readonly ComponentSlotContract[];
  cssParts?: readonly ComponentCssPartContract[];
  cssProperties?: readonly ComponentCssPropertyContract[];
};

/**
 * `defineComponentContract<FigureProps>()({ ... })` - the extra call
 * layer exists only so `Props` can be supplied explicitly while the
 * contract object itself is still inferred with literal types (TS
 * cannot partially apply a single generic call the same way).
 *
 * `const C extends ComponentContract<Props>` (a `const` type parameter)
 * keeps every literal - attribute names, enum `values`, security
 * categories - intact in the returned type instead of being widened to
 * `string`, which is what makes downstream generation (JSON Schema,
 * CEM, the DokuWiki manifest) able to read back exact literal unions.
 */
export function defineComponentContract<Props extends object>() {
  return function define<const C extends ComponentContract<Props>>(
    contract: C,
  ): C {
    return contract;
  };
}

/**
 * True when the component ships a browser custom element (a `*.element.ts`
 * module, a bootstrap chunk, a JSX declaration). False for authoring-only
 * syntax the DokuWiki plugin compiles away: structural parts (`partOf`),
 * native-element components (`element`, e.g. `hero` -> `<header>`) and
 * metadata directives (`metadata`, e.g. `seo`). The one predicate every
 * generator, docs index and test uses - never a hand-kept list.
 */
export function hasBrowserElement(contract: {
  dokuwiki?: Pick<ComponentDokuWikiContract, "partOf" | "element" | "metadata">;
}): boolean {
  const dw = contract.dokuwiki;
  return !dw?.partOf && !dw?.element && !dw?.metadata;
}

const COERCION_TO_SCHEMA_TYPE: Record<
  PropCoercion,
  "string" | "number" | "boolean" | "json" | "numberOrAuto"
> = {
  string: "string",
  number: "number",
  boolean: "boolean",
  json: "json",
  enum: "string",
  // Kept as its own distinct bucket, not coarsened to "string": code
  // generators need to tell "always a string" apart from "usually a
  // number, with one literal string escape hatch" to emit `columns={2}`
  // rather than `columns="2"` for the common numeric case.
  numberOrAuto: "numberOrAuto",
};

/**
 * Derives a flat `{ propName: "string" | "number" | "boolean" | "json" |
 * "numberOrAuto" }` attribute-coercion schema from a component contract -
 * the generated equivalent of the hand-written `*_PROP_SCHEMA` objects
 * each component used to maintain by hand before contracts existed. A
 * coarser coercion-kind view of the contract - the actual custom-element adapter
 * (`custom-elements/defineMetElement.ts`) reads `contract.props` directly.
 * Props marked `attribute: false` are browser-property-only and excluded,
 * since they have no HTML attribute to coerce.
 */
export function contractToPropSchema<Props extends object>(
  contract: ComponentContract<Props>,
): Record<string, "string" | "number" | "boolean" | "json" | "numberOrAuto"> {
  const schema: Record<
    string,
    "string" | "number" | "boolean" | "json" | "numberOrAuto"
  > = {};
  for (const [key, entry] of Object.entries(contract.props) as [
    string,
    PropContractEntry,
  ][]) {
    if (entry.attribute === false) continue;
    schema[key] = COERCION_TO_SCHEMA_TYPE[entry.kind];
  }
  return schema;
}

/** All prop keys marked `configurableDefault: true` - the valid key set for `runtime.components.<name>.defaults` in `config.yaml`. */
export function configurableDefaultKeys<Props extends object>(
  contract: ComponentContract<Props>,
): string[] {
  return Object.entries(contract.props)
    .filter(([, entry]) => (entry as PropContractEntry).configurableDefault)
    .map(([key]) => key);
}

/** All prop keys marked `inheritable: true` - the valid key set for a collection default mechanism such as FigureGrid's `figureDefaults`. */
export function inheritablePropKeys<Props extends object>(
  contract: ComponentContract<Props>,
): string[] {
  return Object.entries(contract.props)
    .filter(([, entry]) => (entry as PropContractEntry).inheritable)
    .map(([key]) => key);
}

/**
 * `configurableDefaultKeys()` minus any `contextDependent` prop - exactly
 * the keys `custom-elements/defineMetElement.ts`'s generic runtime-default
 * auto-fill may safely substitute a value for without a component ever
 * knowing the difference from an author-supplied one. A `contextDependent`
 * prop is still a valid `runtime.components.<name>.defaults` key (still
 * included in `configurableDefaultKeys()`/`resolveComponentDefaults()`) -
 * it's excluded only from the generic auto-fill, since the component
 * itself needs to consult it directly (see that field's own comment).
 */
export function autoInjectableDefaultKeys<Props extends object>(
  contract: ComponentContract<Props>,
): string[] {
  return Object.entries(contract.props)
    .filter(([, entry]) => {
      const e = entry as PropContractEntry;
      return e.configurableDefault && !e.contextDependent;
    })
    .map(([key]) => key);
}

/**
 * Builds one prop's Valibot schema from its contract entry - `enum` ->
 * `v.picklist(values)`, `number` -> `v.number()` (+ min/max bounds when
 * the contract declares them), `boolean`/`string` -> their obvious
 * counterpart, `json` -> `v.unknown()` (a structured prop's real shape is
 * component-specific and not otherwise described by a contract entry).
 * The one generic "a contract entry's kind describes a value's real
 * shape" converter, shared by every validator built directly from a
 * contract rather than hand-written a second time: `runtimeConfig.schema.ts`'s
 * `runtime.components.<name>.defaults` validation and
 * `figure-grid/figureDefaults.schema.ts`'s `figureDefaults` validation
 * both call this instead of maintaining their own copy.
 */
export function propContractEntryToValibotSchema(
  entry: PropContractEntry,
): v.GenericSchema {
  switch (entry.kind) {
    case "enum": {
      const values = entry.values;
      if (!values || values.length === 0) {
        // Structurally shouldn't happen (this file's own "enum props
        // declare a non-empty values array" invariant test already
        // guards this) - falling back to a plain string keeps this
        // generator total rather than throwing at module-load time if
        // that invariant is ever violated.
        return v.string();
      }
      const canonical = values.map(String);
      const aliases = Object.entries(entry.aliases ?? {}).map(
        ([alias, target]) => [alias, String(target)] as const,
      );
      if (aliases.length === 0) return v.picklist(canonical);
      // A declared alias (e.g. shadow "subtle" -> "soft") is accepted
      // wherever the attribute is, and normalised to its canonical value,
      // so `card-defaults='{"shadow":"subtle"}'` behaves like
      // `shadow="subtle"` instead of being dropped as invalid.
      const aliasMap = new Map<string, string>(aliases);
      return v.pipe(
        v.picklist([...canonical, ...aliasMap.keys()]),
        v.transform((value) => aliasMap.get(value) ?? value),
      );
    }
    case "number": {
      // Written as explicit branches rather than collecting `v.minValue`/
      // `v.maxValue` into an array and spreading it into `v.pipe` -
      // `pipe`'s overloads are arity-specific (each pipe item narrows the
      // next), which a same-typed array doesn't model cleanly.
      if (entry.min !== undefined && entry.max !== undefined) {
        return v.pipe(v.number(), v.minValue(entry.min), v.maxValue(entry.max));
      }
      if (entry.min !== undefined) {
        return v.pipe(v.number(), v.minValue(entry.min));
      }
      if (entry.max !== undefined) {
        return v.pipe(v.number(), v.maxValue(entry.max));
      }
      return v.number();
    }
    case "boolean":
      return v.boolean();
    case "string":
      return v.string();
    case "numberOrAuto":
      return v.union([v.number(), v.literal("auto")]);
    default:
      return v.unknown();
  }
}

/**
 * Whether a JS property assignment should reflect back to this prop's
 * HTML attribute - `entry.reflect` when the contract sets it explicitly,
 * else `entry.kind !== "json"` (see `PropContractEntry.reflect`'s own
 * comment for why `json` defaults to not reflecting). Meaningless for a
 * prop with no attribute at all (`attribute: false`) - callers already
 * gate on that separately, since there's no attribute to reflect to
 * either way.
 */
export function shouldReflectToAttribute(entry: PropContractEntry): boolean {
  return entry.reflect ?? entry.kind !== "json";
}

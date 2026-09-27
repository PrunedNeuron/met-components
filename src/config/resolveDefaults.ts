import { bibliographyContract } from "../contracts/bibliography.contract";
import { cardContract } from "../contracts/card.contract";
import { cardGridContract } from "../contracts/card-grid.contract";
import { cardSectionContract } from "../contracts/card-section.contract";
import { carouselContract } from "../contracts/carousel.contract";
import { citeContract } from "../contracts/cite.contract";
import {
  type ComponentContract,
  configurableDefaultKeys,
} from "../contracts/componentContract";
import { figureContract } from "../contracts/figure.contract";
import { figureGridContract } from "../contracts/figure-grid.contract";
import { mathContract } from "../contracts/math.contract";
import { tabsContract } from "../contracts/tabs.contract";
import { xrefContract } from "../contracts/xref.contract";
import type { ComponentDefaultsConfig } from "./config.types";

/**
 * Maps `ComponentDefaultsConfig`'s keys back to the contract that governs
 * them - the runtime counterpart of `config.types.ts`'s type-level
 * `ConfigurableDefaultsOf<typeof xContract.props>` derivation, needed here
 * because validating an *actual* override object's keys (not just typing
 * one) requires the real `configurableDefaultKeys()` list, which only
 * exists once a contract is a value, not just a type.
 */
const CONTRACTS_BY_COMPONENT: {
  [K in keyof ComponentDefaultsConfig]: ComponentContract<
    Record<string, unknown>
  >;
} = {
  figure: figureContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  "figure-grid": figureGridContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  math: mathContract as unknown as ComponentContract<Record<string, unknown>>,
  carousel: carouselContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  tabs: tabsContract as unknown as ComponentContract<Record<string, unknown>>,
  cite: citeContract as unknown as ComponentContract<Record<string, unknown>>,
  bibliography: bibliographyContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  xref: xrefContract as unknown as ComponentContract<Record<string, unknown>>,
  "card-grid": cardGridContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  card: cardContract as unknown as ComponentContract<Record<string, unknown>>,
  "card-section": cardSectionContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
};

// Warn once per (component, key) pair, not once per call - a runtime
// config object is typically read once at page load and handed to every
// component instance on the page, so without this a single unknown key
// would otherwise spam the console once per <met-figure> on the page.
// Matches shared/modifiers.ts's own "warn, don't break the page" policy.
const warnedUnknownOverrideKeys = new Set<string>();

/**
 * Deep-merges a component's built-in defaults with an optional partial
 * runtime override, per design.md's config precedence: builtin <
 * runtime-override. (`explicit` - an actual prop value passed to/parsed
 * for a specific component instance - is a layer above this function
 * entirely; see `resolvePropValue` below for where that's resolved.)
 *
 * Only a "shallow-deep" merge in practice: every value in
 * `ComponentDefaultsConfig` is itself a primitive (string/number/boolean),
 * never a nested object, so merging one level deep (`{ ...builtIn,
 * ...validOverrideEntries }`) is already a full deep merge for this shape
 * - documented explicitly rather than reached for a generic recursive
 * deep-merge helper nothing here needs yet.
 *
 * An override key that isn't `configurableDefault: true` on the
 * component's own contract is dropped with a `console.warn` (once per
 * key) rather than thrown - this project's established "malformed input
 * degrades gracefully" policy (see propCoercion.ts's JSON-parse-error
 * handling, shared/modifiers.ts's unknown-modifier handling).
 *
 * `override`'s value for a given key being `undefined` is treated as "no
 * override for this key" (a plain JS object can't distinguish an
 * explicitly-`undefined` property from an absent one, unlike an HTML
 * attribute string - see propCoercion.ts's own comment on why booleans
 * need three states there but not here). This is NOT the same thing as
 * "explicit `false` collapsing into absence": `false` is a real, present
 * value and always overrides the built-in default here, exactly as
 * design.md §20 requires - only `undefined` is treated as "absent".
 */
export function resolveComponentDefaults<
  Name extends keyof ComponentDefaultsConfig,
>(
  componentName: Name,
  // `NoInfer<...>` (not just `ComponentDefaultsConfig[Name]`) on both of
  // these - every `*Defaults` type (FigureDefaults/FigureGridDefaults/
  // MathDefaults) has EVERY key optional (see `ConfigurableDefaultsOf` in
  // config.types.ts), so a value like `figureDefaults` is structurally
  // assignable to more than one of them (an object missing an optional
  // property is still compatible with that property being absent).
  // Without `NoInfer`, TypeScript tries to infer `Name` from THESE
  // parameters too (via indexed-access-type inference) and can resolve it
  // to the wrong component, or a too-narrow literal type, in ways that
  // then reject a perfectly valid `override` value at a call site -
  // `NoInfer` forces `Name` to be inferred solely from `componentName`
  // (the one argument that unambiguously names it), which is what every
  // call site already relies on.
  builtIn: NoInfer<ComponentDefaultsConfig[Name]>,
  override?: Partial<NoInfer<ComponentDefaultsConfig[Name]>> | null,
): ComponentDefaultsConfig[Name] {
  const merged: Record<string, unknown> = { ...builtIn };
  if (!override) return merged as ComponentDefaultsConfig[Name];

  const allowedKeys = new Set(
    configurableDefaultKeys(CONTRACTS_BY_COMPONENT[componentName]),
  );

  for (const [key, value] of Object.entries(override)) {
    if (!allowedKeys.has(key)) {
      const warnKey = `${componentName}.${key}`;
      if (!warnedUnknownOverrideKeys.has(warnKey)) {
        warnedUnknownOverrideKeys.add(warnKey);
        console.warn(
          `resolveComponentDefaults("${componentName}"): "${key}" is not a configurable default on this component's contract - ignored. See src/contracts/${componentName}.contract.ts's configurableDefault flags.`,
        );
      }
      continue;
    }
    if (value === undefined) continue;
    merged[key] = value;
  }

  return merged as ComponentDefaultsConfig[Name];
}

/** Where a resolved prop value ultimately came from - design.md §20's `ResolvedValue<T>` provenance states, in increasing precedence order: a code-owned built-in, a `config.yaml` runtime override, a FigureGrid `figureDefaults` value inherited by a child Figure, an explicit value passed to/parsed for this exact component instance, or a deprecated-prop fallback (e.g. `clickAction` standing in only when `lightbox` itself is absent - see DEPRECATIONS.md). */
export type ResolvedValueSource =
  | "builtin"
  | "runtime"
  | "parent"
  | "explicit"
  | "legacy";

export type ResolvedValue<T> = {
  value: T;
  source: ResolvedValueSource;
};

/**
 * Resolves a single prop's effective value with provenance, given the two
 * layers this module itself produces (`explicit` and `runtime` - see
 * `resolveComponentDefaults` above for `runtime`'s own merge) plus the
 * `builtin` fallback. Deliberately minimal: only the three sources this
 * phase's infrastructure can actually produce are handled here -
 * `"parent"` (a FigureGrid `figureDefaults` value flowing to a child
 * Figure - Phase 6) and `"legacy"` (a deprecated-prop fallback like
 * `clickAction` - already handled ad hoc in Figure.tsx/FigureGrid.tsx
 * today, not yet unified through this resolver) are real states nothing
 * calls this function to produce yet; adding a five-argument version
 * nobody uses would be the over-engineering this phase explicitly avoids.
 *
 * The precedence itself - explicit, when present, always wins over
 * runtime, which always wins over builtin - is intentionally NOT
 * implemented as `explicitValue ?? runtimeValue ?? builtInValue`: `??`
 * only checks `null`/`undefined`, which happens to be correct for
 * "absent" here, but a boolean prop's explicit `false` is a real, present
 * value (see design.md §20, "explicit false is never collapsed into
 * absence") - `??` on `T | undefined` doesn't actually collapse `false`
 * (only `null`/`undefined` trigger the fallback), so `??` would in fact
 * behave correctly for THIS specific three-argument shape. The explicit
 * `!== undefined` checks below are kept anyway, deliberately, as
 * self-documentation of that exact guarantee for the next person who
 * copies this pattern somewhere `??`'s narrower semantics would be wrong
 * (e.g. a merge that also needs to treat `null` differently from
 * `undefined`) - see this file's own test suite, which pins explicit
 * `false` beating a `true` runtime override and a `true` built-in default.
 */
export function resolvePropValue<T>(
  explicitValue: T | undefined,
  runtimeValue: T | undefined,
  builtInValue: T,
): ResolvedValue<T> {
  if (explicitValue !== undefined) {
    return { value: explicitValue, source: "explicit" };
  }
  if (runtimeValue !== undefined) {
    return { value: runtimeValue, source: "runtime" };
  }
  return { value: builtInValue, source: "builtin" };
}

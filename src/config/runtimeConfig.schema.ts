import * as v from "valibot";
import type {
  ComponentContract,
  PropContractEntry,
} from "../contracts/componentContract";
import { figureContract } from "../contracts/figure.contract";
import { figureGridContract } from "../contracts/figure-grid.contract";
import { mathContract } from "../contracts/math.contract";

/**
 * Valibot schema mirroring `config.types.ts`'s `RuntimeConfig` shape -
 * validates an untrusted runtime `config.yaml`/JSON payload before it's
 * ever deep-merged into `builtInConfig` (design.md's runtime-config-
 * validation requirement). NOT wired into `bootstrap.ts` yet - fetching
 * and loading an actual runtime config file is Phase 9's job, which also
 * needs `action.php` changes to serve it; this phase only proves the
 * schema itself is correct and matches `config.types.ts`, via this
 * module's own test suite.
 *
 * `runtime.components.<name>.defaults`'s per-prop validators are
 * *generated* from each component's own contract
 * (`propContractEntryToValibotSchema` below), not hand-written a second
 * time - the same "contract is the one source of truth for a prop's
 * shape" principle `custom-elements/defineMetElement.ts` and
 * `componentContract.ts`'s `contractToPropSchema` already follow. Only
 * `configurableDefault: true` props are included (`configurableDefaultKeys`
 * would work here too, but this needs the full `PropContractEntry` per
 * key, not just the key list).
 */

/** Builds one prop's Valibot schema from its contract entry - `enum` -> `v.picklist(values)`, `number` -> `v.number()` (+ min/max bounds when the contract declares them), `boolean`/`string` -> their obvious counterpart. `json`'s structured shape isn't validated here (no `configurableDefault: true` prop currently uses `kind: "json"` - `FigureGridProps.images` is `configurableDefault: false`) - falls back to `v.unknown()` so this generator stays total over every `PropCoercion` rather than silently omitting a future one. */
function propContractEntryToValibotSchema(
  entry: PropContractEntry,
): v.GenericSchema {
  switch (entry.kind) {
    case "enum": {
      const values = entry.values;
      if (!values || values.length === 0) {
        // Structurally shouldn't happen (componentContract.test.ts's own
        // "enum props declare a non-empty values array" invariant already
        // guards this) - falling back to a plain string keeps this
        // generator total rather than throwing at module-load time if
        // that invariant is ever violated.
        return v.string();
      }
      return v.picklist(values.map(String));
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
    default:
      return v.unknown();
  }
}

/** `runtime.components.<name>.defaults` schema for one contract - a `strictObject` (unknown keys rejected) of every `configurableDefault: true` prop, each itself optional (a runtime override need not touch every prop). */
function contractDefaultsSchema(
  contract: ComponentContract<Record<string, unknown>>,
) {
  const entries: Record<string, v.GenericSchema> = {};
  for (const [key, entry] of Object.entries(contract.props) as [
    string,
    PropContractEntry,
  ][]) {
    if (!entry.configurableDefault) continue;
    entries[key] = v.optional(propContractEntryToValibotSchema(entry));
  }
  return v.strictObject(entries);
}

const themeColorsSchema = v.strictObject({
  accent: v.optional(v.string()),
  text: v.optional(v.string()),
  textMuted: v.optional(v.string()),
  surface: v.optional(v.string()),
});

const themeRadiusSchema = v.strictObject({
  sm: v.optional(v.string()),
  md: v.optional(v.string()),
  lg: v.optional(v.string()),
});

const themeMotionSchema = v.strictObject({
  duration: v.optional(
    v.strictObject({
      instant: v.optional(v.string()),
      fast: v.optional(v.string()),
      normal: v.optional(v.string()),
    }),
  ),
  easing: v.optional(
    v.strictObject({
      standard: v.optional(v.string()),
    }),
  ),
});

const themeSchema = v.strictObject({
  colors: v.optional(themeColorsSchema),
  radius: v.optional(themeRadiusSchema),
  motion: v.optional(themeMotionSchema),
});

const lightboxCaptionSchema = v.strictObject({
  maxShareOfAvailable: v.optional(
    v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  ),
  toggleAllowanceLines: v.optional(v.pipe(v.number(), v.minValue(0))),
  minViableLines: v.optional(v.pipe(v.number(), v.minValue(0))),
  safetyMarginPx: v.optional(v.pipe(v.number(), v.minValue(0))),
});

const componentsSchema = v.strictObject({
  figure: v.optional(
    contractDefaultsSchema(
      figureContract as unknown as ComponentContract<Record<string, unknown>>,
    ),
  ),
  "figure-grid": v.optional(
    contractDefaultsSchema(
      figureGridContract as unknown as ComponentContract<
        Record<string, unknown>
      >,
    ),
  ),
  math: v.optional(
    contractDefaultsSchema(
      mathContract as unknown as ComponentContract<Record<string, unknown>>,
    ),
  ),
});

/** The full `runtime` half of `config.types.ts`'s `ConfigShape` - `build` isn't included, since it's baked in at build time and never parsed from untrusted runtime input (see this file's own header comment). */
export const runtimeConfigSchema = v.strictObject({
  theme: v.optional(themeSchema),
  components: v.optional(componentsSchema),
  lightbox: v.optional(
    v.strictObject({
      caption: v.optional(lightboxCaptionSchema),
    }),
  ),
});

export type RuntimeConfigInput = v.InferInput<typeof runtimeConfigSchema>;
export type RuntimeConfigOutput = v.InferOutput<typeof runtimeConfigSchema>;

/**
 * Validates an untrusted value against `runtimeConfigSchema`, throwing
 * Valibot's own `ValiError` (with a readable, multi-issue `.message`) on
 * failure. A thin, deliberately trivial wrapper - exists only so a future
 * caller (Phase 9's runtime config loader) has one obvious entry point
 * rather than needing to know `v.parse` is the right Valibot function to
 * reach for.
 */
export function parseRuntimeConfig(input: unknown): RuntimeConfigOutput {
  return v.parse(runtimeConfigSchema, input);
}

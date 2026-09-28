import * as v from "valibot";
import { bibliographyContract } from "../contracts/bibliography.contract";
import { cardContract } from "../contracts/card.contract";
import { cardGridContract } from "../contracts/card-grid.contract";
import { cardSectionContract } from "../contracts/card-section.contract";
import { carouselContract } from "../contracts/carousel.contract";
import { citeContract } from "../contracts/cite.contract";
import type {
  ComponentContract,
  PropContractEntry,
} from "../contracts/componentContract";
import { propContractEntryToValibotSchema } from "../contracts/componentContract";
import { figureContract } from "../contracts/figure.contract";
import { figureGridContract } from "../contracts/figure-grid.contract";
import { mathContract } from "../contracts/math.contract";
import { tabsContract } from "../contracts/tabs.contract";
import { xrefContract } from "../contracts/xref.contract";

/**
 * Valibot schema mirroring `config.types.ts`'s `RuntimeConfig` shape -
 * validates an untrusted runtime `config.yaml`/JSON payload before it's
 * ever deep-merged into `builtInConfig` (design.md's runtime-config-
 * validation requirement). The actual fetch-and-load pipeline
 * (`action.php` serving it, `bootstrap.ts` triggering the fetch,
 * `shared/runtimeConfigStore.ts` calling this schema and deep-merging
 * the result) is design.md's runtime-config pipeline - see
 * `docs/ARCHITECTURE.md` §12.
 *
 * `runtime.components.<name>.defaults`'s per-prop validators are
 * *generated* from each component's own contract
 * (`componentContract.ts`'s shared `propContractEntryToValibotSchema`),
 * not hand-written a second time - the same "contract is the one source
 * of truth for a prop's shape" principle
 * `custom-elements/defineMetElement.ts` and `componentContract.ts`'s
 * `contractToPropSchema` already follow. Only `configurableDefault: true`
 * props are included (`configurableDefaultKeys` would work here too, but
 * this needs the full `PropContractEntry` per key, not just the key list).
 */

/**
 * `runtime.components.<name>.defaults` schema for one contract - a
 * `strictObject` (unknown keys reject the whole payload) of every
 * `configurableDefault: true` prop, each itself optional (a runtime
 * override need not touch every prop). Deliberately strict, not loose -
 * an unknown key here is almost always a typo, a prop placed under the
 * wrong component, or a real-but-not-configurable prop, and staying
 * strict is what catches those at config-load time instead of silently
 * ignoring them (see `runtimeConfig.schema.test.ts`'s own "rejects an
 * unknown key" cases). See `contractDefaultsSchemaWithDeprecatedKeys`
 * below for the one narrow, deliberate exception to this.
 */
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

/**
 * `contractDefaultsSchema`'s own strictness, PLUS a specific, named
 * allowance for `deprecatedKeys` - each accepted as any value and then
 * stripped from the parsed output entirely (never reaches
 * `RuntimeConfigOutput`, so nothing downstream can act on a ghost key
 * whose feature no longer exists). This is deliberately NOT a blanket
 * "unknown keys are fine" relaxation (that would silently swallow real
 * typos and misplaced props too - see `contractDefaultsSchema`'s own
 * comment for why that stays strict) - only a contract prop this project
 * has actually, deliberately removed (a real breaking change, recorded in
 * its own Changeset) belongs in `deprecatedKeys`, and only for as long as
 * an already-deployed site's `config.yaml` might realistically still set
 * it.
 *
 * Without this, removing a `configurableDefault: true` prop - like
 * `layout="row"`'s own former `rowHeight` - would mean `loadRuntimeConfig`'s
 * `safeParse` call rejects an already-deployed site's ENTIRE runtime
 * config the moment it still sets that one now-gone key, discarding every
 * other still-valid override (theme colors, every other component's own
 * defaults, ...) right along with it - a far worse outcome than quietly
 * dropping the one obsolete key and moving on.
 */
function contractDefaultsSchemaWithDeprecatedKeys(
  contract: ComponentContract<Record<string, unknown>>,
  deprecatedKeys: readonly string[],
) {
  const entries: Record<string, v.GenericSchema> = {};
  for (const [key, entry] of Object.entries(contract.props) as [
    string,
    PropContractEntry,
  ][]) {
    if (!entry.configurableDefault) continue;
    entries[key] = v.optional(propContractEntryToValibotSchema(entry));
  }
  for (const key of deprecatedKeys) {
    entries[key] = v.optional(v.unknown());
  }
  return v.pipe(
    v.strictObject(entries),
    v.transform((value) => {
      const stripped = { ...value } as Record<string, unknown>;
      for (const key of deprecatedKeys) delete stripped[key];
      return stripped;
    }),
  );
}

const themeColorsSchema = v.strictObject({
  accent: v.optional(v.string()),
  text: v.optional(v.string()),
  textMuted: v.optional(v.string()),
  surface: v.optional(v.string()),
  surfaceElevated: v.optional(v.string()),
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
  // `rowHeight` was removed as part of layout="row"'s balanced-row
  // rewrite (a real breaking change, recorded in its own Changeset) - see
  // `contractDefaultsSchemaWithDeprecatedKeys`'s own comment for why an
  // already-deployed site's config.yaml still setting it needs to keep
  // loading (with that one key ignored) rather than losing its entire
  // runtime config over it.
  "figure-grid": v.optional(
    contractDefaultsSchemaWithDeprecatedKeys(
      figureGridContract as unknown as ComponentContract<
        Record<string, unknown>
      >,
      ["rowHeight"],
    ),
  ),
  math: v.optional(
    contractDefaultsSchema(
      mathContract as unknown as ComponentContract<Record<string, unknown>>,
    ),
  ),
  carousel: v.optional(
    contractDefaultsSchema(
      carouselContract as unknown as ComponentContract<Record<string, unknown>>,
    ),
  ),
  tabs: v.optional(
    contractDefaultsSchema(
      tabsContract as unknown as ComponentContract<Record<string, unknown>>,
    ),
  ),
  cite: v.optional(
    contractDefaultsSchema(
      citeContract as unknown as ComponentContract<Record<string, unknown>>,
    ),
  ),
  bibliography: v.optional(
    contractDefaultsSchema(
      bibliographyContract as unknown as ComponentContract<
        Record<string, unknown>
      >,
    ),
  ),
  xref: v.optional(
    contractDefaultsSchema(
      xrefContract as unknown as ComponentContract<Record<string, unknown>>,
    ),
  ),
  "card-grid": v.optional(
    contractDefaultsSchema(
      cardGridContract as unknown as ComponentContract<Record<string, unknown>>,
    ),
  ),
  card: v.optional(
    contractDefaultsSchema(
      cardContract as unknown as ComponentContract<Record<string, unknown>>,
    ),
  ),
  "card-section": v.optional(
    contractDefaultsSchema(
      cardSectionContract as unknown as ComponentContract<
        Record<string, unknown>
      >,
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

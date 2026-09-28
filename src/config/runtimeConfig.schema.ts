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
 * `runtime.components.<name>.defaults` schema for one contract - every
 * `configurableDefault: true` prop, each itself optional (a runtime
 * override need not touch every prop).
 *
 * A plain `v.object` (unknown keys silently stripped), deliberately NOT
 * `v.strictObject` (unknown keys reject the WHOLE payload) - a contract
 * prop can be removed (a breaking API change, like `layout="row"`'s own
 * former `rowHeight`) while a site's already-deployed `config.yaml` still
 * configures it under this exact object. `loadRuntimeConfig`'s own
 * `safeParse` call validates this schema as one unit nested inside the
 * whole `runtimeConfigSchema` - a `strictObject` failure anywhere in that
 * tree fails the ENTIRE parse, discarding every other still-valid
 * override (theme colors, every other component's own defaults, ...)
 * right along with the one genuinely stale key, which is a far worse
 * outcome than just quietly dropping that one obsolete key and moving on.
 * This still validates every KNOWN key's own shape as strictly as before -
 * only a key this contract no longer recognizes at all is affected.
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
  return v.object(entries);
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

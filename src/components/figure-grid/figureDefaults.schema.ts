import * as v from "valibot";
import {
  inheritablePropKeys,
  type PropContractEntry,
  propContractEntryToValibotSchema,
} from "../../contracts/componentContract";
import { figureContract } from "../../contracts/figure.contract";
import type { FigureProps } from "../figure/Figure";

/**
 * FigureGrid's collection-level defaults for its nested Figure children -
 * design.md's `figureDefaults` model. Only Figure props explicitly
 * marked `inheritable: true` on `figureContract` participate (see
 * `componentContract.ts`'s own comment on that field) - the valid key
 * set is derived from the contract, not hand-maintained a second time
 * here, so a future Figure prop only needs its contract entry's
 * `inheritable` flag set to become eligible.
 *
 * Precedence (design.md's stated order for this mechanism):
 * Figure built-in < runtime Figure default < FigureGrid `figureDefaults`
 * < explicit child Figure value. `useFigureChildren.ts`'s
 * `applyFigureDefaults` is what actually enforces this against real
 * slotted `<met-figure>` custom elements, regardless of upgrade order -
 * this module only defines and validates the SHAPE of the defaults
 * object itself.
 */
export type InheritableFigureDefaults = {
  [K in keyof typeof figureContract.props as (typeof figureContract.props)[K] extends {
    inheritable: true;
  }
    ? K
    : never]?: K extends keyof FigureProps ? FigureProps[K] : never;
};

const INHERITABLE_KEYS = new Set(inheritablePropKeys(figureContract));

const entries: Record<string, v.GenericSchema> = {};
for (const [key, entry] of Object.entries(figureContract.props) as [
  string,
  PropContractEntry,
][]) {
  if (!INHERITABLE_KEYS.has(key)) continue;
  entries[key] = v.optional(propContractEntryToValibotSchema(entry));
}

/**
 * Validates and narrows an untrusted `figureDefaults` value down to only
 * its recognized, inheritable keys - malformed values for a given key
 * (wrong type, an enum value outside its allowed set) drop just that key
 * with a console diagnostic rather than the whole object, the same
 * per-entry granularity `figureSpec.schema.ts`'s `parseFigureSpecs`
 * already uses for `images`. `undefined`/non-object input returns `{}`
 * (equivalent to "no collection defaults"), never throws.
 */
export function parseFigureDefaults(raw: unknown): InheritableFigureDefaults {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    console.error(
      `<met-figure-grid>: "figureDefaults" must be a plain object - got ${Array.isArray(raw) ? "an array" : typeof raw}. Ignoring it entirely.`,
    );
    return {};
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!INHERITABLE_KEYS.has(key)) {
      console.error(
        `<met-figure-grid>: "figureDefaults.${key}" is not a Figure prop marked inheritable on figureContract - ignored. See src/contracts/figure.contract.ts's inheritable flags.`,
      );
      continue;
    }
    const fieldSchema = entries[key];
    if (!fieldSchema) continue;
    const parsed = v.safeParse(fieldSchema, value);
    if (!parsed.success) {
      console.error(
        `<met-figure-grid>: "figureDefaults.${key}" failed validation - ignored. ${parsed.issues.map((i) => i.message).join("; ")}`,
      );
      continue;
    }
    if (parsed.output !== undefined) result[key] = parsed.output;
  }
  return result as InheritableFigureDefaults;
}

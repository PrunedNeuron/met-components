import * as v from "valibot";
import { cardContract } from "../../contracts/card.contract";
import {
  inheritablePropKeys,
  type PropContractEntry,
  propContractEntryToValibotSchema,
} from "../../contracts/componentContract";
import type { CardProps } from "../card/Card";

/**
 * `<met-card-grid>`'s collection-level defaults for its nested `<met-card>`
 * children - the Card equivalent of FigureGrid's own `figureDefaults`
 * mechanism (see `figure-grid/figureDefaults.schema.ts`, the direct
 * template for this file). Only Card props explicitly marked
 * `inheritable: true` on `cardContract` participate - the valid key set
 * is derived from the contract, not hand-maintained a second time here.
 * Content/identity props (`image`, `href`, `title`, `subtitle`, `alt`,
 * `decorative`, `headingLevel`) are `inheritable: false` on the contract,
 * so they structurally cannot appear here - both a semantic boundary and
 * a real security one: a `cardDefaults` payload can never inject an
 * arbitrary `href` (e.g. `javascript:`) onto every child card this way.
 *
 * Precedence: Card built-in < runtime Card default < `cardDefaults` <
 * the child's own explicit value. `CardGrid.element.ts`'s own ownership-
 * tracked injection is what actually enforces this against real
 * `<met-card>` custom elements - this module only defines and validates
 * the SHAPE of the defaults object itself.
 */
export type InheritableCardDefaults = {
  [K in keyof typeof cardContract.props as (typeof cardContract.props)[K] extends {
    inheritable: true;
  }
    ? K
    : never]?: K extends keyof CardProps ? CardProps[K] : never;
};

const INHERITABLE_KEYS = new Set(inheritablePropKeys(cardContract));

const entries: Record<string, v.GenericSchema> = {};
for (const [key, entry] of Object.entries(cardContract.props) as [
  string,
  PropContractEntry,
][]) {
  if (!INHERITABLE_KEYS.has(key)) continue;
  entries[key] = v.optional(propContractEntryToValibotSchema(entry));
}

/**
 * Validates and narrows an untrusted `cardDefaults` value down to only
 * its recognized, inheritable keys - a malformed value for a given key
 * drops just that key with a console diagnostic, never the whole object.
 * `undefined`/non-object input returns `{}` (no collection defaults),
 * never throws.
 */
export function parseCardDefaults(raw: unknown): InheritableCardDefaults {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    console.error(
      `<met-card-grid>: "cardDefaults" must be a plain object - got ${Array.isArray(raw) ? "an array" : typeof raw}. Ignoring it entirely.`,
    );
    return {};
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!INHERITABLE_KEYS.has(key)) {
      console.error(
        `<met-card-grid>: "cardDefaults.${key}" is not a Card prop marked inheritable on cardContract - ignored. See src/contracts/card.contract.ts's inheritable flags.`,
      );
      continue;
    }
    const fieldSchema = entries[key];
    if (!fieldSchema) continue;
    const parsed = v.safeParse(fieldSchema, value);
    if (!parsed.success) {
      console.error(
        `<met-card-grid>: "cardDefaults.${key}" failed validation - ignored. ${parsed.issues.map((i) => i.message).join("; ")}`,
      );
      continue;
    }
    if (parsed.output !== undefined) result[key] = parsed.output;
  }
  return result as InheritableCardDefaults;
}

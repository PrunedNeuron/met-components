import type { PropCoercion } from "../contracts/componentContract";

/**
 * Parses a raw HTML attribute value into its JS prop value, given the
 * attribute's declared `PropCoercion` kind.
 *
 * This exists because `@r2wc/core` (the library `defineMetElement.ts`
 * used to delegate this to) gates every parse behind `value || kind ===
 * "method"` - see its `dist/core.js`. `""` is falsy in JS, so that gate
 * silently treats a *present-but-empty* attribute exactly like an
 * *absent* one. That breaks two things this project's contract requires:
 *
 * - `<met-figure lightbox>` (the native HTML boolean-attribute idiom -
 *   `getAttribute("lightbox") === ""`) never parses to `true` - only an
 *   explicit non-empty value like `lightbox="true"` does, which is why
 *   the DokuWiki PHP layer had to rewrite bare booleans into `"true"` at
 *   authoring time instead of the browser handling the standard idiom
 *   itself (see design.md §9-10).
 * - An intentionally empty string value (`alt=""`, meaningful per
 *   design.md §18's alt-text resolution order) silently stays
 *   `undefined` instead of the empty string actually written in markup.
 *
 * This function gates on *presence* (`raw === null` - attribute genuinely
 * absent) instead of *truthiness*, fixing both.
 *
 * `kind: "boolean"` is three-valued, not two: absence means `undefined`
 * (not `false`) so `??`-based legacy-alias fallback chains like Figure's
 * `lightbox ?? clickAction === "lightbox"` keep working (see Figure.tsx);
 * the bare/empty-value native-HTML idiom (`lightbox`, `lightbox=""`)
 * means `true`; and - unlike a plain void boolean attribute
 * (`disabled`), which cannot represent "explicitly false" at all - an
 * explicit non-empty value is matched against the same word list
 * `@r2wc/core`'s `transforms.boolean.parse` always used
 * (`/^[ty1-9]/i` - "true"/"yes"/a leading 1-9 digit is `true`, anything
 * else, including `"false"`/`"no"`/`"0"`, is `false`). That third state
 * is load-bearing, not incidental: Figure's `hideLightboxCaption`/
 * `showLightboxCaption` (and every other boolean prop's explicit-`false`
 * override per design.md §20, "explicit false is never collapsed into
 * absence") depend on `hide-lightbox-caption="false"` parsing to real
 * `false`, distinguishable from the attribute being absent. Only the
 * bare/empty case ever needed fixing here - explicit non-empty boolean
 * values already round-tripped correctly through the old gate, since a
 * non-empty string is truthy.
 */
export function parseAttributeValue(
  kind: PropCoercion,
  raw: string | null,
): unknown {
  if (kind === "boolean") {
    if (raw === null) return undefined;
    if (raw === "") return true;
    return /^[ty1-9]/i.test(raw);
  }
  if (raw === null) return undefined;

  switch (kind) {
    case "number": {
      // An explicitly empty numeric attribute ("width=\"\"") has no
      // sensible numeric value - treated as absent (undefined), not
      // NaN, matching how an empty <input type="number"> has no value
      // rather than an invalid one. So is any other value that is not
      // one whole finite number (see parseFiniteNumber()).
      return parseFiniteNumber(raw);
    }
    case "numberOrAuto": {
      // FigureGrid's columns specifically - see PropCoercion's own
      // comment. The literal "auto" (case-insensitive, matching every
      // other enum-like attribute value in this project) passes through
      // unparsed; anything else is parsed exactly like plain "number"
      // above, including the same "unparseable -> absent, not NaN" rule.
      if (raw.trim().toLowerCase() === "auto") return "auto";
      return parseFiniteNumber(raw);
    }
    case "json": {
      if (raw === "") return undefined;
      try {
        return JSON.parse(raw);
      } catch (err) {
        // A malformed structured attribute must not crash the whole
        // element (or page) - report it and fall back to "absent",
        // consistent with design.md §64's "malformed entries produce
        // contained diagnostics" principle.
        console.error(
          `met-components: could not parse a JSON attribute value: ${err instanceof Error ? err.message : String(err)}`,
        );
        return undefined;
      }
    }
    default:
      // "string" and "enum" both pass the raw string through unchanged -
      // enum validity isn't enforced here (the contract's `values` list
      // is documentation/tooling metadata, not a runtime guard; an
      // unrecognized enum value reaches the React component exactly as
      // authored, which already logs its own warnings for unknown
      // tokens where relevant - see shared/modifiers.ts).
      return raw;
  }
}

const DECIMAL_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * A numeric attribute value as a finite number, or `undefined` when the
 * value is not exactly one decimal number (surrounding whitespace
 * allowed). `Number.parseFloat()` read only a numeric prefix -
 * `"20garbage"` and `"2em"` became `20`/`2` - and accepted `"Infinity"`;
 * `Number()` alone would accept `""`, `"0x1f"` and `"1e999"` (Infinity).
 */
export function parseFiniteNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!DECIMAL_NUMBER.test(trimmed)) return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * The inverse of `parseAttributeValue` - used when a prop is assigned
 * from JavaScript (`el.lightbox = true`) and needs reflecting back to
 * its HTML attribute. Returns `null` to mean "remove the attribute
 * entirely" - the correct representation for `undefined`/`null`, and
 * ONLY for those: `false` on a boolean prop reflects to the literal
 * `"false"` attribute value, not attribute removal, precisely so the
 * round trip through `parseAttributeValue` above comes back as real
 * `false` again rather than collapsing an explicit `el.lightbox = false`
 * into "absent" (see that function's own comment on why that
 * three-valued distinction is load-bearing, not incidental). Boolean
 * `true` reflects to the bare/empty-string attribute form (`lightbox`)
 * - the idiomatic native-HTML convention - which also round-trips
 * correctly since `""` is matched as a explicit true above.
 */
export function stringifyPropValue(
  kind: PropCoercion,
  value: unknown,
): string | null {
  if (kind === "boolean") {
    if (value === undefined || value === null) return null;
    return value ? "" : "false";
  }
  if (value === undefined || value === null) return null;
  if (kind === "json") return JSON.stringify(value);
  return String(value);
}

/**
 * Normalizes a value assigned through a JS PROPERTY (`el.lightbox = x`) so
 * it means exactly what the same value written as an HTML attribute
 * means. A string assigned to a non-string-kind prop is parsed with the
 * attribute parser (`"false"` -> `false`, `'[{"src":"a.png"}]'` -> the
 * array, `"420"` -> `420`); every other value is passed through
 * unchanged.
 *
 * Needed because frameworks don't agree on attribute-vs-property: React
 * 19, for one, writes a custom element's prop as an attribute while the
 * element is not yet upgraded, but as a property once it is - and with
 * met-components' lazy loader both happen in practice. Without this, a
 * string `"false"` assigned after upgrade was stored as a truthy string
 * and then reflected as the attribute `""` (= `true`), and a JSON string
 * reached the component unparsed: the same JSX meant different things
 * depending on load order (see tests/browser/react-binding.spec.ts).
 */
export function coerceAssignedValue(
  kind: PropCoercion,
  value: unknown,
): unknown {
  if (typeof value !== "string") return value;
  if (kind === "string" || kind === "enum") return value;
  return parseAttributeValue(kind, value);
}

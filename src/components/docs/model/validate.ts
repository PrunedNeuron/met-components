/**
 * Immediate, contract-derived validation of one attribute value as an
 * author would write it - the inline messages under builder controls. It
 * mirrors what the runtime actually does with the value (the adapter's
 * `parseAttributeValue`, the plugin's URL policy) so a message never
 * claims a value is rejected when it is not, or vice versa.
 */

import type { PropContractEntry } from "../../../contracts/componentContract";
import { parseFiniteNumber } from "../../../custom-elements/propCoercion";
import { isSafeSrcset, isSafeUrl } from "./compile";

export type ValueIssue = { severity: "error" | "warning"; message: string };

export function validateAttr(
  entry: PropContractEntry | undefined,
  raw: string,
): ValueIssue | null {
  if (!entry) {
    return {
      severity: "warning",
      message:
        "Not an attribute of this component - it is passed through but has no effect.",
    };
  }
  switch (entry.kind) {
    case "enum": {
      const values = (entry.values ?? []).map(String);
      if (!values.includes(raw)) {
        return {
          severity: "error",
          message: `Must be one of: ${values.join(", ")}.`,
        };
      }
      break;
    }
    case "number":
    case "numberOrAuto": {
      if (entry.kind === "numberOrAuto" && raw.trim().toLowerCase() === "auto")
        break;
      const n = parseFiniteNumber(raw);
      if (n === undefined) {
        return {
          severity: "error",
          message:
            entry.kind === "numberOrAuto"
              ? 'Must be a number or "auto" - otherwise it is ignored.'
              : "Must be a number - otherwise it is ignored.",
        };
      }
      if (entry.min !== undefined && n < entry.min)
        return { severity: "error", message: `Minimum is ${entry.min}.` };
      if (entry.max !== undefined && n > entry.max)
        return { severity: "error", message: `Maximum is ${entry.max}.` };
      break;
    }
    case "json": {
      try {
        JSON.parse(raw);
      } catch (err) {
        return {
          severity: "error",
          message: `Invalid JSON (${err instanceof Error ? err.message : String(err)}) - the value is ignored.`,
        };
      }
      break;
    }
    case "boolean":
      break;
    default:
      break;
  }
  if (entry.security === "image-url" && !isSafeUrl(raw, true)) {
    return {
      severity: "error",
      message: "This URL scheme is not allowed - DokuWiki drops the attribute.",
    };
  }
  if (entry.security === "navigation-url" && !isSafeUrl(raw, false)) {
    return {
      severity: "error",
      message: "This URL scheme is not allowed - DokuWiki drops the attribute.",
    };
  }
  if (entry.security === "srcset" && !isSafeSrcset(raw)) {
    return {
      severity: "error",
      message:
        "A candidate URL uses a disallowed scheme - DokuWiki drops the whole srcset.",
    };
  }
  return null;
}

/** How a prop's default is described - never an invented literal. */
export function describeDefault(entry: PropContractEntry): string {
  if (entry.contextDependent) {
    return entry.default !== undefined
      ? `${JSON.stringify(entry.default)} by default, but depends on other props (see description)`
      : "Depends on other props (see description)";
  }
  if (entry.default !== undefined) return JSON.stringify(entry.default);
  if (entry.configurableDefault) return "From the theme or site configuration";
  return "Unset";
}

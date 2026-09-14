import { safeParse } from "valibot";
import { builtInConfig } from "../config/builtInConfig";
import type { RuntimeConfig } from "../config/config.types";
import { runtimeConfigSchema } from "../config/runtimeConfig.schema";
import { buildRuntimeThemeCss } from "./runtimeTheme";
import { RUNTIME_THEME_SHEET_KEY } from "./runtimeThemeSheet";
import { updateSheet } from "./stylesheets";

/**
 * The one page-wide, module-scope runtime-config singleton - a real
 * page's `<met-figure>`/`<met-figure-grid>`/`<met-math>` instances share
 * one fetched `config.yaml`-derived JSON payload, not one per element.
 * Starts as `builtInConfig.runtime` (the code-owned default) so every
 * component renders correctly even before (or if) a runtime config ever
 * loads - `loadRuntimeConfig` only ever narrows/overrides from there, per
 * design.md's builtin < runtime precedence; nothing here ever needs to be
 * "unset" back to a prior state.
 */
let current: RuntimeConfig = builtInConfig.runtime;

const listeners = new Set<() => void>();

/** The currently resolved runtime config - `builtInConfig.runtime` until/unless `loadRuntimeConfig` successfully replaces it. */
export function getRuntimeConfig(): RuntimeConfig {
  return current;
}

/**
 * Notified once after every successful `loadRuntimeConfig()` call (never
 * for a failed fetch/validation, which leaves `current` - and so every
 * subscriber - untouched). `custom-elements/defineMetElement.ts`
 * subscribes per connected instance and re-renders on notice, since an
 * instance's first render very likely already happened (synchronously,
 * against the built-in default) before this async fetch had any chance
 * to resolve. Returns an unsubscribe function.
 */
export function subscribeRuntimeConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Recursively merges `override` onto `base`, per key - `override`'s
 * value for a key wins whenever it's actually present (not `undefined`);
 * a nested plain object recurses instead of wholesale-replacing its
 * sibling keys, so a `config.yaml` overriding just `theme.colors.accent`
 * doesn't blank out `theme.colors.text`/`theme.radius`/etc it never
 * mentioned. Only plain nested objects and primitives are expected
 * anywhere in `RuntimeConfig` (see `config.types.ts`'s `DeepPartial` -
 * the same assumption this mirrors) - an array or other non-plain-object
 * value in `override` simply replaces `base`'s value outright, same as a
 * primitive would.
 */
function deepMergeConfig<T>(base: T, override: unknown): T {
  if (
    override === undefined ||
    override === null ||
    typeof override !== "object" ||
    Array.isArray(override) ||
    typeof base !== "object" ||
    base === null ||
    Array.isArray(base)
  ) {
    return override === undefined ? base : (override as T);
  }
  const result: Record<string, unknown> = {
    ...(base as Record<string, unknown>),
  };
  for (const [key, value] of Object.entries(
    override as Record<string, unknown>,
  )) {
    result[key] = deepMergeConfig(result[key], value);
  }
  return result as T;
}

/**
 * Fetches, validates (`runtimeConfig.schema.ts`), and deep-merges a
 * runtime config override onto the current one (`builtInConfig.runtime`
 * on first call) - `action.php`'s config endpoint is the one real caller
 * (see `bootstrap.ts`), a plain `fetch` rather than anything
 * DokuWiki-specific, so this is equally testable/usable against any URL
 * serving the same JSON shape.
 *
 * Fails open on every kind of failure (network error, non-2xx response,
 * invalid JSON, a payload that doesn't validate against
 * `runtimeConfigSchema`) - `current` (and so every already-rendered
 * component) simply keeps whatever it already had, logged as a
 * `console.error` diagnostic, never thrown - matching this project's
 * established "malformed input degrades gracefully" policy
 * (`propCoercion.ts`'s JSON-parse-error handling,
 * `figureSpec.schema.ts`'s per-entry validation).
 */
export async function loadRuntimeConfig(url: string): Promise<void> {
  let payload: unknown;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    payload = await response.json();
  } catch (err) {
    console.error(
      `met-components: could not fetch the runtime config from "${url}" - keeping the current config. ${err instanceof Error ? err.message : String(err)}`,
    );
    return;
  }

  const result = safeParse(runtimeConfigSchema, payload);
  if (!result.success) {
    console.error(
      `met-components: the runtime config fetched from "${url}" failed validation - keeping the current config. ${result.issues.map((issue) => issue.message).join("; ")}`,
    );
    return;
  }

  current = deepMergeConfig(current, result.output);
  // Live-updates the one shared, adopted-by-reference theme sheet every
  // component already has in its own adoptedStyleSheets (appended by
  // defineMetElement.ts) - every already-mounted instance picks up the
  // new theme immediately, no re-adoption or re-render needed for this
  // part specifically (unlike component-defaults, which do need the
  // listener-driven re-render below, since those flow through props).
  updateSheet(RUNTIME_THEME_SHEET_KEY, buildRuntimeThemeCss(current.theme));
  for (const listener of listeners) listener();
}

/**
 * Test-only reset - production code never needs to go back to the
 * built-in default once a real config has loaded (see this module's own
 * header comment). Exists so `runtimeConfigStore.test.ts` (and any other
 * test importing this module) starts from a known state instead of
 * whatever a previous test file left `current` as - module state
 * persists across tests within the same file/process otherwise.
 */
export function __resetRuntimeConfigForTests(): void {
  current = builtInConfig.runtime;
  listeners.clear();
}

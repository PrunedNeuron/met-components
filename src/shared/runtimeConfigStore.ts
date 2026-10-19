import { safeParse } from "valibot";
import { builtInConfig } from "../config/builtInConfig";
import type { ConfigOverride, RuntimeConfig } from "../config/config.types";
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

/**
 * The raw, un-materialized delta actually received from a successful
 * `loadRuntimeConfig()` call (deep-merged across however many successive
 * loads happen) - deliberately kept separate from `current` above, which
 * is always the FULLY resolved config (builtin defaults included).
 *
 * This distinction is what `getRuntimeConfigOverride()` exists for: a
 * consumer that needs to know "did a site actually configure this
 * value" (as opposed to "what's the value once every fallback tier is
 * applied") cannot answer that from `current` alone, since `current`
 * mixes both tiers into one indistinguishable object. Concretely,
 * `custom-elements/defineMetElement.ts`'s auto-inject logic needs this:
 * several `configurableDefault` props (Figure's `accentColor`/
 * `background`/`radius`/`hoverDuration`) have a builtin default that's
 * itself only a THEME-token reference, meant to keep resolving through
 * CSS custom-property inheritance (`shared/runtimeTheme.ts`'s `:host`
 * rule) for as long as nobody overrides it more specifically. Injecting
 * `current`'s fully-materialized value (a concrete hex string, always
 * present) as an explicit component prop would pin that CSS variable to
 * whatever the builtin happened to be, permanently masking a later
 * `theme.colors.accent` runtime override for every component that never
 * asked for one - see this module's own test suite and
 * docs/ARCHITECTURE.md §12 for the worked example. Auto-injecting only
 * from THIS object (which stays entirely absent until a real override
 * arrives) fixes that: an unconfigured prop is left genuinely absent,
 * so the component/CSS's own builtin fallback (which may itself be a
 * live theme-variable reference) keeps working exactly as if runtime
 * config didn't exist, and only a genuine site override ever becomes a
 * concrete injected prop value.
 */
let override: ConfigOverride["runtime"] | undefined;

const listeners = new Set<() => void>();

/** The currently resolved runtime config - `builtInConfig.runtime` until/unless `loadRuntimeConfig` successfully replaces it. */
export function getRuntimeConfig(): RuntimeConfig {
  return current;
}

/**
 * The raw override delta actually received from a successful
 * `loadRuntimeConfig()` call - `undefined` until the first one succeeds,
 * regardless of how long `current` above has already carried the
 * built-in default. See this module's own comment on `override` for why
 * a consumer needing genuine-override-vs-materialized-default precision
 * (`defineMetElement.ts`'s auto-inject, Figure.tsx's `runtimeDefaults`)
 * reads this instead of `getRuntimeConfig()`.
 */
export function getRuntimeConfigOverride():
  | ConfigOverride["runtime"]
  | undefined {
  return override;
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
function deepMergeConfig<T>(base: T, patch: unknown): T {
  if (
    patch === undefined ||
    patch === null ||
    typeof patch !== "object" ||
    Array.isArray(patch) ||
    typeof base !== "object" ||
    base === null ||
    Array.isArray(base)
  ) {
    return patch === undefined ? base : (patch as T);
  }
  const result: Record<string, unknown> = {
    ...(base as Record<string, unknown>),
  };
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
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
 *
 * The fetch itself is bounded (`FETCH_TIMEOUT_MS`) - `defineMetElement.ts`'s
 * `connectedCallback` defers a component's very first render on this
 * promise settling (see its own `__MET_COMPONENTS_CONFIG_READY__`
 * comment), and a plain `fetch()` has no default timeout at all: a
 * stalled connection (a hung reverse proxy, a server that accepts the
 * connection but never responds) is not a rejection, so without a bound
 * every component on the page would stay deferred - and the page blank -
 * indefinitely, not just for "normal" failure modes like a clean network
 * error or a 404.
 */
const FETCH_TIMEOUT_MS = 8000;

export async function loadRuntimeConfig(url: string): Promise<void> {
  let payload: unknown;
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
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

  applyRuntimeConfig(payload, `fetched from "${url}"`);
}

/**
 * Validates (`runtimeConfig.schema.ts`) and deep-merges an already-parsed
 * runtime config override - the inline `window.__MET_COMPONENTS_CONFIG__`
 * data the DokuWiki plugin emits (see bootstrap.ts), or a fetched payload.
 * Fails open exactly like loadRuntimeConfig(): an invalid payload is
 * logged and ignored. `source` only labels the diagnostic.
 */
export function applyRuntimeConfig(
  payload: unknown,
  source = "inlined in the page",
): void {
  const result = safeParse(runtimeConfigSchema, payload);
  if (!result.success) {
    console.error(
      `met-components: the runtime config ${source} failed validation - keeping the current config. ${result.issues.map((issue) => issue.message).join("; ")}`,
    );
    return;
  }

  current = deepMergeConfig(current, result.output);
  override = deepMergeConfig(override ?? {}, result.output);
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
  override = undefined;
  listeners.clear();
}

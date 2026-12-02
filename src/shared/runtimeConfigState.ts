// The runtime config's live state - the current merged config, the site
// override and change subscription. Deliberately free of the validator
// (Valibot + the generated schema, ~60 KB): every component reads this
// state, but only a page that actually ships a site config needs
// validation, which runtimeConfigStore.ts provides and bootstrap.ts loads
// on demand.
import { builtInConfig } from "../config/builtInConfig";
import type { ConfigOverride, RuntimeConfig } from "../config/config.types";
import { buildRuntimeThemeOverrideCss } from "./runtimeTheme";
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
 * Merges an already-validated config into the live state, refreshes the
 * shared runtime-theme sheet and notifies every subscriber. Only
 * runtimeConfigStore.ts's validating entry points call this.
 */
export function commitRuntimeConfig(
  validated: ConfigOverride["runtime"],
): void {
  current = deepMergeConfig(current, validated);
  override = deepMergeConfig(override ?? {}, validated);
  // Live-updates the one shared, adopted-by-reference theme sheet every
  // component already has in its own adoptedStyleSheets (appended by
  // defineMetElement.ts) - every already-mounted instance picks up the
  // new theme immediately, no re-adoption or re-render needed for this
  // part specifically (unlike component-defaults, which do need the
  // listener-driven re-render below, since those flow through props).
  updateSheet(
    RUNTIME_THEME_SHEET_KEY,
    buildRuntimeThemeOverrideCss(override?.theme),
  );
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

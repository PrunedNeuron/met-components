import { safeParse } from "valibot";
import { runtimeConfigSchema } from "../config/runtimeConfig.schema";
import { commitRuntimeConfig } from "./runtimeConfigState";

// The live state lives in runtimeConfigState.ts (no validator); this
// module adds validation and fetching and re-exports the state API, so a
// caller that already validates keeps one import.
export {
  __resetRuntimeConfigForTests,
  getRuntimeConfig,
  getRuntimeConfigOverride,
  subscribeRuntimeConfig,
} from "./runtimeConfigState";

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

  commitRuntimeConfig(result.output);
}

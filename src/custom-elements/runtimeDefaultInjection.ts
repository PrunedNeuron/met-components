import type { ComponentDefaultsConfig } from "../config/config.types";
import { getRuntimeConfigOverride } from "../shared/runtimeConfigStore";

/**
 * The small, genuinely shared piece of `defineMetElement.ts`'s own
 * runtime-default auto-fill, extracted so a bespoke (non-`defineMetElement`)
 * custom element - currently only `<met-card-grid>`, which can't use
 * `defineMetElement` at all since it must stay light-DOM for subgrid to
 * work - can honor the exact same `runtime.components.<name>.defaults`
 * override mechanism instead of silently ignoring it. Reads the genuine
 * override DELTA (`getRuntimeConfigOverride()`), never the always-fully-
 * materialized config, for the same reason `defineMetElement.ts`'s own
 * comment explains: injecting a concrete value for a prop nobody
 * configured would freeze out a live CSS custom-property/theme cascade.
 */
export function resolveAutoInjectableDefaults<
  Name extends keyof ComponentDefaultsConfig,
>(
  componentName: Name,
  autoInjectKeys: readonly string[],
  props: Record<string, unknown>,
): Record<string, unknown> {
  const runtimeOverride = getRuntimeConfigOverride()?.components?.[
    componentName
  ] as Record<string, unknown> | undefined;
  if (!runtimeOverride) return props;
  const merged = { ...props };
  for (const key of autoInjectKeys) {
    if (merged[key] === undefined && runtimeOverride[key] !== undefined) {
      merged[key] = runtimeOverride[key];
    }
  }
  return merged;
}

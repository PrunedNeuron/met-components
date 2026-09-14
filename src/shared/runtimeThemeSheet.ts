/**
 * The shared `getSheet`/`updateSheet` cache key (`shared/stylesheets.ts`)
 * for the runtime-theme override stylesheet - one constant so
 * `custom-elements/defineMetElement.ts` (which appends it to every
 * component's `adoptedStyleSheets`) and `shared/runtimeConfigStore.ts`
 * (which mutates it live whenever a runtime config successfully loads)
 * agree on the exact same cached `CSSStyleSheet` instance without
 * duplicating the key string in both places.
 */
export const RUNTIME_THEME_SHEET_KEY = "runtime-theme";

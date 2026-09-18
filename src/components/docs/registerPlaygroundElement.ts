/**
 * On-demand Custom Element registration for the Storybook "Playground"
 * (`Playground.tsx`) - a thin, Playground-named re-export of the shared
 * `elementImporters.ts` map (see that file's own header comment for why
 * it's the one canonical list, and for why it still has to be hand-
 * maintained even though `src/contracts/registry.ts` is not). Kept as its
 * own module (rather than having `Playground.tsx` import
 * `elementImporters.ts` directly) only so existing imports/call sites
 * naming "Playground" specifically don't need touching - the underlying
 * map, registration cache, and behavior are 100% shared with
 * `RealElement.tsx`'s non-editable live demos elsewhere in this Storybook.
 */
export {
  ELEMENT_TAGS as PLAYGROUND_TAGS,
  ensureElementRegistered as ensurePlaygroundElementRegistered,
} from "./elementImporters";

import { useSyncExternalStore } from "react";
import generatedConfig from "./generated-config.json";
import type { CaptionStyle } from "./RichCaption";
import {
  getRuntimeComponentDefaults,
  getRuntimeConfigVersion,
  subscribeRuntimeConfig,
} from "./runtimeConfig";
import type { AnimationStyle } from "./useEntranceAnimation";

/**
 * Component PROP defaults - what `<met-figure>`/`<met-figure-grid>` render
 * as if an author wrote nothing but the couple of props that have no sane
 * default at all (`src`, and whichever of `caption`/`title` they actually
 * want). Three layers, lowest to highest precedence:
 *
 * 1. The hardcoded literals below - always present, so the project has a
 *    complete, sane baseline even with no build.config.yaml at all.
 * 2. build.config.yaml's `defaults.*` section, baked in at build time into
 *    generated-config.json (scripts/generate-design-tokens.mjs).
 * 3. A deployed config.yaml, read once at runtime (shared/runtimeConfig.ts) -
 *    lets a site operator change these same defaults for every page, with
 *    no rebuild, by editing a file that sits next to the built JS.
 *
 * `frame` is shared between Figure and FigureGrid (shared/frameProps.ts's
 * FrameProps); `figure`/`figureGrid` layer additional/overriding defaults
 * on top of `frame` for just that one component.
 */

export type FrameDefaults = {
  captionStyle: CaptionStyle;
  captionAlign: "left" | "center" | "right";
  captionMinWidth: number;
  loadAnimation: AnimationStyle;
  lightbox: boolean;
  zoomable: boolean;
  maxZoom: number;
};

export type FigureDefaults = FrameDefaults & {
  fit: "cover" | "responsive" | "original";
};

export type FigureGridDefaults = FrameDefaults & {
  layout: "grid" | "row";
  columns: number;
  /** Every grid item is itself a Figure - see the `figure` section's own `fit`. */
  fit: "cover" | "responsive" | "original";
};

const HARDCODED_FRAME_DEFAULTS: FrameDefaults = {
  captionStyle: "default",
  captionAlign: "left",
  captionMinWidth: 320,
  loadAnimation: "fade-up",
  lightbox: true,
  zoomable: true,
  maxZoom: 4,
};

const HARDCODED_FIGURE_DEFAULTS: Omit<FigureDefaults, keyof FrameDefaults> = {
  fit: "responsive",
};

const HARDCODED_FIGURE_GRID_DEFAULTS: Omit<
  FigureGridDefaults,
  keyof FrameDefaults
> = {
  layout: "grid",
  columns: 6,
  fit: HARDCODED_FIGURE_DEFAULTS.fit,
};

type BuildTimeComponentDefaults = {
  frame?: Partial<FrameDefaults>;
  figure?: Partial<Omit<FigureDefaults, keyof FrameDefaults>>;
  figureGrid?: Partial<Omit<FigureGridDefaults, keyof FrameDefaults>>;
};

// generated-config.json is a plain build-time artifact (see
// scripts/generate-design-tokens.mjs) - componentDefaults is absent
// entirely when build.config.yaml's `defaults:` section was never set,
// which is exactly the "degrade to the hardcoded literals" case above.
const BUILD_TIME_DEFAULTS: BuildTimeComponentDefaults =
  (generatedConfig as { componentDefaults?: BuildTimeComponentDefaults })
    .componentDefaults ?? {};

function mergeFrame(
  ...layers: (Partial<FrameDefaults> | undefined)[]
): FrameDefaults {
  return Object.assign({}, HARDCODED_FRAME_DEFAULTS, ...layers);
}

// Memoized on the runtime config's own version counter - computed fresh
// only the (at most once-per-page, in practice) time that counter
// actually changes, returning the SAME object reference on every other
// call. `useSyncExternalStore` requires that stability (an always-fresh
// object would compare as "changed" on every render, looping forever -
// see runtimeConfig.ts's own comment on this).
let cachedVersion = -1;
let cachedFigureDefaults: FigureDefaults;
let cachedFigureGridDefaults: FigureGridDefaults;

function recomputeIfStale(): void {
  const currentVersion = getRuntimeConfigVersion();
  if (currentVersion === cachedVersion) return;
  cachedVersion = currentVersion;
  const runtime = getRuntimeComponentDefaults();
  const frame = mergeFrame(BUILD_TIME_DEFAULTS.frame, runtime.frame);
  cachedFigureDefaults = {
    ...frame,
    ...HARDCODED_FIGURE_DEFAULTS,
    ...BUILD_TIME_DEFAULTS.figure,
    ...runtime.figure,
  };
  cachedFigureGridDefaults = {
    ...frame,
    ...HARDCODED_FIGURE_GRID_DEFAULTS,
    ...BUILD_TIME_DEFAULTS.figureGrid,
    ...runtime.figureGrid,
  };
}

/** Current, fully-merged defaults for Figure. */
export function getFigureDefaults(): FigureDefaults {
  recomputeIfStale();
  return cachedFigureDefaults;
}

/** Current, fully-merged defaults for FigureGrid - see getFigureDefaults. */
export function getFigureGridDefaults(): FigureGridDefaults {
  recomputeIfStale();
  return cachedFigureGridDefaults;
}

/**
 * React binding for the above - re-renders the calling component exactly
 * once, automatically, if a runtime config.yaml finishes loading AFTER
 * this component's first render (the common case: it resolves before
 * anything mounts, so this never fires at all). Never blocks the first
 * render on the fetch - `getFigureDefaults`/`getFigureGridDefaults`
 * already return a fully sane snapshot (hardcoded + build-time layers)
 * the instant a component first renders, runtime overrides only layer on
 * top once/if they arrive.
 */
export function useFigureDefaults(): FigureDefaults {
  return useSyncExternalStore(subscribeRuntimeConfig, getFigureDefaults);
}

export function useFigureGridDefaults(): FigureGridDefaults {
  return useSyncExternalStore(subscribeRuntimeConfig, getFigureGridDefaults);
}

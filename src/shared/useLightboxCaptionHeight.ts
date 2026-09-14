import { useEffect } from "react";
import { getRuntimeConfig, subscribeRuntimeConfig } from "./runtimeConfigStore";

/**
 * Keeps the lightbox image's max size and the caption's collapse threshold
 * (`--met-lightbox-caption-cap`, consumed in figure-base.css) matched to
 * the real, currently rendered layout, rather than a pure-CSS
 * `calc(100vh - <constants>)` that can't know how much room a given
 * image/caption pair actually needs.
 *
 * Sizing policy: if the image at its own natural (never-upscaled) size and
 * the caption at its own real content height both fit, neither is
 * squeezed - the caption shows in full, however long it is. Only once
 * that's genuinely impossible does a protective split kick in, capping the
 * caption at `maxShareOfAvailable` of the dialog so the image stays
 * dominant, bounded below by the image's own protected floor
 * (`--met-lightbox-image-floor`). With no caption at all (hidden via
 * `hideLightboxCaption`, or none given), the image simply gets the whole
 * stage. On a viewport too short to fit even the caption's minimum without
 * pushing the image below its floor, the caption is hidden entirely.
 *
 * The four tunables (`maxShareOfAvailable`/`toggleAllowanceLines`/
 * `minViableLines`/`safetyMarginPx`) are read fresh from
 * `getRuntimeConfig().lightbox.caption` on every `apply()` call, not
 * captured once - that object already resolves through the full
 * builtin-then-runtime-override precedence chain on its own
 * (`runtimeConfigStore.ts`'s `current.lightbox.caption` starts as
 * `builtInConfig.runtime.lightbox.caption` (`builtInConfig.ts`'s
 * `builtInLightboxCaptionConfig`, sourced from `generated-config.json` -
 * the build-time `lightbox.caption.*` tunables from `build.config.yaml`),
 * and `loadRuntimeConfig()` deep-merges any `runtime.lightbox.caption.*` a
 * site actually configures on top of that), so this hook needs no
 * separate builtin-fallback logic of its own - reading the resolved
 * value straight from the one shared store already gets both tiers
 * right. Subscribed via `subscribeRuntimeConfig` so an already-open
 * lightbox picks up a config load that resolves after it mounted, the
 * same "first render may predate the fetch" reality every other runtime-
 * config consumer in this codebase already accounts for.
 */
export function useLightboxCaptionHeight(
  dialogEl: HTMLDialogElement | null,
  viewportEl: HTMLElement | null,
  captionEl: HTMLElement | null,
) {
  useEffect(() => {
    if (!dialogEl || !viewportEl) return;

    const apply = () => {
      const {
        maxShareOfAvailable: CAPTION_MAX_SHARE_OF_AVAILABLE,
        toggleAllowanceLines: TOGGLE_ALLOWANCE_LINES,
        minViableLines: MIN_VIABLE_CAPTION_LINES,
        safetyMarginPx: SAFETY_MARGIN_PX,
      } = getRuntimeConfig().lightbox.caption;
      const dialogStyle = getComputedStyle(dialogEl);
      const paddingTop = Number.parseFloat(dialogStyle.paddingTop) || 0;
      const paddingBottom = Number.parseFloat(dialogStyle.paddingBottom) || 0;
      // .met-lightbox is a 3-row grid (toolbar / stage / a phantom row
      // mirroring the toolbar, for true centering - see figure-base.css).
      // gridTemplateRows reports each track's resolved pixel size directly,
      // without needing to know what --met-lightbox-toolbar-row-h resolves
      // to itself.
      const rowSizes = dialogStyle.gridTemplateRows
        .trim()
        .split(/\s+/)
        .map((v) => Number.parseFloat(v) || 0);
      const toolbarRowH = rowSizes[0] ?? 0;
      const phantomRowH = rowSizes[2] ?? 0;
      const totalAvailable =
        dialogEl.clientHeight -
        paddingTop -
        paddingBottom -
        toolbarRowH -
        phantomRowH;

      // The stage (Figure.css/FigureGrid.css's `__lightbox-stage`) is
      // already width-bounded by the dialog via CSS - read its clientWidth
      // rather than re-deriving that percentage by hand.
      const stageEl = viewportEl.parentElement;
      const stageWidthPx = stageEl?.clientWidth ?? 0;
      const img = viewportEl.querySelector<HTMLImageElement>("img");

      // No caption to split the stage with - the image gets all of it.
      if (!captionEl) {
        if (totalAvailable > 0) {
          if (img) {
            img.style.maxHeight = `${totalAvailable}px`;
            if (stageWidthPx > 0) img.style.maxWidth = `${stageWidthPx}px`;
          }
          viewportEl.style.height = `${totalAvailable}px`;
        }
        return;
      }

      // Real, measured font metrics - not a guessed rem value, so this
      // stays correct regardless of the embedding page's font-size/zoom.
      const captionStyle = getComputedStyle(captionEl);
      const captionMarginTop = Number.parseFloat(captionStyle.marginTop) || 0;
      const lineHeight = Number.parseFloat(captionStyle.lineHeight);
      // "normal" isn't a resolvable length; 1.2x font-size is the typical
      // browser default for it.
      const lineHeightPx = Number.isFinite(lineHeight)
        ? lineHeight
        : (Number.parseFloat(captionStyle.fontSize) || 16) * 1.2;
      const minViableCaptionPx = lineHeightPx * MIN_VIABLE_CAPTION_LINES;

      // Extreme-constraint fallback: honoring both the image's floor and
      // the caption's own minimum may not be possible on a very short
      // viewport. Drop the caption entirely rather than let it push the
      // image below its floor. imageFloorPx is read from the viewport's
      // own computed min-height so this can't disagree with the CSS.
      const imageFloorPx = Number.parseFloat(
        getComputedStyle(viewportEl).minHeight,
      );
      const floorPx = Number.isFinite(imageFloorPx) ? imageFloorPx : 0;
      const captionFits =
        totalAvailable - minViableCaptionPx - captionMarginTop >= floorPx;
      if (!captionFits) {
        captionEl.style.display = "none";
        if (totalAvailable > 0) {
          if (img) {
            img.style.maxHeight = `${totalAvailable}px`;
            if (stageWidthPx > 0) img.style.maxWidth = `${stageWidthPx}px`;
          }
          viewportEl.style.height = `${totalAvailable}px`;
        }
        return;
      }
      captionEl.style.display = "";

      // How tall the image wants to be on its own: real aspect-fit size
      // for the available width, capped at its own natural resolution so
      // it's never credited with room it would only waste as empty
      // padding (a plain img never upscales past naturalWidth/Height
      // anyway) - that room should go to the caption instead.
      const naturalW = img?.naturalWidth ?? 0;
      const naturalH = img?.naturalHeight ?? 0;
      const naturalImageHeight =
        naturalW > 0 && naturalH > 0
          ? Math.min(
              naturalH,
              totalAvailable,
              stageWidthPx > 0
                ? (stageWidthPx * naturalH) / naturalW
                : totalAvailable,
            )
          : totalAvailable;

      // scrollHeight reports the caption's full, unclamped content height
      // even while its max-height is visually hiding part of it.
      //
      // Measured at the width the caption is ABOUT to have (matched to
      // naturalImageHeight below), not whatever width a previous pass left
      // it at (useLightboxCaptionWidth.ts syncs it independently). Using
      // the current width here would create a feedback loop: narrowing
      // the image narrows the caption, which wraps onto more lines and
      // reads as needing MORE room, narrowing the image again next pass.
      // Measuring against the image's natural (not currently-squeezed)
      // width breaks that loop.
      const naturalImageWidth =
        naturalW > 0 && naturalH > 0 && naturalImageHeight > 0
          ? (naturalImageHeight * naturalW) / naturalH
          : stageWidthPx;
      const captionBodyEl = captionEl.querySelector<HTMLElement>(
        ".met-lightbox-caption-body",
      );
      const previousCaptionWidth = captionEl.style.width;
      if (naturalImageWidth > 0) {
        captionEl.style.width = `${naturalImageWidth}px`;
      }
      const captionNaturalHeight = captionBodyEl?.scrollHeight ?? 0;
      captionEl.style.width = previousCaptionWidth;
      const toggleAllowancePx = lineHeightPx * TOGGLE_ALLOWANCE_LINES;
      const captionWantsHeight = captionNaturalHeight + toggleAllowancePx;

      let imageCeiling: number;
      let captionCap: number;
      const availableForCaptionAtNaturalImage =
        totalAvailable - naturalImageHeight - captionMarginTop;
      if (availableForCaptionAtNaturalImage >= captionWantsHeight) {
        // Room for both at natural size - neither is squeezed.
        imageCeiling = naturalImageHeight;
        captionCap = captionWantsHeight;
      } else {
        // Not enough room for both - the image stays dominant: the
        // caption's share is capped at CAPTION_MAX_SHARE_OF_AVAILABLE of
        // the total, floored by the image's absolute protected minimum.
        const availableForCaption = Math.max(
          minViableCaptionPx,
          Math.min(
            totalAvailable * CAPTION_MAX_SHARE_OF_AVAILABLE,
            totalAvailable - captionMarginTop - floorPx,
          ),
        );
        captionCap = Math.min(captionWantsHeight, availableForCaption);
        imageCeiling = totalAvailable - captionCap - captionMarginTop;
      }

      // Applied to the image itself, not just the viewport wrapping it: a
      // percentage max-height on the image does not reliably resolve
      // against a flex item whose own height comes from an externally
      // applied max-height rather than genuine flex distribution. The
      // viewport is also pinned (not just capped) to this height so the
      // stage doesn't visibly resize between differently-shaped images.
      if (imageCeiling > 0) {
        if (img) {
          img.style.maxHeight = `${imageCeiling}px`;
          if (stageWidthPx > 0) img.style.maxWidth = `${stageWidthPx}px`;
        }
        viewportEl.style.height = `${imageCeiling}px`;
      }

      // Read the viewport's real height back (forces a reflow against the
      // height just set) rather than trusting imageCeiling directly - it
      // can be <=0 on a pathologically short dialog, in which case nothing
      // was written and the viewport sits at its CSS min-height fallback.
      const viewportHeight = viewportEl.offsetHeight;
      const trueAvailableForCaption =
        totalAvailable - viewportHeight - captionMarginTop - SAFETY_MARGIN_PX;

      // The caption box is always this exact size and always scrollable
      // (figure-base.css's base rule) rather than growing on some separate
      // "expanded" trigger, which risks pushing the toolbar off-screen.
      const finalCaptionCap = Math.min(
        captionCap,
        Math.max(trueAvailableForCaption, 0),
      );
      if (finalCaptionCap > 0) {
        captionEl.style.setProperty(
          "--met-lightbox-caption-cap",
          `${finalCaptionCap}px`,
        );
      }
    };
    // Runs once immediately so a freshly mounted caption (e.g. right after
    // gallery navigation) is sized correctly from its first paint.
    apply();

    // Observes the dialog (resize), the image (natural size resolving, or
    // a different image after gallery navigation), and the caption body
    // (content can change size independently, e.g. async math rendering).
    // This hook also writes to two of these three, so a self-triggered
    // re-run is expected - apply() always recomputes from real, current
    // measurements rather than its own previous output, so it converges.
    const img = viewportEl.querySelector("img");
    const captionBodyEl = captionEl?.querySelector(
      ".met-lightbox-caption-body",
    );
    const observer = new ResizeObserver(apply);
    observer.observe(dialogEl);
    if (img) observer.observe(img);
    if (captionBodyEl) observer.observe(captionBodyEl);
    // A config load resolving while this lightbox happens to already be
    // open re-applies immediately with the newly-configured tunables,
    // rather than only taking effect the next time a lightbox opens.
    const unsubscribeRuntimeConfig = subscribeRuntimeConfig(apply);
    return () => {
      observer.disconnect();
      unsubscribeRuntimeConfig();
      if (img) {
        (img as HTMLElement).style.maxHeight = "";
        (img as HTMLElement).style.maxWidth = "";
      }
      viewportEl.style.height = "";
      if (captionEl) {
        captionEl.style.display = "";
        captionEl.style.removeProperty("--met-lightbox-caption-cap");
      }
    };
  }, [dialogEl, viewportEl, captionEl]);
}

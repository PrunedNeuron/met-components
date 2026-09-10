import { useEffect } from "react";
import {
  CAPTION_MAX_SHARE_OF_AVAILABLE,
  MIN_VIABLE_CAPTION_LINES,
  SAFETY_MARGIN_PX,
  TOGGLE_ALLOWANCE_LINES,
} from "./lightboxCaptionConfig";

// Every tunable this file used to hardcode now lives in
// shared/lightboxCaptionConfig.ts, sourced from build.config.yaml's
// `lightbox.caption` section at build time (with the exact same values as
// in-code defaults if that section - or the whole config file - is ever
// missing) - see that module's own header comment. Kept as local `const`
// re-imports (not read inline at each use) purely so every comment below
// that already referred to these by name didn't need rewriting.
//
// - SAFETY_MARGIN_PX: a small safety margin subtracted from the measured
//   available space - purely to absorb sub-pixel rounding between the
//   several getComputedStyle reads this does (dialog padding, caption
//   margin, viewport height are each independently rounded by the
//   browser), so the result never comes out 1px too generous and causes
//   the caption to just barely overflow its own cap, forcing an
//   unnecessary internal scrollbar.
// - TOGGLE_ALLOWANCE_LINES: extra room reserved, on top of a caption's
//   own real content height, for the "Show more"/"Show less" toggle
//   itself (a smaller font, 0.85em, plus its own margin-top, 0.4em) -
//   part of the caption's own space request below, so its budget
//   comfortably fits a toggle without having to shrink the text's own
//   share to make room for it.
// - MIN_VIABLE_CAPTION_LINES: the smallest amount of caption space worth
//   keeping at all under extreme constraints (a phone in portrait, a
//   heavily embedded/iframed context) before just hiding the caption
//   entirely instead - see `captionFits` below. Matches the SAME floor
//   .met-lightbox-caption-collapsible's own `min-height: 2.6em`
//   (figure-base.css) already guarantees at the CSS level, so this JS
//   check can never disagree with what that CSS promises (both are set
//   from the same build.config.yaml value in practice - change them
//   together if that default ever moves).
// - CAPTION_MAX_SHARE_OF_AVAILABLE: the caption's ceiling, as a fraction
//   of the dialog's total available height, ONLY once there genuinely
//   isn't room for both the image and the caption at their own natural
//   size (see the "squeeze" branch below) - the image stays the dominant
//   element even then, never shrunk down to a bare minimum just because
//   the caption's real content happens to be long. Deliberately NOT
//   applied in the "both fit" branch: a caption that genuinely fits
//   alongside the image's own full natural size shows in full there,
//   however long it is - this fraction only ever caps the caption once
//   an actual trade-off against the image is unavoidable.

/**
 * Keeps the lightbox caption's collapse threshold (--met-lightbox-caption
 * -cap, consumed by .met-lightbox-caption-collapsible and .met-lightbox-
 * caption-body--preview in shared/figure-base.css) matched to the REAL,
 * currently rendered layout, instead of trusting a pure-CSS
 * `calc(100vh - <fixed rem/vh constants>)` to get it right on its own.
 * Also pins the image's own max-height/max-width and the viewport's
 * height - see the "no caption at all" branch below for why this hook
 * owns that even when there's no caption to size around.
 *
 * NINTH change, this round (two reports against the SAME root cause,
 * handled together): **"the caption collapses despite plenty of
 * space... don't collapse before consuming it"** and, separately, **the
 * lightbox image visibly rendering past the window entirely when the
 * caption is hidden** (`hideLightboxCaption`/`lightboxCaption="false"` -
 * see Figure.tsx). Both trace back to the same design flaw in the
 * previous version of this hook, confirmed directly via real-browser
 * measurement (Playwright, against the actual reported figure and
 * caption text) rather than assumed:
 *
 * 1. **The no-caption case was never handled at all.** This hook used to
 *    require `captionEl` to be non-null just to run (`if (!dialogEl ||
 *    !viewportEl || !captionEl) return`) - meaning whenever there's no
 *    caption in the DOM (`current.captionHtml` falsy - Lightbox.tsx only
 *    renders the `<figcaption>` when there IS one), NEITHER of this
 *    hook's two writes (the image's max-height/max-width, the viewport's
 *    height) ever ran. The image's own CSS-only fallback
 *    (`max-height:100%` of a viewport whose OWN height was never pinned
 *    to anything, since that also happens in this same hook) doesn't
 *    resolve to anything meaningful against an ancestor with no definite
 *    height of its own - confirmed directly: a real figure with
 *    `hide-lightbox-caption` rendered its lightbox image at full natural
 *    pixel size, hundreds of pixels taller than the dialog, overflowing
 *    the viewport entirely. Fixed by handling `captionEl === null` as
 *    its own branch: the image simply gets the whole stage, the same way
 *    the "extreme constraint, caption doesn't fit" branch already
 *    handles a caption that exists but has to be dropped.
 *
 * 2. **The caption's default budget was a small, FIXED constant
 *    (`DEFAULT_CAPTION_RESERVE_PX`, 150) regardless of how much of the
 *    dialog the image actually needed.** Confirmed directly against a
 *    real multi-paragraph caption next to a portrait-oriented image: at
 *    every viewport height tried (900px tall through 1400px tall), the
 *    caption's cap measured the SAME ~146px and stayed collapsed behind
 *    "Show more" every time - a taller window gave the image more room
 *    (up to its own natural, un-upscaled resolution) but never gave the
 *    caption anything extra, even once the image was already rendering
 *    at full intrinsic size with real, measurable slack left over in the
 *    dialog. A fixed constant can only ever be tuned to trade one
 *    complaint for its opposite (this project's own history already
 *    shows that pendulum swinging more than once: EXPANDED_RESERVE_PX,
 *    then a flat COLLAPSED_LINES, then this PX/FRACTION pair) - it can
 *    never answer the actual question, "how much room is genuinely free
 *    right now?"
 *
 *    Replaced with a real measurement-driven split instead of any fixed
 *    budget: first ask how tall the image genuinely WANTS to be on its
 *    own (`naturalImageHeight` - its real aspect-fit size for the
 *    available width, bounded by its own true intrinsic resolution so it
 *    never gets credit for room it would only waste by sitting inside an
 *    oversized invisible box, and never upscaled past that resolution
 *    either). If the dialog has room for the image at that natural size
 *    AND the caption at its own real, unclamped content height, both get
 *    exactly that - no artificial squeeze, no toggle, however long the
 *    caption actually is. Only once genuinely necessary (the two don't
 *    both fit) does this fall back to a protective split: the image is
 *    guaranteed its floor (`--met-lightbox-image-floor`, unchanged from
 *    before), and the caption gets whatever's genuinely left over, up to
 *    what its own content actually needs - never an arbitrary slice
 *    that's too small when there's slack, or too large when the caption
 *    outgrows even a generous share (a caption still too long for that
 *    keeps its own internal scroll once expanded, same fallback as
 *    always).
 *
 * The result is still written as inline CSS (an inline `max-height` on
 * the image, an inline `--met-lightbox-caption-cap` custom property on
 * the caption) exactly as before, and the same two structural guarantees
 * this mechanism has always made are unchanged: the image never drops
 * below `--met-lightbox-image-floor`; a caption too long for its cap even
 * once expanded scrolls internally rather than pushing anything else off
 *-screen. What changed is purely how the split between "how much of the
 * dialog defaults to the image" and "how much defaults to the caption" is
 * computed - real measurement in both directions, not a constant tuned
 * against whichever complaint arrived most recently.
 */
export function useLightboxCaptionHeight(
  dialogEl: HTMLDialogElement | null,
  viewportEl: HTMLElement | null,
  captionEl: HTMLElement | null,
) {
  useEffect(() => {
    if (!dialogEl || !viewportEl) return;

    const apply = () => {
      const dialogStyle = getComputedStyle(dialogEl);
      const paddingTop = Number.parseFloat(dialogStyle.paddingTop) || 0;
      const paddingBottom = Number.parseFloat(dialogStyle.paddingBottom) || 0;
      // .met-lightbox is a 3-row grid (toolbar / stage / an empty
      // phantom row that mirrors the toolbar's row for true centering -
      // see figure-base.css's .met-lightbox for the full "why"). Once
      // laid out, `gridTemplateRows` reports each track's REAL, already-
      // resolved pixel size (not the "3.75rem" token literally, which a
      // custom property can't resolve to a length on its own) - reading
      // it here is what lets this hook know exactly how much of the
      // dialog those two rows take without needing to know or trust
      // what --met-lightbox-toolbar-row-h actually resolves to in px.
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

      // How much WIDTH the image is allowed to use - `stageEl` (the flex
      // column wrapping the viewport+caption - Figure.css/FigureGrid.css's
      // `__lightbox-stage`) is already correctly bounded by the dialog's
      // real width via CSS (`width:100%; max-width:92vw`, an independent,
      // non-circular measurement the same way `totalAvailable` above is
      // derived from the dialog rather than from anything this hook itself
      // writes) - reading its OWN clientWidth, rather than re-deriving
      // that percentage by hand, means this can't disagree with what that
      // element's CSS already guarantees.
      const stageEl = viewportEl.parentElement;
      const stageWidthPx = stageEl?.clientWidth ?? 0;
      const img = viewportEl.querySelector<HTMLImageElement>("img");

      // No caption in the DOM at all (hidden via hideLightboxCaption/
      // lightboxCaption="false", or none given) - nothing to split the
      // stage with, so the image simply gets all of it. See this file's
      // own header comment (change 1) for the real bug this fixes: this
      // branch used to not exist, and the image rendered unconstrained as
      // a result.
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

      // Real, measured font metrics for the caption - not a guessed rem
      // value, so this stays correct regardless of the embedding page's
      // own font-size/zoom.
      const captionStyle = getComputedStyle(captionEl);
      const captionMarginTop = Number.parseFloat(captionStyle.marginTop) || 0;
      const lineHeight = Number.parseFloat(captionStyle.lineHeight);
      // "normal" (not a resolvable length) is common for this element -
      // 1.2x font-size is the typical browser default for it.
      const lineHeightPx = Number.isFinite(lineHeight)
        ? lineHeight
        : (Number.parseFloat(captionStyle.fontSize) || 16) * 1.2;
      const minViableCaptionPx = lineHeightPx * MIN_VIABLE_CAPTION_LINES;

      // Extreme-constraint fallback: this hook's other guarantee has
      // always been that the image gets AT LEAST --met-lightbox-image-
      // floor (figure-base.css's :host block) - on a small enough
      // viewport (a phone in portrait, a heavily embedded/iframed
      // context), honoring BOTH that floor and even the caption's own
      // smallest-viable minimum at the same time may simply not be
      // possible. Rather than let the caption's own min-height (2.6em,
      // figure-base.css) win that fight and push the image below its
      // protected floor - or shrink the caption to something unreadable
      // instead - the caption is dropped entirely and the image gets the
      // whole remaining stage. imageFloorPx is read from the viewport's
      // own computed min-height rather than re-deriving the CSS var by
      // hand, so this can never disagree with what that element's own
      // CSS actually guarantees.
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

      // How tall the image genuinely WANTS to be, entirely on its own,
      // with nothing reserved for the caption yet: its real aspect-fit
      // size for the available width, bounded by its own true intrinsic
      // resolution (naturalWidth/naturalHeight - 0 before the image has
      // actually loaded/decoded, in which case this falls back to
      // "the whole available height", corrected the moment the image's
      // own ResizeObserver entry fires once it has loaded). Capping at
      // the real resolution matters: a normal `width:auto;height:auto`
      // image never upscales past it regardless of how generous a
      // max-height/max-width this hook hands it, so crediting the image
      // with more than that would only ever produce empty, invisible
      // padding around it inside the viewport box - real space that
      // should go to the caption instead once it's actually needed there.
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

      // How much the caption's own real CONTENT needs, regardless of
      // whether it's currently shown collapsed or expanded - scrollHeight
      // reports the full, un-clamped content height even while a
      // max-height clamp is visually hiding part of it, which is exactly
      // what keeps the image's own ceiling stable across a toggle (see
      // Write 1 below).
      //
      // Measured at the WIDTH the caption will have once matched to the
      // image's own natural size above - NOT whatever width a previous
      // pass already left it at (shared/useLightboxCaptionWidth.ts syncs
      // the caption's real rendered width to the image's CURRENT rendered
      // width on its own, independent ResizeObserver). Using the current,
      // possibly-already-narrowed width here would set up a destructive
      // feedback loop, confirmed directly (a real multi-paragraph caption
      // collapsed the image all the way down to its protected floor):
      // narrowing the image narrows the caption -> a narrower caption
      // wraps onto more lines, inflating its measured natural height ->
      // which this hook would read as "needs even more room", narrowing
      // the image AGAIN on the very next ResizeObserver pass, and so on
      // until the image floor stops it. Temporarily measuring against the
      // width the caption is ABOUT to have (rather than whatever it
      // already has) makes this decision depend only on the dialog's real
      // size and the image/caption's own real content - never on this
      // hook's own previous output - so it can no longer spiral.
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
        // Genuine room for both at their own natural size - nobody is
        // squeezed, and the caption shows in full with no "Show more" at
        // all, however long it actually is.
        imageCeiling = naturalImageHeight;
        captionCap = captionWantsHeight;
      } else {
        // Not enough room for both at their natural size - the image
        // stays the DOMINANT element (this project's own long-standing
        // default - see this file's own header comment history): the
        // caption's squeeze-branch share is capped at
        // CAPTION_MAX_SHARE_OF_AVAILABLE of the total, never "whatever's
        // left down to the image's bare floor" - confirmed directly this
        // round that the latter reads as broken, not generous: a
        // genuinely long caption claimed the majority of the dialog,
        // leaving the image conspicuously smaller than the caption text
        // sitting below it. The floor is still the ABSOLUTE backstop for
        // a very small dialog where even that fraction would starve the
        // image below its protected minimum.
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

      // Write 1: cap the IMAGE's own growth - applied directly to the
      // IMAGE, not the viewport that wraps it (a `max-height:100%` on the
      // image does NOT reliably resolve against a flex item whose own
      // height comes from an externally-applied `max-height` rather than
      // genuine flex distribution - confirmed directly, see this file's
      // git history for the original measurement). The VIEWING AREA
      // itself is also pinned to this same height, not just capped, so
      // every image gets a stable, consistent-feeling stage rather than
      // the lightbox visibly resizing to hug whatever the current image's
      // own natural height happens to be.
      if (imageCeiling > 0) {
        if (img) {
          img.style.maxHeight = `${imageCeiling}px`;
          if (stageWidthPx > 0) img.style.maxWidth = `${stageWidthPx}px`;
        }
        viewportEl.style.height = `${imageCeiling}px`;
      }

      // Read the viewport's actual height back, forcing a synchronous
      // reflow against the height just set on it above, rather than
      // trusting `imageCeiling` directly - still matters for the one case
      // that constant doesn't cover: a pathologically short dialog where
      // `imageCeiling` computed to 0 or less and nothing was written,
      // leaving the viewport at its CSS min-height
      // (--met-lightbox-image-floor) fallback instead.
      const viewportHeight = viewportEl.offsetHeight;
      const trueAvailableForCaption =
        totalAvailable - viewportHeight - captionMarginTop - SAFETY_MARGIN_PX;

      // Write 2: the caption's actual cap - the SAME value whether
      // collapsed or expanded, deliberately (collapsed applies the
      // fade-masked, non-scrolling preview; expanded removes that clamp
      // in favor of the base rule's own overflow-y:auto, turning the
      // SAME-size box into one you can scroll to reach the rest, rather
      // than growing it and risking pushing the toolbar off-screen - see
      // .met-lightbox-caption-collapsible in figure-base.css for the full
      // "why" of that choice). Bounded by the real, just-measured
      // leftover as a final defensive minimum, in case of any rounding
      // difference between `captionCap` and what the DOM actually settled
      // on.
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
    // Runs once immediately - a freshly mounted caption (e.g. right after
    // navigating to a different image in a gallery) is sized correctly
    // from its very first paint, rather than starting at whatever the
    // fallback CSS says and visibly snapping a moment later.
    apply();

    // Observes the dialog (a pure window resize, a devtools panel
    // opening/closing), the image itself (a real content-size change -
    // navigating to a differently-sized image in a gallery, or the same
    // image resolving its own natural size once loaded), and the caption
    // body (its CONTENT can change size independently of a toggle - a
    // longer/shorter caption on gallery navigation, or math finishing an
    // async render after this effect's first run and reflowing taller).
    // This hook also WRITES to two of these three (the image's max-height,
    // and indirectly the caption body's rendered height via the cap it
    // sets on its ancestor), so observing them does mean reacting to its
    // own writes some of the time - deliberately safe rather than an
    // oversight: `apply()` always recomputes everything fresh from the
    // dialog's real size and the image/caption's own real content, never
    // from either element's own currently-rendered size, so a
    // self-triggered re-run always converges rather than spiraling
    // (ResizeObserver's own spec'd loop handling defers a callback-caused
    // resize to the next frame regardless, precisely for this "observing
    // what you also write to" pattern).
    const img = viewportEl.querySelector("img");
    const captionBodyEl = captionEl?.querySelector(
      ".met-lightbox-caption-body",
    );
    const observer = new ResizeObserver(apply);
    observer.observe(dialogEl);
    if (img) observer.observe(img);
    if (captionBodyEl) observer.observe(captionBodyEl);
    return () => {
      observer.disconnect();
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

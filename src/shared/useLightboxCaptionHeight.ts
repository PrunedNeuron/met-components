import { useEffect } from "react";

// A small safety margin subtracted from the measured available space -
// purely to absorb sub-pixel rounding between the several getComputedStyle
// reads this does (dialog padding, caption margin, viewport height are
// each independently rounded by the browser), so the result never comes
// out 1px too generous and causes the caption to just barely overflow its
// own cap, forcing an unnecessary internal scrollbar.
const SAFETY_MARGIN_PX = 4;

// How many lines the COLLAPSED caption is allowed, at most, ever -
// deliberately a small, fixed number of lines rather than "whatever
// fraction of the dialog happens to be free". A caption paired with a
// large, multi-panel figure (several sentences of description PER PANEL)
// can genuinely need far more vertical room than any image should ever
// be asked to give up by default - reported directly: the image
// shrank to a sliver while a long caption filled most of the dialog, with
// no toggle offering a smaller default and no breathing room below it.
// Fixed at a small line count instead means the collapsed view is always
// modest and the image is always the dominant element, REGARDLESS of how
// long the caption's full text turns out to be - a caption that's short
// enough to fit within this budget still renders in full with no toggle
// at all (this project's own example captions - "Figure 2: Application
// of the BA-CVP method...", "Figure 3: Measured mean Doppler
// velocity..." - both fit comfortably inside 4 lines), and only a
// caption that's genuinely longer than that shows "Show more", which is
// exactly the point: collapse EARLY for a long caption, not only once
// the dialog is completely out of room.
const COLLAPSED_LINES = 4;
// Extra room reserved on top of those lines for the "Show more" toggle
// itself (a smaller font, 0.85em, plus its own margin-top, 0.4em) - so
// the collapsed cap comfortably fits the toggle without eating into the
// text's own allotted lines.
const COLLAPSED_TOGGLE_ALLOWANCE_LINES = 1.3;

// The image's PERMANENT floor share of the dialog, expressed as what it
// is NOT: however much of the dialog the caption is ever allowed to grow
// into, even fully expanded. This is deliberately independent of the
// caption's own collapsed/expanded state (see this file's own header
// comment for why that independence is what keeps the image from ever
// visibly resizing when the caption is toggled) - capped at a fraction of
// the real available height too, so a small/embedded dialog doesn't
// reserve more than it can reasonably spare.
const EXPANDED_RESERVE_PX = 220;
const EXPANDED_RESERVE_FRACTION = 0.32;

/**
 * Keeps the lightbox caption's collapse threshold (--met-lightbox-caption
 * -cap, consumed by .met-lightbox-caption-collapsible and .met-lightbox-
 * caption-body--preview in shared/figure-base.css) matched to the REAL,
 * currently rendered layout, instead of trusting a pure-CSS
 * `calc(100vh - <fixed rem/vh constants>)` to get it right on its own -
 * and, since a first version of this same fix, gives the COLLAPSED and
 * EXPANDED states two clearly different budgets, rather than one shared
 * number that has to compromise between "small enough to keep the image
 * dominant by default" and "large enough to show a genuinely long
 * caption once the user asks to see more".
 *
 * History, briefly (the full story lives in this project's own
 * PROJECT_PLAN.md, but the short version explains why this hook looks
 * the way it does): the ORIGINAL implementation was a pure CSS
 * `calc(100vh - <fixed rem/vh constants>)`, which depended on
 * environment assumptions this component can't verify from here (root
 * font-size, embedding context) - reported directly as still collapsing
 * a short caption on a real deployed page. Replaced with a JS
 * measurement of the real layout instead. That FIRST JS version then had
 * its own real bug: it measured the image viewport's CURRENT rendered
 * height and gave the caption whatever was left - but the viewport has
 * `flex: 1 1 auto`, so it grows to fill whatever the caption ISN'T
 * already using, meaning the two circularly defined each other; a short,
 * one-line caption let the viewport grow to claim nearly everything,
 * which was then read back as "almost nothing left", clipping that same
 * one-line caption down to a few pixels. Fixed by giving the viewport an
 * independent ceiling FIRST (ungated by anything caption-related),
 * breaking the cycle - see EXPANDED_RESERVE_PX above.
 *
 * With the cycle broken, a THIRD real issue surfaced: a caption long
 * enough to actually need most of its now-safe budget (several sentences
 * per panel, multiplied across a multi-panel figure) still visibly
 * dominated the dialog, squeezing the image down small and leaving no
 * breathing room below the caption - because the "safe budget" itself
 * was still large (EXPANDED_RESERVE_PX, sized to comfortably fit a
 * genuinely long caption once EXPANDED). The fix is this hook's current
 * shape: the image's ceiling is computed from EXPANDED_RESERVE_PX
 * ALWAYS, so it never changes size when the caption is toggled (no
 * visible resize/jank), but the caption's COLLAPSED cap is a much
 * smaller, FIXED line-count budget (COLLAPSED_LINES) instead of "however
 * much of EXPANDED_RESERVE_PX happens to be free" - so the image is
 * always the dominant element by default, with genuine empty space
 * between a collapsed caption and the dialog's own edge, and "Show more"
 * still reveals the rest (up to the same EXPANDED_RESERVE_PX-derived
 * budget, with the caption's own internal scroll as a last resort for
 * anything longer than even that).
 *
 * A FOURTH bug surfaced building this version specifically: the ceiling
 * was originally applied to the VIEWPORT (the element wrapping the
 * image), not the image itself - and while the viewport's own box
 * measured exactly right (`offsetHeight` matched the ceiling), the IMAGE
 * inside it, sized via `max-height: 100%`, did NOT reliably resolve
 * against that and rendered at its full natural size regardless,
 * visibly overflowing its own supposedly-capped container. A browser
 * only treats a flex item's height as "definite" for a descendant's
 * percentage resolution when that height comes from the flex
 * algorithm's own distribution, not from an externally-applied
 * `max-height` layered on top of `flex: 1 1 auto` - confirmed directly,
 * not assumed. Fixed by applying the ceiling straight to the image as
 * an explicit pixel value instead, which has no percentage-resolution
 * ambiguity to get wrong.
 *
 * The result is written as inline CSS (an inline `max-height` on the
 * image, an inline `--met-lightbox-caption-cap` custom property on
 * the caption), which wins over the :host block's own `calc()`
 * definitions of the same properties for this element and its
 * descendants (ordinary CSS cascade/inheritance - an inline value at the
 * point of use always beats an ancestor's) - so the CSS formulas stay in
 * place purely as a fallback for the brief instant before this effect
 * has run once, or in a context where JS is somehow unavailable.
 *
 * Both writes are still exactly the two guarantees this mechanism has
 * always promised: the image is guaranteed AT LEAST --met-lightbox-
 * image-floor (that min-height is untouched, in figure-base.css) and AT
 * MOST `dialog - EXPANDED_RESERVE_PX`; the caption is guaranteed the
 * rest, budgeted small by default and larger once expanded. Both bounds
 * come from the SAME independent measurement (the dialog's real size),
 * never from each other, which is what keeps this acyclic.
 */
export function useLightboxCaptionHeight(
  dialogEl: HTMLDialogElement | null,
  viewportEl: HTMLElement | null,
  captionEl: HTMLElement | null,
  expanded: boolean,
) {
  useEffect(() => {
    if (!dialogEl || !viewportEl || !captionEl) return;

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
      const captionStyle = getComputedStyle(captionEl);
      // The caption's own margin-top is the real, live stand-in for the
      // one stage-internal gap between the image and the caption - reading
      // it directly means this never needs to know the actual rem value
      // that gap resolves to, only that it's a real margin this element
      // itself already carries.
      const captionMarginTop = Number.parseFloat(captionStyle.marginTop) || 0;
      const totalAvailable =
        dialogEl.clientHeight -
        paddingTop -
        paddingBottom -
        toolbarRowH -
        phantomRowH;

      // Write 1: cap the IMAGE's own growth, using ONLY the dialog's real
      // size and the fixed expanded-reserve constant - nothing about the
      // caption's current content or expanded/collapsed state, which is
      // what keeps the image from ever visibly resizing when the caption
      // is toggled, and what makes the read below safe (see this file's
      // own header comment for the full circularity story).
      //
      // Applied to the IMAGE directly, not the viewport that wraps it -
      // a real, confirmed bug: the viewport's own inline max-height DID
      // correctly cap the viewport's box (offsetHeight measured exactly
      // right), but the image inside it, sized via `max-height: 100%`
      // (a PERCENTAGE), did NOT reliably resolve against that - the
      // browser only treats a flex item's height as "definite" for a
      // descendant's percentage resolution when it comes from the flex
      // algorithm's own distribution, not from an externally-applied
      // `max-height` layered on top of `flex: 1 1 auto`. Confirmed
      // directly: the viewport measured 486px tall while the image
      // inside it rendered at its full natural 800px, visibly
      // overflowing its own supposedly-capped container. Setting the
      // SAME ceiling directly on the image as an explicit pixel value
      // sidesteps that percentage-resolution ambiguity entirely - the
      // browser has no room to interpret an explicit px max-height any
      // way other than literally.
      const img = viewportEl.querySelector<HTMLElement>("img");
      const expandedReserve = Math.min(
        EXPANDED_RESERVE_PX,
        totalAvailable * EXPANDED_RESERVE_FRACTION,
      );
      const imageCeiling = totalAvailable - expandedReserve - captionMarginTop;
      if (imageCeiling > 0) {
        if (img) img.style.maxHeight = `${imageCeiling}px`;
        // The VIEWING AREA itself is also pinned to this same height, not
        // just capped - a real, requested change: without this, a wide/
        // short image and a tall/narrow one produce visibly different
        // total modal sizes (the viewport shrinks to hug whatever the
        // current image's own natural height happens to be), which reads
        // as the whole lightbox "jumping" size between figures rather
        // than behaving like a stable viewing stage. A real fixed height
        // for every image regardless of aspect ratio isn't achievable
        // without breaking the width constraint for a very wide image
        // (forcing height would force width past the available room) -
        // this is the achievable, correct version of that idea: the
        // STAGE's viewing area is a consistent size, and object-fit:
        // contain (already on the image, via max-width/max-height/width:
        // auto/height:auto) centers whatever the image's own real
        // rendered size turns out to be within it - the same pattern a
        // professional photo/figure viewer uses (a stable stage, not a
        // modal that resizes to match each image). `min-height` in
        // figure-base.css's own --met-lightbox-image-floor is kept as a
        // CSS-only fallback in case this ever computes smaller than that
        // floor on a pathologically short viewport.
        viewportEl.style.height = `${imageCeiling}px`;
      }

      // Read: the viewport's actual height, forcing a synchronous reflow
      // against the height just set on it above. In the common case this
      // just reads back the SAME imageCeiling value (the viewing area is
      // now a fixed-height stage, not something that shrinks to hug a
      // shorter image - see the comment above) - reading the real DOM
      // value here instead of reusing imageCeiling directly still matters
      // for the one case that constant doesn't cover: a pathologically
      // short dialog where imageCeiling computed to 0 or less and nothing
      // was written, leaving the viewport at its CSS min-height
      // (--met-lightbox-image-floor) fallback instead.
      const viewportHeight = viewportEl.offsetHeight;
      const trueAvailableForCaption =
        totalAvailable - viewportHeight - captionMarginTop - SAFETY_MARGIN_PX;

      // Write 2: the caption's actual cap. COLLAPSED is a small, fixed
      // line-count budget (see COLLAPSED_LINES above) - real, measured
      // font metrics, not a guessed rem value, so this stays correct
      // regardless of the embedding page's own font-size/zoom. EXPANDED
      // uses whatever's genuinely free beyond the image's real footprint
      // (which can exceed the reserve if the image didn't need all of
      // it), clamped to never exceed that real measurement either way.
      let captionCap: number;
      if (expanded) {
        captionCap = trueAvailableForCaption;
      } else {
        const lineHeight = Number.parseFloat(captionStyle.lineHeight);
        // "normal" (not a resolvable length) is common for this element -
        // 1.2x font-size is the typical browser default for it.
        const lineHeightPx = Number.isFinite(lineHeight)
          ? lineHeight
          : (Number.parseFloat(captionStyle.fontSize) || 16) * 1.2;
        const collapsedBudget =
          lineHeightPx * (COLLAPSED_LINES + COLLAPSED_TOGGLE_ALLOWANCE_LINES);
        // Never actually asks for more than what's truly free (a
        // pathologically short dialog could have less than even this
        // small budget) - min() with the real measurement keeps this
        // consistent with the expanded case's own ceiling.
        captionCap = Math.min(collapsedBudget, trueAvailableForCaption);
      }

      if (captionCap > 0) {
        captionEl.style.setProperty(
          "--met-lightbox-caption-cap",
          `${captionCap}px`,
        );
      }
    };
    // Runs once immediately, same reasoning as
    // useLightboxCaptionWidth.ts's own apply() - a freshly mounted
    // caption is sized correctly from its very first paint rather than
    // starting from the CSS fallback and visibly snapping a moment later.
    apply();

    // Observes the dialog (a pure window resize, a devtools panel
    // opening/closing) and the image itself (a real content-size change -
    // navigating to a differently-sized image in a gallery, or the same
    // image resolving its own natural size once loaded). This hook is
    // also what WRITES the image's own max-height, so observing it does
    // mean reacting to its own writes some of the time - deliberately
    // safe rather than an oversight: `apply()` always recomputes
    // `imageCeiling` fresh from the dialog's real size and fixed
    // constants alone, never from the image's own current size, so a
    // self-triggered re-run always writes the SAME value back
    // (idempotent) and settles after at most one extra, harmless
    // iteration - it can converge, never spiral, which is what actually
    // matters (ResizeObserver's own spec'd loop handling defers a
    // callback-caused resize to the next frame regardless, precisely for
    // this "observing what you also write to" pattern).
    const img = viewportEl.querySelector("img");
    const observer = new ResizeObserver(apply);
    observer.observe(dialogEl);
    if (img) observer.observe(img);
    return () => {
      observer.disconnect();
      if (img) (img as HTMLElement).style.maxHeight = "";
      viewportEl.style.height = "";
      captionEl.style.removeProperty("--met-lightbox-caption-cap");
    };
  }, [dialogEl, viewportEl, captionEl, expanded]);
}

import { useEffect } from "react";

// A small safety margin subtracted from the measured available space -
// purely to absorb sub-pixel rounding between the several getComputedStyle
// reads this does (dialog padding, caption margin, viewport height are
// each independently rounded by the browser), so the result never comes
// out 1px too generous and causes the caption to just barely overflow its
// own cap, forcing an unnecessary internal scrollbar.
const SAFETY_MARGIN_PX = 4;

// Extra room reserved, on top of a caption's own real content height,
// for the "Show more"/"Show less" toggle itself (a smaller font, 0.85em,
// plus its own margin-top, 0.4em) - part of the image's reserve
// calculation below, so the reserve comfortably fits a toggle without
// having to shrink the text's own share to make room for it.
const TOGGLE_ALLOWANCE_LINES = 1.3;

// The smallest amount of caption space worth keeping at all under
// extreme constraints (a phone in portrait, a heavily embedded/iframed
// context) before just hiding the caption entirely instead - see
// `captionFits` below. Matches the SAME floor .met-lightbox-caption-
// collapsible's own `min-height: 2.6em` (figure-base.css) already
// guarantees at the CSS level, so this JS check can never disagree with
// what that CSS promises.
const MIN_VIABLE_CAPTION_LINES = 2.6;

// The image's PERMANENT ceiling on how much of the dialog the COLLAPSED
// caption ever claims by default - a CAP, not a fixed amount always
// reserved (see apply()'s own use of this below: the actual reserve is
// whichever is smaller, this constant or what the caption's real content
// needs, so a short caption doesn't reserve room it will never use).
// This is deliberately independent of the caption's own collapsed/
// expanded TOGGLE state (see this file's own header comment for why that
// independence is what keeps the image from ever visibly resizing when
// the caption is toggled) - also capped at a fraction of the real
// available height, so a small/embedded dialog doesn't reserve more than
// it can reasonably spare.
//
// Deliberately smaller than an earlier version of this constant (220) -
// reported directly ("the caption takes up nearly half the page... the
// image can take up more height"): even a caption long enough to
// genuinely need real internal room by default shouldn't claim a large
// share of the dialog just to sit there partially shown - EXPANDED
// (below) is what actually reveals the rest, uncapped by this constant
// at all, so shrinking this default doesn't lose access to anything, it
// just changes what's offered before asking.
const DEFAULT_CAPTION_RESERVE_PX = 150;
const DEFAULT_CAPTION_RESERVE_FRACTION = 0.32;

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
 * MOST `dialog - EXPANDED_RESERVE_PX`; the caption is guaranteed
 * whatever's genuinely left (see the EIGHTH change below for how that's
 * actually budgeted today). Both bounds come from the SAME independent
 * measurement (the dialog's real size), never from each other, which is
 * what keeps this acyclic.
 *
 * A FIFTH issue, reported directly ("the figure could be bigger, since
 * there's plenty of unused space"): EXPANDED_RESERVE_PX was being
 * reserved for the image's ceiling calculation UNCONDITIONALLY, even for
 * a caption whose actual content (collapsed OR expanded) only needed a
 * fraction of it - a short one-or-two-line caption left most of that
 * reserve genuinely empty, and the image was smaller than it needed to be
 * as a direct result. Fixed by reading the caption body's own
 * `scrollHeight` (the full, un-clamped content height, stable across the
 * collapsed/expanded toggle - see the "Write 1" section below) and using
 * whichever is SMALLER, that real content need or EXPANDED_RESERVE_PX,
 * clamped to never go below collapsedBudget (the same small minimum the
 * caption's own COLLAPSED cap already guarantees it). A long caption
 * still reserves the same EXPANDED_RESERVE_PX as before (no regression);
 * a short one now gives the freed space straight to the image.
 *
 * A SIXTH change, also this round, is a real behavior addition rather
 * than a bug fix: on a viewport short enough that even the caption's own
 * small COLLAPSED_LINES minimum can't fit without pushing the image below
 * its own protected floor (--met-lightbox-image-floor), the caption is
 * hidden entirely (`display: none`) and the image gets the whole stage -
 * a real, requested behavior for extreme/mobile constraints ("simply
 * disable the caption"), not a fallback being tolerated. See the
 * `captionFits` check near the top of apply() below.
 *
 * A SEVENTH change: the image's WIDTH was never explicitly bounded by
 * anything - only its HEIGHT was (imageCeiling above), so its rendered
 * width was purely a side effect of scaling a (possibly wide) image down
 * to fit that height budget, regardless of how much real horizontal room
 * the dialog actually had. Reported directly ("the image could be
 * bigger... so much free space all around"): on a wide viewport, a
 * landscape image stayed comparatively small because nothing was asking
 * it to grow toward the width available. Now also sets an explicit
 * `maxWidth` on the image, read from the STAGE's own real clientWidth
 * (independent of the image, same non-circular pattern as everything
 * else here) - with both `max-width` and `max-height` set (and
 * `width:auto; height:auto` already in Figure.css/FigureGrid.css), the
 * browser picks whichever axis is the real constraint for THIS image's
 * own aspect ratio, the same way `object-fit:contain` would against a
 * bounding box. A wide/short image now grows toward the available width;
 * a tall/narrow one is unaffected (height was already its real limit).
 * The caption's own width (shared/useLightboxCaptionWidth.ts) already
 * tracks the image's actual rendered width live via ResizeObserver, so
 * it adapts to a wider image with no separate change needed there.
 *
 * An EIGHTH change reverses part of the THIRD one above: reported
 * directly, again, as still wrong - "the caption collapses despite
 * plenty of space available... collapse based on actual space
 * available, don't collapse before consuming it." The THIRD fix's
 * COLLAPSED_LINES budget (a flat ~4 lines, regardless of how much real
 * room existed) was solving a real problem - a long caption dominating
 * the dialog - but overshot into a different one: a MODERATE caption
 * (6-8 lines, say) got clipped behind "Show more" even when the space
 * this SAME hook had already reserved for it (the SEVENTH/original
 * expandedReserve calculation, already capped and already
 * content-aware as of round 11) had genuine room to spare. The two
 * problems turn out not to need two different budgets: the image's own
 * reserve (expandedReserve, above) was ALREADY capped at
 * EXPANDED_RESERVE_PX regardless of collapse state by the SEVENTH
 * change - so a long caption still can't claim more than that from the
 * image, toggle or no toggle. What was wrong was giving the COLLAPSED
 * state a SEPARATE, SMALLER budget on top of that. Fixed by deleting
 * COLLAPSED_LINES entirely and using trueAvailableForCaption (the
 * caption's real, measured share of the dialog) for BOTH collapsed and
 * expanded - see the "Write 2" section below for how the toggle still
 * means something even with identical caps (removing a clip, not
 * growing a box). The old floor on the image's OWN reserve
 * (`Math.max(collapsedBudget, ...)`) is gone too, for the same reason -
 * a short caption's reserve now shrinks all the way to what it actually
 * needs, not an artificial minimum.
 */
export function useLightboxCaptionHeight(
  dialogEl: HTMLDialogElement | null,
  viewportEl: HTMLElement | null,
  captionEl: HTMLElement | null,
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

      // How much WIDTH the image is allowed to use - previously nothing
      // ever set this explicitly, so the image's rendered width was just
      // whatever its own aspect ratio produced once scaled down to fit
      // the HEIGHT ceiling below, regardless of how much real width the
      // dialog actually had to spare. Reported directly ("the image
      // could be bigger... so much free space all around"): on a wide
      // viewport, a landscape image stayed comparatively small because
      // nothing was ever asking it to grow toward the width the stage
      // actually has room for. `stageEl` (the flex column wrapping the
      // viewport+caption - Figure.css/FigureGrid.css's `__lightbox-stage`)
      // is already correctly bounded by the dialog's real width via CSS
      // (`width:100%; max-width:92vw`, an independent, non-circular
      // measurement the same way `totalAvailable` above is derived from
      // the dialog rather than from anything this hook itself writes) -
      // reading its OWN clientWidth, rather than re-deriving that
      // percentage by hand, means this can't disagree with what that
      // element's CSS already guarantees. Setting this alongside
      // max-height (both `width:auto; height:auto` on the image - see
      // Figure.css's own `__lightbox-img` rule) is exactly how
      // `object-fit:contain` behaves against a bounding box: the browser
      // picks whichever axis is actually the tighter constraint for THIS
      // image's own aspect ratio, so a wide/short image now grows toward
      // the available WIDTH instead of staying capped by a height budget
      // that was never its real limit, while a tall/narrow image is
      // unaffected (height was already its real limit).
      const stageEl = viewportEl.parentElement;
      const stageWidthPx = stageEl?.clientWidth ?? 0;

      // Real, measured font metrics for the caption - not a guessed rem
      // value, so this stays correct regardless of the embedding page's
      // own font-size/zoom. Hoisted here (rather than only inside the
      // collapsed-cap branch, where this used to live) because both the
      // extreme-constraint check and the image's own reserve below now
      // need it too.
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
      // whole remaining stage: a real, requested behavior ("under
      // extreme constraints, simply disable the caption"), not a bug
      // being worked around. imageFloorPx is read from the viewport's
      // own computed min-height rather than re-deriving the CSS var by
      // hand, so this can never disagree with what that element's own
      // CSS actually guarantees.
      const imageFloorPx = Number.parseFloat(
        getComputedStyle(viewportEl).minHeight,
      );
      const captionFits =
        totalAvailable - minViableCaptionPx - captionMarginTop >=
        (Number.isFinite(imageFloorPx) ? imageFloorPx : 0);
      if (!captionFits) {
        captionEl.style.display = "none";
        const img = viewportEl.querySelector<HTMLElement>("img");
        // No caption margin to reserve either - a display:none element
        // contributes no margin, so the image is free to use literally
        // everything the stage has.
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

      // Write 1: cap the IMAGE's own growth, using ONLY the dialog's real
      // size and how much room the caption's own content genuinely needs
      // - nothing about the caption's current EXPANDED/collapsed state,
      // which is what keeps the image from ever visibly resizing when the
      // caption is toggled, and what makes the read below safe (see this
      // file's own header comment for the full circularity story).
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
      // How much the caption's own CONTENT genuinely needs, regardless of
      // whether it's currently shown collapsed or expanded - scrollHeight
      // reports the full, un-clamped content height even while a
      // max-height clamp is visually hiding part of it, so this reads the
      // SAME value whichever state the caption happens to be in right
      // now, which is exactly what keeps the image's own ceiling stable
      // across a toggle. A flat EXPANDED_RESERVE_PX reserved this much
      // space for the image's ceiling calculation UNCONDITIONALLY, even
      // for a caption whose real content only needed a fraction of it -
      // reported directly ("the figure could be bigger, there's plenty of
      // unused space"): a short one-or-two-line caption left most of that
      // reserve genuinely empty, both collapsed AND expanded, when it
      // could have gone to the image instead. Clamped to never exceed
      // EXPANDED_RESERVE_PX (so a genuinely long caption still can't claim
      // more than that from the image, whatever its own real content
      // height is) - and NOT floored at any artificial minimum either: a
      // caption whose real content is genuinely tiny reserves genuinely
      // little, giving the rest straight to the image. The reported "the
      // caption collapses even though there's plenty of space" bug was
      // this exact floor's fault in an earlier version of this file - see
      // the caption-cap section below for the other half of that fix.
      const captionBodyEl = captionEl.querySelector<HTMLElement>(
        ".met-lightbox-caption-body",
      );
      const captionNaturalHeight = captionBodyEl?.scrollHeight ?? 0;
      const toggleAllowancePx = lineHeightPx * TOGGLE_ALLOWANCE_LINES;
      const neededReserve = Math.min(
        DEFAULT_CAPTION_RESERVE_PX,
        captionNaturalHeight + toggleAllowancePx,
      );
      const defaultReserve = Math.min(
        neededReserve,
        totalAvailable * DEFAULT_CAPTION_RESERVE_FRACTION,
      );
      const imageCeiling = totalAvailable - defaultReserve - captionMarginTop;
      if (imageCeiling > 0) {
        if (img) {
          img.style.maxHeight = `${imageCeiling}px`;
          if (stageWidthPx > 0) img.style.maxWidth = `${stageWidthPx}px`;
        }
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

      // Write 2: the caption's actual cap - the SAME value whether
      // collapsed or expanded, deliberately, and deliberately BOUNDED at
      // trueAvailableForCaption in BOTH states, never beyond it.
      //
      // A version of this file briefly let EXPANDED grow past this bound
      // to the caption's own full natural height, relying on the outer
      // dialog's own overflow-y:auto for anything that didn't fit - that
      // was a real, confirmed regression, reported directly: expanding a
      // caption could push the toolbar off-screen and force the whole
      // dialog to scroll just to reveal the rest of the text ("escapes
      // the window"). trueAvailableForCaption is already the MOST the
      // caption can ever use without either shrinking the image or
      // forcing exactly that outer scroll - there's no room to be more
      // generous on expand without one of those two costs, and this
      // project's actual, current priority (confirmed directly) is
      // "never push the toolbar off-screen", not "always make expand
      // grow the box".
      //
      // The toggle still means something even with an identical cap:
      // collapsed applies the fade-masked, non-scrolling preview
      // (.met-lightbox-caption-body--preview, figure-base.css - a hard
      // dead end, no way to reach anything past the fade); expanded
      // removes that clamp in favor of the base rule's overflow-y:auto,
      // turning the SAME-size box into one you can scroll to reach the
      // rest - genuinely revealing more content, just not a bigger box.
      // A caption long enough to need this at all is expected to use
      // that scroll; a caption that only *looked* like it needed the
      // toggle in the first place is a separate bug, fixed in
      // useExpandableCaption.ts's own truncation check instead (see that
      // file's own comment on why a late MathJax/font reflow could stay
      // undetected there).
      const captionCap = trueAvailableForCaption;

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
    // oversight: `apply()` always recomputes both `imageCeiling` (from the
    // dialog's real size and the caption's own scrollHeight, which a
    // height-only clamp never changes) and `captionNaturalHeight` (from
    // that same stable scrollHeight) fresh each time, never from the
    // image's or caption body's own currently-rendered size, so a
    // self-triggered re-run always writes the SAME values back
    // (idempotent) and settles after at most one extra, harmless
    // iteration - it can converge, never spiral, which is what actually
    // matters (ResizeObserver's own spec'd loop handling defers a
    // callback-caused resize to the next frame regardless, precisely for
    // this "observing what you also write to" pattern).
    const img = viewportEl.querySelector("img");
    const captionBodyEl = captionEl.querySelector(".met-lightbox-caption-body");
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
      captionEl.style.display = "";
      captionEl.style.removeProperty("--met-lightbox-caption-cap");
    };
  }, [dialogEl, viewportEl, captionEl]);
}

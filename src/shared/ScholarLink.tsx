import { useEffect, useId, useRef, useState } from "react";
import { ScholarPreview, type ScholarPreviewModel } from "./ScholarPreview";

const CLOSE_DELAY_MS = 180;
/** Hover intent: a mouse merely passing over a citation on its way
 * elsewhere does not flash a preview. Keyboard focus opens at once. */
const HOVER_OPEN_DELAY_MS = 120;

export type ScholarLinkProps = {
  href: string;
  label: string;
  previewEnabled: boolean;
  previewModel?: ScholarPreviewModel;
  onNavigate: (event: React.MouseEvent<HTMLAnchorElement>) => void;
};

export function ScholarLink({
  href,
  label,
  previewEnabled,
  previewModel,
  onNavigate,
}: ScholarLinkProps) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const triggerPointerInside = useRef(false);
  const triggerFocused = useRef(false);
  const previewPointerInside = useRef(false);
  const previewPointerDown = useRef(false);
  const previewFocused = useRef(false);
  /** Focus handed back to the trigger on dismissal must not reopen it. */
  const restoringFocus = useRef(false);
  const restoreTriggerFocus = () => {
    restoringFocus.current = true;
    linkRef.current?.focus({ preventScroll: true });
    restoringFocus.current = false;
  };
  const lastPointerType = useRef<string | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const previewId = `met-scholar-${useId().replaceAll(":", "")}`;
  const previewElement = () => {
    const root = linkRef.current?.getRootNode();
    return root instanceof DocumentFragment
      ? root.querySelector<HTMLElement>(`#${previewId}`)
      : null;
  };

  const openTimerRef = useRef<number | undefined>(undefined);
  const cancelOpen = () => {
    if (openTimerRef.current !== undefined) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = undefined;
    }
  };

  const cancelClose = () => {
    if (closeTimerRef.current !== undefined) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = undefined;
    }
  };

  const previewHasSelection = () => {
    const selection = window.getSelection();
    const preview = previewElement();
    if (!selection || selection.isCollapsed || !preview) return false;
    const contains = (node: Node | null) =>
      Boolean(node && preview.contains(node));
    return contains(selection.anchorNode) || contains(selection.focusNode);
  };

  const shouldStayOpen = () =>
    triggerPointerInside.current ||
    triggerFocused.current ||
    previewPointerInside.current ||
    previewPointerDown.current ||
    previewFocused.current ||
    previewHasSelection();

  const closeNow = () => {
    cancelOpen();
    cancelClose();
    setOpen(false);
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      if (!shouldStayOpen()) setOpen(false);
    }, CLOSE_DELAY_MS);
  };

  const openNow = () => {
    if (!previewEnabled || !previewModel) return;
    cancelOpen();
    cancelClose();
    setOpen(true);
  };

  const openAfterIntent = () => {
    if (!previewEnabled || !previewModel) return;
    cancelClose();
    if (open || openTimerRef.current !== undefined) return;
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = undefined;
      if (triggerPointerInside.current) openNow();
    }, HOVER_OPEN_DELAY_MS);
  };

  // previewEnabled can flip false mid-interaction (e.g. a bibliography's
  // `previews` prop toggling while this citation/xref's popover is
  // already open on hover/focus) - openNow() only ever consults it at the
  // moment a preview is requested, so without this, an already-open
  // popover would otherwise stay open indefinitely until some unrelated
  // interaction (blur, pointerleave, Escape) happened to close it.
  // closeNow() both clears any pending scheduleClose() timer and sets
  // open false immediately - a no-op (safe, no extra render) if nothing
  // was open to begin with. Deliberately does not also reset the
  // trigger/pointer "stay open" refs - previewEnabled turning back on
  // later should still respect a pointer/focus genuinely still present.
  // biome-ignore lint/correctness/useExhaustiveDependencies: closeNow is a fresh closure every render (not memoized), but it only ever reads refs/the stable setOpen dispatcher - intentionally NOT a dependency, since adding it would rerun this effect on every render instead of only when previewEnabled itself changes.
  useEffect(() => {
    if (!previewEnabled) closeNow();
  }, [previewEnabled]);

  // Bound once per open, not on every render while open: the handlers only
  // read refs and the stable setOpen dispatcher.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above - the closures from the render that opened the preview stay correct for as long as it is open.
  useEffect(() => {
    if (!open) return;
    const onPointerUp = () => {
      if (!previewPointerDown.current) return;
      previewPointerDown.current = false;
      if (!previewPointerInside.current) scheduleClose();
    };
    const onSelectionChange = () => {
      if (previewHasSelection()) cancelClose();
      else if (!shouldStayOpen()) scheduleClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const focusInside = previewFocused.current;
      closeNow();
      // Escape from inside the card hands focus back to its citation.
      if (focusInside) restoreTriggerFocus();
    };
    // A tap or click anywhere else dismisses the card (the only way to
    // close a tap-opened preview on a touch screen).
    const onOutsidePointerDown = (event: PointerEvent) => {
      const path = event.composedPath();
      const preview = previewElement();
      if (path.includes(linkRef.current as EventTarget)) return;
      if (preview && path.includes(preview)) return;
      triggerPointerInside.current = false;
      previewPointerInside.current = false;
      previewFocused.current = false;
      closeNow();
    };
    window.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointerdown", onOutsidePointerDown, true);
    document.addEventListener("selectionchange", onSelectionChange);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointerdown", onOutsidePointerDown, true);
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== undefined) {
        window.clearTimeout(closeTimerRef.current);
      }
      if (openTimerRef.current !== undefined) {
        window.clearTimeout(openTimerRef.current);
      }
    },
    [],
  );

  return (
    <>
      <a
        ref={linkRef}
        className="met-scholar-link"
        part="link"
        href={href}
        aria-describedby={open ? previewId : undefined}
        onPointerDown={(event) => {
          lastPointerType.current = event.pointerType;
        }}
        onPointerEnter={(event) => {
          if (event.pointerType === "touch") return;
          triggerPointerInside.current = true;
          openAfterIntent();
        }}
        onPointerLeave={() => {
          triggerPointerInside.current = false;
          cancelOpen();
          scheduleClose();
        }}
        onFocus={() => {
          triggerFocused.current = true;
          if (restoringFocus.current) return;
          if (lastPointerType.current !== "touch") openNow();
        }}
        onBlur={() => {
          triggerFocused.current = false;
          lastPointerType.current = undefined;
          scheduleClose();
        }}
        onClick={(event) => {
          // Touch has no hover: the first tap shows the card (which offers
          // "Go to entry"); a second tap on the citation then navigates.
          if (
            lastPointerType.current === "touch" &&
            previewEnabled &&
            previewModel &&
            !open
          ) {
            event.preventDefault();
            openNow();
            return;
          }
          closeNow();
          // Leave a modified click (open in new tab/window, save-as, ...)
          // or a non-primary button to native anchor behavior - only an
          // unmodified primary-button click triggers in-page navigation.
          if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          ) {
            return;
          }
          onNavigate(event);
        }}
      >
        {label}
      </a>
      <ScholarPreview
        id={previewId}
        open={open}
        trigger={linkRef.current}
        model={previewModel}
        onPointerEnter={() => {
          previewPointerInside.current = true;
          cancelClose();
        }}
        onPointerLeave={() => {
          previewPointerInside.current = false;
          scheduleClose();
        }}
        onPointerDown={() => {
          previewPointerDown.current = true;
          cancelClose();
        }}
        onRequestClose={() => {
          const focusInside = previewFocused.current;
          previewFocused.current = false;
          closeNow();
          if (focusInside) restoreTriggerFocus();
        }}
        onFocusChange={(focused) => {
          previewFocused.current = focused;
          if (focused) cancelClose();
          else scheduleClose();
        }}
        onNavigate={(event) => {
          closeNow();
          onNavigate(event);
        }}
      />
    </>
  );
}

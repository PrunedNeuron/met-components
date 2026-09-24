import { useEffect, useId, useRef, useState } from "react";
import { ScholarPreview, type ScholarPreviewModel } from "./ScholarPreview";

const CLOSE_DELAY_MS = 180;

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
  const lastPointerType = useRef<string | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const previewId = `met-scholar-${useId().replaceAll(":", "")}`;
  const previewElement = () => {
    const root = linkRef.current?.getRootNode();
    return root instanceof DocumentFragment
      ? root.querySelector<HTMLElement>(`#${previewId}`)
      : null;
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
    previewHasSelection();

  const closeNow = () => {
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
    cancelClose();
    setOpen(true);
  };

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
      if (event.key === "Escape") closeNow();
    };
    window.addEventListener("pointerup", onPointerUp);
    document.addEventListener("selectionchange", onSelectionChange);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("keydown", onKeyDown);
    };
  });

  useEffect(
    () => () => {
      if (closeTimerRef.current !== undefined) {
        window.clearTimeout(closeTimerRef.current);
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
          openNow();
        }}
        onPointerLeave={() => {
          triggerPointerInside.current = false;
          scheduleClose();
        }}
        onFocus={() => {
          triggerFocused.current = true;
          if (lastPointerType.current !== "touch") openNow();
        }}
        onBlur={() => {
          triggerFocused.current = false;
          lastPointerType.current = undefined;
          scheduleClose();
        }}
        onClick={(event) => {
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
      />
    </>
  );
}

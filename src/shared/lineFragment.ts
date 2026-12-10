/**
 * Inline triggers (a citation link) can wrap across lines, which gives the
 * element several client rects. Anchoring a popover to the bounding box of
 * all of them puts it under the wrong part of the text, so the preview
 * anchors to one line fragment: the one the pointer is on.
 */

type Point = { x: number; y: number };

/** The rects an inline element occupies, empty fragments (zero width,
 * e.g. a trailing space box) dropped. */
export function lineRects(element: Element): DOMRect[] {
  return Array.from(element.getClientRects()).filter(
    (rect) => rect.width > 0 && rect.height > 0,
  );
}

/** Index of the fragment under `point`, or the nearest one. */
export function fragmentIndexAt(
  rects: readonly DOMRect[],
  point: Point,
): number {
  let best = 0;
  let bestDistance = Infinity;
  rects.forEach((rect, index) => {
    const dx = Math.max(rect.left - point.x, 0, point.x - rect.right);
    const dy = Math.max(rect.top - point.y, 0, point.y - rect.bottom);
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

/** A Floating UI virtual reference measuring one line fragment of
 * `element` on every update (scroll, resize), falling back to the whole
 * box when the element no longer wraps. */
export function fragmentReference(element: Element, index: number) {
  return {
    contextElement: element,
    getBoundingClientRect(): DOMRect {
      const rects = lineRects(element);
      return (
        rects[Math.min(index, rects.length - 1)] ??
        element.getBoundingClientRect()
      );
    },
    getClientRects(): DOMRect[] {
      const rects = lineRects(element);
      const rect = rects[Math.min(index, rects.length - 1)];
      return rect ? [rect] : Array.from(element.getClientRects());
    },
  };
}

/**
 * The lightbox close icon - identical in Figure and FigureGrid (both
 * previously defined this same component separately). Figure's search
 * icon and FigureGrid's chevrons stay component-local since each is only
 * used in one place.
 */
export function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <line x1="4" y1="4" x2="20" y2="20" />
      <line x1="20" y1="4" x2="4" y2="20" />
    </svg>
  );
}

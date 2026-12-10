/** An unmodified primary-button click: the only kind handled in-page.
 * Anything else (new tab/window, save-as, middle click) is left to the
 * browser's native link behavior. */
export function isPlainPrimaryClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/** Asks the bootstrap to define (and lazily load) custom elements a
 * component rendered inside its own shadow root. `detail`: tag names. */
export const REQUEST_ELEMENTS_EVENT = "met-components:request-elements";

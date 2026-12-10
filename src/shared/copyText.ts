/** Copies text to the clipboard: the async Clipboard API where it is
 * available and allowed, else a hidden-textarea `execCommand("copy")`
 * (insecure origins, older WebViews). Throws when neither works. */
export async function copyText(value: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return;
    }
  } catch {
    // Denied or unavailable: fall through to the legacy path.
  }
  // Selecting the textarea moves focus; give it back afterwards so an open
  // preview (or any focus-tracking UI) does not read the copy as a blur.
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement)
    active = active.shadowRoot.activeElement;
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0;";
  document.body.append(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand?.("copy") ?? false;
  } finally {
    textarea.remove();
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
  }
  if (!copied) throw new Error("Clipboard copy is unavailable");
}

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
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0;";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand?.("copy") ?? false;
  textarea.remove();
  if (!copied) throw new Error("Clipboard copy is unavailable");
}

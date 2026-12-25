/** Text with `backtick` spans shown as code, as authored. */
export function InlineCode({ text }: { text: string }) {
  const parts = text.split("`");
  // An unbalanced backtick is shown as written.
  if (parts.length % 2 === 0) return <>{text}</>;
  return (
    <>
      {parts.map((part, i) =>
        // biome-ignore lint/suspicious/noArrayIndexKey: static text segments.
        i % 2 === 1 ? <code key={i}>{part}</code> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

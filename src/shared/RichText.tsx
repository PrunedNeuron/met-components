import type { ElementType } from "react";
import { memo, useEffect, useRef } from "react";
import { postProcess } from "./richTextCore";

export * from "./richTextCore";

export type RichTextProps = {
  html: string;
  as?: ElementType;
  className?: string;
  part?: string;
};

/**
 * Renders sanitized rich HTML (links, icons, formatting, math),
 * then post-processes it for auto-linked bare URLs and math rendering.
 *
 * Wrapped in `React.memo` deliberately: `dangerouslySetInnerHTML` content
 * that an effect then mutates further (adding `<a>` tags, math markup) is
 * reset by React on any ancestor re-render, regardless of whether `html`
 * itself changed - e.g. Figure's `imgStatus` transition re-rendering the
 * tree would otherwise wipe out already-added auto-linked URLs a moment
 * after they appeared. Memoizing on the (plain-string) props means this
 * subtree only re-renders when its own props actually change.
 */
export const RichText = memo(function RichText({
  html,
  as,
  className,
  part,
}: RichTextProps) {
  const Tag = (as ?? "span") as ElementType;
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    postProcess(ref.current, html);
  }, [html]);

  return (
    <Tag
      className={className}
      part={part}
      // biome-ignore lint/suspicious/noExplicitAny: ref type intentionally varies with the dynamic `as` tag
      ref={ref as any}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by the caller via sanitizeRichText before this component ever receives it
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

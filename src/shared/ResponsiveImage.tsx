import type { ReactNode } from "react";
import { type ResponsiveSource, resolveSizes } from "./responsiveImage";

/**
 * Wraps an `<img>` in a `<picture>` with the server's modern-format
 * sources (AVIF/WebP). With none it renders the image untouched, so a
 * component without server candidates (or with an authored `srcset`) is
 * exactly what it always was. Order matters: the browser takes the first
 * source whose type it supports.
 */
export function ResponsiveImage({
  sources,
  sizes,
  lazy,
  children,
}: {
  sources?: ResponsiveSource[];
  /** The image's effective `sizes`; when given it wins over the server's, so a changed `sizes` also reaches the sources. */
  sizes?: string;
  lazy: boolean;
  children: ReactNode;
}) {
  if (!sources || sources.length === 0) return <>{children}</>;
  return (
    <picture className="met-picture">
      {sources.map((source) => (
        <source
          key={source.type}
          type={source.type}
          srcSet={source.srcset}
          sizes={resolveSizes(sizes ?? source.sizes, lazy)}
        />
      ))}
      {children}
    </picture>
  );
}

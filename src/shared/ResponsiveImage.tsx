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
  lazy,
  children,
}: {
  sources?: ResponsiveSource[];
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
          sizes={resolveSizes(source.sizes, lazy)}
        />
      ))}
      {children}
    </picture>
  );
}

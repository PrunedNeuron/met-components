import type { ReactNode } from "react";
import type { ResponsiveSource } from "./responsiveImage";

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
  children,
}: {
  sources?: ResponsiveSource[];
  /** The `sizes` the `<img>` itself uses (already resolveSizes()d): every source gets the same, so the browser picks one width for all formats. */
  sizes?: string;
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
          sizes={sizes}
        />
      ))}
      {children}
    </picture>
  );
}

import type { CSSProperties } from "react";
import { createElement, useEffect, useRef, useState } from "react";
import { ensureElementsRegistered } from "./elementImporters";

/**
 * A component name + attributes + (optionally) nested children/rich body -
 * structurally identical to `wikiMarkupParser.ts`'s own `ParsedWikiTag`
 * (a `RealElementSpec` is accepted anywhere a `ParsedWikiTag` is - see
 * `Playground.tsx`, which builds its light-DOM children with this same
 * `buildElementTree` rather than a second, hand-duplicated tree-builder),
 * but written out directly by hand here rather than parsed from wiki-markup
 * text - for a live demo whose markup is also shown as its own separate,
 * literal code block (FigureGrid's nested-children form, CaseStudies.mdx),
 * spelling out the same tree twice as a parseable string AND a JS object
 * would be the exact duplication this docs layer tries to avoid.
 */
export type RealElementSpec = {
  /** Bare component name, e.g. "figure-grid", "figure", "carousel-slide" - never the `met-` tag prefix. */
  name: string;
  attrs?: Record<string, string>;
  /**
   * Rich text/HTML body for a "rich" content-model child (e.g. a
   * carousel-slide's caption) - merged into the built element's `caption`
   * attribute, exactly as `syntax/rich.php` compiles a body caption
   * server-side (see that file's own security note: never assigned as
   * live innerHTML here either, for the identical reason).
   */
  body?: string;
  /**
   * Genuine nested flow-content markup (paragraphs, headings, etc.) for a
   * `"flow"`-content-model child (`<met-tab>` - see `tab.contract.ts`) -
   * unlike `body` above, this IS assigned as literal `innerHTML`, since a
   * flow panel's real shape is exactly what `syntax/flow.php` compiles
   * server-side (ordinary HTML elements, not a single attribute value).
   * Safe here specifically because every `RealElementSpec` in this docs
   * layer is hand-authored, trusted Storybook/MDX source - never derived
   * from user input - the same trust boundary `Playground.tsx` already
   * relies on for its own hand-written demo markup.
   */
  html?: string;
  children?: RealElementSpec[];
};

/** Builds one real (but not yet necessarily upgraded) light-DOM element tree from a spec - see `RealElementSpec`'s own comment. */
export function buildElementTree(spec: RealElementSpec): HTMLElement {
  const el = document.createElement(`met-${spec.name}`);
  const attrs = spec.body
    ? { ...(spec.attrs ?? {}), caption: spec.body }
    : (spec.attrs ?? {});
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  if (spec.html !== undefined) el.innerHTML = spec.html;
  for (const child of spec.children ?? []) {
    el.appendChild(buildElementTree(child));
  }
  return el;
}

function collectNames(spec: RealElementSpec, out: Set<string>): Set<string> {
  out.add(spec.name);
  for (const child of spec.children ?? []) collectNames(child, out);
  return out;
}

/**
 * Mounts the REAL, registered custom element tree a `RealElementSpec`
 * describes - not a plain React re-implementation. Every other page in
 * this Storybook renders the plain React component directly (see
 * `preview.tsx`'s own comment on why that's usually fine); this is for the
 * cases where it genuinely isn't - a component that reads its content from
 * real light-DOM children (`FigureGrid`'s nested `<met-figure>` form,
 * `Carousel`'s `<met-carousel-slide>` children) has nothing to show from a
 * bare React render with no Shadow-DOM host at all (see
 * `useFigureChildren`/`useCarouselSlides`'s own comments) - this builds
 * and mounts the real element tree instead, exactly as a real wiki page's
 * DOM would end up shaped, adopting each component's own real CSS into
 * its own real Shadow DOM via `defineMetElement` - no separate preview
 * stylesheet needed (see `preview.tsx`'s own note on why Carousel/
 * CarouselSlide are absent from its plain-React CSS injection list).
 */
export function RealElement({
  spec,
  style,
}: {
  spec: RealElementSpec;
  style?: CSSProperties;
}) {
  const hostRef = useRef<HTMLElement | null>(null);
  const [ready, setReady] = useState(false);

  // Keyed on a stable JSON serialization, not `spec` itself - MDX call
  // sites pass `spec` as an inline object literal, a fresh identity on
  // every render, which would otherwise re-run (and briefly unmount/
  // remount) this real custom element tree every time the surrounding
  // page re-renders for any unrelated reason.
  const specKey = JSON.stringify(spec);

  // biome-ignore lint/correctness/useExhaustiveDependencies: specKey (a stable JSON serialization) is the real reactive dependency, not spec's own object identity - see specKey's own comment.
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    ensureElementsRegistered(Array.from(collectNames(spec, new Set()))).then(
      () => {
        if (!cancelled) setReady(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [specKey]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: specKey (a stable JSON serialization) is the real reactive dependency, not spec's own object identity - see specKey's own comment.
  useEffect(() => {
    if (!ready) return;
    const host = hostRef.current;
    if (!host) return;
    const attrs = spec.attrs ?? {};
    for (const name of host.getAttributeNames()) {
      if (!(name in attrs)) host.removeAttribute(name);
    }
    for (const [name, value] of Object.entries(attrs)) {
      host.setAttribute(name, value);
    }
    host.replaceChildren(...(spec.children ?? []).map(buildElementTree));
  }, [ready, specKey]);

  if (!ready) return null;
  return createElement(`met-${spec.name}`, { ref: hostRef, style });
}

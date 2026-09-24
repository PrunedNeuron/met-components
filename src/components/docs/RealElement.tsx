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

/**
 * Applies a spec's own content (`html`/`children`) onto an already-built
 * element - shared by `buildElementTree` (nested elements) and
 * `RealElement`'s own root-sync effect below, which previously only ever
 * applied `spec.children` and silently dropped a ROOT spec's `html`
 * entirely (concretely reproduced by `Tab.stories.tsx`'s `Default`/
 * `Disabled` stories, which author `html` at the root level and rendered
 * empty as a result). `html` and `children` may combine (html sets initial
 * markup, children append after) - preserved here exactly as it already
 * worked for nested elements.
 */
function applySpecContent(el: HTMLElement, spec: RealElementSpec): void {
  if (spec.html !== undefined) el.innerHTML = spec.html;
  else el.replaceChildren();
  for (const child of spec.children ?? []) {
    el.appendChild(buildElementTree(child));
  }
}

/** Builds one real (but not yet necessarily upgraded) light-DOM element tree from a spec - see `RealElementSpec`'s own comment. */
export function buildElementTree(spec: RealElementSpec): HTMLElement {
  const el = document.createElement(`met-${spec.name}`);
  const attrs = spec.body
    ? { ...(spec.attrs ?? {}), caption: spec.body }
    : (spec.attrs ?? {});
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  applySpecContent(el, spec);
  return el;
}

const MET_TAG_PATTERN = /<met-([a-z][a-z0-9-]*)/g;

/**
 * `spec.html` (a "flow"-content-model child, e.g. `<met-tab>`'s panel
 * body - see `RealElementSpec.html`'s own comment) may itself contain
 * literal nested `<met-*>` tags, not just plain HTML - a real project
 * page's own tab panels routinely do. Those tag names aren't reachable
 * through `spec.children` at all (that's a SEPARATE, structured way of
 * nesting a spec, not how `html` embeds markup), so `collectNames` scans
 * the raw markup for them too - without this, a component embedded only
 * via `html` never gets registered, and silently renders as unenhanced
 * fallback markup instead of the real custom element.
 */
function collectNamesFromHtml(html: string, out: Set<string>): void {
  for (const match of html.matchAll(MET_TAG_PATTERN)) {
    const name = match[1];
    if (name) out.add(name);
  }
}

function collectNames(spec: RealElementSpec, out: Set<string>): Set<string> {
  out.add(spec.name);
  if (spec.html) collectNamesFromHtml(spec.html, out);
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
  /**
   * Applied to the real host element via plain `Object.assign(host.style,
   * style)` (see the effect below), NOT through React's own JSX `style`
   * prop machinery - so, unlike an ordinary React element, a numeric
   * value here is NOT auto-suffixed with `"px"`; give explicit units
   * (`"220px"`, not `220`) for any length-valued property.
   */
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: specKey (a stable JSON serialization) is the real reactive dependency, not spec's own object identity - see specKey's own comment; `style` is read fresh from the closure on every run, deliberately not itself a dependency (a caller passing a fresh inline object literal every render, same as `spec`, would otherwise re-run this for no reason).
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
    // Applied imperatively via `host.style`, not passed through the
    // `createElement(...)` call below as React's own `style` object prop -
    // confirmed empirically that React does NOT reliably translate a
    // `style` object into an actually-applied inline style for a tag name
    // containing a hyphen (any custom element); this is the one part of
    // this component's own render that genuinely needs a real host
    // element to already exist, which is exactly what this effect (running
    // after mount) guarantees.
    //
    // Deliberately does NOT `host.removeAttribute("style")` first - a
    // stale inline style from a PREVIOUS render is already cleared by the
    // "remove any attribute not in this render's own attrs" loop above
    // ("style" is never itself a member of `attrs`). Clearing it again
    // here would also wipe any inline style a custom element's own
    // upgrade/attribute side effects just wrote as part of the
    // `setAttribute` calls immediately above (e.g. `<met-project>`'s own
    // `max-width` -> `--met-project-max-width-attr` sync) - confirmed as a
    // real regression via Project's own `CustomMaxWidth` story, which
    // silently lost its custom width this way.
    if (style) Object.assign(host.style, style);
    applySpecContent(host, spec);
  }, [ready, specKey]);

  if (!ready) return null;
  return createElement(`met-${spec.name}`, { ref: hostRef });
}

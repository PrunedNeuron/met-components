import { projectBodyContract } from "../../contracts/project-body.contract";
import { projectReferencesContract } from "../../contracts/project-references.contract";
import { projectSectionContract } from "../../contracts/project-section.contract";
import {
  defineMetLightElement,
  type LightElementBehavior,
} from "../../custom-elements/defineMetLightElement";
import { readFragmentId } from "../../shared/fragment";
import { addUrlBreaks } from "../../shared/urlBreaks";
import type { ProjectSectionProps } from "./ProjectSection";

/**
 * `<met-project-section>` and its presets `<met-project-body>` /
 * `<met-project-references>` - one light element, three tags (see
 * projectSection.shared.ts). Server HTML (syntax/flow.php) already carries
 * the heading and landmark semantics, so this only:
 *
 * - fills those in when the section was authored as raw HTML instead
 *   (idempotent: an existing `[data-met-section-heading]` is reused);
 * - adds the `collapsible` disclosure button. A collapsed section's
 *   content gets `hidden="until-found"` where supported, so find-in-page
 *   still reaches it (and opens the section), crawlers still index it, and
 *   a link into it opens it too;
 * - adds break opportunities to long bare URLs (shared/urlBreaks.ts).
 */

type SectionHost = HTMLElement & ProjectSectionProps;

const HEADING_SELECTOR = ":scope > [data-met-section-heading]";
const TOGGLE_ATTR = "data-met-section-toggle";
const ANCHOR_ATTR = "data-met-section-anchor";
const HIDDEN_ATTR = "data-met-section-hidden";
const supportsUntilFound =
  typeof HTMLElement !== "undefined" &&
  "onbeforematch" in HTMLElement.prototype;

let uid = 0;

function effectiveKind(host: SectionHost): string {
  return (
    host.kind ??
    (host.localName === "met-project-references" ? "references" : "prose")
  );
}

type HeadingProps = { text: string; level: string };

const headingProps = (host: SectionHost): HeadingProps => ({
  text: host.heading?.trim() ?? "",
  level: host.headingLevel ?? "3",
});

/**
 * The section's heading element: the server's, or one built from the
 * `heading` prop. `previous` holds the props the current heading already
 * shows; a later change to `heading` or `heading-level` updates it in
 * place, keeping its id (and so its deep links).
 */
function ensureHeading(
  host: SectionHost,
  previous: HeadingProps | null,
): HTMLElement | null {
  let heading = host.querySelector<HTMLElement>(HEADING_SELECTOR);
  const { text, level } = headingProps(host);
  if (!heading && text) {
    heading = document.createElement(`h${level}`);
    heading.setAttribute("data-met-section-heading", "");
    heading.textContent = text;
    host.prepend(heading);
  } else if (heading && previous) {
    if (text === "" && previous.text !== "") {
      heading.remove();
      return null;
    }
    if (text !== "" && text !== previous.text) {
      const label =
        heading.querySelector<HTMLElement>(`:scope > [${TOGGLE_ATTR}]`) ??
        heading;
      label.textContent = text;
    }
    if (level !== previous.level) {
      const next = document.createElement(`h${level}`);
      for (const { name, value } of heading.attributes)
        next.setAttribute(name, value);
      next.append(...heading.childNodes);
      heading.replaceWith(next);
      heading = next;
    }
  }
  if (heading && !heading.id) heading.id = `met-section-${++uid}`;
  return heading;
}

const SEMANTIC_ATTRS = ["role", "aria-label", "aria-labelledby"] as const;

const generatedRole = (
  host: SectionHost,
  heading: HTMLElement | null,
): string | null => {
  if (effectiveKind(host) === "references") return "doc-bibliography";
  return heading || host.label?.trim() ? "region" : null;
};

/**
 * The semantic attributes the author wrote: those the section carries
 * before this element first touches it, except values the props produce
 * anyway (the server writes those by the same rules, syntax/flow.php
 * `sectionSemantics`), which keep following the props.
 */
function authoredSemantics(
  host: SectionHost,
  heading: HTMLElement | null,
): Set<string> {
  const generated: Record<string, string | null | undefined> = {
    role: generatedRole(host, heading),
    "aria-label": heading ? null : host.label?.trim(),
    "aria-labelledby": heading?.id,
  };
  return new Set(
    SEMANTIC_ATTRS.filter(
      (name) =>
        host.hasAttribute(name) && host.getAttribute(name) !== generated[name],
    ),
  );
}

/**
 * `fixed`: the author's own semantic attributes (authoredSemantics), never
 * removed or overwritten; an authored name or role suppresses the
 * generated one.
 */
function applySemantics(
  host: SectionHost,
  heading: HTMLElement | null,
  fixed: ReadonlySet<string>,
): void {
  const label = host.label?.trim();
  if (!fixed.has("role")) {
    const role = generatedRole(host, heading);
    if (role) host.setAttribute("role", role);
    else host.removeAttribute("role");
  }
  if (fixed.has("aria-label") || fixed.has("aria-labelledby")) return;
  if (heading) {
    host.setAttribute("aria-labelledby", heading.id);
    host.removeAttribute("aria-label");
  } else if (label) {
    host.setAttribute("aria-label", label);
    host.removeAttribute("aria-labelledby");
  } else {
    host.removeAttribute("aria-label");
    host.removeAttribute("aria-labelledby");
  }
}

function contentChildren(host: HTMLElement, heading: HTMLElement | null) {
  return [...host.children].filter(
    (child): child is HTMLElement =>
      child !== heading && child instanceof HTMLElement,
  );
}

const GLIDE_MS = 260;
const GLIDE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const glides = new WeakMap<HTMLElement, Animation>();

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Opens or closes a collapsible section with a height glide: opening
 * reveals the content as the section grows (and fades it in); closing
 * shrinks the section over its still-visible content and hides it only
 * at the end, so nothing blinks out before the motion. The open state and
 * `aria-expanded` change at once either way. Instant under reduced motion
 * or without the Web Animations API.
 */
function toggleAnimated(section: SectionHost): void {
  const opening = section.open === false;
  glides.get(section)?.cancel();
  if (typeof section.animate !== "function" || prefersReducedMotion()) {
    section.open = opening;
    return;
  }
  const from = section.getBoundingClientRect().height;
  section.open = opening;
  const to = section.getBoundingClientRect().height;
  if (Math.abs(from - to) < 2) return;
  // Closing keeps the content on screen while the section shrinks over
  // it; opening fades it in as the section grows (project.css).
  section.setAttribute(opening ? "data-opening" : "data-closing", "");
  const glide = section.animate(
    [
      { blockSize: `${from}px`, overflowY: "clip" },
      { blockSize: `${to}px`, overflowY: "clip" },
    ],
    { duration: GLIDE_MS, easing: GLIDE_EASING },
  );
  glides.set(section, glide);
  const done = () => {
    section.removeAttribute("data-closing");
    section.removeAttribute("data-opening");
    if (glides.get(section) === glide) glides.delete(section);
  };
  glide.addEventListener("finish", done);
  glide.addEventListener("cancel", done);
}

/**
 * The `anchor` permalink: a `#` link to the heading's own id, appended to
 * the heading (after the collapse toggle, never inside it). Removed again
 * when `anchor` is turned off or the heading has no id.
 */
function syncAnchor(heading: HTMLElement | null, wanted: boolean): void {
  const existing = heading?.querySelector<HTMLAnchorElement>(
    `:scope > a[${ANCHOR_ATTR}]`,
  );
  const id = heading?.id ?? "";
  if (!heading || !wanted || id === "") {
    existing?.remove();
    return;
  }
  const link = existing ?? document.createElement("a");
  link.setAttribute(ANCHOR_ATTR, "");
  link.href = `#${encodeURIComponent(id)}`;
  const text = (heading.textContent ?? "").replace(/#\s*$/, "").trim();
  link.setAttribute("aria-label", `Link to this section: ${text}`);
  link.textContent = "#";
  if (!existing) heading.append(link);
}

function sectionBehavior(host: HTMLElement): LightElementBehavior {
  const section = host as SectionHost;
  let toggle: HTMLButtonElement | null = null;
  let fixedSemantics: Set<string> | null = null;
  let shownHeading: HeadingProps | null = null;

  const setChildrenHidden = (heading: HTMLElement | null, hide: boolean) => {
    for (const child of contentChildren(section, heading)) {
      if (hide) {
        if (child.hidden && !child.hasAttribute(HIDDEN_ATTR)) continue;
        child.setAttribute(HIDDEN_ATTR, "");
        if (supportsUntilFound) child.setAttribute("hidden", "until-found");
        else child.hidden = true;
      } else if (child.hasAttribute(HIDDEN_ATTR)) {
        child.removeAttribute(HIDDEN_ATTR);
        child.removeAttribute("hidden");
      }
    }
  };

  const expand = () => {
    if (section.open === false) section.open = true;
  };

  // A find-in-page match or a deep link into collapsed content opens it.
  const onBeforeMatch = () => expand();
  const onHashChange = () => {
    const id = readFragmentId();
    const target = id ? document.getElementById(id) : null;
    if (target && target !== section && section.contains(target)) expand();
  };

  const removeToggle = (heading: HTMLElement | null) => {
    if (!toggle) return;
    toggle.replaceWith(...toggle.childNodes);
    toggle = null;
    setChildrenHidden(heading, false);
    section.removeAttribute("data-collapsed");
  };

  const update = () => {
    const heading = ensureHeading(section, shownHeading);
    shownHeading = headingProps(section);
    fixedSemantics ??= authoredSemantics(section, heading);
    applySemantics(section, heading, fixedSemantics);
    // The permalink follows the toggle: building the toggle moves every
    // heading child into the button, so take the link out first.
    syncAnchor(heading, false);
    syncToggle(heading);
    syncAnchor(heading, section.anchor === true);
  };

  const syncToggle = (heading: HTMLElement | null) => {
    const collapsible = section.collapsible === true && heading !== null;
    if (!collapsible) {
      removeToggle(heading);
      return;
    }
    if (!toggle && heading) {
      toggle = document.createElement("button");
      toggle.type = "button";
      toggle.setAttribute(TOGGLE_ATTR, "");
      toggle.append(...heading.childNodes);
      heading.append(toggle);
      toggle.addEventListener("click", () => toggleAnimated(section));
    }
    const open = section.open !== false;
    toggle?.setAttribute("aria-expanded", String(open));
    section.toggleAttribute("data-collapsed", !open);
    setChildrenHidden(heading, !open);
  };

  return {
    connected: () => {
      queueMicrotask(() => {
        addUrlBreaks(section);
        update();
        onHashChange();
      });
      section.addEventListener("beforematch", onBeforeMatch);
      window.addEventListener("hashchange", onHashChange);
    },
    disconnected: () => {
      section.removeEventListener("beforematch", onBeforeMatch);
      window.removeEventListener("hashchange", onHashChange);
    },
    update: () => {
      if (section.isConnected) update();
    },
  };
}

for (const contract of [
  projectSectionContract,
  projectBodyContract,
  projectReferencesContract,
]) {
  defineMetLightElement(contract, sectionBehavior);
}

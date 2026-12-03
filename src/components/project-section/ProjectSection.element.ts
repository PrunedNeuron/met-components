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

function ensureHeading(host: SectionHost): HTMLElement | null {
  let heading = host.querySelector<HTMLElement>(HEADING_SELECTOR);
  const text = host.heading?.trim();
  if (!heading && text) {
    const level = host.headingLevel ?? "3";
    heading = document.createElement(`h${level}`);
    heading.setAttribute("data-met-section-heading", "");
    heading.textContent = text;
    host.prepend(heading);
  }
  if (heading && !heading.id) heading.id = `met-section-${++uid}`;
  return heading;
}

const SEMANTIC_ATTRS = ["role", "aria-label", "aria-labelledby"] as const;

/**
 * `fixed`: the semantic attributes the section already carried before this
 * element first touched it - authored, or written by the server with the
 * same rules (syntax/flow.php `sectionSemantics`). Those are never removed
 * or overwritten; an authored name or role suppresses the generated one.
 */
function applySemantics(
  host: SectionHost,
  heading: HTMLElement | null,
  fixed: ReadonlySet<string>,
): void {
  const references = effectiveKind(host) === "references";
  const label = host.label?.trim();
  if (!fixed.has("role")) {
    if (references) host.setAttribute("role", "doc-bibliography");
    else if (heading || label) host.setAttribute("role", "region");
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

function sectionBehavior(host: HTMLElement): LightElementBehavior {
  const section = host as SectionHost;
  let toggle: HTMLButtonElement | null = null;
  let fixedSemantics: Set<string> | null = null;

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
    fixedSemantics ??= new Set(
      SEMANTIC_ATTRS.filter((name) => section.hasAttribute(name)),
    );
    const heading = ensureHeading(section);
    applySemantics(section, heading, fixedSemantics);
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
      toggle.addEventListener("click", () => {
        section.open = section.open === false;
      });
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

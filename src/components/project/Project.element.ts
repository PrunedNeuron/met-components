import {
  projectContract,
  projectPreset,
} from "../../contracts/project.contract";
import { defineMetLightElement } from "../../custom-elements/defineMetLightElement";
import { toMaxWidth } from "../../shared/cssLength";
import { addUrlBreaks } from "../../shared/urlBreaks";

/**
 * `<met-project>` - a light element (no shadow root): it wraps the whole
 * authored project page, which must stay part of the rendered tree before
 * and after upgrade. Every enum prop is plain attribute-selector CSS in
 * dokuwiki-plugin/metcomponents/inc/project.css and works before this
 * registers; the only JS-side effect is `maxWidth`.
 *
 * `maxWidth` is free-form (pixels for a bare number, or any CSS length /
 * `min()`-style expression), which CSS can't read from an attribute, so
 * it is mirrored into the PRIVATE `--met-project-max-width-attr` inline
 * custom property. project.css reads the public `--met-project-max-width`
 * first, so an author's own stylesheet override always outranks the prop.
 * The property stays a `number` for a bare number (backward compatible
 * with the original numeric prop) and a trimmed string for a CSS length.
 */
const MAX_WIDTH_CSS_PROPERTY = "--met-project-max-width-attr";

function parseMaxWidth(raw: string | null): number | string | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return toMaxWidth(trimmed) !== null ? trimmed : undefined;
}

/**
 * Expands `preset` into its attributes for raw-HTML authoring (DokuWiki
 * pages arrive already expanded by the server) - only attributes the
 * author didn't set, so an explicit prop always wins. The sections and
 * child defaults of the `report` presets are the server's alone.
 */
function expandPreset(host: HTMLElement): void {
  const preset = projectPreset(host.getAttribute("preset"));
  if (!preset) return;
  for (const [name, value] of Object.entries(preset.attributes)) {
    if (!host.hasAttribute(name)) host.setAttribute(name, value);
  }
}

function syncMaxWidth(host: HTMLElement): void {
  const resolved = toMaxWidth(
    (host as HTMLElement & { maxWidth?: number | string }).maxWidth,
  );
  if (resolved !== null)
    host.style.setProperty(MAX_WIDTH_CSS_PROPERTY, resolved);
  else host.style.removeProperty(MAX_WIDTH_CSS_PROPERTY);
}

defineMetLightElement(
  projectContract,
  (host) => {
    // Synced from construction too (not only once connected), so a
    // detached element already carries its width. Only writes when an
    // authored `max-width` exists, so `createElement()` stays attribute-free.
    syncMaxWidth(host);
    return {
      // Long bare URLs anywhere in the page get invisible break
      // opportunities (shared/urlBreaks.ts) - after the current parse chunk.
      connected: () => {
        expandPreset(host);
        queueMicrotask(() => addUrlBreaks(host));
      },
      update: () => syncMaxWidth(host),
      attributeChanged: () => syncMaxWidth(host),
    };
  },
  {
    maxWidth: {
      parse: parseMaxWidth,
      coerce: (assigned) => {
        if (assigned === undefined || assigned === null) return undefined;
        if (typeof assigned === "number")
          return Number.isFinite(assigned) ? assigned : undefined;
        return parseMaxWidth(String(assigned));
      },
      stringify: (value) => (value === undefined ? null : String(value)),
    },
  },
);

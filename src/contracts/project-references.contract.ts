import { defineProjectSectionContract } from "./projectSection.shared";

/**
 * `<met-project-references>` - `<met-project-section>` preset to
 * `kind="references"`: the reference list of a project page. It wraps
 * EITHER an ordinary DokuWiki bullet list of references OR a
 * `<met-bibliography>` of `<met-reference>` entries and styles both
 * identically (the inherited font-size/line-height/wrapping cross into the
 * bibliography's shadow root), so a page can migrate from the plain list
 * to the scholarly bibliography later with no visual change. Never
 * justified, and long DOIs and URLs always wrap.
 */
export const projectReferencesContract = defineProjectSectionContract({
  name: "project-references",
  defaultKind: "references",
});

import { defineProjectSectionContract } from "./projectSection.shared";

/**
 * The canonical machine-readable contract for `<met-project-section>` - one
 * section of a project page: its running prose, a reference list, a
 * key-findings summary, notes, an aside or an appendix (`kind`). Admits
 * any DokuWiki markup and any met-component, and makes that content
 * behave well at every screen size. A light element (no Shadow DOM):
 * its rules live in inc/project.css and inc/text.css and work before
 * JavaScript runs; its optional heading and landmark role are rendered on
 * the server (syntax/flow.php).
 *
 * `<met-project-body>` and `<met-project-references>` are the same element
 * with `kind` preset (see projectSection.shared.ts).
 */
export const projectSectionContract = defineProjectSectionContract({
  name: "project-section",
  defaultKind: "prose",
});

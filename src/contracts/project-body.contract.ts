import { defineProjectSectionContract } from "./projectSection.shared";

/**
 * `<met-project-body>` - `<met-project-section>` preset to `kind="prose"`:
 * the main prose region of a project page. Identical element, props and
 * styling (see projectSection.shared.ts and project-section.contract.ts);
 * kept as its own tag so existing `<met project-body>` pages keep working.
 */
export const projectBodyContract = defineProjectSectionContract({
  name: "project-body",
  defaultKind: "prose",
});

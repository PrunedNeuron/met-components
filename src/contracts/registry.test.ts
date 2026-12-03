import { describe, expect, it } from "vitest";
import { bibliographyContract } from "./bibliography.contract";
import { cardContract } from "./card.contract";
import { cardGridContract } from "./card-grid.contract";
import { cardSectionContract } from "./card-section.contract";
import { carouselContract } from "./carousel.contract";
import { carouselSlideContract } from "./carousel-slide.contract";
import { citeContract } from "./cite.contract";
import { figureContract } from "./figure.contract";
import { figureGridContract } from "./figure-grid.contract";
import { heroContract } from "./hero.contract";
import { logoContract } from "./logo.contract";
import { logoGridContract } from "./logo-grid.contract";
import { mathContract } from "./math.contract";
import { projectContract } from "./project.contract";
import { projectBodyContract } from "./project-body.contract";
import { projectHeaderContract } from "./project-header.contract";
import { projectReferencesContract } from "./project-references.contract";
import { projectSectionContract } from "./project-section.contract";
import { referenceContract } from "./reference.contract";
import { componentContracts } from "./registry";
import { sectionContract } from "./section.contract";
import { seoContract } from "./seo.contract";
import { tabContract } from "./tab.contract";
import { tabsContract } from "./tabs.contract";
import { textContract } from "./text.contract";
import { xrefContract } from "./xref.contract";

describe("componentContracts registry", () => {
  it("lists every known component contract exactly once", () => {
    expect(componentContracts).toHaveLength(31);
    const names = componentContracts.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("includes every current public component contract", () => {
    const names = componentContracts.map((c) => c.name);
    expect(names).toContain(figureContract.name);
    expect(names).toContain(figureGridContract.name);
    expect(names).toContain(mathContract.name);
    expect(names).toContain(carouselContract.name);
    expect(names).toContain(carouselSlideContract.name);
    expect(names).toContain(tabsContract.name);
    expect(names).toContain(tabContract.name);
    expect(names).toContain(textContract.name);
    expect(names).toContain(projectContract.name);
    expect(names).toContain(projectHeaderContract.name);
    expect(names).toContain(projectBodyContract.name);
    expect(names).toContain(projectReferencesContract.name);
    expect(names).toContain(projectSectionContract.name);
    expect(names).toContain(citeContract.name);
    expect(names).toContain(bibliographyContract.name);
    expect(names).toContain(referenceContract.name);
    expect(names).toContain(xrefContract.name);
    expect(names).toContain(heroContract.name);
    expect(names).toContain(logoGridContract.name);
    expect(names).toContain(logoContract.name);
    expect(names).toContain(sectionContract.name);
    expect(names).toContain(seoContract.name);
    expect(names).toContain(cardGridContract.name);
    expect(names).toContain(cardContract.name);
    expect(names).toContain(cardSectionContract.name);
  });

  it("every entry has a `name`, `tag`, and `props` - what every generator consuming this list actually reads", () => {
    for (const contract of componentContracts) {
      expect(typeof contract.name).toBe("string");
      expect(contract.tag).toMatch(/^met-/);
      expect(typeof contract.props).toBe("object");
    }
  });
});

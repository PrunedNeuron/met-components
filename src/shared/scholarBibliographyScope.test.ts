import { afterEach, describe, expect, it } from "vitest";
import {
  isCitationPreviewEnabled,
  resolveControllingBibliography,
  resolveXrefPreviewEnabled,
} from "./scholarBibliographyScope";

afterEach(() => {
  document.body.replaceChildren();
});

// isCitationPreviewEnabled reads through scholarRegistry.ts's own
// getReferenceElement, whose <met-reference> map is kept in sync by a
// debounced (queueMicrotask) MutationObserver, not updated synchronously
// on DOM mutation - a freshly-appended reference needs one flush before
// the registry actually knows about it, same as scholarRegistry.test.ts's
// own identical helper.
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function reference(id: string, bibliography?: Element): HTMLElement {
  const el = document.createElement("met-reference");
  el.id = id;
  (bibliography ?? document.body).appendChild(el);
  return el;
}

function bibliography(previews?: boolean): HTMLElement {
  const el = document.createElement("met-bibliography");
  if (previews !== undefined)
    el.dataset.metBibliographyPreviews = String(previews);
  document.body.appendChild(el);
  return el;
}

describe("isCitationPreviewEnabled", () => {
  it("defaults to enabled for a reference with no bibliography parent", async () => {
    reference("ref-standalone");
    await flush();
    expect(isCitationPreviewEnabled("ref-standalone")).toBe(true);
  });

  it("defaults to enabled when the owning bibliography sets no previews dataset at all", async () => {
    const bib = bibliography();
    reference("ref-default", bib);
    await flush();
    expect(isCitationPreviewEnabled("ref-default")).toBe(true);
  });

  it("reflects the owning bibliography's previews=false", async () => {
    const bib = bibliography(false);
    reference("ref-off", bib);
    await flush();
    expect(isCitationPreviewEnabled("ref-off")).toBe(false);
  });

  it("reflects the owning bibliography's previews=true explicitly", async () => {
    const bib = bibliography(true);
    reference("ref-on", bib);
    await flush();
    expect(isCitationPreviewEnabled("ref-on")).toBe(true);
  });

  it("returns true for an id that resolves to no reference at all", () => {
    expect(isCitationPreviewEnabled("does-not-exist")).toBe(true);
  });
});

describe("resolveControllingBibliography / resolveXrefPreviewEnabled", () => {
  it("resolves undefined (previews default to enabled) when no bibliography is present on the page", () => {
    const host = document.createElement("met-xref");
    document.body.appendChild(host);
    expect(resolveControllingBibliography(host)).toBeUndefined();
    expect(resolveXrefPreviewEnabled(host)).toBe(true);
  });

  it("resolves the single bibliography sharing the document when only one exists", () => {
    const section = document.createElement("section");
    document.body.appendChild(section);
    const host = document.createElement("met-xref");
    section.appendChild(host);
    const bib = bibliography(false);
    document.body.appendChild(bib);

    expect(resolveControllingBibliography(host)).toBe(bib);
    expect(resolveXrefPreviewEnabled(host)).toBe(false);
  });

  it("multiple local bibliographies/scopes on one page do not interfere with each other", () => {
    // Two independent local scopes (e.g. two tab panels), each with its
    // own xref and its own bibliography with a DIFFERENT previews
    // setting - the deepest-common-ancestor resolution must pick each
    // xref's own scope's bibliography, never the other one's.
    const scopeA = document.createElement("section");
    const xrefA = document.createElement("met-xref");
    scopeA.appendChild(xrefA);
    const bibA = document.createElement("met-bibliography");
    bibA.dataset.metBibliographyPreviews = "false";
    scopeA.appendChild(bibA);
    document.body.appendChild(scopeA);

    const scopeB = document.createElement("section");
    const xrefB = document.createElement("met-xref");
    scopeB.appendChild(xrefB);
    const bibB = document.createElement("met-bibliography");
    bibB.dataset.metBibliographyPreviews = "true";
    scopeB.appendChild(bibB);
    document.body.appendChild(scopeB);

    expect(resolveControllingBibliography(xrefA)).toBe(bibA);
    expect(resolveControllingBibliography(xrefB)).toBe(bibB);
    expect(resolveXrefPreviewEnabled(xrefA)).toBe(false);
    expect(resolveXrefPreviewEnabled(xrefB)).toBe(true);
  });

  it("two equally-local bibliographies tie for the deepest common ancestor and resolve as unresolved (undefined), never by document order", () => {
    // Two sibling bibliographies directly under the same parent as the
    // xref - both share exactly the same (parent) nearest common
    // ancestor with the xref, so neither is more "local" than the other.
    const parent = document.createElement("section");
    const host = document.createElement("met-xref");
    const bibFirst = document.createElement("met-bibliography");
    bibFirst.dataset.metBibliographyPreviews = "false";
    const bibSecond = document.createElement("met-bibliography");
    bibSecond.dataset.metBibliographyPreviews = "false";
    parent.append(host, bibFirst, bibSecond);
    document.body.appendChild(parent);

    expect(resolveControllingBibliography(host)).toBeUndefined();
  });

  it("an unresolved (tied) scope keeps previews enabled regardless of what the tied bibliographies themselves are set to", () => {
    const parent = document.createElement("section");
    const host = document.createElement("met-xref");
    const bibOff1 = document.createElement("met-bibliography");
    bibOff1.dataset.metBibliographyPreviews = "false";
    const bibOff2 = document.createElement("met-bibliography");
    bibOff2.dataset.metBibliographyPreviews = "false";
    parent.append(host, bibOff1, bibOff2);
    document.body.appendChild(parent);

    // Both tied bibliographies say previews=false, yet the xref's own
    // scope is genuinely ambiguous - it must NOT silently inherit either
    // one's setting, and instead falls back to the shared safe default.
    expect(resolveXrefPreviewEnabled(host)).toBe(true);
  });

  it("a uniquely-deepest bibliography still resolves normally even when other, less-local bibliographies also exist on the page", () => {
    const outer = document.createElement("main");
    const farBib = document.createElement("met-bibliography");
    farBib.dataset.metBibliographyPreviews = "false";
    outer.appendChild(farBib);

    const scope = document.createElement("section");
    const host = document.createElement("met-xref");
    const nearBib = document.createElement("met-bibliography");
    nearBib.dataset.metBibliographyPreviews = "true";
    scope.append(host, nearBib);
    outer.appendChild(scope);
    document.body.appendChild(outer);

    expect(resolveControllingBibliography(host)).toBe(nearBib);
    expect(resolveXrefPreviewEnabled(host)).toBe(true);
  });
});

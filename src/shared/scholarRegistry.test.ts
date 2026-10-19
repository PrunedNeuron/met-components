import { afterEach, describe, expect, it } from "vitest";
import { FIGURE_STATE_CHANGE_EVENT } from "./figureEvents";
import {
  getReferenceMetadata,
  getScholarFigureVersion,
  getScholarRegistryVersion,
  subscribeScholarRegistry,
} from "./scholarRegistry";

afterEach(() => {
  document.body.replaceChildren();
});

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("scholarRegistry mutation scoping", () => {
  it("ignores an unrelated document mutation elsewhere on the page", async () => {
    const unsubscribe = subscribeScholarRegistry(() => {});
    const versionBefore = getScholarRegistryVersion();

    const unrelated = document.createElement("div");
    document.body.append(unrelated);
    unrelated.textContent = "unrelated live content";
    unrelated.append(document.createElement("span"));

    await flush();
    expect(getScholarRegistryVersion()).toBe(versionBefore);

    unsubscribe();
  });

  it("resyncs when a scholarly element is added or edited", async () => {
    const unsubscribe = subscribeScholarRegistry(() => {});
    const versionBefore = getScholarRegistryVersion();

    const reference = document.createElement("met-reference");
    reference.id = "ref-scoping-test";
    document.body.append(reference);

    await flush();
    expect(getScholarRegistryVersion()).toBeGreaterThan(versionBefore);

    unsubscribe();
  });

  it("ignores a watched-attribute-name mutation on an unrelated element, but resyncs the same attribute on a scholarly element", async () => {
    const unsubscribe = subscribeScholarRegistry(() => {});

    // "id"/"title"/"src" are all in the registry's own attributeFilter -
    // this proves that alone is no longer enough to trigger a resync.
    const unrelated = document.createElement("div");
    unrelated.id = "unrelated-before";
    document.body.append(unrelated);
    await flush();
    const versionAfterAdd = getScholarRegistryVersion();

    unrelated.id = "unrelated-after";
    unrelated.setAttribute("title", "some unrelated title");
    unrelated.setAttribute("src", "some-unrelated-src.png");
    await flush();
    expect(getScholarRegistryVersion()).toBe(versionAfterAdd);

    const reference = document.createElement("met-reference");
    reference.id = "ref-attr-scoping-test";
    document.body.append(reference);
    await flush();
    const versionAfterReferenceAdd = getScholarRegistryVersion();
    expect(versionAfterReferenceAdd).toBeGreaterThan(versionAfterAdd);

    reference.setAttribute("year", "2024");
    await flush();
    expect(getScholarRegistryVersion()).toBeGreaterThan(
      versionAfterReferenceAdd,
    );

    unsubscribe();
  });
});

describe("scholarRegistry work avoidance", () => {
  it("ignores content added to an ancestor of scholarly elements", async () => {
    const cite = document.createElement("met-cite");
    cite.setAttribute("ref", "r1");
    document.body.append(cite);
    const unsubscribe = subscribeScholarRegistry(() => {});
    await flush();
    const versionBefore = getScholarRegistryVersion();

    document.body.append(document.createElement("span"));
    await flush();
    expect(getScholarRegistryVersion()).toBe(versionBefore);
    unsubscribe();
  });

  it("figure state changes notify figure subscribers only, batched per task", async () => {
    const unsubscribe = subscribeScholarRegistry(() => {});
    await flush();
    const versionBefore = getScholarRegistryVersion();
    const figureBefore = getScholarFigureVersion();

    const figure = document.createElement("met-figure");
    document.body.append(figure);
    await flush();
    const afterInsert = getScholarRegistryVersion();
    for (let i = 0; i < 5; i++) {
      figure.dispatchEvent(
        new CustomEvent(FIGURE_STATE_CHANGE_EVENT, {
          bubbles: true,
          composed: true,
        }),
      );
    }
    await flush();
    expect(afterInsert).toBeGreaterThan(versionBefore);
    expect(getScholarRegistryVersion()).toBe(afterInsert);
    expect(getScholarFigureVersion()).toBe(figureBefore + 1);
    unsubscribe();
  });

  it("shares one metadata object per reference until the registry changes", async () => {
    const reference = document.createElement("met-reference");
    reference.id = "ref-meta-cache";
    reference.setAttribute("publication-title", "First");
    document.body.append(reference);
    const unsubscribe = subscribeScholarRegistry(() => {});
    await flush();
    const first = getReferenceMetadata("ref-meta-cache");
    expect(getReferenceMetadata("ref-meta-cache")).toBe(first);

    reference.setAttribute("publication-title", "Second");
    await flush();
    const second = getReferenceMetadata("ref-meta-cache");
    expect(second).not.toBe(first);
    expect(second?.title).toBe("Second");
    unsubscribe();
  });
});

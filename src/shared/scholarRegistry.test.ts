import { afterEach, describe, expect, it } from "vitest";
import {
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

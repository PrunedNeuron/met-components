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
});

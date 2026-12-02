import { afterEach, describe, expect, it } from "vitest";
import {
  containingTabs,
  fragmentFor,
  owningTabOf,
  readFragmentId,
  writeFragment,
} from "./fragment";

afterEach(() => {
  history.replaceState(null, "", window.location.pathname);
  document.body.replaceChildren();
});

describe("fragment helpers", () => {
  it("reads a decoded id and tolerates malformed escapes", () => {
    history.replaceState(null, "", "#caf%C3%A9");
    expect(readFragmentId()).toBe("café");
    history.replaceState(null, "", "#bad%E0%A4%A");
    expect(readFragmentId()).toBe("bad%E0%A4%A");
    history.replaceState(null, "", window.location.pathname);
    expect(readFragmentId()).toBe("");
  });

  it("encodes on write and never pushes an unchanged fragment", () => {
    const before = history.length;
    writeFragment("a b", "push");
    expect(window.location.hash).toBe(fragmentFor("a b"));
    expect(readFragmentId()).toBe("a b");
    writeFragment("a b", "push");
    expect(history.length).toBe(before + 1);
    writeFragment("c");
    expect(history.length).toBe(before + 1);
  });

  it("finds containing and owning tabs across nested tab sets", () => {
    document.body.innerHTML = `
      <met-tabs id="outer"><met-tab id="o1">
        <met-tabs id="inner"><met-tab id="i1"><p id="t">x</p></met-tab></met-tabs>
      </met-tab></met-tabs>`;
    const target = document.getElementById("t") as HTMLElement;
    expect(containingTabs(target).map(({ tab }) => tab.id)).toEqual([
      "o1",
      "i1",
    ]);
    const outer = document.getElementById("outer") as HTMLElement;
    expect(owningTabOf(target, outer)?.id).toBe("o1");
    expect(owningTabOf(document.body, outer)).toBeUndefined();
  });
});

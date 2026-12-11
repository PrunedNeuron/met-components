import { describe, expect, it } from "vitest";
import { buildBodyModel } from "./referenceBody";
import { styledBodySegments } from "./referenceStyledBody";

const TEXT =
  "Doe, J., 2020: A study of rain. A Journal, 1, 2-3. Data on request.";
const RECORD = {
  id: "x",
  title: "A study of rain",
  containerTitle: "A Journal",
  type: "article",
};

describe("styledBodySegments", () => {
  it("styles the located journal in place and keeps the rest as written", () => {
    expect(
      styledBodySegments(buildBodyModel([{ text: TEXT }]), RECORD),
    ).toEqual([
      { kind: "text", value: "Doe, J., 2020: A study of rain. " },
      { kind: "emphasis", tag: "i", value: "A Journal" },
      { kind: "text", value: ", 1, 2-3. Data on request." },
    ]);
  });

  it("follows container-style and title-style", () => {
    const segments = styledBodySegments(
      buildBodyModel([{ text: TEXT }]),
      RECORD,
      { containerStyle: "bold", titleStyle: "quoted" },
    );
    expect(segments).toEqual([
      { kind: "text", value: "Doe, J., 2020: “A study of rain”. " },
      { kind: "emphasis", tag: "b", value: "A Journal" },
      { kind: "text", value: ", 1, 2-3. Data on request." },
    ]);
  });

  it("removes authored italics when the style is plain", () => {
    const body = buildBodyModel([
      { text: "Doe, J., 2020: A study of rain. " },
      { text: "A Journal", kind: "i" },
      { text: ", 1, 2-3. Data on request." },
    ]);
    expect(
      styledBodySegments(body, RECORD, { containerStyle: "plain" }),
    ).toEqual([{ kind: "text", value: TEXT }]);
  });

  it("keeps authored links and other emphasis", () => {
    const body = buildBodyModel([
      { text: "Doe, J., 2020: A study of rain. A Journal, 1, 2-3, " },
      { text: "data", href: "https://example.org/data" },
      { text: ". " },
      { text: "Note", kind: "b" },
      { text: "." },
    ]);
    expect(styledBodySegments(body, RECORD)).toEqual([
      { kind: "text", value: "Doe, J., 2020: A study of rain. " },
      { kind: "emphasis", tag: "i", value: "A Journal" },
      { kind: "text", value: ", 1, 2-3, " },
      { kind: "link", value: "data", href: "https://example.org/data" },
      { kind: "text", value: ". " },
      { kind: "emphasis", tag: "b", value: "Note" },
      { kind: "text", value: "." },
    ]);
  });

  it("does not add quotes the text already has", () => {
    const body = buildBodyModel([
      { text: "Doe, J., 2020: “A study of rain.” A Journal, 1." },
    ]);
    expect(
      styledBodySegments(body, RECORD, { titleStyle: "quoted" })?.[0],
    ).toEqual({ kind: "text", value: "Doe, J., 2020: “A study of rain.” " });
  });

  it("leaves a field inside a link unstyled", () => {
    const body = buildBodyModel([
      { text: "Doe, J., 2020: A study of rain. " },
      { text: "A Journal", href: "https://example.org/j" },
      { text: ", 1. Note." },
    ]);
    expect(styledBodySegments(body, RECORD)).toBeNull();
  });

  it("is null when nothing changes or the body cannot be carried", () => {
    expect(
      styledBodySegments(buildBodyModel([{ text: TEXT }]), { id: "x" }),
    ).toBeNull();
    const sub = buildBodyModel([
      { text: "Doe, J., 2020: H" },
      { text: "2", kind: "sub" },
      { text: "O. A Journal, 1." },
    ]);
    expect(styledBodySegments(sub, RECORD)).toBeNull();
  });
});

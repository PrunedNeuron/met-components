import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as pipeline from "../model/pipeline";
import { useBuilderState } from "./useBuilderState";

vi.mock("../model/pipeline", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../model/pipeline")>();
  return { ...actual, renderDocument: vi.fn(actual.renderDocument) };
});

const MARKUP = '<met figure src="a.png" caption="x">';

describe("useBuilderState recompilation", () => {
  it("keeps edit callbacks current across batched edits and source replacement", () => {
    const { result } = renderHook(() =>
      useBuilderState(MARKUP, null, "figure"),
    );
    const { ops } = result.current;
    const path = result.current.state.selected;
    if (!path) throw new Error("Expected the figure to be selected");

    act(() => {
      ops.setAttr(path, "title", "Updated title");
      ops.setAttr(path, "alt", "Updated alt");
    });
    expect(result.current.outputs.html).toContain('title="Updated title"');
    expect(result.current.outputs.html).toContain('alt="Updated alt"');

    act(() => {
      result.current.actions.editSource('<met figure src="replacement.png">');
    });
    act(() => ops.setAttr(path, "caption", "After replacement"));
    expect(result.current.outputs.html).toContain('src="replacement.png"');
    expect(result.current.outputs.html).toContain("After replacement");
    expect(result.current.outputs.html).not.toContain("Updated title");
  });

  it("does not recompile while the source text does not parse, and keeps the last valid output", () => {
    const render = vi.mocked(pipeline.renderDocument);
    const { result } = renderHook(() =>
      useBuilderState(MARKUP, null, "figure"),
    );
    const firstHtml = result.current.outputs.html;

    act(() => result.current.actions.editSource(MARKUP));
    const afterCanonicalSwitch = render.mock.calls.length;

    act(() =>
      result.current.actions.editSource('<met figure src="a.png caption="x">'),
    );
    act(() =>
      result.current.actions.editSource('<met figure src="a.png" caption="x'),
    );
    expect(result.current.state.sourceDiagnostics.length).toBeGreaterThan(0);
    expect(render.mock.calls.length).toBe(afterCanonicalSwitch);
    expect(result.current.outputs.html).toBe(firstHtml);

    // Fixing the text back to the same document reuses it as well.
    const doc = result.current.state.doc;
    act(() => result.current.actions.editSource(MARKUP));
    expect(result.current.state.doc).toBe(doc);
    expect(result.current.state.sourceDiagnostics).toEqual([]);
    expect(render.mock.calls.length).toBe(afterCanonicalSwitch);

    // A real change recompiles, once.
    act(() =>
      result.current.actions.editSource('<met figure src="b.png" caption="x">'),
    );
    expect(render.mock.calls.length).toBe(afterCanonicalSwitch + 1);
    expect(result.current.outputs.html).toContain("b.png");
    expect(result.current.state.source).toBe(
      '<met figure src="b.png" caption="x">',
    );
  });
});

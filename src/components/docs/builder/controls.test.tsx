import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  DESCRIPTORS,
  descriptor,
  type ResolvedProp,
  resolvedProps,
} from "../descriptors";
import { componentInfo } from "../model/contractIndex";
import { firstPathOf, nodeAt, setAttr } from "../model/edit";
import { renderDocument } from "../model/pipeline";
import { PropControls } from "./PropControls";
import { componentMeta, exampleStory } from "./stories";
import { parseOrThrow } from "./useBuilderState";

/**
 * Every control of every component does something: operating the builder's
 * widget, or changing the story's arg, changes the generated code. Run over
 * the contracts, so a prop added later is covered without a test of its own.
 */

vi.mock("../elementImporters", () => ({
  ensureElementsRegistered: () => Promise.resolve(),
}));

/** Page metadata: the plugin turns it into `<head>` tags, never into HTML here. */
const NO_HTML = new Set(["seo"]);

const components = Object.values(DESCRIPTORS).filter(
  (d) => !componentInfo(d.name)?.partOf,
);

/** Everything a reader can do to one prop's widget, one operation each. */
function operations(p: ResolvedProp): ((field: HTMLElement) => void)[] {
  const type = (role: string, value: string) => (field: HTMLElement) =>
    fireEvent.change(within(field).getAllByRole(role)[0] as HTMLElement, {
      target: { value },
    });
  const press = (name: string) => (field: HTMLElement) =>
    fireEvent.click(within(field).getByRole("button", { name }));
  const values = (p.entry.values ?? []).map(String);
  if (p.control.type === "json")
    return [type("textbox", '{"variant":"card","shadow":"large"}')];
  if (p.control.type === "imageList") return [press("Add image")];
  if (p.control.type === "tokens")
    return p.control.options.map((option) => press(option));
  if (p.control.type === "color") return [type("textbox", "#123456")];
  switch (p.entry.kind) {
    case "boolean":
      return [press("On"), press("Off")];
    case "enum":
      return values.map((v) =>
        values.length <= 4 ? press(v) : type("combobox", v),
      );
    case "number": {
      const { min = 1, max = 100 } = p.entry;
      return [min, Math.min(min + 1, max), max].map((v) =>
        type("spinbutton", String(v)),
      );
    }
    case "numberOrAuto":
      return [press("auto"), type("textbox", "3")];
    default:
      return [
        type(
          "textbox",
          p.entry.security.endsWith("-url")
            ? "https://example.org/changed.png"
            : "changed",
        ),
      ];
  }
}

/** The values a story's control can set. */
function argValues(p: ResolvedProp): unknown[] {
  switch (p.entry.kind) {
    case "enum":
      return [...(p.entry.values ?? [])];
    case "boolean":
      return [true, false];
    case "json":
      return [[{ src: "changed.png", alt: "" }]];
    case "number":
    case "numberOrAuto":
      return [p.entry.min ?? 3, (p.entry.min ?? 3) + 1];
    default:
      return ["https://example.org/changed.png"];
  }
}

describe.each(components.map((d) => [d.name]))("%s", (name) => {
  const d = descriptor(name);
  // A prop may have nothing to do in one example (a preset already set it, a
  // body replaces the attribute), but must in some example.
  // The smallest example first: most props work in it.
  const cases = [d.quickStart, ...d.presets, ...d.examples].flatMap(
    (example) => {
      const doc = parseOrThrow(example.markup);
      const path = firstPathOf(doc, name);
      if (!path) return [];
      return [{ doc, path, attrs: nodeAt(doc, path)?.attrs ?? {}, example }];
    },
  );
  const props = resolvedProps(name).filter((p) => !p.limitation);

  it("every builder control changes the code", () => {
    let inert = props;
    for (const { doc, path, attrs } of cases) {
      if (!inert.length) break;
      const code = (attribute?: string, value?: string) => {
        const out = renderDocument(
          attribute ? setAttr(doc, path, attribute, value) : doc,
        );
        return NO_HTML.has(name) ? out.dokuwiki : out.html;
      };
      const before = code();
      const onChange = vi.fn();
      const { container } = render(
        <PropControls name={name} attrs={attrs} onChange={onChange} />,
      );
      inert = inert.filter((p) => {
        const field = container.querySelector<HTMLElement>(
          `[data-prop="${p.attribute}"]`,
        );
        if (!field) throw new Error(`${name}.${p.prop}: no control`);
        return !operations(p).some((operate) => {
          onChange.mockClear();
          operate(field);
          return onChange.mock.calls.some(([a, v]) => code(a, v) !== before);
        });
      });
      cleanup();
    }
    expect(inert.map((p) => p.prop)).toEqual([]);
  });

  it("every story control changes the code", () => {
    const meta = componentMeta(name);
    const transform = meta.parameters?.docs.source.transform as (
      code: string,
      ctx: { args: object; parameters: object },
    ) => string;
    const works = (p: ResolvedProp) =>
      cases.some(({ example }) => {
        const args = exampleStory(name, example.id).args ?? {};
        const code = (changed: object) =>
          transform("", {
            args: { ...args, ...changed },
            parameters: { metExample: example },
          });
        const before = code({});
        return argValues(p).some((v) => code({ [p.prop]: v }) !== before);
      });
    expect(props.filter((p) => !works(p)).map((p) => p.prop)).toEqual([]);
  });
});

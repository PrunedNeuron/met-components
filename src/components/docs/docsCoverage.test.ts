import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { hasBrowserElement } from "../../contracts/componentContract";
import { componentContracts } from "../../contracts/registry";
import {
  allExamples,
  DESCRIPTORS,
  exampleById,
  resolvedProps,
} from "./descriptors";
import { ELEMENT_TAGS } from "./elementImporters";
import { customElementTags } from "./model/contractIndex";
import { renderSource } from "./model/pipeline";
import { storySortOrder } from "./page/navigation";

/**
 * Documentation coverage as executable invariants. Adding a contract to
 * src/contracts/registry.ts without its descriptor, page, stories,
 * importer or working examples fails here - not when someone next browses
 * Storybook. Everything checked is derived from the registry, so there is
 * no second list of components to keep in sync.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const COMPONENTS_DIR = resolve(ROOT, "src/components");

const pascal = (name: string) =>
  name
    .split("-")
    .map((p) => (p[0]?.toUpperCase() ?? "") + p.slice(1))
    .join("");

const publicContracts = componentContracts.filter((c) => !c.dokuwiki?.partOf);
const browserContracts = componentContracts.filter(hasBrowserElement);
const mdxFiles = readdirSync(COMPONENTS_DIR).filter((f) => f.endsWith(".mdx"));
const mdx = new Map(
  mdxFiles.map((f) => [f, readFileSync(resolve(COMPONENTS_DIR, f), "utf8")]),
);

/** Storybook's id sanitizer (lowercase, non-alphanumerics to "-"). */
const sanitize = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

describe("every contract is documented", () => {
  it("has a descriptor naming the contract", () => {
    for (const contract of componentContracts) {
      expect(DESCRIPTORS[contract.name]?.name, contract.name).toBe(
        contract.name,
      );
    }
    expect(Object.keys(DESCRIPTORS).sort()).toEqual(
      componentContracts.map((c) => c.name).sort(),
    );
  });

  it("parts are documented in their parent's context", () => {
    for (const contract of componentContracts.filter(
      (c) => c.dokuwiki?.partOf,
    )) {
      expect(DESCRIPTORS[contract.name]?.contextOf, contract.name).toBe(
        contract.dokuwiki?.partOf,
      );
    }
  });

  it("each public component has stories and a page built from the template", () => {
    const required = [
      "<ComponentHeader",
      "<Playground",
      "<QuickStart",
      "<Composition",
      "<ApiReference",
      "<Related",
    ];
    for (const { name } of publicContracts) {
      const stories = `src/components/${name}/${pascal(name)}.stories.tsx`;
      expect(existsSync(resolve(ROOT, stories)), stories).toBe(true);
      const page = mdx.get(`${pascal(name)}.mdx`);
      expect(page, `${pascal(name)}.mdx`).toBeDefined();
      for (const block of required) {
        expect(
          page?.includes(`${block} name="${name}"`),
          `${pascal(name)}.mdx uses ${block} for "${name}"`,
        ).toBe(true);
      }
    }
  });

  it("every prop has an editor or a stated limitation", () => {
    const handledKinds = new Set([
      "string",
      "enum",
      "boolean",
      "number",
      "numberOrAuto",
      "json",
    ]);
    for (const contract of componentContracts) {
      const props = resolvedProps(contract.name);
      expect(props.map((p) => p.prop).sort()).toEqual(
        Object.keys(contract.props).sort(),
      );
      for (const p of props) {
        const label = `${contract.name}.${p.prop}`;
        if (p.limitation) continue;
        expect(handledKinds.has(p.entry.kind), label).toBe(true);
        if (p.control.type === "tokens") {
          expect(p.control.options.length, label).toBeGreaterThan(0);
        }
      }
    }
  });

  it("descriptor overrides only name real props", () => {
    for (const [name, d] of Object.entries(DESCRIPTORS)) {
      const contract = componentContracts.find((c) => c.name === name);
      const props = new Set(Object.keys(contract?.props ?? {}));
      for (const key of [
        ...Object.keys(d.groups ?? {}),
        ...Object.keys(d.controls ?? {}),
        ...Object.keys(d.limitations ?? {}),
      ]) {
        expect(props.has(key), `${name}: unknown prop "${key}"`).toBe(true);
      }
      for (const child of Object.keys(d.childTemplates ?? {})) {
        expect(
          DESCRIPTORS[child],
          `${name}: child template ${child}`,
        ).toBeDefined();
      }
      for (const related of d.related) {
        expect(
          DESCRIPTORS[related],
          `${name}: related ${related}`,
        ).toBeDefined();
      }
    }
  });

  it("the lazy importer map covers exactly the components with a custom element", () => {
    expect([...ELEMENT_TAGS].sort()).toEqual(
      browserContracts.map((c) => c.name).sort(),
    );
    expect(customElementTags().length).toBeGreaterThanOrEqual(
      ELEMENT_TAGS.length,
    );
  });
});

describe("builder preview", () => {
  it("the dark preview applies the dark tokens to every component element", () => {
    const css = readFileSync(
      resolve(COMPONENTS_DIR, "docs/builder/builder.css"),
      "utf8",
    );
    const rule = css.match(
      /\.mcb-preview-stage\[data-theme="dark"\]\s*:is\(([^)]*)\)/,
    );
    const tags = (rule?.[1] ?? "")
      .split(",")
      .map((t) => t.trim())
      .sort();
    expect(tags).toEqual(browserContracts.map((c) => `met-${c.name}`).sort());
  });
});

describe("every example works in all three formats", () => {
  it.each(allExamples().map(({ id, example }) => [id, example] as const))(
    "%s",
    (_id, example) => {
      const out = renderSource(example.markup);
      const errors = out.diagnostics.filter((d) => d.severity === "error");
      expect(errors.map((d) => d.message)).toEqual([]);
      if (!out.doc) throw new Error("example does not parse");
      expect(out.dokuwiki.length).toBeGreaterThan(0);
      if (example.expect === "unsupported") {
        expect(out.html).toBeNull();
      } else {
        expect(out.html, "HTML tab").not.toBeNull();
        expect(out.react, "React tab").not.toBeNull();
      }
    },
  );
});

describe("pages", () => {
  it("never hand-write <met> markup in fences - examples go through <Example>", () => {
    const offenders: string[] = [];
    for (const [file, text] of mdx) {
      const fences = text.match(/```[a-z]*\n[\s\S]*?```/g) ?? [];
      if (fences.some((f) => /<met[\s>-]/.test(f))) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("has no markdown tables - MDX here has no GFM tables, so they render as text; use <SpecTable>", () => {
    const offenders: string[] = [];
    for (const [file, text] of mdx) {
      const prose = text.replace(/```[\s\S]*?```/g, "");
      if (/^\|.*\|\s*\n\|[\s:|-]+\|\s*$/m.test(prose)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("every <Example of> and builder name resolves", () => {
    for (const [file, text] of mdx) {
      for (const [, id] of text.matchAll(/<Example\s+of="([^"]+)"/g)) {
        expect(() => exampleById(id as string), `${file}: ${id}`).not.toThrow();
      }
      for (const [, name] of text.matchAll(/\bname="([a-z-]+)"/g)) {
        expect(DESCRIPTORS[name as string], `${file}: ${name}`).toBeDefined();
      }
    }
  });

  it("every internal docs link points at a page that exists", () => {
    const known = new Set<string>();
    for (const d of Object.values(DESCRIPTORS)) {
      if (
        !d.contextOf ||
        existsSync(resolve(COMPONENTS_DIR, `${pascal(d.name)}.mdx`))
      ) {
        known.add(`${sanitize(`Components/${d.category}/${d.title}`)}--docs`);
      }
    }
    for (const text of mdx.values()) {
      for (const [, title] of text.matchAll(/<Meta[\s\S]*?title="([^"]+)"/g)) {
        known.add(`${sanitize(title as string)}--docs`);
      }
    }
    const broken: string[] = [];
    for (const [file, text] of mdx) {
      for (const [, id] of text.matchAll(
        /\?path=\/docs\/([a-z0-9-]+--docs)/g,
      )) {
        if (!known.has(id as string)) broken.push(`${file}: ${id}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("the sidebar order names every category in use", () => {
    const flat = JSON.stringify(storySortOrder);
    for (const d of Object.values(DESCRIPTORS)) {
      expect(flat.includes(JSON.stringify(d.category)), d.category).toBe(true);
    }
  });
});

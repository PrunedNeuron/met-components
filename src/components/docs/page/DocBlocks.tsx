import "../builder/builder.css";
import { type ReactNode, useMemo, useRef, useState } from "react";
import type { PropContractEntry } from "../../../contracts/componentContract";
import {
  ComponentBuilder,
  Example,
  InlineCode,
} from "../builder/ComponentBuilder";
import { Preview } from "../builder/Preview";
import { parseOrThrow } from "../builder/useBuilderState";
import { useKeyboardScrollable } from "../builder/useKeyboardScrollable";
import {
  DESCRIPTORS,
  descriptor,
  exampleById,
  type ResolvedProp,
  resolvedProps,
} from "../descriptors";
import { PROP_GROUP_ORDER, type PropGroup } from "../descriptors/types";
import { kebabToCamel } from "../model/attrs";
import { compile } from "../model/compile";
import {
  componentInfo,
  requireInfo,
  syntaxModeOf,
} from "../model/contractIndex";
import { firstPathOf, setAttr } from "../model/edit";
import { jsxAttributeName, jsxAttributeType } from "../model/reactBinding";
import { describeDefault } from "../model/validate";

/**
 * The standard component-page building blocks. Everything factual is
 * generated from the component contract (src/contracts/) and its
 * documentation descriptor (descriptors/) - pages only add curated prose
 * around them, never a second hand-maintained copy of the API.
 */

/** Storybook docs URL of a component page (titles are `Components/<category>/<title>`). */
export function docsHref(name: string): string {
  const d = DESCRIPTORS[name];
  if (!d) return "#";
  const owner = d.contextOf && !d.presets.length ? descriptor(d.contextOf) : d;
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return `./?path=/docs/components-${slug(owner.category)}-${slug(owner.title)}--docs`;
}

function Code({ children }: { children: ReactNode }) {
  return <code>{children}</code>;
}

export function ComponentHeader({ name }: { name: string }) {
  const d = descriptor(name);
  const info = requireInfo(name);
  return (
    <div className="mcb-callout" data-component-header={name}>
      <p style={{ margin: "0 0 0.35rem", fontSize: "1rem" }}>{d.summary}</p>
      <p style={{ margin: 0, fontSize: "0.82rem" }}>
        {info.partOf ? (
          <>
            DokuWiki syntax <Code>&lt;met {name}&gt;</Code> - a structural part
            of{" "}
            <a href={docsHref(info.partOf)} target="_top">
              {descriptor(info.partOf).title}
            </a>
            , compiled to native <Code>&lt;{info.element ?? "td/th"}&gt;</Code>.
          </>
        ) : (
          <>
            DokuWiki <Code>&lt;met {name}&gt;</Code> · HTML{" "}
            <Code>&lt;{info.tag}&gt;</Code>
            {info.contract.aliases?.length ? (
              <>
                {" "}
                · legacy alias{" "}
                {info.contract.aliases.map((a) => (
                  <Code key={a}>&lt;{a}&gt;</Code>
                ))}
              </>
            ) : null}
            {d.contextOf && (
              <>
                {" "}
                · used inside{" "}
                <a href={docsHref(d.contextOf)} target="_top">
                  {descriptor(d.contextOf).title}
                </a>
              </>
            )}
          </>
        )}
      </p>
    </div>
  );
}

export function Playground({ name }: { name: string }) {
  return <ComponentBuilder name={name} />;
}

export function QuickStart({ name }: { name: string }) {
  const d = descriptor(name);
  return <Example example={d.quickStart} name={name} />;
}

/** All curated examples of a component (or the given ids), in descriptor order. */
export function Examples({ name, ids }: { name: string; ids?: string[] }) {
  const d = descriptor(name);
  const list = ids ? d.examples.filter((e) => ids.includes(e.id)) : d.examples;
  return (
    <>
      {list.map((e) => (
        <Example key={e.id} example={e} name={name} />
      ))}
    </>
  );
}

export { Example };

const CONTENT_MODEL: Record<string, string> = {
  leaf: "A single self-closing tag - no body.",
  components:
    "A container: its body holds nested met-components only; text directly inside it is ignored.",
  rich: "Its body (up to the next </met>) is rich caption text - formatting and links, never nested components.",
  flow: "Its body is ordinary DokuWiki content: paragraphs, lists, headings, tables and any met-component.",
  phrasing:
    "Its body is inline content only: text, formatting, links and inline math.",
};

export function Composition({ name }: { name: string }) {
  const info = requireInfo(name);
  const d = descriptor(name);
  const mode = syntaxModeOf(info);
  const rows: [string, ReactNode][] = [];
  rows.push(["Content", CONTENT_MODEL[info.content] ?? info.content]);
  rows.push([
    "Placement",
    info.paragraph === "normal"
      ? "Inline - stays inside the surrounding paragraph."
      : info.paragraph === "stack"
        ? "Block - closes the surrounding paragraph; paragraphs inside it are kept."
        : "Block - closes the surrounding paragraph.",
  ]);
  if (info.allowedChildren?.length) {
    rows.push([
      "Children",
      <>
        {info.allowedChildren.map((c, i) => (
          <span key={c}>
            {i > 0 && ", "}
            <a href={docsHref(c)} target="_top">
              <Code>&lt;met {c}&gt;</Code>
            </a>
          </span>
        ))}
        {info.requiredChildren?.length ? (
          <>
            {" "}
            (requires{" "}
            {info.requiredChildren.map((r) => (
              <Code key={r}>{r}</Code>
            ))}
            )
          </>
        ) : null}
      </>,
    ]);
  }
  const parents =
    info.allowedParents ??
    Object.values(DESCRIPTORS)
      .filter((p) => componentInfo(p.name)?.allowedChildren?.includes(name))
      .map((p) => p.name);
  if (parents.length) {
    rows.push([
      "Parents",
      <>
        {info.allowedParents ? "Only directly inside " : "Can be nested in "}
        {parents.map((p, i) => (
          <span key={p}>
            {i > 0 && ", "}
            <a href={docsHref(p)} target="_top">
              <Code>&lt;met {p}&gt;</Code>
            </a>
          </span>
        ))}
        {info.content !== "components" && info.allowedParents === undefined
          ? " and any flow content (a page, a tab, a card section, ...)"
          : ""}
        .
        {info.onInvalid === "suppress"
          ? " Anywhere else it is discarded entirely, with an HTML comment explaining why."
          : ""}
      </>,
    ]);
  }
  if (info.legacyLeafDiscriminators.length) {
    rows.push([
      "Legacy form",
      <>
        With <Code>{info.legacyLeafDiscriminators.join(", ")}</Code> it is a
        self-closing data form instead of a container - both remain fully
        supported.
      </>,
    ]);
  }
  if (info.composedWhenFirstChild?.length) {
    rows.push([
      "Authoring forms",
      <>
        Composed (recommended) when the first child is one of{" "}
        {info.composedWhenFirstChild.map((c) => (
          <Code key={c}>{c} </Code>
        ))}
        - otherwise its body is ordinary DokuWiki content (legacy DokuWiki table
        syntax). The two cannot be mixed in one instance.
      </>,
    ]);
  }
  if (name === "figure") {
    rows.push([
      "Body caption",
      <>
        Optionally <Code>&lt;met figure ...&gt;caption&lt;/met&gt;</Code> -
        inline HTML, links and inline math in the caption.
      </>,
    ]);
  }
  if (mode === "flow" || mode === "container") {
    rows.push([
      "Closing",
      <>
        Always closed by <Code>&lt;/met&gt;</Code>.
      </>,
    ]);
  }
  return (
    <div className="mcb-api" data-block="composition">
      <ScrollTable>
        <table>
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <th scope="row">{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      {d.contextOf && (
        <p className="mcb-desc" style={{ marginTop: "0.5rem" }}>
          Its playground shows it inside a real{" "}
          <Code>&lt;met {d.contextOf}&gt;</Code>: it has no meaning on its own.
        </p>
      )}
    </div>
  );
}

function typeOf(entry: PropContractEntry): string {
  switch (entry.kind) {
    case "enum":
      return (entry.values ?? [])
        .map((v) => JSON.stringify(String(v)))
        .join(" | ");
    case "numberOrAuto":
      return 'number | "auto"';
    case "json":
      return "JSON";
    default:
      return entry.kind;
  }
}

function PropRow({ p }: { p: ResolvedProp }) {
  const e = p.entry;
  return (
    <tr data-prop-row={p.attribute}>
      <td>
        <Code>{p.attribute}</Code>
        {e.deprecated && (
          <div>
            <span className="mcb-badge mcb-badge--deprecated">
              deprecated → {e.deprecated}
            </span>
          </div>
        )}
      </td>
      <td>
        <Code>{typeOf(e)}</Code>
        {(e.min !== undefined || e.max !== undefined) && (
          <div className="mcb-desc">
            {[
              e.min !== undefined ? `min ${e.min}` : "",
              e.max !== undefined ? `max ${e.max}` : "",
            ]
              .filter(Boolean)
              .join(", ")}
          </div>
        )}
      </td>
      <td>{describeDefault(e)}</td>
      <td>
        {e.description}
        <div className="mcb-desc">
          React: <Code>{jsxAttributeName(p.attribute)}</Code> (
          {jsxAttributeType(e)}) · JS property <Code>{p.prop}</Code>
          {e.configurableDefault &&
            " · default configurable site-wide (runtime config)"}
          {e.inheritable && " · inheritable from a collection default"}
          {e.security !== "none" &&
            e.security !== "plain-text" &&
            ` · ${e.security}`}
        </div>
      </td>
    </tr>
  );
}

/** Generated props table (grouped like the builder), plus events, slots and CSS API. */
export function ApiReference({
  name,
  parts = true,
}: {
  name: string;
  parts?: boolean;
}) {
  const info = requireInfo(name);
  const props = resolvedProps(name);
  const groups = new Map<PropGroup, ResolvedProp[]>();
  for (const p of props)
    groups.set(p.group, [...(groups.get(p.group) ?? []), p]);
  const partNames = parts
    ? Object.values(DESCRIPTORS)
        .filter((d) => componentInfo(d.name)?.partOf === name)
        .map((d) => d.name)
    : [];
  return (
    <div className="mcb-api" data-block="api" data-component={name}>
      {props.length === 0 ? (
        <p className="mcb-desc">No attributes.</p>
      ) : (
        <div className="mcb-api-scroll">
          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Attribute</th>
                  <th scope="col">Type</th>
                  <th scope="col">Default</th>
                  <th scope="col">Description</th>
                </tr>
              </thead>
              <tbody>
                {PROP_GROUP_ORDER.filter((g) => groups.has(g)).flatMap((g) => [
                  <tr key={`g-${g}`} className="mcb-group-row">
                    <td colSpan={4}>{g}</td>
                  </tr>,
                  ...(groups.get(g) ?? []).map((p) => (
                    <PropRow key={p.attribute} p={p} />
                  )),
                ])}
              </tbody>
            </table>
          </ScrollTable>
        </div>
      )}
      {info.contract.events?.length ? (
        <>
          <h4>Events</h4>
          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Event</th>
                  <th scope="col">Detail</th>
                  <th scope="col">Description</th>
                </tr>
              </thead>
              <tbody>
                {info.contract.events.map((ev) => (
                  <tr key={ev.name}>
                    <td>
                      <Code>{ev.name}</Code>
                      {ev.cancelable && (
                        <div className="mcb-desc">cancelable</div>
                      )}
                    </td>
                    <td>{ev.detail ? <Code>{ev.detail}</Code> : "-"}</td>
                    <td>{ev.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </>
      ) : null}
      {info.contract.slots?.length ? (
        <>
          <h4>Slots</h4>
          <ScrollTable>
            <table>
              <tbody>
                {info.contract.slots.map((s) => (
                  <tr key={s.name || "default"}>
                    <td>
                      <Code>{s.name || "(default)"}</Code>
                    </td>
                    <td>{s.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </>
      ) : null}
      {partNames.map((part) => (
        <div key={part}>
          <h4>
            <Code>&lt;met {part}&gt;</Code> - {descriptor(part).title}
          </h4>
          <p className="mcb-desc">{descriptor(part).summary}</p>
          <ApiReference name={part} parts={false} />
        </div>
      ))}
    </div>
  );
}

export function Customization({ name }: { name: string }) {
  const c = requireInfo(name).contract;
  if (!c.cssProperties?.length && !c.cssParts?.length) {
    return (
      <p className="mcb-desc">
        Styled through its attributes and the site's design tokens only.
      </p>
    );
  }
  return (
    <div className="mcb-api" data-block="customization">
      {c.cssProperties?.length ? (
        <>
          <h4>CSS custom properties</h4>
          <div className="mcb-api-scroll">
            <ScrollTable>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Property</th>
                    <th scope="col">Default</th>
                    <th scope="col">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {c.cssProperties.map((p) => (
                    <tr key={p.name}>
                      <td>
                        <Code>{p.name}</Code>
                      </td>
                      <td>{p.default ? <Code>{p.default}</Code> : "-"}</td>
                      <td>{p.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          </div>
        </>
      ) : null}
      {c.cssParts?.length ? (
        <>
          <h4>CSS parts</h4>
          <ScrollTable>
            <table>
              <tbody>
                {c.cssParts.map((p) => (
                  <tr key={p.name}>
                    <td>
                      <Code>::part({p.name})</Code>
                    </td>
                    <td>{p.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </>
      ) : null}
    </div>
  );
}

/** Default semantics: which defaults are site-configurable and which depend on other props. */
export function Behavior({ name }: { name: string }) {
  const info = requireInfo(name);
  const configurable = info.props.filter((p) => p.entry.configurableDefault);
  const contextual = info.props.filter((p) => p.entry.contextDependent);
  if (!configurable.length && !contextual.length) return null;
  return (
    <div className="mcb-api" data-block="behavior">
      {contextual.length > 0 && (
        <p>
          <strong>Context-dependent defaults:</strong>{" "}
          {contextual.map((p, i) => (
            <span key={p.attribute}>
              {i > 0 && ", "}
              <Code>{p.attribute}</Code>
            </span>
          ))}{" "}
          - their built-in default is derived from other attributes (see each
          description), so leaving them unset is not the same as setting their
          usual value.
        </p>
      )}
      {configurable.length > 0 && (
        <p>
          <strong>Site-configurable defaults</strong> (
          <Code>runtime.components.{name}.defaults</Code> in{" "}
          <Code>config.yaml</Code>):{" "}
          {configurable.map((p, i) => (
            <span key={p.attribute}>
              {i > 0 && ", "}
              <Code>{kebabToCamel(p.attribute)}</Code>
            </span>
          ))}
          . An attribute written on the element always wins.
        </p>
      )}
    </div>
  );
}

export function Related({ name }: { name: string }) {
  const d = descriptor(name);
  return (
    <ul className="mcb-related">
      {d.related.map((r) => (
        <li key={r}>
          <a href={docsHref(r)} target="_top">
            {descriptor(r).title}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Callout({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "warning";
}) {
  return (
    <div
      className={`mcb-callout${tone === "warning" ? " mcb-callout--warning" : ""}`}
    >
      {children}
    </div>
  );
}

/**
 * One live preview per allowed value of an enum prop (or the given
 * values) - generated from the contract, so a new value appears here
 * automatically. Each card is the real element with only that attribute
 * changed on the base example.
 */
export function VariantGallery({
  name,
  prop,
  of,
  values,
  minWidth = 220,
}: {
  name: string;
  /** camelCase prop name. */
  prop: string;
  /** Base example id within the component (defaults to the quick start). */
  of?: string;
  values?: string[];
  minWidth?: number;
}) {
  const d = descriptor(name);
  const info = requireInfo(name);
  const p = info.byProp.get(prop);
  if (!p)
    return <p className="mcb-msg mcb-msg--error">Unknown prop "{prop}".</p>;
  const base = of
    ? ([...d.presets, ...d.examples].find((e) => e.id === of) ?? d.quickStart)
    : d.quickStart;
  const list = values ?? (p.entry.values ?? []).map(String);
  return (
    <div
      className="mcb-gallery"
      style={{
        gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${minWidth}px), 1fr))`,
      }}
      data-gallery={`${name}.${prop}`}
    >
      {list.map((value) => (
        <GalleryCard
          key={value}
          name={name}
          base={base.markup}
          attribute={p.attribute}
          value={value}
        />
      ))}
    </div>
  );
}

function GalleryCard({
  name,
  base,
  attribute,
  value,
}: {
  name: string;
  base: string;
  attribute: string;
  value: string;
}) {
  const nodes = useMemo(() => {
    const doc = parseOrThrow(base);
    const path = firstPathOf(doc, name);
    const next = path ? setAttr(doc, path, attribute, value) : doc;
    return compile(next).nodes;
  }, [name, base, attribute, value]);
  return (
    <figure className="mcb-gallery-card sb-unstyled">
      <Preview nodes={nodes} controls={false} minHeight={0} />
      <figcaption>
        <code>
          {attribute}="{value}"
        </code>
      </figcaption>
    </figure>
  );
}

/** Only the live result of an example - for pages that show code elsewhere. */
export function LivePreview({ of }: { of: string }) {
  const nodes = useMemo(
    () => compile(parseOrThrow(exampleById(of).markup)).nodes,
    [of],
  );
  return (
    <div className="mcb sb-unstyled" style={{ margin: 0 }}>
      <Preview nodes={nodes} controls={false} minHeight={0} />
    </div>
  );
}

/** The universal playground: pick any component, then edit it with controls or as DokuWiki source. */
export function UniversalPlayground() {
  const pages = Object.values(DESCRIPTORS).filter((d) => d.presets.length > 0);
  const [name, setName] = useState(pages[0]?.name ?? "figure");
  return (
    <div>
      <label className="mcb-row" style={{ margin: "0.5rem 0", gap: "0.5rem" }}>
        <span>Component</span>
        <select
          className="mcb-select"
          style={{ maxWidth: 280 }}
          value={name}
          onChange={(e) => setName(e.target.value)}
        >
          {pages.map((d) => (
            <option key={d.name} value={d.name}>
              {d.title}
            </option>
          ))}
        </select>
      </label>
      <ComponentBuilder
        key={name}
        name={name}
        title={`${descriptor(name).title} playground`}
      />
    </div>
  );
}

/** Every component's generated API in one place. */
export function ApiIndex() {
  const pages = Object.values(DESCRIPTORS).filter(
    (d) => !componentInfo(d.name)?.partOf,
  );
  return (
    <div>
      {pages.map((d) => (
        <section key={d.name} id={`api-${d.name}`}>
          <h2>
            <a href={docsHref(d.name)} target="_top">
              {d.title}
            </a>{" "}
            <Code>&lt;met {d.name}&gt;</Code>
          </h2>
          <p>{d.summary}</p>
          <ApiReference name={d.name} />
        </section>
      ))}
    </div>
  );
}

/**
 * A wide table that scrolls inside its own box on narrow screens instead
 * of widening the page, and is keyboard-scrollable while it overflows.
 */
export function ScrollTable({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useKeyboardScrollable(ref, "Scrollable table");
  return (
    <div ref={ref} className="mcb-table-scroll">
      {children}
    </div>
  );
}

/**
 * A specification table: header cells and rows of short text, where
 * `backtick` spans render as code. For docs pages, whose MDX has no
 * GitHub-flavoured markdown tables.
 */
export function SpecTable({
  head,
  rows,
}: {
  head: string[];
  rows: string[][];
}) {
  return (
    <ScrollTable>
      <table className="mcb-spec-table">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                <InlineCode text={h} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.join("|")}>
              {row.map((cell, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed column order.
                <td key={i}>
                  <InlineCode text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}

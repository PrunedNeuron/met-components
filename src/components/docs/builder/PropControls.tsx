import { memo, useId, useMemo, useState } from "react";
import type { PropContractEntry } from "../../../contracts/componentContract";
import { descriptor, type ResolvedProp, resolvedProps } from "../descriptors";
import { PROP_GROUP_ORDER, type PropGroup } from "../descriptors/types";
import { InlineCode } from "../InlineCode";
import { boolAttr } from "../model/attrs";
import { componentInfo } from "../model/contractIndex";
import { describeDefault, validateAttr } from "../model/validate";

type OnChange = (attribute: string, value: string | undefined) => void;

const CLOSED_GROUPS = new Set<PropGroup>([
  "Search engines",
  "Advanced",
  "Compatibility",
]);

/**
 * The generated controls for one node: every contract prop with an
 * HTML attribute, grouped, each with the widget its contract kind (or the
 * descriptor override) calls for. Values are the raw attribute strings
 * the model stores; "Default" always means REMOVING the attribute, which
 * keeps an omitted prop distinct from any explicit value (an explicit
 * `false` included).
 */
export function PropControls({
  name,
  attrs,
  hasBody = false,
  onShow,
  onChange,
}: {
  name: string;
  attrs: Record<string, string>;
  /** The component has text between its tags. */
  hasBody?: boolean;
  /** Opens an example that shows a prop; omitted when one is open. */
  onShow?: (exampleId: string) => void;
  onChange: OnChange;
}) {
  const groups = useMemo(() => {
    const groups = new Map<PropGroup, ResolvedProp[]>();
    for (const prop of resolvedProps(name)) {
      const list = groups.get(prop.group) ?? [];
      list.push(prop);
      groups.set(prop.group, list);
    }
    return groups;
  }, [name]);
  const info = componentInfo(name);
  const { replacedBy = {}, shownIn = {} } = descriptor(name);
  /** What makes this prop do nothing at the moment, if anything. */
  const replacement = (prop: string) => {
    const by = replacedBy[prop];
    if (by === "body") return hasBody ? "the text between the tags" : undefined;
    return by && attrs[by] ? by : undefined;
  };
  const unknown = Object.keys(attrs).filter((a) => !info?.byAttribute.has(a));

  return (
    <div>
      {PROP_GROUP_ORDER.filter((g) => groups.has(g)).map((group) => (
        <details
          key={group}
          className="mcb-group"
          open={!CLOSED_GROUPS.has(group) || groups.size === 1}
        >
          <summary className="mcb-section-title">
            {group}
            {countSet(groups.get(group) ?? [], attrs) > 0 && (
              <span
                className="mcb-badge mcb-badge--set"
                style={{ marginLeft: 6 }}
              >
                {countSet(groups.get(group) ?? [], attrs)} set
              </span>
            )}
          </summary>
          {(groups.get(group) ?? []).map((p) => (
            <PropField
              key={p.attribute}
              prop={p}
              value={attrs[p.attribute]}
              replacement={replacement(p.prop)}
              shownIn={shownIn[p.prop]}
              onShow={onShow}
              onChange={onChange}
            />
          ))}
        </details>
      ))}
      {unknown.length > 0 && (
        <div className="mcb-group">
          <p className="mcb-section-title">Unknown attributes</p>
          {unknown.map((a) => (
            <div key={a} className="mcb-field">
              <div className="mcb-row">
                <span className="mcb-label">{a}</span>
                <code>{attrs[a]}</code>
                <button
                  type="button"
                  className="mcb-button mcb-button--quiet"
                  onClick={() => onChange(a, undefined)}
                >
                  Remove
                </button>
              </div>
              <p className="mcb-msg mcb-msg--warning">
                Not an attribute of this component - kept and passed through,
                but it has no effect.
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function countSet(
  props: ResolvedProp[],
  attrs: Record<string, string>,
): number {
  return props.filter((p) => attrs[p.attribute] !== undefined).length;
}

const PropField = memo(function PropField({
  prop,
  value,
  replacement,
  shownIn,
  onShow,
  onChange,
}: {
  prop: ResolvedProp;
  value: string | undefined;
  replacement: string | undefined;
  shownIn: string | undefined;
  onShow?: (exampleId: string) => void;
  onChange: OnChange;
}) {
  const id = useId();
  const { entry, attribute } = prop;
  const issue = value !== undefined ? validateAttr(entry, value) : null;
  const set = (v: string | undefined) => onChange(attribute, v);
  return (
    <div className="mcb-field" data-prop={attribute}>
      <div className="mcb-field-head">
        <span
          className="mcb-label"
          id={`${id}-label`}
          title={`React property: ${prop.prop}`}
        >
          {attribute}
        </span>
        {entry.deprecated && (
          <span className="mcb-badge mcb-badge--deprecated">
            deprecated → {entry.deprecated}
          </span>
        )}
        <span className="mcb-spacer" />
        {value !== undefined ? (
          <button
            type="button"
            className="mcb-button mcb-button--quiet"
            onClick={() => set(undefined)}
            aria-label={`Reset ${attribute} to its default`}
          >
            Reset
          </button>
        ) : (
          <span
            className="mcb-badge"
            title="Not set - the component's default applies"
          >
            default
          </span>
        )}
      </div>
      {prop.limitation ? (
        <p className="mcb-msg mcb-msg--info">{prop.limitation}</p>
      ) : (
        <Control
          id={id}
          prop={prop}
          value={value}
          set={set}
          invalid={issue?.severity === "error"}
        />
      )}
      {replacement && (
        <p className="mcb-msg mcb-msg--info">
          Has no effect here: {replacement} is used instead.
        </p>
      )}
      {shownIn && onShow && (
        <p className="mcb-msg mcb-msg--info">
          Shows only while the page scrolls.{" "}
          <button
            type="button"
            className="mcb-button mcb-button--quiet"
            onClick={() => onShow(shownIn)}
          >
            Open a scrolling example
          </button>
        </p>
      )}
      <p className="mcb-desc">
        <InlineCode text={entry.description} />{" "}
        <em>Default: {describeDefault(entry)}.</em>
      </p>
      {issue && (
        <p className={`mcb-msg mcb-msg--${issue.severity}`}>{issue.message}</p>
      )}
    </div>
  );
});

function Control({
  id,
  prop,
  value,
  set,
  invalid,
}: {
  id: string;
  prop: ResolvedProp;
  value: string | undefined;
  set: (v: string | undefined) => void;
  invalid: boolean;
}) {
  const { entry, control } = prop;
  if (control.type === "imageList")
    return <ImageListEditor id={id} value={value} set={set} />;
  if (control.type === "json")
    return (
      <JsonEditor
        id={id}
        value={value}
        set={set}
        placeholder={control.placeholder}
      />
    );
  if (control.type === "tokens")
    return (
      <TokenControl id={id} options={control.options} value={value} set={set} />
    );
  if (control.type === "textarea") {
    return (
      <textarea
        id={id}
        aria-labelledby={`${id}-label`}
        className="mcb-textarea"
        rows={control.rows ?? 3}
        value={value ?? ""}
        aria-invalid={invalid}
        // An empty string is a value (e.g. alt=""), not "unset": Reset
        // removes the attribute.
        onChange={(e) => set(e.target.value)}
      />
    );
  }
  if (control.type === "color")
    return <ColorControl id={id} value={value} set={set} invalid={invalid} />;

  switch (entry.kind) {
    case "boolean":
      return <BooleanControl id={id} entry={entry} value={value} set={set} />;
    case "enum":
      return <EnumControl id={id} entry={entry} value={value} set={set} />;
    case "number":
      return (
        <NumberControl
          id={id}
          entry={entry}
          value={value}
          set={set}
          invalid={invalid}
        />
      );
    case "numberOrAuto":
      return (
        <div className="mcb-row">
          <input
            id={id}
            aria-labelledby={`${id}-label`}
            className="mcb-input"
            type="text"
            inputMode="decimal"
            placeholder='number or "auto"'
            value={value ?? ""}
            aria-invalid={invalid}
            onChange={(e) =>
              set(e.target.value === "" ? undefined : e.target.value)
            }
          />
          <button
            type="button"
            className="mcb-button"
            aria-pressed={value === "auto"}
            onClick={() => set(value === "auto" ? undefined : "auto")}
          >
            auto
          </button>
        </div>
      );
    default:
      if (entry.presets?.length) {
        return (
          <PresetControl
            id={id}
            presets={entry.presets}
            value={value}
            set={set}
            invalid={invalid}
          />
        );
      }
      return (
        <input
          id={id}
          aria-labelledby={`${id}-label`}
          className="mcb-input"
          type="text"
          value={value ?? ""}
          aria-invalid={invalid}
          // Strings keep an explicit empty value (alt="" is not the same
          // as omitting alt); Reset removes the attribute.
          onChange={(e) => set(e.target.value)}
        />
      );
  }
}

/**
 * A preset-or-exact-value prop: one-click preset chips plus a free text
 * field for an exact value ("0.4em", "6", "clamp(...)"). Picking the active
 * preset again unsets it.
 */
function PresetControl({
  id,
  presets,
  value,
  set,
  invalid,
}: {
  id: string;
  presets: readonly string[];
  value: string | undefined;
  set: (v: string | undefined) => void;
  invalid: boolean;
}) {
  return (
    <div className="mcb-presets">
      <fieldset className="mcb-seg" aria-labelledby={`${id}-label`}>
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={value === preset}
            onClick={() => set(value === preset ? undefined : preset)}
          >
            {preset}
          </button>
        ))}
      </fieldset>
      <input
        id={id}
        aria-labelledby={`${id}-label`}
        aria-description="A preset, or an exact value such as 0.4em, 6 (px) or clamp(4px, 1cqi, 12px)"
        className="mcb-input"
        type="text"
        placeholder="or an exact value, e.g. 0.4em"
        value={value ?? ""}
        aria-invalid={invalid}
        onChange={(e) =>
          set(e.target.value === "" ? undefined : e.target.value)
        }
      />
    </div>
  );
}

/** Unset / On / Off - explicit `false` is a value of its own, not "unset". */
function BooleanControl({
  id,
  entry,
  value,
  set,
}: {
  id: string;
  entry: PropContractEntry;
  value: string | undefined;
  set: (v: string | undefined) => void;
}) {
  const state = value === undefined ? "unset" : boolAttr(value) ? "on" : "off";
  const dflt =
    entry.default === true ? "on" : entry.default === false ? "off" : null;
  return (
    <fieldset className="mcb-seg" aria-labelledby={`${id}-label`} id={id}>
      {(
        [
          ["unset", `Default${dflt ? ` (${dflt})` : ""}`],
          ["on", "On"],
          ["off", "Off"],
        ] as const
      ).map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={state === key}
          onClick={() =>
            set(key === "unset" ? undefined : key === "on" ? "true" : "false")
          }
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}

function EnumControl({
  id,
  entry,
  value,
  set,
}: {
  id: string;
  entry: PropContractEntry;
  value: string | undefined;
  set: (v: string | undefined) => void;
}) {
  const values = (entry.values ?? []).map(String);
  const dflt = entry.default !== undefined ? String(entry.default) : null;
  if (values.length <= 4) {
    return (
      <fieldset className="mcb-seg" aria-labelledby={`${id}-label`} id={id}>
        <button
          type="button"
          aria-pressed={value === undefined}
          onClick={() => set(undefined)}
        >
          Default{dflt ? ` (${dflt})` : ""}
        </button>
        {values.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => set(v)}
          >
            {v}
          </button>
        ))}
      </fieldset>
    );
  }
  return (
    <select
      id={id}
      aria-labelledby={`${id}-label`}
      className="mcb-select"
      value={value ?? ""}
      onChange={(e) => set(e.target.value === "" ? undefined : e.target.value)}
    >
      <option value="">Default{dflt ? ` (${dflt})` : ""}</option>
      {values.map((v) => (
        <option key={v} value={v}>
          {v}
        </option>
      ))}
      {value !== undefined && !values.includes(value) && (
        <option value={value}>{value} (invalid)</option>
      )}
    </select>
  );
}

function NumberControl({
  id,
  entry,
  value,
  set,
  invalid,
}: {
  id: string;
  entry: PropContractEntry;
  value: string | undefined;
  set: (v: string | undefined) => void;
  invalid: boolean;
}) {
  const bounded =
    entry.min !== undefined &&
    entry.max !== undefined &&
    entry.max - entry.min <= 100;
  const step =
    bounded && (entry.max as number) - (entry.min as number) <= 2 ? 0.01 : 1;
  const numeric =
    value !== undefined && !Number.isNaN(Number.parseFloat(value))
      ? Number.parseFloat(value)
      : undefined;
  return (
    <div className="mcb-row">
      {bounded && (
        <input
          type="range"
          aria-label={`${entry.attribute || ""} slider`}
          min={entry.min}
          max={entry.max}
          step={step}
          value={
            numeric ??
            (typeof entry.default === "number" ? entry.default : entry.min)
          }
          onChange={(e) => set(e.target.value)}
          style={{ flex: "1 1 auto", minWidth: 0 }}
        />
      )}
      <input
        id={id}
        aria-labelledby={`${id}-label`}
        className="mcb-input"
        type="number"
        min={entry.min}
        max={entry.max}
        step={bounded ? step : "any"}
        placeholder={
          typeof entry.default === "number" ? String(entry.default) : ""
        }
        value={value ?? ""}
        aria-invalid={invalid}
        onChange={(e) =>
          set(e.target.value === "" ? undefined : e.target.value)
        }
        style={bounded ? { maxWidth: "6rem" } : undefined}
      />
    </div>
  );
}

function ColorControl({
  id,
  value,
  set,
  invalid,
}: {
  id: string;
  value: string | undefined;
  set: (v: string | undefined) => void;
  invalid: boolean;
}) {
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#2557c7";
  return (
    <div className="mcb-row">
      <input
        type="color"
        className="mcb-color"
        aria-label="Pick a color"
        value={hex}
        onChange={(e) => set(e.target.value)}
      />
      <input
        id={id}
        aria-labelledby={`${id}-label`}
        className="mcb-input"
        type="text"
        placeholder="#rrggbb, rgb(...), name"
        value={value ?? ""}
        aria-invalid={invalid}
        onChange={(e) =>
          set(e.target.value === "" ? undefined : e.target.value)
        }
      />
    </div>
  );
}

function TokenControl({
  id,
  options,
  value,
  set,
}: {
  id: string;
  options: readonly string[];
  value: string | undefined;
  set: (v: string | undefined) => void;
}) {
  const tokens = (value ?? "").split(/\s+/).filter(Boolean);
  const toggle = (t: string) => {
    const next = tokens.includes(t)
      ? tokens.filter((x) => x !== t)
      : [...tokens, t];
    set(next.length ? next.join(" ") : undefined);
  };
  const extra = tokens.filter((t) => !options.includes(t));
  return (
    <fieldset className="mcb-seg" aria-labelledby={`${id}-label`} id={id}>
      {options.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={tokens.includes(t)}
          onClick={() => toggle(t)}
        >
          {t}
        </button>
      ))}
      {extra.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed
          onClick={() => toggle(t)}
          title="Not a recognized token"
        >
          {t} ⚠
        </button>
      ))}
    </fieldset>
  );
}

function JsonEditor({
  id,
  value,
  set,
  placeholder,
}: {
  id: string;
  value: string | undefined;
  set: (v: string | undefined) => void;
  placeholder?: string;
}) {
  return (
    <textarea
      id={id}
      aria-labelledby={`${id}-label`}
      className="mcb-textarea"
      rows={4}
      placeholder={placeholder}
      value={value ?? ""}
      onChange={(e) => set(e.target.value === "" ? undefined : e.target.value)}
    />
  );
}

type ImageEntry = Record<string, unknown>;
const IMAGE_FIELDS = ["src", "alt", "title", "caption", "href"] as const;

/** FigureGrid's legacy `images` JSON as a structured list. */
function ImageListEditor({
  id,
  value,
  set,
}: {
  id: string;
  value: string | undefined;
  set: (v: string | undefined) => void;
}) {
  const [raw, setRaw] = useState(false);
  let images: ImageEntry[] | null = null;
  if (value === undefined) images = [];
  else {
    try {
      const parsed: unknown = JSON.parse(value);
      if (
        Array.isArray(parsed) &&
        parsed.every((e) => typeof e === "object" && e !== null)
      ) {
        images = parsed as ImageEntry[];
      }
    } catch {
      images = null;
    }
  }
  if (raw || images === null) {
    return (
      <div>
        <JsonEditor id={id} value={value} set={set} />
        {images !== null && (
          <button
            type="button"
            className="mcb-button mcb-button--quiet"
            onClick={() => setRaw(false)}
          >
            Structured editor
          </button>
        )}
      </div>
    );
  }
  const write = (next: ImageEntry[]) =>
    set(next.length ? JSON.stringify(next) : undefined);
  const list = images;
  return (
    <div id={id}>
      {list.map((img, i) => (
        <fieldset
          // biome-ignore lint/suspicious/noArrayIndexKey: entries have no identity beyond their position.
          key={i}
          className="mcb-section"
          style={{
            border: "1px solid var(--mcb-border)",
            borderRadius: 8,
            margin: "0 0 0.5rem",
          }}
        >
          <legend className="mcb-section-title">Image {i + 1}</legend>
          {IMAGE_FIELDS.map((f) => {
            // Each entry's fields work like the scalar controls: alt keeps
            // an explicit "" (an intentionally empty text alternative,
            // unlike an omitted alt, which is derived from title/caption);
            // other fields are dropped when emptied.
            const update = (value: string | undefined) =>
              write(
                list.map((x, j) => {
                  if (j !== i) return x;
                  const copy = { ...x };
                  if (value === undefined) delete copy[f];
                  else copy[f] = value;
                  return copy;
                }),
              );
            return (
              <div key={f} className="mcb-row" style={{ marginBottom: 4 }}>
                <label className="mcb-row" style={{ flex: 1, minWidth: 0 }}>
                  <span className="mcb-label" style={{ width: "4.2rem" }}>
                    {f}
                  </span>
                  <input
                    className="mcb-input"
                    value={typeof img[f] === "string" ? (img[f] as string) : ""}
                    onChange={(e) =>
                      update(
                        e.target.value === "" && f !== "alt"
                          ? undefined
                          : e.target.value,
                      )
                    }
                  />
                </label>
                {f === "alt" && "alt" in img && (
                  <button
                    type="button"
                    className="mcb-button mcb-button--quiet"
                    aria-label={`Remove alt from image ${i + 1}`}
                    onClick={() => update(undefined)}
                  >
                    Reset
                  </button>
                )}
              </div>
            );
          })}
          <div className="mcb-row">
            <button
              type="button"
              className="mcb-button"
              disabled={i === 0}
              onClick={() => write(swap(list, i, i - 1))}
            >
              Up
            </button>
            <button
              type="button"
              className="mcb-button"
              disabled={i === list.length - 1}
              onClick={() => write(swap(list, i, i + 1))}
            >
              Down
            </button>
            <button
              type="button"
              className="mcb-button mcb-button--danger"
              onClick={() => write(list.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
        </fieldset>
      ))}
      <div className="mcb-row">
        <button
          type="button"
          className="mcb-button"
          onClick={() =>
            write([
              ...list,
              { src: "samples/radar-1.svg", alt: `Image ${list.length + 1}` },
            ])
          }
        >
          Add image
        </button>
        <button
          type="button"
          className="mcb-button mcb-button--quiet"
          onClick={() => setRaw(true)}
        >
          Edit JSON
        </button>
      </div>
    </div>
  );
}

function swap<T>(list: T[], a: number, b: number): T[] {
  const next = list.slice();
  const tmp = next[a] as T;
  next[a] = next[b] as T;
  next[b] = tmp;
  return next;
}

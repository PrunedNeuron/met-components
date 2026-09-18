import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { Message } from "./Message";
import { buildElementTree } from "./RealElement";
import {
  ensurePlaygroundElementRegistered,
  PLAYGROUND_TAGS,
} from "./registerPlaygroundElement";
import { parseWikiMarkup } from "./wikiMarkupParser";

export type PlaygroundPreset = {
  /** Short label for the preset-switcher button, e.g. "Lightbox gallery". */
  label: string;
  /** Full `<met ...>`/`<wc ...>` wiki markup source for this preset. */
  source: string;
};

type RegistrationStatus = "loading" | "ready" | "error";

const MONO_FONT =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/**
 * A live, editable DokuWiki-markup-to-rendered-component playground - type
 * real `<met figure ...>`/`<met figure-grid ...>`/`<met math ...>`/
 * `<met carousel>...</met>`/`<met carousel-slide ...>...</met>` markup on
 * the left, see it rendered on the right, using the SAME parsing rules and
 * the SAME registered custom element(s) the real production wiki uses (see
 * `wikiMarkupParser.ts` and `registerPlaygroundElement.ts` for exactly how
 * - this is not a simplified re-implementation of the components
 * themselves, only of the plain-text-to-attributes/children step PHP
 * normally performs server-side). A container's nested children (e.g.
 * carousel's `carousel-slide`s) are built as REAL light-DOM child elements
 * too, not React props - exactly how a real wiki page composes them.
 *
 * Deliberately renders the real `<met-*>` custom element (not the plain
 * React component used everywhere else in this Storybook) - the whole
 * point is proving that literally-typed wiki markup produces the correct
 * output, attributes and Shadow DOM included, exactly as it would on a
 * real page.
 */
export function Playground({
  presets,
  height = 320,
}: {
  presets: PlaygroundPreset[];
  height?: number;
}) {
  const [source, setSource] = useState(presets[0]?.source ?? "");
  const [status, setStatus] = useState<RegistrationStatus>("loading");
  const [registrationError, setRegistrationError] = useState<string | null>(
    null,
  );
  const hostRef = useRef<HTMLElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const parsed = useMemo(() => parseWikiMarkup(source), [source]);
  const tagName = parsed.ok ? parsed.tag.name : null;
  const isKnownTag = tagName !== null && PLAYGROUND_TAGS.includes(tagName);
  // Every nested child's own tag name (e.g. carousel's carousel-slide
  // children) needs registering too, so they upgrade into real custom
  // elements the moment they're appended below, not a bare unstyled
  // HTMLUnknownElement.
  const childTagNames = useMemo(
    () =>
      parsed.ok
        ? Array.from(new Set((parsed.tag.children ?? []).map((c) => c.name)))
        : [],
    [parsed],
  );
  // A stable, value-based signature of childTagNames (sorted + joined) -
  // parsed.tag.children (and therefore childTagNames itself) is a NEW
  // array/object on every keystroke, even when the actual SET of child
  // tag names hasn't changed (e.g. editing a slide's caption text). Using
  // childTagNames directly as the registration effect's dependency below
  // would re-run it - and re-enter the "loading" status - on every such
  // edit, which unmounts/remounts the real custom element tree, resetting
  // carousel position, autoplay, and any other live component state for
  // no reason. This signature only changes when the set of tags actually
  // registered needs to change.
  const childTagsKey = [...childTagNames].sort().join(",");
  const unknownChildTags = childTagNames.filter(
    (name) => !PLAYGROUND_TAGS.includes(name),
  );

  // Loads (once, cached) the real *.element.ts for whichever component(s)
  // the markup currently names - see registerPlaygroundElement.ts.
  // biome-ignore lint/correctness/useExhaustiveDependencies: childTagsKey (not childTagNames' own array identity) is the real reactive dependency - see its own comment.
  useEffect(() => {
    if (!isKnownTag || tagName === null) return;
    let cancelled = false;
    setStatus("loading");
    Promise.all(
      [
        tagName,
        ...childTagNames.filter((n) => PLAYGROUND_TAGS.includes(n)),
      ].map(ensurePlaygroundElementRegistered),
    )
      .then(() => {
        if (!cancelled) {
          setStatus("ready");
          setRegistrationError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setStatus("error");
          setRegistrationError(
            err instanceof Error ? err.message : String(err),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isKnownTag, tagName, childTagsKey]);

  // Applies the parsed attributes directly to the real custom element via
  // setAttribute/removeAttribute - the exact same mechanism a browser uses
  // when it parses raw HTML on a real page, so the registered attribute-coercion
  // attribute schema (string/number/boolean/json per prop) does the real
  // type coercion, not a hand-duplicated copy of it here.
  useEffect(() => {
    const el = hostRef.current;
    if (!el || !parsed.ok || status !== "ready") return;
    const attrs = parsed.tag.attrs;
    for (const name of el.getAttributeNames()) {
      if (!(name in attrs)) el.removeAttribute(name);
    }
    for (const [name, value] of Object.entries(attrs)) {
      if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    }
  }, [parsed, status]);

  // Rebuilds real light-DOM child elements (e.g. <met-carousel-slide>
  // inside <met-carousel>) from the parsed container's children on every
  // edit - the "components" content-model authoring form. A child's
  // captured rich BODY (its "rich" content model, e.g. a slide's caption)
  // is folded into the same `caption` attribute a compact `caption="..."`
  // would use, exactly as `rich.php`'s own render() does server-side -
  // never assigned as live innerHTML, so this never re-introduces the
  // exact live-markup risk that mechanism exists to avoid.
  useEffect(() => {
    const el = hostRef.current;
    if (!el || !parsed.ok || status !== "ready") return;
    const children = parsed.tag.children ?? [];
    el.replaceChildren(
      ...children
        .filter((child) => PLAYGROUND_TAGS.includes(child.name))
        .map((child) => buildElementTree(child)),
    );
  }, [parsed, status]);

  const imagesJsonError =
    parsed.ok &&
    parsed.tag.name === "figure-grid" &&
    "images" in parsed.tag.attrs
      ? (() => {
          try {
            JSON.parse(parsed.tag.attrs.images ?? "");
            return null;
          } catch (err) {
            return err instanceof Error ? err.message : String(err);
          }
        })()
      : null;

  const lines = source.split("\n");

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(280px, 1fr) minmax(280px, 1fr)",
        gap: "1rem",
        margin: "1.5rem 0",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "0.5rem",
          minWidth: 0,
        }}
      >
        {presets.length > 1 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setSource(preset.source)}
                style={{
                  font: "inherit",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  padding: "0.3rem 0.65rem",
                  borderRadius: 999,
                  border: "1px solid rgba(0,0,0,0.12)",
                  background:
                    preset.source === source
                      ? "var(--met-color-accent, #2f6feb)"
                      : "#fff",
                  color: preset.source === source ? "#fff" : "inherit",
                  cursor: "pointer",
                  transition: "background 150ms ease, color 150ms ease",
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}
        <div
          style={{
            display: "flex",
            borderRadius: "var(--met-radius-md, 8px)",
            overflow: "hidden",
            border: "1px solid rgba(255,255,255,0.08)",
            background: "#17171a",
            height,
          }}
        >
          <div
            ref={gutterRef}
            aria-hidden="true"
            style={{
              flexShrink: 0,
              padding: "0.85rem 0",
              textAlign: "right",
              color: "rgba(255,255,255,0.28)",
              fontFamily: MONO_FONT,
              fontSize: "0.8rem",
              lineHeight: 1.6,
              userSelect: "none",
              overflow: "hidden",
            }}
          >
            {lines.map((_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a stable per-line-number gutter, re-derived from source on every keystroke - there is no other identity for a line.
              <div key={i} style={{ padding: "0 0.6rem" }}>
                {i + 1}
              </div>
            ))}
          </div>
          <textarea
            ref={textareaRef}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            onScroll={(e) => {
              if (gutterRef.current) {
                gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }
            }}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Editable DokuWiki component markup"
            style={{
              flex: 1,
              minWidth: 0,
              resize: "none",
              border: "none",
              outline: "none",
              padding: "0.85rem 0.9rem",
              background: "transparent",
              color: "#f4f4f5",
              fontFamily: MONO_FONT,
              fontSize: "0.8rem",
              lineHeight: 1.6,
              tabSize: 2,
            }}
          />
        </div>
        <p
          style={{
            margin: 0,
            fontSize: "0.78rem",
            color: "var(--met-color-text-muted)",
          }}
        >
          Edit freely — every keystroke re-parses this exact tag with the same
          rules <code>syntax.php</code> uses server-side, then applies the
          result as real HTML attributes on the actual registered{" "}
          <code>{isKnownTag ? `<met-${tagName}>` : "<met-*>"}</code> element.
        </p>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "0.5rem",
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "0.78rem",
            fontWeight: 600,
            color: "var(--met-color-text-muted)",
          }}
        >
          <span>Rendered output</span>
          <StatusPill parsed={parsed} status={status} />
        </div>
        <div
          style={{
            flex: 1,
            minHeight: height,
            // Deliberately NOT display:flex/align-items:center - the
            // rendered <met-figure>/<met-figure-grid> host's internal
            // sizing (.met-figure { width: 100% }) resolves against
            // whatever the browser treats as its containing block's
            // available width. A flex container instead asks the browser
            // to compute the CHILD's own intrinsic/fit-content size first
            // - and percentage widths contribute nothing to that
            // calculation, so a Shadow-DOM host whose internal layout is
            // percentage-based collapses to 0 width in a flex parent
            // (confirmed directly: naturalWidth/complete on the <img>
            // were both fine, only the rendered box was 0×0). A plain
            // block container gives the host a normal, definite
            // containing-block width to resolve against - exactly like
            // its real home in a wiki page's ordinary block-flow content
            // column, not a shrink-to-fit flex item.
            padding: "1.25rem",
            borderRadius: "var(--met-radius-md, 8px)",
            border: "1px solid rgba(0,0,0,0.08)",
            background:
              "repeating-conic-gradient(#f6f6f7 0% 25%, #fff 0% 50%) 0 0 / 20px 20px",
            overflow: "auto",
          }}
        >
          {!parsed.ok && <Message tone="error" text={parsed.error} />}
          {parsed.ok && !isKnownTag && (
            <Message
              tone="error"
              text={`Unknown component "${parsed.tag.name}" — try one of: ${PLAYGROUND_TAGS.join(", ")}.`}
            />
          )}
          {parsed.ok && isKnownTag && status === "error" && (
            <Message
              tone="error"
              text={registrationError ?? "Failed to load this component."}
            />
          )}
          {parsed.ok && isKnownTag && status === "loading" && (
            <Message tone="info" text="Loading component…" />
          )}
          {parsed.ok && isKnownTag && status === "ready" && tagName && (
            // `key` forces React to mount a fresh DOM node (and re-run the
            // attribute effect against it) whenever the tag itself
            // changes, e.g. switching from <met figure> to <met math>
            // mid-edit rather than trying to reuse an incompatible node.
            <div key={tagName} style={{ width: "100%" }}>
              {createElement(`met-${tagName}`, { ref: hostRef })}
            </div>
          )}
        </div>
        {imagesJsonError && (
          <Message
            tone="warn"
            text={`"images" isn't valid JSON yet (${imagesJsonError}) — the grid can't render until it is.`}
          />
        )}
        {parsed.ok && isKnownTag && unknownChildTags.length > 0 && (
          <Message
            tone="warn"
            text={`Unrecognized child component(s) "${unknownChildTags.join('", "')}" — try one of: ${PLAYGROUND_TAGS.join(", ")}.`}
          />
        )}
        {parsed.ok && Object.keys(parsed.tag.attrs).length > 0 && (
          <details>
            <summary
              style={{
                cursor: "pointer",
                fontSize: "0.78rem",
                fontWeight: 600,
                color: "var(--met-color-text-muted)",
              }}
            >
              Parsed attributes ({Object.keys(parsed.tag.attrs).length})
            </summary>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                marginTop: "0.5rem",
                fontSize: "0.78rem",
              }}
            >
              <tbody>
                {Object.entries(parsed.tag.attrs).map(([name, value]) => (
                  <tr
                    key={name}
                    style={{ borderTop: "1px solid rgba(0,0,0,0.06)" }}
                  >
                    <td
                      style={{
                        padding: "0.3rem 0.5rem 0.3rem 0",
                        fontFamily: MONO_FONT,
                        whiteSpace: "nowrap",
                        verticalAlign: "top",
                      }}
                    >
                      {name}
                    </td>
                    <td
                      style={{
                        padding: "0.3rem 0",
                        fontFamily: MONO_FONT,
                        color: "var(--met-color-text-muted)",
                        wordBreak: "break-word",
                      }}
                    >
                      {value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </div>
    </div>
  );
}

function StatusPill({
  parsed,
  status,
}: {
  parsed: ReturnType<typeof parseWikiMarkup>;
  status: RegistrationStatus;
}) {
  let label = "Parse error";
  let color = "#c0392b";
  if (parsed.ok) {
    if (status === "loading") {
      label = "Loading…";
      color = "#b8860b";
    } else if (status === "error") {
      label = "Load error";
      color = "#c0392b";
    } else {
      label = "Live";
      color = "#1a8f5f";
    }
  }
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.35rem",
        color,
      }}
    >
      <span
        style={{ width: 6, height: 6, borderRadius: "50%", background: color }}
      />
      {label}
    </span>
  );
}

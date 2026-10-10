import { tableContract } from "../../contracts/table.contract";
import {
  defineMetLightElement,
  type LightElementBehavior,
} from "../../custom-elements/defineMetLightElement";
import { buildCaptionHtml } from "../../shared/RichCaption";
import {
  enhanceRichDom,
  mightContainMath,
  postProcess,
  sanitizeRichText,
} from "../../shared/RichText";
import { SHADOW_PRESETS } from "../../shared/shadowPresets";
import {
  ANIMATION_STYLES,
  type AnimationStyle,
  runEntranceAnimation,
} from "../../shared/useEntranceAnimation";
import type { TableProps } from "./Table";

type TableHost = HTMLElement & Partial<TableProps>;

const ALIGNMENTS = ["left", "center", "right"] as const;
const LENGTH = /^\d+(?:\.\d+)?(?:px|%|rem|em|ch|ex|vw|vh|cm|mm|in|pt)$/;
const NUMBER = /^\d+(?:\.\d+)?$/;

let captionCounter = 0;

/**
 * Title + caption as one rich-text string. Unlike Figure's captions, a
 * table title is typically a label that already ends in punctuation
 * ("Table 1."), so it is joined with a plain space rather than `: `.
 */
function tableCaptionHtml(title?: string, caption?: string): string {
  if (!title || !caption) return buildCaptionHtml(title, caption);
  const separator = /[.:!?]\s*$/.test(title) ? " " : ": ";
  return `<strong>${title}</strong>${separator}${caption}`;
}

/** A bare number is px; a number with a known unit is kept; anything else is rejected. */
function toLength(token: string | undefined): string | null {
  if (!token) return null;
  if (NUMBER.test(token)) return `${token}px`;
  return LENGTH.test(token) ? token : null;
}

/**
 * Validates a CSS color before it is written into a custom property, so a
 * malformed or hostile value (e.g. `url(...)`, a stray `;`) is ignored
 * rather than reaching the stylesheet.
 */
function toColor(value: string | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports("color", v) ? v : null;
  }
  return /^[#\w(),.%\s/-]+$/.test(v) ? v : null;
}

function tokens(value: string | undefined): string[] {
  return value?.trim() ? value.trim().split(/\s+/) : [];
}

/**
 * `<met-table>` enhances the one authored table it wraps, in place:
 * - frames it in a horizontally scrollable region (DokuWiki's own
 *   `div.table` wrapper when present),
 * - generates a caption as a sibling of that frame - so frame and caption
 *   are always exactly as wide as the host, on any viewport,
 * - applies `column-widths`/`column-align`, typesets math in cells once,
 * - and plays the optional entrance animation.
 * Every step is idempotent so attribute edits and late-arriving children
 * (parser-created elements connect before their content) just re-run it.
 * Appearance is entirely `inc/table.css`; JS only writes private custom
 * properties for values CSS can't express as attribute selectors.
 */
class TableBehavior implements LightElementBehavior {
  readonly #host: TableHost;
  readonly #children: MutationObserver;
  readonly #resize: ResizeObserver;
  #table: HTMLTableElement | null = null;
  #frame: HTMLElement | null = null;
  #caption: HTMLElement | null = null;
  #captionHtml = "";
  #typeset = new WeakSet<HTMLTableElement>();
  #animation: { style: AnimationStyle; stop?: () => void } | null = null;
  #revealed = false;

  constructor(host: HTMLElement) {
    this.#host = host;
    this.#children = new MutationObserver((records) =>
      this.#onMutations(records),
    );
    this.#resize = new ResizeObserver(() => this.#syncScrollable());
  }

  connected(): void {
    this.#observe();
    // disconnected() stops the resize observer; an already-framed table
    // that is re-inserted must be watched again.
    if (this.#frame) this.#resize.observe(this.#frame);
    if (this.#table) this.#resize.observe(this.#table);
  }

  #observe(): void {
    this.#children.observe(this.#host, { childList: true });
    if (this.#table) {
      this.#children.observe(this.#table, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      // The table may also be swapped out through its stable wrapper
      // (`frame.replaceChildren(newTable)`): the old table cannot report
      // its own removal, so watch the frame's direct children too.
      if (this.#frame && this.#frame !== this.#host) {
        this.#children.observe(this.#frame, { childList: true });
      }
    } else {
      // No table yet: it may still arrive inside an existing wrapper
      // (DokuWiki's `div.table`), which a host-only observer would miss.
      for (const child of this.#host.children) {
        this.#children.observe(child, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      }
    }
  }

  /**
   * Re-enhances on host child changes, on rows/cells arriving or leaving
   * inside the table, and on authored text that gains math delimiters
   * (`cell.textContent = "$x$"`). Ignores everything produced inside
   * typeset output: MathJax/KaTeX rewrite cell contents asynchronously
   * (`mjx-container`, split text nodes), and reacting to that would loop.
   */
  #onMutations(records: MutationRecord[]): void {
    const structural = (nodes: NodeList) =>
      [...nodes].some(
        (n) =>
          n instanceof HTMLTableElement ||
          n instanceof HTMLTableCellElement ||
          n instanceof HTMLTableRowElement ||
          n instanceof HTMLTableSectionElement,
      );
    const insideMath = (node: Node) =>
      // `mjx-container` holds all of MathJax's output (its assistive MathML
      // and every other `mjx-*` element are descendants of it).
      (node instanceof Element ? node : node.parentElement)?.closest(
        "mjx-container, .katex",
      ) != null;
    const authoredMath = (r: MutationRecord) => {
      if (insideMath(r.target)) return false;
      if (r.type === "characterData") {
        return mightContainMath((r.target as CharacterData).data);
      }
      return [...r.addedNodes].some(
        (n) => n instanceof Text && mightContainMath(n.data),
      );
    };
    let tableChanged = false;
    let hostChanged = false;
    for (const r of records) {
      if (r.target === this.#host) hostChanged = true;
      else if (
        structural(r.addedNodes) ||
        structural(r.removedNodes) ||
        authoredMath(r)
      ) {
        tableChanged = true;
      }
    }
    if (!hostChanged && !tableChanged) return;
    if (tableChanged && this.#table) this.#typeset.delete(this.#table);
    this.update();
  }

  disconnected(): void {
    this.#children.disconnect();
    this.#resize.disconnect();
    this.#stopAnimation();
    // Typesetting that was in flight (or done) while attached may have
    // adopted its stylesheet into a root this table no longer belongs to;
    // reattaching must run the (idempotent) typeset again.
    this.#typeset = new WeakSet();
  }

  update(): void {
    // Our own DOM changes below must not re-trigger this.
    this.#children.disconnect();
    this.#syncVars();
    this.#syncFrame();
    this.#syncCaption();
    this.#syncColumns();
    this.#syncTypeset();
    this.#syncScrollable();
    this.#syncAnimation();
    if (this.#host.isConnected) this.#observe();
  }

  #setVar(name: string, value: string | null): void {
    const prop = `--met-table-${name}-attr`;
    if (value === null) this.#host.style.removeProperty(prop);
    else this.#host.style.setProperty(prop, value);
  }

  #syncVars(): void {
    const h = this.#host;
    // The parsed boolean (every false spelling), resolved against the
    // variant's own default - table.css keys off this, not the raw attribute.
    const striped = h.striped ?? h.variant === "bands";
    h.setAttribute("data-met-striped", String(striped));
    const width = h.width?.trim();
    this.#setVar(
      "width",
      width === "fit"
        ? "fit-content"
        : width === "full"
          ? null
          : toLength(width),
    );
    this.#setVar(
      "max-width",
      typeof h.maxWidth === "number" && h.maxWidth > 0
        ? `${h.maxWidth}px`
        : null,
    );
    this.#setVar("border-color", toColor(h.borderColor));
    this.#setVar("background", toColor(h.background));
    this.#setVar("header-background", toColor(h.headerBackground));
    this.#setVar("text-color", toColor(h.textColor));
    this.#setVar(
      "border-width",
      typeof h.borderWidth === "number" && h.borderWidth >= 0
        ? `${h.borderWidth}px`
        : null,
    );
    this.#setVar(
      "radius",
      typeof h.radius === "number" && h.radius >= 0 ? `${h.radius}px` : null,
    );
    this.#setVar(
      "shadow",
      h.shadow ? (SHADOW_PRESETS[h.shadow] ?? null) : null,
    );
  }

  #syncFrame(): void {
    const table = this.#host.querySelector("table");
    if (table !== this.#table) {
      this.#resize.disconnect();
      const previous = this.#frame;
      this.#table = table;
      this.#frame = null;
      // The table is gone (not merely replaced inside the same frame):
      // don't leave a focusable empty scroll region, or a generated
      // wrapper that a later table would then be framed a second time by.
      if (previous && !(table && previous.contains(table))) {
        this.#releaseFrame(previous);
      }
    }
    if (!table) return;

    if (!this.#frame?.contains(table)) {
      const parent = table.parentElement as HTMLElement;
      let frame: HTMLElement;
      if (parent.parentElement === this.#host && parent.matches(".table")) {
        frame = parent;
      } else {
        frame = document.createElement("div");
        frame.setAttribute("data-met-generated", "");
        table.before(frame);
        frame.append(table);
      }
      frame.classList.add("met-table__frame");
      table.classList.add("met-table__table");
      this.#frame = frame;
      this.#resize.observe(frame);
      this.#resize.observe(table);
    }
  }

  #releaseFrame(frame: HTMLElement): void {
    for (const attr of ["tabindex", "role", "aria-label", "aria-labelledby"]) {
      frame.removeAttribute(attr);
    }
    // Only a wrapper this component created is removed; DokuWiki's own
    // `div.table` stays (and is reused if a table comes back).
    if (frame.hasAttribute("data-met-generated")) {
      frame.replaceWith(...frame.childNodes);
    }
  }

  #syncCaption(): void {
    const h = this.#host;
    const frame = this.#frame;
    const html = frame
      ? sanitizeRichText(tableCaptionHtml(h.title, h.caption))
      : "";

    if (!html || !frame) {
      this.#caption?.remove();
      this.#caption = null;
      this.#captionHtml = "";
      this.#unlabelTable();
      return;
    }

    if (!this.#caption) {
      this.#caption = document.createElement("div");
      this.#caption.className = "met-table__caption";
      this.#caption.id = `met-table-caption-${++captionCounter}`;
    }
    const caption = this.#caption;
    if (html !== this.#captionHtml) {
      this.#captionHtml = html;
      caption.innerHTML = html;
      postProcess(caption, html);
    }
    if (h.captionPosition === "top") {
      if (caption.nextElementSibling !== frame) frame.before(caption);
    } else if (caption.previousElementSibling !== frame) {
      frame.after(caption);
    }
    if (this.#table && !this.#table.hasAttribute("aria-labelledby")) {
      this.#table.setAttribute("aria-labelledby", caption.id);
    }
  }

  #unlabelTable(): void {
    const t = this.#table;
    if (t?.getAttribute("aria-labelledby")?.startsWith("met-table-caption-")) {
      t.removeAttribute("aria-labelledby");
    }
  }

  #syncColumns(): void {
    const table = this.#table;
    if (!table) return;

    table.querySelector(":scope > colgroup[data-met-generated]")?.remove();
    const widths = tokens(this.#host.columnWidths).map(toLength);
    if (widths.some(Boolean)) {
      const colgroup = document.createElement("colgroup");
      colgroup.setAttribute("data-met-generated", "");
      for (const width of widths) {
        const col = document.createElement("col");
        if (width) col.style.width = width;
        colgroup.append(col);
      }
      table.prepend(colgroup);
    }

    for (const cell of table.querySelectorAll("[data-met-align]")) {
      cell.removeAttribute("data-met-align");
    }
    const aligns = tokens(this.#host.columnAlign).map((t) =>
      (ALIGNMENTS as readonly string[]).includes(t) ? t : null,
    );
    if (!aligns.some(Boolean)) return;

    // Walk the row/col grid so rowspan/colspan cells land in the right
    // column. Only single-column cells take a column alignment; spanning
    // (group) headers keep their own, and an author's explicit DokuWiki
    // alignment class always wins.
    const taken: boolean[][] = [];
    [...table.rows].forEach((row, r) => {
      let col = 0;
      for (const cell of row.cells) {
        while (taken[r]?.[col]) col++;
        for (let dr = 0; dr < cell.rowSpan; dr++) {
          taken[r + dr] ??= [];
          for (let dc = 0; dc < cell.colSpan; dc++) {
            (taken[r + dr] as boolean[])[col + dc] = true;
          }
        }
        const align = aligns[col];
        if (
          align &&
          cell.colSpan === 1 &&
          !cell.matches(".leftalign, .centeralign, .rightalign")
        ) {
          cell.setAttribute("data-met-align", align);
        }
        col += cell.colSpan;
      }
    });
  }

  #syncTypeset(): void {
    const table = this.#table;
    const frame = this.#frame;
    // Not while detached: the math stylesheet is adopted into the root the
    // table lives in, which a detached table does not have yet.
    if (
      !table ||
      !frame ||
      !this.#host.isConnected ||
      this.#typeset.has(table)
    ) {
      return;
    }
    this.#typeset.add(table);
    enhanceRichDom(frame);
  }

  /** A horizontally scrolling region must be keyboard-reachable and named. */
  #syncScrollable(): void {
    const frame = this.#frame;
    if (!frame) return;
    if (frame.scrollWidth > frame.clientWidth) {
      frame.tabIndex = 0;
      frame.setAttribute("role", "region");
      if (this.#caption) {
        frame.setAttribute("aria-labelledby", this.#caption.id);
        frame.removeAttribute("aria-label");
      } else {
        frame.setAttribute("aria-label", "Scrollable table");
        // A caption removed since the frame was last named must not leave
        // a dangling reference to its (deleted) id.
        frame.removeAttribute("aria-labelledby");
      }
    } else {
      frame.removeAttribute("tabindex");
      frame.removeAttribute("role");
      frame.removeAttribute("aria-label");
      frame.removeAttribute("aria-labelledby");
    }
  }

  #syncAnimation(): void {
    const requested = this.#host.loadAnimation as AnimationStyle | undefined;
    const style =
      requested && ANIMATION_STYLES.includes(requested) ? requested : "none";
    if (this.#revealed || this.#animation?.style === style) return;
    this.#stopAnimation();
    if (style === "none") return;
    this.#animation = { style };
    this.#animation.stop = runEntranceAnimation(
      this.#host,
      style,
      () => 0,
      () => {
        this.#revealed = true;
      },
    );
  }

  #stopAnimation(): void {
    this.#animation?.stop?.();
    if (!this.#revealed && this.#animation) {
      this.#host.style.removeProperty("opacity");
      this.#host.style.removeProperty("transform");
    }
    this.#animation = null;
  }
}

defineMetLightElement(tableContract, (host) => new TableBehavior(host));

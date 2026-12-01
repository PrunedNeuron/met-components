import { tableContract } from "../../contracts/table.contract";
import {
  defineMetLightElement,
  type LightElementBehavior,
} from "../../custom-elements/defineMetLightElement";
import { toLength } from "../../shared/cssLength";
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
const VARIANTS = ["modern", "academic", "matrix", "contrast"] as const;
type Variant = (typeof VARIANTS)[number];
const COLUMN_LINES = ["none", "groups", "all"] as const;
type ColumnLines = (typeof COLUMN_LINES)[number];
/** Column lines a variant draws unless `column-lines` says otherwise. */
const DEFAULT_LINES: Record<Variant, ColumnLines> = {
  modern: "groups",
  academic: "none",
  matrix: "all",
  contrast: "groups",
};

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

/**
 * `grid` and `bands` are the pre-redesign names, kept as documented aliases:
 * `grid` is `matrix`; `bands` is `modern` (its default stripes are applied
 * in `#syncVars`).
 */
function resolveVariant(value: string | undefined): Variant {
  if (value === "grid") return "matrix";
  if (value === "bands") return "modern";
  return (VARIANTS as readonly string[]).includes(value ?? "")
    ? (value as Variant)
    : "modern";
}

/**
 * The wrapper a template already put around the table: an element that
 * holds only the table and sits directly in the host (or in our own
 * wrap, after a swap). Decided by position, not by class name - DokuWiki
 * emits `div.table`, Bootstrap3 rewrites its class to `-responsive`, other
 * templates differ - so the table is never framed twice.
 */
function existingWrapper(
  table: HTMLTableElement,
  host: HTMLElement,
  wrap: HTMLElement | null,
): HTMLElement | null {
  const parent = table.parentElement;
  if (!(parent instanceof HTMLDivElement) || parent.children.length !== 1) {
    return null;
  }
  return parent.parentElement === host || parent.parentElement === wrap
    ? parent
    : null;
}

/** Framework presentation classes: `table`, `table-striped`, `table-responsive`, ... */
const TEMPLATE_TABLE_CLASS = /^table(?:-[a-z]+)?$/;

/**
 * Removes only those presentation classes (never `inline`, `sortable` or
 * anything else), because a framework's `.table` rules - including ones
 * marked `!important` - would otherwise decide striping, padding, borders
 * and header alignment instead of the component's own props.
 */
function dropTemplateTableClasses(el: Element): void {
  const stale = [...el.classList].filter((c) => TEMPLATE_TABLE_CLASS.test(c));
  if (stale.length) el.classList.remove(...stale);
}

/** Writes an attribute only when it changes (or removes it for `null`). */
function setAttr(el: Element, name: string, value: string | null): void {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) {
    el.setAttribute(name, value);
  }
}

function tokens(value: string | undefined): string[] {
  return value?.trim() ? value.trim().split(/\s+/) : [];
}

type Slot = { cell: HTMLTableCellElement; row: number; col: number };

/**
 * Places every cell on the row/column grid, so `rowspan`/`colspan` cells
 * land on the right columns. This is the one thing CSS cannot derive: a
 * cell's column index (and so which cells end a column group or the table).
 *
 * Follows the HTML table model: a row span never extends past the end of
 * its row group (`<thead>`/`<tbody>`/`<tfoot>`), and `rowspan="0"` spans to
 * that end. Rows still covered by a row-spanning cell are tracked as
 * column intervals rather than a dense cell-by-cell grid, so the cost is
 * proportional to the cells actually authored - never to `rowspan x
 * colspan`, which wiki markup can make enormous for a tiny table.
 */
export function mapGrid(rows: readonly HTMLTableRowElement[]): {
  slots: Slot[];
  columns: number;
} {
  // Columns [start, end) are covered for every row index below `until`.
  type Span = { start: number; end: number; until: number };
  const slots: Slot[] = [];
  let columns = 0;
  let active: Span[] = [];
  let groupEnd = 0;
  rows.forEach((row, r) => {
    if (r >= groupEnd) {
      // A new row group: nothing spans into it. Its rows are contiguous.
      active = [];
      groupEnd = r + 1;
      while (rows[groupEnd]?.parentNode === row.parentNode) groupEnd++;
    }
    active = active
      .filter((s) => s.until > r)
      .sort((a, b) => a.start - b.start);
    const added: Span[] = [];
    let col = 0;
    let next = 0;
    for (const cell of row.cells) {
      // Skip past every interval covering the cursor. Sorted by start, so
      // once one starts beyond the cursor, all later ones do too.
      while (next < active.length && (active[next] as Span).start <= col) {
        col = Math.max(col, (active[next] as Span).end);
        next++;
      }
      slots.push({ cell, row: r, col });
      const rowSpan =
        cell.rowSpan === 0
          ? groupEnd - r
          : Math.min(cell.rowSpan, groupEnd - r);
      if (rowSpan > 1) {
        added.push({ start: col, end: col + cell.colSpan, until: r + rowSpan });
      }
      col += cell.colSpan;
      columns = Math.max(columns, col);
    }
    active.push(...added);
  });
  return { slots, columns };
}

/**
 * Header tiers: a `<thead>`'s rows, else (DokuWiki emits none) the leading
 * rows made only of `<th>` that precede the first row holding a `<td>`.
 */
function headerRows(
  table: HTMLTableElement,
  rows: readonly HTMLTableRowElement[],
): Set<HTMLTableRowElement> {
  if (table.tHead?.rows.length) return new Set(table.tHead.rows);
  const firstData = rows.findIndex((row) =>
    [...row.cells].some((cell) => cell.tagName === "TD"),
  );
  return new Set(firstData > 0 ? rows.slice(0, firstData) : []);
}

/**
 * `<met-table>` enhances the one authored table it wraps, in place:
 * - builds one shell around it (`met-table > .met-table__shell`) holding a
 *   horizontally scrollable region (DokuWiki's own `div.table` wrapper when
 *   present, reused as `.met-table__scroll`) and the generated caption, so
 *   the caption is inside the same surface and only the table scrolls,
 * - marks what CSS cannot derive from the table itself (header tiers,
 *   column groups, the label column, the last column) as `data-met-*`,
 * - applies `column-widths`/`column-align`, typesets math in cells once,
 * - and plays the optional entrance animation.
 * Every step is idempotent so attribute edits and late-arriving children
 * (parser-created elements connect before their content) just re-run it.
 * Authored cell content is never rewritten. Appearance is entirely
 * `inc/table.css`; JS only writes private custom properties for values CSS
 * can't express as attribute selectors.
 */
class TableBehavior implements LightElementBehavior {
  readonly #host: TableHost;
  readonly #children: MutationObserver;
  readonly #resize: ResizeObserver;
  // Coalesced to one update per frame: scroll events can fire far more
  // often than the screen repaints, and each update reads layout
  // (scrollWidth, computed direction) - doing it per event is wasted work
  // on the main thread while the reader is scrolling.
  #scrollFrame = 0;
  readonly #onScroll = (): void => {
    if (this.#scrollFrame) return;
    this.#scrollFrame = requestAnimationFrame(() => {
      this.#scrollFrame = 0;
      this.#syncScrollable();
    });
  };
  #table: HTMLTableElement | null = null;
  #shell: HTMLElement | null = null;
  #wrap: HTMLElement | null = null;
  #scroller: HTMLElement | null = null;
  #caption: HTMLElement | null = null;
  #captionHtml = "";
  #captionRaw = "";
  #captionSanitized = "";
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
    // disconnected() stops both observers; an already-enhanced table that is
    // re-inserted must be watched again.
    this.#watchScroller();
  }

  #watchScroller(): void {
    if (this.#scroller) {
      this.#resize.observe(this.#scroller);
      this.#scroller.addEventListener("scroll", this.#onScroll, {
        passive: true,
      });
    }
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
      // (`scroller.replaceChildren(newTable)`): the old table cannot report
      // its own removal, so watch the scroller's direct children too.
      if (this.#scroller) {
        this.#children.observe(this.#scroller, { childList: true });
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
    this.#scroller?.removeEventListener("scroll", this.#onScroll);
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
    this.#syncShell();
    this.#syncCaption();
    this.#syncGrid();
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
    const variant = resolveVariant(h.variant);
    // Resolved presets, so table.css keys off a closed set of values: the
    // legacy aliases, the parsed boolean (every false spelling) and the
    // variant's own default column lines. `bands` is `modern` + stripes
    // unless `striped` says otherwise.
    const striped = h.striped ?? h.variant === "bands";
    const lines = (COLUMN_LINES as readonly string[]).includes(
      h.columnLines ?? "",
    )
      ? (h.columnLines as ColumnLines)
      : DEFAULT_LINES[variant];
    setAttr(h, "data-met-variant", variant);
    setAttr(h, "data-met-striped", String(striped));
    setAttr(h, "data-met-lines", lines);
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

  /**
   * Builds (once) `.met-table__shell > .met-table__scroll-wrap >
   * .met-table__scroll > table`. DokuWiki's own `div.table` is reused as the
   * scroller; otherwise one is generated. Moves nodes, never rewrites them.
   */
  #syncShell(): void {
    const host = this.#host;
    // `host.replaceChildren(...)` / `innerHTML` detached the whole shell.
    if (this.#shell && this.#shell.parentElement !== host) {
      this.#dropShell();
    }
    const table = host.querySelector("table");
    if (table !== this.#table) {
      this.#resize.disconnect();
      this.#table = table;
    }
    if (!table) {
      this.#releaseShell();
      return;
    }

    if (!this.#scroller?.contains(table)) {
      const existing = existingWrapper(table, host, this.#wrap);
      let scroller: HTMLElement;
      if (existing) {
        scroller = existing;
      } else {
        scroller = document.createElement("div");
        scroller.setAttribute("data-met-generated", "");
        table.before(scroller);
        scroller.append(table);
      }
      this.#bindScroller(scroller);
    }
    const scroller = this.#scroller as HTMLElement;
    // Templates add their own table presentation classes to the native
    // table and its wrapper (Bootstrap3: `table table-striped
    // table-condensed`, `table-responsive`). Their rules would fight the
    // component's own, so those classes are dropped here; see
    // `dropTemplateTableClasses`.
    dropTemplateTableClasses(table);
    if (!scroller.hasAttribute("data-met-generated")) {
      dropTemplateTableClasses(scroller);
    }
    table.classList.add("met-table__data");

    if (!this.#shell) {
      this.#shell = document.createElement("div");
      this.#shell.className = "met-table__shell";
      this.#wrap = document.createElement("div");
      this.#wrap.className = "met-table__scroll-wrap";
      this.#shell.append(this.#wrap);
      scroller.before(this.#shell);
    }
    if (scroller.parentElement !== this.#wrap) {
      (this.#wrap as HTMLElement).append(scroller);
    }
    this.#watchScroller();
  }

  /** Makes `scroller` the scroll region, retiring the previous one. */
  #bindScroller(scroller: HTMLElement): void {
    const previous = this.#scroller;
    if (previous && previous !== scroller) {
      this.#retireScroller(previous);
      // An authored wrapper that is not ours stays where it was.
      if (!previous.hasAttribute("data-met-generated")) {
        this.#shell?.before(previous);
      } else if (previous.parentElement) {
        previous.remove();
      }
    }
    scroller.classList.add("met-table__scroll");
    this.#scroller = scroller;
  }

  #retireScroller(scroller: HTMLElement): void {
    scroller.removeEventListener("scroll", this.#onScroll);
    scroller.classList.remove("met-table__scroll");
    for (const attr of ["tabindex", "role", "aria-label", "aria-labelledby"]) {
      scroller.removeAttribute(attr);
    }
  }

  #dropShell(): void {
    this.#shell = null;
    this.#wrap = null;
    this.#caption?.remove();
    this.#captionHtml = "";
    if (this.#scroller) this.#retireScroller(this.#scroller);
    this.#scroller = null;
  }

  /** The table is gone: undo the shell without leaving a focusable remnant. */
  #releaseShell(): void {
    const shell = this.#shell;
    const scroller = this.#scroller;
    this.#caption?.remove();
    this.#caption = null;
    this.#captionHtml = "";
    if (scroller) this.#retireScroller(scroller);
    if (shell?.parentElement === this.#host) {
      // Only a wrapper this component created is removed; DokuWiki's own
      // `div.table` stays (and is reused if a table comes back).
      const kept = !scroller
        ? []
        : scroller.hasAttribute("data-met-generated")
          ? [...scroller.childNodes]
          : [scroller];
      shell.replaceWith(...kept);
    }
    this.#shell = null;
    this.#wrap = null;
    this.#scroller = null;
  }

  #syncCaption(): void {
    const h = this.#host;
    const shell = this.#shell;
    const wrap = this.#wrap;
    // DOMPurify runs only when the authored title/caption text changed,
    // not on every update (any table prop change lands here).
    const raw = shell && wrap ? tableCaptionHtml(h.title, h.caption) : "";
    if (raw !== this.#captionRaw) {
      this.#captionRaw = raw;
      this.#captionSanitized = raw ? sanitizeRichText(raw) : "";
    }
    const html = this.#captionSanitized;

    if (!html || !shell || !wrap) {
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
      if (caption.nextElementSibling !== wrap) wrap.before(caption);
    } else if (caption.previousElementSibling !== wrap) {
      wrap.after(caption);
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

  /**
   * One walk over the row/column grid for everything that depends on a
   * cell's column: `column-widths`, `column-align`, and the markers
   * table.css needs and cannot derive (`data-met-*`, see its header).
   */
  #syncGrid(): void {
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

    const rows = [...table.rows];
    const { slots, columns } = mapGrid(rows);
    const head = headerRows(table, rows);
    const headRows = rows.filter((row) => head.has(row));
    const aligns = tokens(this.#host.columnAlign).map((t) =>
      (ALIGNMENTS as readonly string[]).includes(t) ? t : null,
    );

    // A row-header column: every column-0 cell is then a label.
    const labelled = slots.some(
      (s) =>
        s.col === 0 &&
        s.cell.tagName === "TH" &&
        !head.has(rows[s.row] as HTMLTableRowElement),
    );
    // Group headers: spanning `<th>` in a header tier that has another tier
    // below it. Alternating tone is what makes adjacent groups legible.
    const groupTone = new Map<HTMLTableCellElement, "a" | "b">();
    const boundaries = new Set<number>();
    if (labelled) boundaries.add(0);
    for (const slot of slots) {
      const tier = headRows.indexOf(rows[slot.row] as HTMLTableRowElement);
      if (
        tier >= 0 &&
        tier < headRows.length - 1 &&
        slot.cell.tagName === "TH" &&
        slot.cell.colSpan > 1
      ) {
        groupTone.set(slot.cell, groupTone.size % 2 === 0 ? "a" : "b");
        boundaries.add(slot.col + slot.cell.colSpan - 1);
      }
    }
    boundaries.delete(columns - 1);

    rows.forEach((row) => {
      const tier = headRows.indexOf(row);
      setAttr(
        row,
        "data-met-head",
        tier < 0
          ? null
          : [
              tier === 0 ? "first" : "",
              tier === headRows.length - 1 ? "last" : "",
              headRows.length === 1 ? "single" : "",
            ]
              .filter(Boolean)
              .join(" "),
      );
    });

    for (const { cell, col } of slots) {
      const end = col + cell.colSpan - 1;
      setAttr(cell, "data-met-group", groupTone.get(cell) ?? null);
      setAttr(
        cell,
        "data-met-label",
        labelled && col === 0 && cell.colSpan === 1 ? "" : null,
      );
      setAttr(cell, "data-met-group-end", boundaries.has(end) ? "" : null);
      setAttr(cell, "data-met-end", end === columns - 1 ? "" : null);
      // Only single-column cells take a column alignment; spanning (group)
      // headers keep their own, and an author's explicit DokuWiki alignment
      // class always wins.
      const align = aligns[col];
      setAttr(
        cell,
        "data-met-align",
        align &&
          cell.colSpan === 1 &&
          !cell.matches(".leftalign, .centeralign, .rightalign")
          ? align
          : null,
      );
    }
  }

  #syncTypeset(): void {
    const table = this.#table;
    const scroller = this.#scroller;
    // Not while detached: the math stylesheet is adopted into the root the
    // table lives in, which a detached table does not have yet.
    if (
      !table ||
      !scroller ||
      !this.#host.isConnected ||
      this.#typeset.has(table)
    ) {
      return;
    }
    this.#typeset.add(table);
    enhanceRichDom(scroller);
  }

  /**
   * A horizontally scrolling region must be keyboard-reachable and named,
   * and the wrapper shows a fade only on the side that has more to reveal.
   */
  #syncScrollable(): void {
    const scroller = this.#scroller;
    if (!scroller) return;
    const max = scroller.scrollWidth - scroller.clientWidth;
    const overflow = max > 1;
    if (overflow) {
      setAttr(scroller, "tabindex", "0");
      setAttr(scroller, "role", "region");
      if (this.#caption) {
        setAttr(scroller, "aria-labelledby", this.#caption.id);
        setAttr(scroller, "aria-label", null);
      } else {
        setAttr(scroller, "aria-label", "Scrollable table");
        // A caption removed since the region was last named must not leave
        // a dangling reference to its (deleted) id.
        setAttr(scroller, "aria-labelledby", null);
      }
    } else {
      for (const attr of [
        "tabindex",
        "role",
        "aria-label",
        "aria-labelledby",
      ]) {
        setAttr(scroller, attr, null);
      }
    }
    const wrap = this.#wrap;
    if (!wrap) return;
    // `scrollLeft` is 0 at the start edge and negative toward the end in RTL.
    const x = scroller.scrollLeft;
    const rtl = getComputedStyle(scroller).direction === "rtl";
    const hiddenLeft = rtl ? max + x : x;
    const hiddenRight = rtl ? -x : max - x;
    setAttr(wrap, "data-left", String(overflow && hiddenLeft > 1));
    setAttr(wrap, "data-right", String(overflow && hiddenRight > 1));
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

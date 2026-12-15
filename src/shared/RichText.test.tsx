import { render } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  enhanceRichDom,
  mightContainMath,
  postProcess,
  RichText,
  sanitizeRichText,
} from "./RichText";

const typeset = vi.hoisted(() => vi.fn());
/** Holds the engine's render queue while set, like an earlier render or a slow load. */
const queue = vi.hoisted(() => ({
  hold: null as Promise<void> | null,
  entered: vi.fn(),
}));
vi.mock("./mathjax/engine", () => ({
  // Mirrors engine.ts: the generation is checked when the queued render
  // runs, and an obsolete one leaves the element alone.
  renderMathInScope: async (el: HTMLElement, isCurrent = () => true) => {
    queue.entered(el);
    if (queue.hold) await queue.hold;
    if (!isCurrent()) return null;
    typeset(el);
    return "";
  },
}));
vi.mock("./mathConfig", () => ({ MATH_FONT: "mathjax-newcm" }));

function cell(html: string): HTMLElement {
  const el = document.createElement("td");
  el.innerHTML = html;
  document.body.append(el);
  return el;
}

describe("sanitizeRichText (untrusted string HTML)", () => {
  it("keeps links and inline formatting, drops script and event handlers", () => {
    const out = sanitizeRichText(
      '<b>x</b> <a href="https://a.test" onclick="evil()">l</a><script>1</script><img src=x onerror=evil()>',
    );
    expect(out).toContain("<b>x</b>");
    expect(out).toContain('href="https://a.test"');
    expect(out).not.toMatch(/onclick|onerror|script/);
  });

  it("forces rel=noopener on target=_blank links", () => {
    const out = sanitizeRichText(
      '<a href="https://a.test" target="_blank">l</a>',
    );
    expect(out).toContain('rel="noopener noreferrer"');
  });
});

describe("enhanceRichDom (trusted, already-parsed DOM)", () => {
  it("links bare URLs in plain text and leaves existing anchors alone", () => {
    const el = cell(
      'see https://example.org/x and <a href="https://kept.test">https://kept.test</a>',
    );
    const existing = el.querySelector("a") as HTMLAnchorElement;
    enhanceRichDom(el);
    const anchors = [...el.querySelectorAll("a")];
    expect(anchors).toHaveLength(2);
    expect(anchors[1]).toBe(existing);
    expect(anchors[0]?.getAttribute("href")).toBe("https://example.org/x");
    expect(anchors[0]?.rel).toBe("noopener noreferrer");
  });

  it("never touches code, pre, rendered math or <met-math>", () => {
    const el = cell(
      "<code>https://c.test</code><pre>https://p.test</pre>" +
        "<mjx-container>https://m.test</mjx-container>" +
        '<span class="katex">https://k.test</span><met-math>https://x.test</met-math>',
    );
    const before = el.innerHTML;
    enhanceRichDom(el);
    expect(el.innerHTML).toBe(before);
    expect(el.querySelectorAll("a")).toHaveLength(0);
  });

  it("is idempotent: repeated passes add no anchors and keep the same nodes", () => {
    const el = cell("https://example.org <em>x</em> and https://second.test/a");
    enhanceRichDom(el);
    const snapshot = el.innerHTML;
    const em = el.querySelector("em");
    enhanceRichDom(el);
    enhanceRichDom(el);
    expect(el.innerHTML).toBe(snapshot);
    expect(el.querySelector("em")).toBe(em);
    expect(el.querySelectorAll("a")).toHaveLength(2);
  });

  it("only loads the math engine for text that still has raw delimiters", async () => {
    typeset.mockClear();
    enhanceRichDom(cell("plain text, 5 apples"));
    enhanceRichDom(
      cell("<mjx-container>x</mjx-container> and <code>$not$</code>"),
    );
    await Promise.resolve();
    expect(typeset).not.toHaveBeenCalled();

    const math = cell("value $x^2$ here");
    enhanceRichDom(math);
    await vi.waitFor(() => expect(typeset).toHaveBeenCalledTimes(1));
    expect(typeset).toHaveBeenCalledWith(math);
  });

  it("detects math delimiters", () => {
    expect(mightContainMath("a $x$ b")).toBe(true);
    expect(mightContainMath("\\(x\\)")).toBe(true);
    expect(mightContainMath("no math")).toBe(false);
  });
});

describe("RichText component", () => {
  it("renders sanitized HTML, links bare URLs, and keeps enhanced content across parent re-renders", async () => {
    const html = sanitizeRichText("<strong>T</strong> https://example.org");
    const { container, rerender } = render(
      createElement("div", { "data-n": 1 }, createElement(RichText, { html })),
    );
    await vi.waitFor(() =>
      expect(container.querySelector("a")?.getAttribute("href")).toBe(
        "https://example.org",
      ),
    );
    const anchor = container.querySelector("a");

    rerender(
      createElement("div", { "data-n": 2 }, createElement(RichText, { html })),
    );
    expect(container.querySelector("a")).toBe(anchor);
    expect(container.querySelectorAll("a")).toHaveLength(1);
  });
});

describe("enhanceRichDom efficiency and stale typesetting", () => {
  it("prunes skipped subtrees instead of testing every text node inside them", () => {
    const math = Array.from(
      { length: 200 },
      (_, i) => `<span>${i}</span>`,
    ).join("");
    const el = cell(`plain <mjx-container>${math}</mjx-container> text`);
    const closest = vi.spyOn(Element.prototype, "closest");
    enhanceRichDom(el);
    expect(closest.mock.calls.length).toBeLessThan(10);
    closest.mockRestore();
  });

  it("typesets content that is detached while the engine loads, so a reinserted element shows math", async () => {
    typeset.mockClear();
    const el = cell("$x$");
    enhanceRichDom(el);
    el.remove();
    await vi.waitFor(() => expect(typeset).toHaveBeenCalledTimes(1));
    document.body.append(el);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(typeset).toHaveBeenCalledTimes(1);
  });

  it("a re-scan with no raw math left does not cancel the pending typeset", async () => {
    typeset.mockClear();
    const el = cell("$x$");
    enhanceRichDom(el);
    enhanceRichDom(cell("plain"));
    typesetAgainWithoutMath(el);
    await vi.waitFor(() => expect(typeset).toHaveBeenCalledTimes(1));
  });
});

/** Mimics the post-typesetting pass: same element, no raw delimiters. */
function typesetAgainWithoutMath(el: HTMLElement): void {
  el.innerHTML = "<mjx-container>x</mjx-container>";
  enhanceRichDom(el);
}

describe("postProcess invalidates pending typesetting on content replacement", () => {
  /**
   * Resolves once the engine has processed everything queued so far: a
   * control element typeset last is only reached after every earlier call
   * has been checked against its generation.
   */
  async function settle(): Promise<void> {
    const control = cell("$c$");
    postProcess(control, "$c$");
    await vi.waitFor(() =>
      expect(typeset.mock.calls.some(([el]) => el === control)).toBe(true),
    );
    typeset.mock.calls.splice(
      typeset.mock.calls.findIndex(([el]) => el === control),
      1,
    );
  }

  it("math replaced by plain text is never typeset", async () => {
    typeset.mockClear();
    const el = cell("$x$");
    postProcess(el, "$x$");
    el.innerHTML = "plain";
    postProcess(el, "plain");
    await settle();
    expect(typeset).not.toHaveBeenCalled();
  });

  it("math replaced by other math typesets only the newest content", async () => {
    typeset.mockClear();
    const el = cell("$a$");
    postProcess(el, "$a$");
    el.innerHTML = "$b$";
    postProcess(el, "$b$");
    await settle();
    expect(typeset).toHaveBeenCalledTimes(1);
    expect(typeset.mock.calls[0]?.[0]).toBe(el);
  });

  it("repeated replacements settle on the last content only", async () => {
    typeset.mockClear();
    const el = cell("");
    for (const html of ["$a$", "plain", "$c$", "text", "$e$"]) {
      el.innerHTML = html;
      postProcess(el, html);
    }
    await settle();
    expect(typeset).toHaveBeenCalledTimes(1);
  });

  it("a replacement while detached cancels the earlier content", async () => {
    typeset.mockClear();
    const el = cell("$x$");
    postProcess(el, "$x$");
    el.remove();
    el.innerHTML = "plain";
    postProcess(el, "plain");
    document.body.append(el);
    await settle();
    expect(typeset).not.toHaveBeenCalled();
  });

  it("content replaced after the render was queued is never typeset by the obsolete render", async () => {
    typeset.mockClear();
    queue.entered.mockClear();
    let release!: () => void;
    queue.hold = new Promise((resolve) => {
      release = resolve;
    });
    const el = cell("$x$");
    postProcess(el, "$x$");
    // The render is now inside the engine, waiting for its turn.
    await vi.waitFor(() => expect(queue.entered).toHaveBeenCalledWith(el));
    el.innerHTML = "plain";
    postProcess(el, "plain");
    queue.hold = null;
    release();
    await settle();
    expect(typeset).not.toHaveBeenCalled();
  });

  it("generations are per element", async () => {
    typeset.mockClear();
    const a = cell("$a$");
    const b = cell("$b$");
    postProcess(a, "$a$");
    postProcess(b, "$b$");
    b.innerHTML = "plain";
    postProcess(b, "plain");
    await settle();
    expect(typeset).toHaveBeenCalledTimes(1);
    expect(typeset.mock.calls[0]?.[0]).toBe(a);
  });
});

describe("rich math eligibility", () => {
  it("ignores HTML attributes, excluded regions and separate fields", async () => {
    typeset.mockClear();
    const raw =
      '<strong>$left</strong>right$ <a href="/$attr$">link</a><span contenteditable>$edit$</span><code>$x$</code><pre>$y$</pre><span data-no-math>$skip$</span>';
    const el = cell(sanitizeRichText(raw));
    postProcess(el, raw);
    const control = cell("$ok$");
    enhanceRichDom(control);
    await vi.waitFor(() => expect(typeset).toHaveBeenCalledWith(control));
    expect(typeset).toHaveBeenCalledTimes(1);
  });
  it("typesets linked text without nesting links", async () => {
    typeset.mockClear();
    const el = cell('<a href="/detail">www.example.org $x$</a>');
    enhanceRichDom(el);
    await vi.waitFor(() => expect(typeset).toHaveBeenCalledWith(el));
    expect(el.querySelectorAll("a")).toHaveLength(1);
  });
  it("keeps adjacent text and line-break markup within one expression", async () => {
    typeset.mockClear();
    const el = cell("<b>$a<wbr>+b$</b>");
    enhanceRichDom(el);
    await vi.waitFor(() => expect(typeset).toHaveBeenCalledWith(el));
  });
});

it("protects mathematical comparisons before sanitizing rich text", () => {
  const html = sanitizeRichText(
    '<b>Test</b> $x<y$ and $a<wbr>+b$ <img src="a" onerror="bad()">',
  );
  expect(html).toContain("<b>Test</b> $x&lt;y$ and $a<wbr>+b$");
  expect(html).not.toContain("onerror");
});

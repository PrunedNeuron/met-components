import { describe, expect, it, vi } from "vitest";
import { postProcess } from "./RichText";

// The KaTeX path, with its stylesheet load held open so content can change
// while the engine is still "loading".
vi.mock("./mathConfig", () => ({ MATH_FONT: null }));
const gate = vi.hoisted(() => {
  let release: (css: string) => void = () => {};
  return {
    next(): Promise<string> {
      return new Promise((resolve) => {
        release = resolve;
      });
    },
    release: (css = "") => release(css),
  };
});
vi.mock("./katexStyles", () => ({ loadKatexCss: () => gate.next() }));
const render = vi.hoisted(() =>
  vi.fn((el: HTMLElement) => {
    el.innerHTML = el.innerHTML.replace(
      /\$([^$]+)\$/g,
      '<span class="katex">$1</span>',
    );
  }),
);
vi.mock("katex/contrib/auto-render", () => ({ default: render }));

function host(html: string): HTMLElement {
  const shadowHost = document.createElement("div");
  document.body.append(shadowHost);
  const el = document.createElement("span");
  el.innerHTML = html;
  shadowHost.attachShadow({ mode: "open" }).append(el);
  return el;
}

describe("KaTeX typesetting with a delayed engine", () => {
  it("typesets and tags LaTeX sources when nothing changed", async () => {
    render.mockClear();
    const el = host("$x^2$");
    postProcess(el, "$x^2$");
    gate.release();
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    expect(el.querySelector(".katex")?.getAttribute("data-tex")).toBe("$x^2$");
  });

  it("does not typeset or tag content replaced by plain text while loading", async () => {
    render.mockClear();
    const el = host("$x$");
    postProcess(el, "$x$");
    el.innerHTML = "plain $5 and $6";
    postProcess(el, "plain");
    gate.release();
    // A later caption that does typeset proves the engine has run.
    const control = host("$c$");
    postProcess(control, "$c$");
    gate.release();
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    expect(render.mock.calls[0]?.[0]).toBe(control);
    expect(el.innerHTML).toBe("plain $5 and $6");
  });

  it("typesets a detached shadow host's content and keeps it on reconnection", async () => {
    render.mockClear();
    const el = host("$y$");
    const shadowHost = (el.getRootNode() as ShadowRoot).host;
    postProcess(el, "$y$");
    shadowHost.remove();
    gate.release();
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    document.body.append(shadowHost);
    expect(render).toHaveBeenCalledTimes(1);
    expect(el.querySelector(".katex")?.getAttribute("data-tex")).toBe("$y$");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./Slider.element";
import "../slide/Slide.element";

type SliderEl = HTMLElement & {
  index: number;
  next(): void;
  prev(): void;
  goTo(i: number): void;
  play(): void;
  pause(): void;
};

let observers = 0;
let disconnects = 0;

beforeEach(() => {
  observers = 0;
  disconnects = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {
        observers++;
      }
      unobserve() {}
      disconnect() {
        disconnects++;
      }
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  Element.prototype.scrollTo = vi.fn() as never;
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** A fade-mode slider: the stylesheet's `--met-slider-mode`, set by hand. */
function mount(attrs = "", slides = 3, fade = true): SliderEl {
  const host = document.createElement("div");
  host.innerHTML = `<met-slider label="Demo" ${attrs}>${
    fade
      ? '<div class="met-slider__track" style="--met-slider-mode: fade"></div>'
      : ""
  }</met-slider>`;
  const slider = host.firstElementChild as SliderEl;
  const parent = slider.querySelector(".met-slider__track") ?? slider;
  for (let i = 0; i < slides; i++) {
    parent.insertAdjacentHTML(
      "beforeend",
      `<met-slide src="s${i}.jpg" title="Title ${i}" caption="Caption ${i}" href="/p${i}"></met-slide>`,
    );
  }
  document.body.append(slider);
  return slider;
}

const active = (s: HTMLElement) =>
  [...s.querySelectorAll("met-slide")].map((x) =>
    x.hasAttribute("data-active"),
  );

describe("<met-slider>", () => {
  it("renumbers its own slide names when the slides change, never an authored one", async () => {
    const s = mount();
    const track = s.querySelector(".met-slider__track") as HTMLElement;
    const slides = [...s.querySelectorAll("met-slide")];
    slides[0]?.setAttribute("aria-label", "Radar at Bonn");
    slides[2]?.remove();
    track.append(slides[0] as Element);
    await vi.waitFor(() =>
      expect(
        [...s.querySelectorAll("met-slide")].map((x) =>
          x.getAttribute("aria-label"),
        ),
      ).toEqual(["1 of 2", "Radar at Bonn"]),
    );
  });

  it("builds slide markup, roles and controls in place", () => {
    const s = mount();
    expect(s.getAttribute("role")).toBe("region");
    expect(s.getAttribute("aria-roledescription")).toBe("carousel");
    expect(s.getAttribute("aria-label")).toBe("Demo");
    const slides = [...s.querySelectorAll("met-slide")];
    expect(slides).toHaveLength(3);
    for (const slide of slides) {
      expect(slide.querySelector(".met-slide__figure img")).not.toBeNull();
      expect(slide.querySelector("h3.met-slide__title")).not.toBeNull();
      expect(
        slide.querySelector("a.met-slide__cta")?.getAttribute("href"),
      ).toMatch(/^\/p/);
    }
    expect(slides[1]?.getAttribute("aria-roledescription")).toBe("slide");
    expect(slides[1]?.getAttribute("aria-label")).toBe("2 of 3");
    expect(s.querySelector(".met-slider__nav--next")).not.toBeNull();
    expect(s.querySelectorAll(".met-slider__item")).toHaveLength(3);
    expect(s.hasAttribute("data-ready")).toBe(true);
  });

  it("starts normally under a fragment with a malformed escape", () => {
    history.replaceState(null, "", "#humidity-100%");
    try {
      const s = mount();
      expect(s.hasAttribute("data-ready")).toBe(true);
      expect(active(s)).toEqual([true, false, false]);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      s.next();
      expect(s.index).toBe(1);
    } finally {
      history.replaceState(null, "", location.pathname);
    }
  });

  it("rebuilds on the new slides when the same number replace them", async () => {
    const s = mount();
    const track = s.querySelector(".met-slider__track") as HTMLElement;
    const fresh = [0, 1, 2].map((i) => {
      const slide = document.createElement("met-slide");
      slide.setAttribute("src", `n${i}.jpg`);
      slide.setAttribute("title", `New ${i}`);
      return slide;
    });
    track.replaceChildren(...fresh);
    await vi.waitFor(() => {
      expect(fresh.map((x) => x.hasAttribute("data-active"))).toEqual([
        true,
        false,
        false,
      ]);
    });
    s.next();
    expect(fresh.map((x) => x.hasAttribute("data-active"))).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("leaves server-rendered figure markup exactly as it is", () => {
    const s = document.createElement("met-slider");
    s.setAttribute("label", "Server");
    s.innerHTML =
      '<div class="met-slider__track"><met-slide data-active><figure class="met-slide__figure"><div class="met-slide__media"><img src="a.jpg" alt="A"></div></figure></met-slide><met-slide><figure class="met-slide__figure"><div class="met-slide__media"><img src="b.jpg" alt="B"></div></figure></met-slide></div>';
    const imgs = [...s.querySelectorAll("img")];
    document.body.append(s);
    expect([...s.querySelectorAll("img")]).toEqual(imgs);
    expect(s.querySelectorAll(".met-slide__figure")).toHaveLength(2);
  });

  it("next/prev/goTo move the single active slide and fire met-slider-change", () => {
    const s = mount();
    const events: { index: number; previous: number; reason: string }[] = [];
    s.addEventListener("met-slider-change", (e) =>
      events.push((e as CustomEvent).detail),
    );
    expect(active(s)).toEqual([true, false, false]);
    s.next();
    expect(s.index).toBe(1);
    expect(active(s)).toEqual([false, true, false]);
    s.goTo(2);
    s.prev();
    expect(s.index).toBe(1);
    expect(events.map((e) => `${e.reason}:${e.previous}>${e.index}`)).toEqual([
      "api:0>1",
      "api:1>2",
      "api:2>1",
    ]);
  });

  it("inactive slides are inert in the fade layout and the active one is not", () => {
    const s = mount();
    const inert = [...s.querySelectorAll<HTMLElement>("met-slide")].map(
      (x) => x.inert,
    );
    expect(inert).toEqual([false, true, true]);
    s.goTo(1);
    expect(
      [...s.querySelectorAll<HTMLElement>("met-slide")].map((x) => x.inert),
    ).toEqual([true, false, true]);
  });

  it("starts on initial-slide and clamps a too-large one", () => {
    expect(mount('initial-slide="1"').index).toBe(1);
    document.body.replaceChildren();
    expect(mount('initial-slide="9"').index).toBe(2);
  });

  it("arrows stop at the ends when it does not loop; classic loops by default", () => {
    const s = mount('loop="false"');
    const prev = s.querySelector(".met-slider__nav--prev");
    expect(prev?.getAttribute("aria-disabled")).toBe("true");
    s.goTo(2);
    expect(
      s.querySelector(".met-slider__nav--next")?.getAttribute("aria-disabled"),
    ).toBe("true");
    s.next();
    expect(s.index).toBe(2);
    document.body.replaceChildren();
    const looped = mount();
    looped.goTo(2);
    looped.next();
    expect(looped.index).toBe(0);
    document.body.replaceChildren();
    const gallery = mount('variant="gallery"');
    gallery.goTo(2);
    gallery.next();
    expect(gallery.index).toBe(2);
  });

  it("keyboard arrows, Home and End work with focus inside; a single slide has no controls", () => {
    const s = mount();
    const key = (k: string) =>
      s.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    key("ArrowRight");
    expect(s.index).toBe(1);
    key("End");
    expect(s.index).toBe(2);
    key("Home");
    expect(s.index).toBe(0);
    document.body.replaceChildren();
    const one = mount("", 1);
    expect(one.querySelector(".met-slider__nav")).toBeNull();
    expect(one.querySelector(".met-slider__pagination")).toBeNull();
  });

  it("the pagination buttons and the arrows are real, named buttons", () => {
    const s = mount(
      'prev-label="Zurück" next-label="Weiter" slide-label="Folie"',
    );
    expect(
      s.querySelector(".met-slider__nav--prev")?.getAttribute("aria-label"),
    ).toBe("Zurück");
    expect(
      s.querySelector(".met-slider__nav--next")?.getAttribute("aria-label"),
    ).toBe("Weiter");
    const items = [
      ...s.querySelectorAll<HTMLButtonElement>(".met-slider__item"),
    ];
    expect(items.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Folie 1",
      "Folie 2",
      "Folie 3",
    ]);
    items[2]?.click();
    expect(s.index).toBe(2);
    expect(items[2]?.getAttribute("aria-current")).toBe("true");
  });

  it("autoplay is wired only when asked for, with a play/pause button", () => {
    expect(mount().querySelector("[data-met-slider-play]")).toBeNull();
    document.body.replaceChildren();
    const s = mount('autoplay autoplay-delay="2000"');
    expect(s.querySelector("[data-met-slider-play]")).not.toBeNull();
    expect(s.hasAttribute("data-autoplay")).toBe(true);
  });

  it("releases its observers and timers when removed, and can be re-attached", () => {
    vi.useFakeTimers();
    try {
      const s = mount('autoplay autoplay-delay="2000"');
      const before = observers;
      expect(before).toBeGreaterThan(0);
      s.remove();
      expect(disconnects).toBeGreaterThanOrEqual(1);
      expect(vi.getTimerCount()).toBe(0);
      document.body.append(s);
      expect(observers).toBeGreaterThan(before);
      s.goTo(1);
      expect(s.index).toBe(1);
      expect(s.querySelectorAll(".met-slider__controls")).toHaveLength(1);
      s.remove();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("names its phone preset in data-mobile-variant and follows attribute changes", () => {
    const s = mount('variant="gallery"');
    expect(s.dataset.mobileVariant).toBe("gallery");
    s.setAttribute("mobile-variant", "cards");
    expect(s.dataset.mobileVariant).toBe("cards");
    s.setAttribute("mobile-variant", "bogus");
    expect(s.dataset.mobileVariant).toBe("gallery");
  });

  it("switches to its phone preset when the stylesheet says narrow, keeping the slide", () => {
    const s = mount('mobile-variant="cards"');
    const track = s.querySelector(".met-slider__track") as HTMLElement;
    s.goTo(2);
    s.next();
    expect(s.index).toBe(0); // classic loops on wide
    s.goTo(2);
    track.setAttribute("style", "--met-slider-tier: narrow");
    s.setAttribute("label", "Demo, narrow"); // any change re-reads the tier
    expect(s.index).toBe(2);
    s.next();
    expect(s.index).toBe(2); // cards do not loop
  });

  it("writes radius and colors as private custom properties, and drops unsafe values", () => {
    const s = mount('radius="6" border-color="#047857" accent-color="red;x:y"');
    expect(s.style.getPropertyValue("--met-slider-radius-attr")).toBe("6px");
    expect(s.style.getPropertyValue("--met-slider-border-color-attr")).toBe(
      "#047857",
    );
    expect(s.style.getPropertyValue("--met-slider-accent-attr")).toBe("");
    s.setAttribute("accent-color", "teal");
    s.removeAttribute("radius");
    expect(s.style.getPropertyValue("--met-slider-accent-attr")).toBe("teal");
    expect(s.style.getPropertyValue("--met-slider-radius-attr")).toBe("");
  });

  it("picks up a slide added later", async () => {
    const s = mount();
    s.querySelector(".met-slider__track")?.insertAdjacentHTML(
      "beforeend",
      '<met-slide src="new.jpg" title="New"></met-slide>',
    );
    await vi.waitFor(() => {
      expect(s.querySelectorAll("met-slide")).toHaveLength(4);
      expect(s.querySelectorAll(".met-slider__item")).toHaveLength(4);
    });
  });

  it("strips the classes the DokuWiki template stamps on titles and buttons", async () => {
    const host = document.createElement("div");
    host.innerHTML = `<met-slider label="Demo"><div class="met-slider__track" style="--met-slider-mode: fade">${[
      0, 1,
    ]
      .map(
        (i) =>
          `<met-slide><figure class="met-slide__figure"><div class="met-slide__media"><img src="s${i}.jpg" alt=""></div><figcaption class="met-slide__caption"><div class="met-slide__body"><h3 class="met-slide__title page-header pb-3 mb-4 mt-5 keep">T${i}</h3></div></figcaption></figure></met-slide>`,
      )
      .join("")}</div></met-slider>`;
    const s = host.firstElementChild as SliderEl;
    document.body.append(s);
    for (const title of s.querySelectorAll(".met-slide__title")) {
      expect(title.className).toBe("met-slide__title keep");
    }
    const button = s.querySelector<HTMLButtonElement>(".met-slider__nav--next");
    expect(button).not.toBeNull();
    // What the template's script does to every button in the page content.
    button?.classList.add("btn", "btn-default");
    await vi.waitFor(() => {
      expect(button?.classList.contains("btn")).toBe(false);
      expect(button?.classList.contains("btn-default")).toBe(false);
    });
    expect(button?.classList.contains("met-slider__nav")).toBe(true);
  });
});

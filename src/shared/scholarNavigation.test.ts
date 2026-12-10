import { afterEach, expect, it, vi } from "vitest";
import { navigateToScholarTarget } from "./scholarNavigation";

vi.mock("./scrollOffset", () => ({ scrollIntoViewBelowChrome: vi.fn() }));

afterEach(() => {
  document.body.replaceChildren();
});

it("opens the collapsed section around a citation inside a shadow root", async () => {
  // A caption citation: inside a figure's shadow root, inside a collapsed section.
  const section = document.createElement(
    "met-project-section",
  ) as HTMLElement & {
    open?: boolean;
  };
  section.setAttribute("data-collapsed", "");
  const figure = document.createElement("met-figure");
  section.append(figure);
  document.body.append(section);
  const citation = document.createElement("met-cite");
  figure.attachShadow({ mode: "open" }).append(citation);

  await navigateToScholarTarget(citation, { updateFragment: false });

  expect(section.open).toBe(true);
});

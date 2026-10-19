import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "./Bibliography.element";

afterEach(() => {
  document.body.replaceChildren();
});

describe("<met-bibliography> previews", () => {
  it("defaults to data-met-bibliography-previews='true' when previews isn't set", async () => {
    const el = document.createElement("met-bibliography");
    document.body.append(el);

    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("true"),
    );
  });

  it("reflects previews='false' as a real HTML attribute onto the host dataset", async () => {
    const el = document.createElement("met-bibliography");
    el.setAttribute("previews", "false");
    document.body.append(el);

    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("false"),
    );
  });

  it("updates the dataset dynamically when the previews attribute changes at runtime", async () => {
    const el = document.createElement("met-bibliography");
    document.body.append(el);
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("true"),
    );

    el.setAttribute("previews", "false");
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("false"),
    );

    el.setAttribute("previews", "true");
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("true"),
    );
  });

  it("cleans up the dataset attribute once the element disconnects", async () => {
    const el = document.createElement("met-bibliography");
    document.body.append(el);
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBe("true"),
    );

    el.remove();
    await waitFor(() =>
      expect(el.dataset.metBibliographyPreviews).toBeUndefined(),
    );
  });
});

describe("<met-bibliography> settings writes", () => {
  it("changing one setting rewrites only that data attribute", async () => {
    const el = document.createElement("met-bibliography");
    document.body.append(el);
    await waitFor(() =>
      expect(el.dataset.metBibliographyDensity).toBe("compact"),
    );

    const changed: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const r of records) changed.push(r.attributeName ?? "");
    });
    observer.observe(el, { attributes: true });
    el.setAttribute("density", "comfortable");
    await waitFor(() =>
      expect(el.dataset.metBibliographyDensity).toBe("comfortable"),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    observer.disconnect();
    expect(
      changed.filter((n) => n.startsWith("data-met-bibliography")),
    ).toEqual(["data-met-bibliography-density"]);
  });
});

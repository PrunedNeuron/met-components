import { describe, expect, it } from "vitest";
import enhanceFixtures from "../../tests/fixtures/bibliography/enhance.json";
import { version as RULES_VERSION } from "./bibliographyProfiles.json";
import {
  bodyFingerprint,
  buildBodyModel,
  domBodyPieces,
} from "./referenceBody";
import {
  applyEnhancements,
  reconcileEnhancements,
  referenceEnhancements,
  removeEnhancements,
} from "./referenceEnhance";
import { extractReference } from "./referenceExtract";
import { exportableMetadata, readReferenceMetadata } from "./referenceMetadata";
import {
  extractionContext,
  extractionHints,
  residualRole,
} from "./referenceResolve";

const body = (html: string) => {
  const root = document.createElement("met-reference");
  root.innerHTML = html;
  return root;
};

describe("enhanced rendering (a view of the authored body)", () => {
  const record = { title: "Title", containerTitle: "J. Hydrometeor." };

  it.each(enhanceFixtures.containers)(
    "$name",
    ({ body, record, container }) => {
      const found = referenceEnhancements(body, record, "italic").find(
        (e) => e.kind === "container",
      );
      expect(found?.text ?? null).toBe(container);
    },
  );

  it("formats the container where it stands once, and links a bare doi:", () => {
    const root = body(
      "Chen, J.-Y., 2021: Title. J. Hydrometeor., 22, 2617–2631, doi:10.1175/JHM-D-20-0299.1",
    );
    const text = root.textContent ?? "";
    applyEnhancements(root, referenceEnhancements(text, record, "italic"));
    expect(root.innerHTML).toBe(
      'Chen, J.-Y., 2021: Title. <i data-met-enhanced="container">J. Hydrometeor.</i>, 22, 2617–2631, <a href="https://doi.org/10.1175/JHM-D-20-0299.1" data-met-enhanced="doi">doi:10.1175/JHM-D-20-0299.1</a>',
    );
  });

  it("follows a changed container-style once cleared and applied again", () => {
    const root = body("A., 2021: Title. J. Hydrometeor., 22.");
    const text = root.textContent ?? "";
    applyEnhancements(root, referenceEnhancements(text, record, "italic"));
    removeEnhancements(root);
    applyEnhancements(root, referenceEnhancements(text, record, "bold"));
    expect(root.innerHTML).toBe(
      'A., 2021: Title. <b data-met-enhanced="container">J. Hydrometeor.</b>, 22.',
    );
  });

  it("is idempotent, never nests links and never re-formats authored markup", () => {
    const html =
      'A., 2021: Title. <i>J. Hydrometeor.</i>, 22, <a href="https://doi.org/10.1/x">doi:10.1/x</a>';
    const root = body(html);
    const list = referenceEnhancements(
      root.textContent ?? "",
      record,
      "italic",
    );
    applyEnhancements(root, list);
    applyEnhancements(root, list);
    expect(root.innerHTML).toBe(html);
  });

  it("leaves text that is not unique alone", () => {
    expect(
      referenceEnhancements(
        "Nature, 2021: A review of Nature. Nature, 5, 1-2.",
        { containerTitle: "Nature" },
        "italic",
      ).filter((e) => e.kind === "container"),
    ).toEqual([]);
  });

  it("does not change what the body says: reader, fingerprint and removal", () => {
    const root = body("A., 2021: Title. J. Hydrometeor., 22, 1–2.");
    const before = buildBodyModel(domBodyPieces(root.childNodes));
    applyEnhancements(
      root,
      referenceEnhancements(root.textContent ?? "", record, "italic"),
    );
    const after = buildBodyModel(domBodyPieces(root.childNodes));
    expect(after).toEqual(before);
    expect(bodyFingerprint(after, 1)).toBe(bodyFingerprint(before, 1));
    removeEnhancements(root);
    expect(root.innerHTML).toBe("A., 2021: Title. J. Hydrometeor., 22, 1–2.");
  });
});

describe("residualRole (what unplaced text stands for)", () => {
  const vocabulary = {
    id: "r",
    title: "Assessing the Benefits of Specific Attenuation",
    containerTitle: "Journal of Hydrometeorology",
    volume: "22",
    issue: "10",
    authors: "Fuchs, C.; Chen, J.-Y.",
  };
  it("a restatement of the fields is represented", () => {
    expect(residualRole("J. of hydrometeor., (22)(10)", vocabulary)).toBe(
      "represented",
    );
    expect(
      residualRole(
        "Assessing the benefits of specific attenuation",
        vocabulary,
      ),
    ).toBe("represented");
  });
  it("a short note no field holds is supplementary", () => {
    expect(residualRole("Berlin, Germany", vocabulary)).toBe("supplementary");
    // One-letter labels are never an initial or an abbreviation.
    expect(residualRole("c", vocabulary)).toBe("supplementary");
    expect(residualRole("a", vocabulary)).toBe("supplementary");
  });
  it("a bracketed note sharing a word with a field is still supplementary", () => {
    const words = { id: "r", title: "German weather" };
    expect(residualRole("(in German)", words)).toBe("supplementary");
    expect(residualRole("(22)(10)", vocabulary)).toBe("represented");
  });
  it("a word shared with an unrelated field never authorizes removal", () => {
    // realpep conference_contributions, Chen 2022 (EMS Annual Meeting):
    // Germany in the title is not the meeting's country.
    const chen = {
      id: "r",
      title:
        "A radar-based quantitative precipitation estimation algorithm to overcome the impact of vertical gradients of warm-rain precipitation: the flood in western Germany on 14 July 2021",
      year: "2022",
    };
    expect(residualRole("4–9 September 2022, Bonn, Germany", chen)).toBe(
      "supplementary",
    );
    expect(residualRole("Germany", chen)).toBe("supplementary");
    expect(residualRole("14 July", chen)).toBe("supplementary");
    // Numbers only restate a locator when they are exactly its numbers.
    expect(residualRole("2", { volume: "22" })).toBe("supplementary");
  });
  it("a partial restatement blocks generation", () => {
    expect(residualRole("J. of hydrometeor., Bonn, Germany", vocabulary)).toBe(
      "unresolved",
    );
  });
  it("a partial restatement is unresolved (never appended, never dropped)", () => {
    expect(
      residualRole(
        "Assessing the benefits of attenuation for rainfall in Bonn",
        vocabulary,
      ),
    ).toBe("unresolved");
  });
});

describe("explicit metadata informs extraction", () => {
  const text =
    "Belleflamme, A., K. Goergen, and S. Kollet, 2023: Hydrological forecasting at impact scale over Germany. Front. Water, 5, 1183642.";
  it("a container-title settles where the title ends", () => {
    expect(extractReference(text).issues).toContain("ambiguous:title");
    const hinted = extractReference(text, {
      hints: { containerTitle: "Frontiers in Water" },
    });
    expect(hinted.issues).not.toContain("ambiguous:title");
    expect(hinted.fields.title).toBe(
      "Hydrological forecasting at impact scale over Germany",
    );
    expect(hinted.fields.containerTitle).toBe("Front. Water");
  });
  it("a value the body does not contain constrains nothing", () => {
    expect(
      extractReference(text, { hints: { containerTitle: "Nature" } }).issues,
    ).toContain("ambiguous:title");
  });
  it("the fingerprint covers the hints, never presentation", () => {
    const model = buildBodyModel([{ text }]);
    const plain = bodyFingerprint(model, 1, extractionContext({}));
    expect(plain).toBe(bodyFingerprint(model, 1));
    const hinted = bodyFingerprint(
      model,
      1,
      extractionContext(extractionHints({ containerTitle: "Front. Water" })),
    );
    expect(hinted).not.toBe(plain);
    expect(
      bodyFingerprint(
        model,
        1,
        extractionContext(
          extractionHints({ containerTitle: " Front.  Water " }),
        ),
      ),
    ).toBe(hinted);
  });
  it("the fingerprint covers the inherited type hint", () => {
    const model = buildBodyModel([{ text }]);
    const none = bodyFingerprint(model, 1, extractionContext({}));
    const typed = bodyFingerprint(
      model,
      1,
      extractionContext(extractionHints({}, "phdthesis")),
    );
    expect(typed).not.toBe(none);
    // An unknown hint is no hint.
    expect(
      bodyFingerprint(
        model,
        1,
        extractionContext(extractionHints({}, "novel")),
      ),
    ).toBe(none);
  });
});

describe("exportableMetadata", () => {
  const record = {
    id: "r",
    title: "T",
    type: "article",
    provenance: { type: "extracted" as const, title: "extracted" as const },
  };
  it("keeps every field of a generated entry", () => {
    expect(exportableMetadata(record, "generated").type).toBe("article");
  });
  it("drops an inferred type from manual and enhanced entries", () => {
    expect(exportableMetadata(record, "manual").type).toBeUndefined();
    expect(exportableMetadata(record, "enhanced").type).toBeUndefined();
    expect(exportableMetadata(record, "enhanced").title).toBe("T");
  });
  it("keeps an authored type", () => {
    expect(exportableMetadata({ id: "r", type: "book" }, "manual").type).toBe(
      "book",
    );
  });
  it("drops an extracted field with an unresolved issue, keeps the rest", () => {
    const doubtful = {
      id: "r",
      title: "T",
      containerTitle: "Faculty of Physics",
      provenance: {
        title: "extracted" as const,
        containerTitle: "extracted" as const,
      },
      issues: [
        {
          code: "ambiguous",
          field: "containerTitle" as const,
          resolved: false,
        },
      ],
    };
    const out = exportableMetadata(doubtful, "enhanced");
    expect(out.containerTitle).toBeUndefined();
    expect(out.title).toBe("T");
    expect(exportableMetadata(doubtful, "generated").containerTitle).toBe(
      "Faculty of Physics",
    );
  });
  it("keeps an authored field whatever the issues say", () => {
    const authored = {
      id: "r",
      containerTitle: "ACP",
      issues: [
        {
          code: "ambiguous",
          field: "containerTitle" as const,
          resolved: false,
        },
      ],
    };
    expect(exportableMetadata(authored, "manual").containerTitle).toBe("ACP");
  });
});

describe("reconcileEnhancements", () => {
  it("leaves an unchanged view alone and rebuilds a changed one", async () => {
    const host = document.createElement("div");
    host.textContent = "Doe, J., 2020: A title, Some Journal, 1, 2-3.";
    const italic = [
      { kind: "container" as const, tag: "i" as const, text: "Some Journal" },
    ];
    reconcileEnhancements(host, italic);
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((r) => records.push(...r));
    observer.observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    reconcileEnhancements(host, italic);
    reconcileEnhancements(host, italic);
    await Promise.resolve();
    expect(observer.takeRecords().length + records.length).toBe(0);
    reconcileEnhancements(host, [
      { kind: "container", tag: "b", text: "Some Journal" },
    ]);
    expect(host.querySelector("b[data-met-enhanced]")?.textContent).toBe(
      "Some Journal",
    );
    expect(host.querySelector("i[data-met-enhanced]")).toBeNull();
    reconcileEnhancements(host, []);
    expect(host.querySelector("[data-met-enhanced]")).toBeNull();
    expect(host.textContent).toBe(
      "Doe, J., 2020: A title, Some Journal, 1, 2-3.",
    );
    observer.disconnect();
  });
});

describe("reconcileEnhancements: partial DOM changes", () => {
  const BODY = "Doe, J., 2020: A title, Some Journal, 1, 2-3, doi:10.1000/xyz.";
  const both = [
    { kind: "container" as const, tag: "i" as const, text: "Some Journal" },
    {
      kind: "doi" as const,
      text: "doi:10.1000/xyz",
      href: "https://doi.org/10.1000/xyz",
    },
  ];
  const setup = () => {
    const host = document.createElement("div");
    host.textContent = BODY;
    reconcileEnhancements(host, both);
    expect(host.querySelectorAll("[data-met-enhanced]")).toHaveLength(2);
    return host;
  };
  const expectBoth = (host: Element) => {
    expect(host.querySelector("i[data-met-enhanced]")?.textContent).toBe(
      "Some Journal",
    );
    expect(
      host.querySelector("a[data-met-enhanced]")?.getAttribute("href"),
    ).toBe("https://doi.org/10.1000/xyz");
    expect(host.querySelectorAll("[data-met-enhanced]")).toHaveLength(2);
    expect(host.textContent).toBe(BODY);
  };

  it("restores a wrapper that disappeared while the other remains", () => {
    const host = setup();
    const link = host.querySelector("a[data-met-enhanced]") as Element;
    link.replaceWith(...Array.from(link.childNodes));
    reconcileEnhancements(host, both);
    expectBoth(host);
  });

  it("rebuilds a wrapper whose text went stale", () => {
    const host = setup();
    (host.querySelector("i[data-met-enhanced]") as Element).textContent =
      "Other Journal";
    reconcileEnhancements(host, both);
    // The edited text is the body now: the stale wrapper is unwrapped and
    // the container, no longer in the text, is not wrapped again.
    expect(host.querySelector("i[data-met-enhanced]")).toBeNull();
    expect(host.querySelector("a[data-met-enhanced]")).not.toBeNull();
    expect(host.textContent).toContain("Other Journal");
  });

  it("removes a duplicated wrapper", () => {
    const host = setup();
    const extra = host.querySelector("i[data-met-enhanced]")?.cloneNode(true);
    host.append(extra as Node);
    reconcileEnhancements(host, both);
    expect(host.querySelectorAll("i[data-met-enhanced]")).toHaveLength(1);
  });

  it("is idempotent and silent once reconciled", async () => {
    const host = setup();
    const link = host.querySelector("a[data-met-enhanced]") as Element;
    link.replaceWith(...Array.from(link.childNodes));
    reconcileEnhancements(host, both);
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((r) => records.push(...r));
    observer.observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    reconcileEnhancements(host, both);
    reconcileEnhancements(host, both);
    await Promise.resolve();
    expect(observer.takeRecords().length + records.length).toBe(0);
    observer.disconnect();
    expectBoth(host);
  });
});

describe("residualRole: restatements of the lead author and own links", () => {
  const record = {
    authors: "Chen, J.-Y.; Trömel, S.",
    doi: "10.1175/JHM-D-20-0299.1",
    analysis: {
      residual: [],
      spans: [],
      links: [
        {
          href: "https://doi.org/10.1175/JHM-D-20-0299.1",
          text: "read the paper",
        },
        { href: "https://example.org/other", text: "see also" },
      ],
    },
  };
  it("a label linked to the record's own DOI is represented", () => {
    expect(residualRole("read the paper", record)).toBe("represented");
  });
  it("a label linked elsewhere is not", () => {
    expect(residualRole("see also", record)).not.toBe("represented");
  });
  it("the lead author with 'and colleagues' or 'et al.' is represented", () => {
    expect(residualRole("Chen and colleagues", record)).toBe("represented");
    expect(residualRole("Chen et al.", record)).toBe("represented");
  });
  it("another surname is not", () => {
    expect(residualRole("Smith and colleagues", record)).not.toBe(
      "represented",
    );
  });
});

describe("server extraction payloads", () => {
  const body = "Doe, J., 2020: A title. Some Journal, 1, 2-3.";
  const host = (payload: Record<string, unknown>) => {
    const el = document.createElement("met-reference");
    el.setAttribute("extract", "auto");
    el.textContent = body;
    el.setAttribute("data-met-extracted", JSON.stringify(payload));
    return el;
  };
  const fp = (version: number) =>
    bodyFingerprint(
      buildBodyModel([{ text: body }]),
      version,
      extractionContext({}),
    );
  const fields = { title: "From the server" };
  it("uses a payload of this rules version and body", () => {
    const el = host({ v: RULES_VERSION, fp: fp(RULES_VERSION), fields });
    expect(readReferenceMetadata(el).title).toBe("From the server");
  });
  it("ignores a payload of an older rules version", () => {
    const old = RULES_VERSION - 1;
    expect(
      readReferenceMetadata(host({ v: old, fp: fp(old), fields })).title,
    ).not.toBe("From the server");
    // Even one that claims the current fingerprint.
    expect(
      readReferenceMetadata(host({ v: old, fp: fp(RULES_VERSION), fields }))
        .title,
    ).not.toBe("From the server");
  });
});

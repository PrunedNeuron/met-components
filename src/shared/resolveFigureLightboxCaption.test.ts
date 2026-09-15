import { describe, expect, it } from "vitest";
import { resolveFigureLightboxCaption } from "./resolveFigureLightboxCaption";

describe("resolveFigureLightboxCaption", () => {
  it("keeps captions hidden by default and shows them only on explicit opt-in", () => {
    expect(resolveFigureLightboxCaption({ title: "T", caption: "C" })).toEqual({
      title: "",
      body: "",
      style: "default",
    });
    expect(
      resolveFigureLightboxCaption({
        title: "T",
        caption: "C",
        showLightboxCaption: true,
        captionStyle: "badge",
      }),
    ).toEqual({ title: "T", body: "C", style: "badge" });
  });

  it("gives explicit hiding precedence over showing and caption overrides", () => {
    expect(
      resolveFigureLightboxCaption({
        caption: "normal",
        lightboxCaption: "special",
        hideLightboxCaption: true,
        showLightboxCaption: true,
      }),
    ).toMatchObject({ title: "", body: "" });
  });
});

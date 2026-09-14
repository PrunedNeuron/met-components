import { describe, expect, it } from "vitest";
import { resolveLightboxCaptionSource } from "./resolveLightboxCaption";

describe("resolveLightboxCaptionSource", () => {
  it("is disabled by default when neither hideLightboxCaption nor showLightboxCaption is set", () => {
    const result = resolveLightboxCaptionSource({
      title: "T",
      caption: "C",
    });
    expect(result.disabled).toBe(true);
    expect(result.title).toBe("");
    expect(result.body).toBe("");
  });

  it("is enabled when showLightboxCaption is true", () => {
    const result = resolveLightboxCaptionSource({
      title: "T",
      caption: "C",
      showLightboxCaption: true,
    });
    expect(result.disabled).toBe(false);
    expect(result.title).toBe("T");
    expect(result.body).toBe("C");
  });

  it("is enabled when hideLightboxCaption is explicitly false", () => {
    const result = resolveLightboxCaptionSource({
      caption: "C",
      hideLightboxCaption: false,
    });
    expect(result.disabled).toBe(false);
  });

  it("an explicit hideLightboxCaption=true always wins, even alongside showLightboxCaption", () => {
    const result = resolveLightboxCaptionSource({
      caption: "C",
      hideLightboxCaption: true,
      showLightboxCaption: true,
    });
    expect(result.disabled).toBe(true);
  });

  it("the legacy lightboxCaption='false' string always disables it too", () => {
    const result = resolveLightboxCaptionSource({
      caption: "C",
      lightboxCaption: "false",
      showLightboxCaption: true,
    });
    expect(result.disabled).toBe(true);
  });

  it("lightboxCaption overrides caption as the body when both are set and it's enabled", () => {
    const result = resolveLightboxCaptionSource({
      caption: "C",
      lightboxCaption: "Override",
      showLightboxCaption: true,
    });
    expect(result.body).toBe("Override");
  });
});

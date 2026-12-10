import { describe, expect, it } from "vitest";
import fixture from "../../tests/fixtures/image-dimensions.json";
import {
  displayDimensions,
  intrinsicDimensions,
  parseLength,
} from "./imageDimensions";

// The same cases run against inc/image/dimensions.php (test-images.php).
const orUndefined = <T>(value: T | null) => value ?? undefined;

describe("imageDimensions (PHP parity fixture)", () => {
  it.each(fixture.parseLength)("parseLength($input)", ({ input, expected }) => {
    expect(parseLength(input)).toBe(orUndefined(expected));
  });

  it.each(fixture.intrinsic)(
    "intrinsic: $name",
    ({ attrs, measured, expected }) => {
      const a = attrs as Record<string, string>;
      expect(
        intrinsicDimensions(
          a["intrinsic-width"],
          a["intrinsic-height"],
          measured,
        ),
      ).toEqual(orUndefined(expected));
    },
  );

  it.each(fixture.display)(
    "display: $name",
    ({ intrinsic, displayWidth, expected }) => {
      expect(
        displayDimensions(orUndefined(intrinsic), orUndefined(displayWidth)),
      ).toEqual(orUndefined(expected));
    },
  );
});

<?php

/**
 * The one place image dimensions are parsed and derived, mirrored exactly
 * by src/shared/imageDimensions.ts (parity: tests/fixtures/image-dimensions.json).
 *
 * Four different sizes meet in an image component and must not be mixed:
 *  - intrinsic: the file's own pixels (`intrinsic-width`/`-height`, or what
 *    the server measured). Authoritative: the aspect ratio, the derivative
 *    ladder's cap and `fit="original"` come from it, and it is never
 *    replaced by a rounded display size;
 *  - display: the size the `<img>` is authored to show at - its HTML
 *    `width`/`height` attributes. An authored numeric `width` scaled to the
 *    intrinsic ratio, otherwise the intrinsic size itself;
 *  - derivative: the `w` descriptors of `srcset` (inc/image/policy.php);
 *  - layout: CSS caps (`max-inline-size`, `--met-figure-max-width`).
 *
 * Pure and dependency-free (no PHP 8.1 requirement, unlike the rest of
 * inc/image/), so it is loaded even when image delivery is unavailable.
 */
final class metcomponents_image_dimensions
{
    /**
     * A positive whole CSS-pixel length as authored (`"800"`), else null:
     * `0`, `80%`, `1e3`, `12px` and the like are not dimensions here.
     * HTML whitespace around it is ignored.
     */
    public static function parseLength(?string $value): ?int
    {
        $value = preg_replace('/^[\t\n\f\r ]+|[\t\n\f\r ]+$/', '', (string) $value) ?? '';
        return preg_match('/^[1-9][0-9]{0,4}$/', $value) === 1 ? (int) $value : null;
    }

    /**
     * The file's own size: the authored `intrinsic-width`/`-height` when
     * both are valid, else the server's measurement, else null - never half
     * a pair.
     *
     * @param array<string, string> $attrs
     * @param array{width: int, height: int}|null $measured
     * @return array{width: int, height: int}|null
     */
    public static function intrinsic(array $attrs, ?array $measured = null): ?array
    {
        $width = self::parseLength($attrs['intrinsic-width'] ?? null);
        $height = self::parseLength($attrs['intrinsic-height'] ?? null);
        if ($width !== null && $height !== null) {
            return ['width' => $width, 'height' => $height];
        }
        if ($measured !== null && $measured['width'] > 0 && $measured['height'] > 0) {
            return ['width' => (int) $measured['width'], 'height' => (int) $measured['height']];
        }
        return null;
    }

    /**
     * The `<img>`'s HTML `width`/`height`: the authored display width with
     * the height that keeps the intrinsic aspect ratio (rounded half up, at
     * least 1), or the intrinsic size when no display width was authored.
     * Null without an intrinsic size - the ratio is then unknown.
     *
     * @param array{width: int, height: int}|null $intrinsic
     * @return array{width: int, height: int}|null
     */
    public static function display(?array $intrinsic, ?int $displayWidth): ?array
    {
        if ($intrinsic === null) {
            return null;
        }
        if ($displayWidth === null) {
            return $intrinsic;
        }
        return [
            'width' => $displayWidth,
            'height' => max(1, (int) floor($displayWidth * $intrinsic['height'] / $intrinsic['width'] + 0.5)),
        ];
    }
}

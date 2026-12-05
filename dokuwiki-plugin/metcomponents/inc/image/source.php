<?php

/**
 * Finds out what an authored image `src` refers to: one of this wiki's own
 * media files (and which), its real size and type, and whether it can be
 * turned into derivatives at all. Everything image-related in the plugin
 * asks here instead of re-parsing URLs or re-reading files.
 */
final class metcomponents_image_source
{
    /** A GIF is checked for further frames in at most this many bytes. */
    private const GIF_SCAN_BYTES = 4 * 1024 * 1024;

    /** @var array<string, array<string, mixed>|null> */
    private static array $described = [];

    /**
     * The media ID behind one of this wiki's own image sources: a bare
     * media ID (`add:logo.png`), or a relative / own-host media URL in any
     * of the shapes DokuWiki and the site's .htaccess produce -
     * `lib/exe/fetch.php?media=ns:file.png`, `lib/exe/fetch.php/ns:file.png`,
     * `_media/ns/file.png` and the pretty `<base>media/ns/file.png`. Null for
     * another host, a page URL, and a URL that asks for a size (`w`/`h`/`tok`)
     * or an old revision (`rev`): the author chose that rendition.
     */
    public static function mediaId(string $src): ?string
    {
        $src = trim($src);
        if ($src !== '' && metcomponents_component_manifest::isMediaId($src)) {
            return ltrim($src, ':');
        }
        $parts = self::mediaUrl($src);
        if ($parts === null) {
            return null;
        }
        foreach (['w', 'h', 'tok', 'rev'] as $param) {
            if (isset($parts['query'][$param])) {
                return null;
            }
        }
        return $parts['id'];
    }

    /**
     * The media ID and query of one of this wiki's own media URLs (any
     * shape mediaId() knows), or null. Also reads the derivative URLs the
     * markup writes (`…&w=640&f=avif&tok=…`).
     *
     * @return array{id: string, query: array<string, mixed>}|null
     */
    public static function mediaUrl(string $src): ?array
    {
        $url = parse_url(trim($src));
        if (!is_array($url)) {
            return null;
        }
        $host = $url['host'] ?? null;
        $ownHost = defined('DOKU_URL') ? parse_url(DOKU_URL, PHP_URL_HOST) : null;
        if ($host !== null && strcasecmp($host, (string) $ownHost) !== 0) {
            return null;
        }
        $path = $url['path'] ?? '';
        $base = defined('DOKU_BASE') ? DOKU_BASE : '/';
        parse_str($url['query'] ?? '', $query);
        $id = null;
        if (str_ends_with($path, '/lib/exe/fetch.php') || $path === 'lib/exe/fetch.php') {
            $id = is_string($query['media'] ?? null) ? $query['media'] : null;
        } elseif (preg_match('#(?:^|/)lib/exe/fetch\.php/(.+)$#', $path, $m) === 1) {
            $id = rawurldecode($m[1]);
        } elseif (preg_match('#/_media/(.+)$#', $path, $m) === 1) {
            $id = rawurldecode($m[1]);
        } elseif (str_starts_with($path, $base . 'media/')) {
            $id = rawurldecode(substr($path, strlen($base . 'media/')));
        }
        if ($id === null) {
            return null;
        }
        $id = ltrim(str_replace('/', ':', $id), ':');
        if ($id === '' || str_contains($id, '..') || preg_match('#^[a-z][a-z0-9+.-]*://#i', $id) === 1) {
            return null;
        }
        return ['id' => $id, 'query' => $query];
    }

    /**
     * Facts about a local media file, or null when it is missing, outside
     * the media directory, or not an image PHP can measure.
     *
     * @return array{id: string, file: string, mtime: int, size: int, width: int, height: int, mime: string, ext: string, animated: bool}|null
     */
    public static function describe(string $id): ?array
    {
        if (!function_exists('mediaFN') || !function_exists('cleanID')) {
            return null;
        }
        $id = cleanID($id);
        if (array_key_exists($id, self::$described)) {
            return self::$described[$id];
        }
        self::$described[$id] = null;
        $file = mediaFN($id);
        if (!is_file($file) || !self::insideMediaDir($file)) {
            return null;
        }
        $info = @getimagesize($file);
        if (!is_array($info) || $info[0] < 1 || $info[1] < 1) {
            return null;
        }
        $mime = (string) $info['mime'];
        // Dimensions as DISPLAYED: a phone photo stored sideways (EXIF
        // orientation 5-8) is rotated by the browser and by every encoder.
        [$info[0], $info[1]] = self::orientation($file) >= 5 ? [$info[1], $info[0]] : [$info[0], $info[1]];
        return self::$described[$id] = [
            'id' => $id,
            'file' => $file,
            'mtime' => (int) filemtime($file),
            'size' => (int) filesize($file),
            'width' => (int) $info[0],
            'height' => (int) $info[1],
            'mime' => $mime,
            'ext' => strtolower(pathinfo($file, PATHINFO_EXTENSION)),
            'animated' => self::isAnimated($file, $mime),
        ];
    }

    /** Tests (and a media replacement within one request): forget what was measured. */
    public static function forget(): void
    {
        self::$described = [];
    }

    /**
     * Whether derivatives may be made from this source: a still raster
     * image of a type an encoder reads, big enough for it to matter and
     * small enough to decode safely. Animations and SVG stay as authored.
     *
     * @param array{width: int, height: int, size: int, mime: string, animated: bool} $source
     */
    public static function eligible(array $source): bool
    {
        return !$source['animated']
            && in_array($source['mime'], metcomponents_image_policy::SOURCE_TYPES, true)
            && $source['width'] >= metcomponents_image_policy::MIN_SOURCE_WIDTH
            && $source['size'] >= metcomponents_image_policy::MIN_SOURCE_BYTES
            && $source['width'] * $source['height'] <= metcomponents_image_policy::maxPixels();
    }

    private static function insideMediaDir(string $file): bool
    {
        global $conf;
        $real = realpath($file);
        $root = isset($conf['mediadir']) ? realpath($conf['mediadir']) : false;
        return $real !== false && $root !== false && str_starts_with($real, $root . DIRECTORY_SEPARATOR);
    }

    private static function isAnimated(string $file, string $mime): bool
    {
        $handle = @fopen($file, 'rb');
        if ($handle === false) {
            return false;
        }
        try {
            return match ($mime) {
                'image/gif' => self::gifFrames($handle) > 1,
                'image/png' => self::pngAnimated($handle),
                'image/webp' => self::webpAnimated($handle),
                'image/avif' => str_contains((string) fread($handle, 64), 'avis'),
                default => false,
            };
        } finally {
            fclose($handle);
        }
    }

    /**
     * The EXIF orientation (1-8) of a JPEG, 1 when absent or not a JPEG.
     * The one reader: describe() and the GD encoder both use it, so the
     * markup's dimensions and the encoded pixels always agree.
     */
    public static function orientation(string $file): int
    {
        $head = (string) @file_get_contents($file, false, null, 0, 65536);
        if (!str_starts_with($head, "\xFF\xD8")) {
            return 1;
        }
        $pos = 2;
        $length = strlen($head);
        while ($pos + 4 <= $length && $head[$pos] === "\xFF") {
            $marker = ord($head[$pos + 1]);
            $size = (int) unpack('n', substr($head, $pos + 2, 2))[1];
            if ($marker === 0xE1 && substr($head, $pos + 4, 6) === "Exif\0\0") {
                $tiff = substr($head, $pos + 10, $size - 8);
                $little = substr($tiff, 0, 2) === 'II';
                $u16 = static fn (string $b): int => (int) unpack($little ? 'v' : 'n', $b)[1];
                $u32 = static fn (string $b): int => (int) unpack($little ? 'V' : 'N', $b)[1];
                if (strlen($tiff) < 8) {
                    return 1;
                }
                $ifd = $u32(substr($tiff, 4, 4));
                $entries = strlen($tiff) >= $ifd + 2 ? $u16(substr($tiff, $ifd, 2)) : 0;
                for ($i = 0; $i < $entries && strlen($tiff) >= $ifd + 2 + ($i + 1) * 12; $i++) {
                    $entry = substr($tiff, $ifd + 2 + $i * 12, 12);
                    if ($u16(substr($entry, 0, 2)) === 0x0112) {
                        $value = $u16(substr($entry, 8, 2));
                        return $value >= 1 && $value <= 8 ? $value : 1;
                    }
                }
                return 1;
            }
            if ($marker === 0xDA || $size < 2) {
                return 1;
            }
            $pos += 2 + $size;
        }
        return 1;
    }

    /** @param resource $handle */
    private static function gifFrames($handle): int
    {
        // Graphic Control Extension blocks (21 F9 04): one per frame.
        $frames = 0;
        $carry = '';
        $budget = self::GIF_SCAN_BYTES;
        while (!feof($handle) && $frames < 2) {
            if (($budget -= 262144) < 0) {
                return 2; // too large to vouch for: treated as animated, left as authored
            }
            $chunk = fread($handle, 262144);
            if ($chunk === false || $chunk === '') {
                break;
            }
            $buffer = $carry . $chunk;
            $frames += substr_count($buffer, "\x21\xF9\x04");
            $carry = substr($buffer, -2);
        }
        return $frames;
    }

    /** @param resource $handle */
    private static function pngAnimated($handle): bool
    {
        fseek($handle, 8);
        for ($i = 0; $i < 64; $i++) {
            $head = fread($handle, 8);
            if (!is_string($head) || strlen($head) < 8) {
                return false;
            }
            $length = (int) unpack('N', $head)[1];
            $type = substr($head, 4, 4);
            if ($type === 'acTL') {
                return true;
            }
            if ($type === 'IDAT' || $type === 'IEND') {
                return false;
            }
            fseek($handle, $length + 4, SEEK_CUR);
        }
        return false;
    }

    /** @param resource $handle */
    private static function webpAnimated($handle): bool
    {
        $head = (string) fread($handle, 32);
        return substr($head, 12, 4) === 'VP8X' && (ord($head[20] ?? "\0") & 0x02) !== 0;
    }
}

/**
 * Photo or graphic? It decides how an image is encoded: a photograph
 * tolerates the usual lossy 4:2:0 compression; a diagram, plot or
 * screenshot (flat colours, thin coloured lines, text, transparency) does
 * not, and gets chroma-preserving / lossless settings instead.
 */
final class metcomponents_image_classifier
{
    /** Fraction of pixels in the 16 most common colours above which an image is a graphic. */
    private const GRAPHIC_COVERAGE = 0.20;

    /**
     * A JPEG is a photograph unless it is overwhelmingly flat colour: its
     * compression noise already spreads the palette, and a dark-background
     * photo must not be taken for a diagram (graphics cost twice the bytes).
     */
    private const JPEG_GRAPHIC_COVERAGE = 0.50;

    public static function classify(metcomponents_image_encoder $encoder, string $file, string $mime): string
    {
        if (!function_exists('imagecreatefromstring')) {
            return 'graphic';
        }
        try {
            $im = @imagecreatefromstring($encoder->thumbnail($file, 128));
        } catch (Throwable) {
            return 'graphic';
        }
        if ($im === false) {
            return 'graphic';
        }
        $width = imagesx($im);
        $height = imagesy($im);
        $counts = [];
        for ($y = 0; $y < $height; $y++) {
            for ($x = 0; $x < $width; $x++) {
                $pixel = imagecolorat($im, $x, $y);
                if (($pixel >> 24) > 0 && $mime !== 'image/jpeg') {
                    return 'graphic'; // any transparency: cut-outs, plots on transparent backgrounds
                }
                $counts[$pixel] = ($counts[$pixel] ?? 0) + 1;
            }
        }
        arsort($counts);
        $top = array_sum(array_slice($counts, 0, 16));
        $threshold = $mime === 'image/jpeg' ? self::JPEG_GRAPHIC_COVERAGE : self::GRAPHIC_COVERAGE;
        return $top / max(1, $width * $height) >= $threshold ? 'graphic' : 'photo';
    }
}

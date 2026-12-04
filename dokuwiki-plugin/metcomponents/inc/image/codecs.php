<?php

/**
 * Image encoders and the runtime capability probe.
 *
 * Adding a codec (JPEG XL, ...) is one line in
 * metcomponents_image_policy::FORMATS plus its magic bytes in
 * metcomponents_image_codecs::looksLike(); an encoder that cannot write it
 * simply fails its probe and the format is never offered.
 */
interface metcomponents_image_encoder
{
    public function name(): string;

    /** Whether this build can really WRITE `$format` (a tiny test encode, not a flag lookup). */
    public function probe(string $format): bool;

    /** Whether it can read a source of this mime type. */
    public function reads(string $mime): bool;

    /** The image scaled to `$width` px as PNG bytes (for classification). */
    public function thumbnail(string $file, int $width): string;

    /**
     * Writes `$file` scaled to `$width` px wide as `$spec['format']` to `$dest`.
     * Orientation applied, colour managed, metadata other than the colour
     * profile dropped, alpha kept.
     *
     * @param array{format: string, quality: int, lossless: bool, chroma444: bool, speed: int, effort: int} $spec
     * @throws RuntimeException
     */
    public function encode(string $file, string $dest, int $width, array $spec): void;
}

/** ImageMagick through the Imagick extension - the preferred encoder. */
final class metcomponents_image_imagick_encoder implements metcomponents_image_encoder
{
    private const CODERS = [
        'image/jpeg' => 'JPEG',
        'image/png' => 'PNG',
        'image/gif' => 'GIF',
        'image/webp' => 'WEBP',
        'image/avif' => 'AVIF',
    ];

    public function name(): string
    {
        return 'imagick';
    }

    public static function available(): bool
    {
        return extension_loaded('imagick') && class_exists('Imagick');
    }

    public function probe(string $format): bool
    {
        try {
            $im = new Imagick();
            $im->newImage(16, 16, new ImagickPixel('white'), 'png');
            $im->setImageFormat($format);
            $bytes = $im->getImageBlob();
            $im->clear();
            return metcomponents_image_codecs::looksLike($format, $bytes);
        } catch (Throwable) {
            return false;
        }
    }

    public function reads(string $mime): bool
    {
        static $known = [];
        $coder = self::CODERS[$mime] ?? null;
        if ($coder === null) {
            return false;
        }
        try {
            return $known[$coder] ??= Imagick::queryFormats($coder) !== [];
        } catch (Throwable) {
            return $known[$coder] = false;
        }
    }

    public function thumbnail(string $file, int $width): string
    {
        $im = $this->open($file, $width);
        try {
            $this->resize($im, $width);
            $im->setImageFormat('png');
            return $im->getImageBlob();
        } finally {
            $im->clear();
        }
    }

    public function encode(string $file, string $dest, int $width, array $spec): void
    {
        $format = $spec['format'];
        $im = $this->open($file, $width);
        try {
            $this->orient($im);
            $this->manageColour($im);
            $this->resize($im, $width);
            $im->setImageFormat($format);
            $quality = $spec['lossless'] ? 100 : $spec['quality'];
            $im->setImageCompressionQuality($quality);
            if ($format === 'webp') {
                $im->setOption('webp:lossless', $spec['lossless'] ? 'true' : 'false');
                $im->setOption('webp:method', (string) $spec['effort']);
                $im->setOption('webp:alpha-quality', '100');
            } elseif ($format === 'avif') {
                $im->setOption('heic:speed', (string) $spec['speed']);
                $im->setOption('heic:chroma', $spec['chroma444'] ? '444' : '420');
            }
            if (!$im->writeImage($format . ':' . $dest)) {
                throw new RuntimeException('imagick could not write ' . $format);
            }
        } catch (ImagickException $e) {
            throw new RuntimeException('imagick: ' . $e->getMessage(), 0, $e);
        } finally {
            $im->clear();
        }
    }

    private function open(string $file, int $targetWidth): Imagick
    {
        $info = @getimagesize($file);
        $coder = is_array($info) ? (self::CODERS[$info['mime']] ?? null) : null;
        // Only a plain local path, read with an explicit coder: no ImageMagick
        // pseudo-filename ("msl:", "label:", "[0]-style" geometry, ...) can
        // be smuggled in and the file's own claims never pick the delegate.
        if ($coder === null || preg_match('~[\x00-\x1f%:\[\]()\{\}|;&$`*?<>!"\'\\\\]|^[-@|]~', $file) === 1) {
            throw new RuntimeException('unsupported source');
        }
        try {
            $im = new Imagick();
            $im->setResourceLimit(Imagick::RESOURCETYPE_MEMORY, 512 * 1024 * 1024);
            $im->setResourceLimit(Imagick::RESOURCETYPE_MAP, 512 * 1024 * 1024);
            $im->setResourceLimit(Imagick::RESOURCETYPE_AREA, metcomponents_image_policy::maxPixels());
            $im->setResourceLimit(Imagick::RESOURCETYPE_DISK, 1024 * 1024 * 1024);
            $im->setResourceLimit(Imagick::RESOURCETYPE_TIME, 60);
            $im->setResourceLimit(Imagick::RESOURCETYPE_THREAD, 2);
            if ($coder === 'JPEG') {
                // decode at a reduced scale: far cheaper for a big photo
                $im->setOption('jpeg:size', ($targetWidth * 2) . 'x' . ($targetWidth * 2));
            }
            $im->readImage($coder . ':' . $file . '[0]');
            return $im;
        } catch (ImagickException $e) {
            throw new RuntimeException('imagick: ' . $e->getMessage(), 0, $e);
        }
    }

    private function orient(Imagick $im): void
    {
        if (method_exists($im, 'autoOrient')) {
            $im->autoOrient();
            return;
        }
        switch ($im->getImageOrientation()) {
            case Imagick::ORIENTATION_TOPRIGHT:
                $im->flopImage();
                break;
            case Imagick::ORIENTATION_BOTTOMRIGHT:
                $im->rotateImage('transparent', 180);
                break;
            case Imagick::ORIENTATION_BOTTOMLEFT:
                $im->flipImage();
                break;
            case Imagick::ORIENTATION_LEFTTOP:
                $im->transposeImage();
                break;
            case Imagick::ORIENTATION_RIGHTTOP:
                $im->rotateImage('transparent', 90);
                break;
            case Imagick::ORIENTATION_RIGHTBOTTOM:
                $im->transverseImage();
                break;
            case Imagick::ORIENTATION_LEFTBOTTOM:
                $im->rotateImage('transparent', -90);
                break;
            default:
                return;
        }
        $im->setImageOrientation(Imagick::ORIENTATION_TOPLEFT);
    }

    /** CMYK to sRGB; an embedded RGB/grey profile is kept, every other profile dropped. */
    private function manageColour(Imagick $im): void
    {
        $cmyk = $im->getImageColorspace() === Imagick::COLORSPACE_CMYK;
        if ($cmyk) {
            $im->transformImageColorspace(Imagick::COLORSPACE_SRGB);
        }
        foreach (array_keys($im->getImageProfiles('*', true)) as $name) {
            $keep = !$cmyk && in_array(strtolower($name), ['icc', 'icm'], true);
            if (!$keep) {
                $im->removeImageProfile($name);
            }
        }
    }

    private function resize(Imagick $im, int $width): void
    {
        $w = $im->getImageWidth();
        $h = $im->getImageHeight();
        if ($w < 1 || $h < 1) {
            throw new RuntimeException('empty image');
        }
        if ($width < $w) {
            $im->resizeImage($width, max(1, (int) round($h * $width / $w)), Imagick::FILTER_LANCZOS, 1);
        }
    }
}

/** GD - the fallback when Imagick is missing or cannot write a format. */
final class metcomponents_image_gd_encoder implements metcomponents_image_encoder
{
    public function name(): string
    {
        return 'gd';
    }

    public static function available(): bool
    {
        return extension_loaded('gd');
    }

    public function probe(string $format): bool
    {
        $function = ['avif' => 'imageavif', 'webp' => 'imagewebp'][$format] ?? null;
        if ($function === null || !function_exists($function)) {
            return false;
        }
        $im = imagecreatetruecolor(16, 16);
        if ($im === false) {
            return false;
        }
        ob_start();
        try {
            $ok = $format === 'avif' ? @imageavif($im, null, 60, 9) : @imagewebp($im, null, 60);
            $bytes = (string) ob_get_clean();
        } catch (Throwable) {
            ob_end_clean();
            return false;
        }
        return $ok && metcomponents_image_codecs::looksLike($format, $bytes);
    }

    public function reads(string $mime): bool
    {
        $function = [
            'image/jpeg' => 'imagecreatefromjpeg',
            'image/png' => 'imagecreatefrompng',
            'image/gif' => 'imagecreatefromgif',
            'image/webp' => 'imagecreatefromwebp',
            'image/avif' => 'imagecreatefromavif',
        ][$mime] ?? null;
        return $function !== null && function_exists($function);
    }

    public function thumbnail(string $file, int $width): string
    {
        $im = $this->scaled($file, $width);
        ob_start();
        imagepng($im, null, 1);
        return (string) ob_get_clean();
    }

    public function encode(string $file, string $dest, int $width, array $spec): void
    {
        $im = $this->scaled($file, $width);
        // libgd cannot choose chroma subsampling; it encodes 4:4:4 from
        // quality 90 up, which is what graphics (thin coloured lines) need.
        $ok = match ($spec['format']) {
            'webp' => imagewebp($im, $dest, $spec['lossless'] ? IMG_WEBP_LOSSLESS : $spec['quality']),
            'avif' => imageavif(
                $im,
                $dest,
                $spec['lossless'] ? 100 : ($spec['chroma444'] ? max(90, $spec['quality']) : $spec['quality']),
                $spec['speed'],
            ),
            default => false,
        };
        if (!$ok) {
            throw new RuntimeException('gd could not write ' . $spec['format']);
        }
    }

    private function scaled(string $file, int $width): GdImage
    {
        $im = $this->load($file);
        if (imageistruecolor($im) === false) {
            imagepalettetotruecolor($im);
        }
        $im = $this->orient($im, $file);
        if ($width < imagesx($im)) {
            $scaled = imagescale($im, $width, -1, IMG_BICUBIC);
            if ($scaled === false) {
                throw new RuntimeException('gd could not scale');
            }
            $im = $scaled;
        }
        imagealphablending($im, false);
        imagesavealpha($im, true);
        return $im;
    }

    private function load(string $file): GdImage
    {
        $info = @getimagesize($file);
        if (!is_array($info) || $info[0] < 1 || $info[1] < 1) {
            throw new RuntimeException('unreadable source');
        }
        // GD holds the whole bitmap (4 bytes/px) plus a scaled copy.
        $limit = self::memoryLimit();
        if ($limit > 0 && $info[0] * $info[1] * 6 > $limit - memory_get_usage()) {
            throw new RuntimeException('source too large for the memory limit');
        }
        $im = match ($info['mime']) {
            'image/jpeg' => @imagecreatefromjpeg($file),
            'image/png' => @imagecreatefrompng($file),
            'image/gif' => @imagecreatefromgif($file),
            'image/webp' => @imagecreatefromwebp($file),
            'image/avif' => function_exists('imagecreatefromavif') ? @imagecreatefromavif($file) : false,
            default => false,
        };
        if ($im === false) {
            throw new RuntimeException('gd could not read the source');
        }
        return $im;
    }

    /** Applies a JPEG's EXIF orientation (all eight, mirrored ones included). */
    private function orient(GdImage $im, string $file): GdImage
    {
        $orientation = metcomponents_image_source::orientation($file);
        $rotate = [3 => 180, 5 => 90, 6 => -90, 7 => -90, 8 => 90][$orientation] ?? 0;
        if ($rotate !== 0) {
            $rotated = imagerotate($im, $rotate, 0);
            if ($rotated === false) {
                return $im;
            }
            $im = $rotated;
        }
        $flip = [2 => IMG_FLIP_HORIZONTAL, 4 => IMG_FLIP_VERTICAL, 5 => IMG_FLIP_VERTICAL, 7 => IMG_FLIP_VERTICAL][$orientation] ?? null;
        if ($flip !== null) {
            imageflip($im, $flip);
        }
        return $im;
    }

    private static function memoryLimit(): int
    {
        $raw = trim((string) ini_get('memory_limit'));
        if ($raw === '' || $raw === '-1') {
            return 0;
        }
        $number = (int) $raw;
        return match (strtolower(substr($raw, -1))) {
            'g' => $number * 1024 ** 3,
            'm' => $number * 1024 ** 2,
            'k' => $number * 1024,
            default => $number,
        };
    }
}

/**
 * Which encoder writes which format on THIS server, found by actually
 * encoding a 16 px test image once (persisted in the derivative cache, keyed
 * by the PHP/GD/ImageMagick versions so an upgrade re-probes).
 */
final class metcomponents_image_codecs
{
    /** @var array<string, metcomponents_image_encoder|null> */
    private static array $byFormat = [];

    /** @var list<metcomponents_image_encoder>|null */
    private static ?array $override = null;

    /** Tests: replace the encoders (null restores detection). @param list<metcomponents_image_encoder>|null $encoders */
    public static function useEncoders(?array $encoders): void
    {
        self::$override = $encoders;
        self::$byFormat = [];
    }

    /** @return list<metcomponents_image_encoder> in preference order */
    private static function candidates(): array
    {
        if (self::$override !== null) {
            return self::$override;
        }
        $encoders = [];
        if (metcomponents_image_imagick_encoder::available()) {
            $encoders[] = new metcomponents_image_imagick_encoder();
        }
        if (metcomponents_image_gd_encoder::available()) {
            $encoders[] = new metcomponents_image_gd_encoder();
        }
        return $encoders;
    }

    /** The encoder that writes `$format` here, or null when none can. */
    public static function encoderFor(string $format): ?metcomponents_image_encoder
    {
        if (array_key_exists($format, self::$byFormat)) {
            return self::$byFormat[$format];
        }
        $known = self::persisted();
        $candidates = self::candidates();
        $chosen = null;
        if (array_key_exists($format, $known)) {
            foreach ($candidates as $encoder) {
                if ($encoder->name() === $known[$format]) {
                    $chosen = $encoder;
                }
            }
        } else {
            foreach ($candidates as $encoder) {
                if ($encoder->probe($format)) {
                    $chosen = $encoder;
                    break;
                }
            }
            $known[$format] = $chosen?->name();
            self::persist($known);
        }
        return self::$byFormat[$format] = $chosen;
    }

    /**
     * Whether this server can write `$format` - and, given a source mime
     * type, whether the encoder chosen for it also reads that source.
     */
    public static function supports(string $format, ?string $mime = null): bool
    {
        $encoder = self::encoderFor($format);
        return $encoder !== null && ($mime === null || $encoder->reads($mime));
    }

    /** Cheap magic-byte check that `$bytes` (a file's start) really is `$format`. */
    public static function looksLike(string $format, string $bytes): bool
    {
        return match ($format) {
            'avif' => strlen($bytes) > 12 && substr($bytes, 4, 4) === 'ftyp'
                && in_array(substr($bytes, 8, 4), ['avif', 'avis'], true),
            'webp' => strlen($bytes) > 12 && str_starts_with($bytes, 'RIFF') && substr($bytes, 8, 4) === 'WEBP',
            default => false,
        };
    }

    /** What the probed capabilities depend on: a PHP, codec or policy upgrade re-probes. */
    private static function fingerprint(): string
    {
        static $memo = null;
        if ($memo !== null) {
            return $memo;
        }
        $parts = [PHP_VERSION, metcomponents_image_policy::VERSION];
        if (metcomponents_image_imagick_encoder::available()) {
            $parts[] = Imagick::getVersion()['versionString'] ?? 'imagick';
        }
        if (function_exists('gd_info')) {
            $parts[] = json_encode(gd_info());
        }
        return $memo = sha1(implode('|', $parts));
    }

    /** @return array<string, string|null> */
    private static function persisted(): array
    {
        if (self::$override !== null) {
            return [];
        }
        $raw = @file_get_contents(metcomponents_image_store::root() . '/capabilities.json');
        $data = is_string($raw) ? json_decode($raw, true) : null;
        return is_array($data) && ($data['fingerprint'] ?? null) === self::fingerprint() && is_array($data['formats'] ?? null)
            ? $data['formats']
            : [];
    }

    /** @param array<string, string|null> $formats */
    private static function persist(array $formats): void
    {
        if (self::$override !== null) {
            return;
        }
        metcomponents_image_store::writeAtomic(
            metcomponents_image_store::root() . '/capabilities.json',
            (string) json_encode(['fingerprint' => self::fingerprint(), 'formats' => $formats]),
        );
    }
}

<?php
/**
 * Regression test for the responsive-image subsystem (inc/image/) - policy,
 * source resolution, encoding fidelity, the derivative cache, request
 * handling, ACLs over real HTTP, failure handling and the markup it writes.
 *
 * Run like test-syntax.php, against a THROWAWAY DokuWiki checkout (it writes
 * temporary media, cache files and - for the ACL tests - conf/local.php and
 * conf/acl.auth.php, restoring them afterwards):
 *
 *   php dokuwiki-plugin/metcomponents/test-images.php /path/to/dokuwiki
 *
 * Needs the plugin installed in that checkout (see test-syntax.php).
 * Tests that need a working encoder use whichever of Imagick/GD can write
 * WebP here and are reported as SKIPPED when none can; everything about
 * AVIF is exercised through a fake encoder, because writing real AVIF
 * depends on how PHP/ImageMagick were built (production: see
 * docs/IMAGE_OPTIMIZATION.md for the smoke test).
 */

$dokuwikiPath = $argv[1] ?? null;
if (!$dokuwikiPath || !is_dir($dokuwikiPath)) {
    fwrite(STDERR, "Usage: php test-images.php /path/to/dokuwiki\n");
    exit(1);
}
if (PHP_VERSION_ID < 80100) {
    echo "SKIPPED: the image subsystem needs PHP 8.1+\n";
    exit(0);
}

if (!defined('DOKU_BASE')) {
    define('DOKU_BASE', '/');
}
if (!defined('DOKU_URL')) {
    define('DOKU_URL', 'http://localhost/');
}
define('DOKU_INC', rtrim($dokuwikiPath, '/') . '/');
chdir(DOKU_INC);
// What the wiki's page store held before anything here ran: whatever DokuWiki
// seeds into it meanwhile is removed again at the end (the docs fixtures that
// follow this suite expect a wiki without its sample pages).
$pageStore = static fn (): array => glob(DOKU_INC . 'data/pages/{,*/,*/*/}*', GLOB_BRACE) ?: [];
$pagesAtStart = $pageStore();
require_once DOKU_INC . 'inc/init.php';
require_once DOKU_PLUGIN . 'metcomponents/inc/component.php';
require_once DOKU_PLUGIN . 'metcomponents/action.php';

$failures = 0;
$skipped = 0;

function expect(string $label, bool $ok, string $detail = ''): void
{
    global $failures;
    if ($ok) {
        echo "  PASS  $label\n";
        return;
    }
    $failures++;
    echo "  FAIL  $label\n" . ($detail !== '' ? "        $detail\n" : '');
}

function skip(string $label, string $why): void
{
    global $skipped;
    $skipped++;
    echo "  SKIP  $label ($why)\n";
}

/** An encoder double: writes tiny valid-looking files, counts calls, can fail. */
class FakeEncoder implements metcomponents_image_encoder
{
    public int $encodes = 0;
    public bool $fail = false;
    public bool $sawFailMarker = false;

    /** @param list<string> $formats */
    public function __construct(private array $formats = ['avif', 'webp'], private string $label = 'fake')
    {
    }

    public function name(): string
    {
        return $this->label;
    }

    public function probe(string $format): bool
    {
        return in_array($format, $this->formats, true);
    }

    public function reads(string $mime): bool
    {
        return true;
    }

    public function thumbnail(string $file, int $width): string
    {
        $im = imagecreatetruecolor(8, 8);
        ob_start();
        imagepng($im);
        return (string) ob_get_clean();
    }

    public function encode(string $file, string $dest, int $width, array $spec): void
    {
        $this->encodes++;
        $this->sawFailMarker = is_file(preg_replace('/\.tmp.*$/', '.fail', $dest));
        if ($this->fail) {
            throw new RuntimeException('boom');
        }
        $magic = $spec['format'] === 'avif'
            ? "\0\0\0\x1cftypavif\0\0\0\0avifmif1"
            : 'RIFF' . pack('V', 12) . 'WEBPVP8 ';
        file_put_contents($dest, $magic . str_repeat('x', 64));
    }
}

/** Writes `$bytes` to the media file of `$id`. */
function putMedia(string $id, string $bytes): string
{
    $file = mediaFN($id);
    io_makeFileDir($file);
    file_put_contents($file, $bytes);
    metcomponents_image_source::forget();
    metcomponents_image_markup::reset();
    return $file;
}

function gdBytes(GdImage $im, string $type): string
{
    ob_start();
    match ($type) {
        'jpg' => imagejpeg($im, null, 90),
        'png' => imagepng($im, null, 6),
        default => imagegif($im),
    };
    return (string) ob_get_clean();
}

/** A noisy, photograph-like picture (many colours). */
function photo(int $w, int $h): GdImage
{
    mt_srand(7);
    $im = imagecreatetruecolor($w, $h);
    for ($i = 0; $i < 4000; $i++) {
        $c = imagecolorallocate($im, mt_rand(0, 255), mt_rand(0, 255), mt_rand(0, 255));
        imagefilledellipse($im, mt_rand(0, $w), mt_rand(0, $h), mt_rand(8, 80), mt_rand(8, 80), $c);
    }
    return $im;
}

/** A plot: white page, thin coloured lines, text. */
function plot(int $w, int $h, bool $transparent = false): GdImage
{
    mt_srand(11);
    $im = imagecreatetruecolor($w, $h);
    imagealphablending($im, false);
    imagesavealpha($im, true);
    imagefill($im, 0, 0, $transparent ? imagecolorallocatealpha($im, 255, 255, 255, 127) : imagecolorallocate($im, 255, 255, 255));
    imagealphablending($im, true);
    for ($i = 0; $i < 60; $i++) {
        $c = imagecolorallocate($im, mt_rand(0, 255), mt_rand(0, 90), mt_rand(0, 255));
        imageline($im, mt_rand(0, $w), mt_rand(0, $h), mt_rand(0, $w), mt_rand(0, $h), $c);
        imagestring($im, 3, mt_rand(0, $w - 60), mt_rand(0, $h - 12), 'T=' . mt_rand(200, 300) . 'K', imagecolorallocate($im, 0, 0, 0));
    }
    return $im;
}

function pngHeaderOnly(int $w, int $h, int $pad = 9000): string
{
    $ihdr = pack('NNCCCCC', $w, $h, 8, 2, 0, 0, 0);
    return "\x89PNG\r\n\x1a\n" . pack('N', 13) . 'IHDR' . $ihdr . pack('N', crc32('IHDR' . $ihdr)) . str_repeat("\0", $pad);
}

/** A JPEG with an EXIF orientation of 6 (rotate 90 degrees clockwise to display). */
function jpegWithOrientation(GdImage $im, int $orientation): string
{
    $jpeg = gdBytes($im, 'jpg');
    $tiff = "MM\0\x2a\0\0\0\x08" . pack('n', 1) . pack('nnNn', 0x0112, 3, 1, $orientation) . "\0\0" . "\0\0\0\0";
    $app1 = "Exif\0\0" . $tiff;
    return substr($jpeg, 0, 2) . "\xFF\xE1" . pack('n', strlen($app1) + 2) . $app1 . substr($jpeg, 2);
}

function animatedGif(): string
{
    $frame = "\x21\xF9\x04\x00\x0A\x00\x00\x00" . "\x2C" . pack('vvvvC', 0, 0, 1, 1, 0) . "\x02\x02\x44\x01\x00";
    return 'GIF89a' . pack('vvCCC', 1, 1, 0x80, 0, 0) . "\0\0\0\xFF\xFF\xFF" . $frame . $frame . ';';
}

function animatedPng(): string
{
    $chunk = static fn (string $type, string $data): string => pack('N', strlen($data)) . $type . $data . pack('N', crc32($type . $data));
    return "\x89PNG\r\n\x1a\n" . $chunk('IHDR', pack('NNCCCCC', 4, 4, 8, 6, 0, 0, 0)) . $chunk('acTL', pack('NN', 2, 0))
        . $chunk('IDAT', '') . $chunk('IEND', '');
}

function setConf(string $key, mixed $value): void
{
    global $conf;
    $conf['plugin']['metcomponents'][$key] = $value;
}

function resetConf(): void
{
    global $conf;
    unset($conf['plugin']['metcomponents']);
    metcomponents_image_markup::reset();
}

$tmpCache = sys_get_temp_dir() . '/met-img-test-' . getmypid();
$realCacheDir = $conf['cachedir'];

// ---------------------------------------------------------------------------
echo "policy: the candidate ladder\n";

$ladder = metcomponents_image_policy::ladder(1471, null);
expect('never wider than the source and ends on a standard rung', max($ladder) <= 1471 && (in_array(max($ladder), metcomponents_image_policy::WIDTHS, true) || max($ladder) === 1471), json_encode($ladder));
expect('a source narrower than the smallest rung gets no candidates', metcomponents_image_policy::ladder(200) === []);
expect('a 625 px source is never upscaled: its own width is the top rung', metcomponents_image_policy::ladder(625, 500) === [320, 625], json_encode(metcomponents_image_policy::ladder(625, 500)));
$ladder = metcomponents_image_policy::ladder(4032, 500);
expect('a 500 css px figure needs at most 2x (1000 px): no 1920/2560 candidates', max($ladder) <= 1280, json_encode($ladder));
$steps = true;
foreach (array_slice($ladder, 1) as $i => $w) {
    $steps = $steps && $w >= $ladder[$i] * metcomponents_image_policy::MIN_STEP - 0.001;
}
expect('neighbouring candidates differ by at least the minimum step (no redundant variants)', $steps, json_encode($ladder));
expect('the ladder is deterministic', metcomponents_image_policy::ladder(2688, 800) === metcomponents_image_policy::ladder(2688, 800));
expect('an enormous source tops out at MAX_WIDTH', max(metcomponents_image_policy::ladder(7379)) === metcomponents_image_policy::MAX_WIDTH);
expect('MAX_WIDTH is the widest standard width', metcomponents_image_policy::MAX_WIDTH === max(metcomponents_image_policy::WIDTHS));
expect('the core-resize ladder never reaches past what core resizes', max(metcomponents_image_policy::ladder(4032, null, metcomponents_image_policy::CORE_MAX_WIDTH)) <= metcomponents_image_policy::CORE_MAX_WIDTH);
expect('only ladder widths are allowed (bounded cache); never above the source', metcomponents_image_policy::isAllowedWidth(640, 1000)
    && metcomponents_image_policy::isAllowedWidth(625, 625)
    && !metcomponents_image_policy::isAllowedWidth(777, 2000)
    && !metcomponents_image_policy::isAllowedWidth(1280, 1000)
    && !metcomponents_image_policy::isAllowedWidth(100, 1000)
    && !metcomponents_image_policy::isAllowedWidth(3000, 4000));
$offLadder = [];
foreach (range(240, 6000, 37) as $intrinsic) {
    foreach ([null, 120, 300, 500, 1000, 1500] as $display) {
        foreach (metcomponents_image_policy::ladder($intrinsic, $display) as $w) {
            if (!metcomponents_image_policy::isAllowedWidth($w, $intrinsic)) {
                $offLadder[] = "$w of $intrinsic";
            }
        }
    }
}
expect('every width a ladder can emit is one the server accepts', $offLadder === [], json_encode(array_values($offLadder)));

echo "\npolicy: encoding by content\n";
$photoAvif = metcomponents_image_policy::encoding('avif', 'photo', 'auto');
$graphicAvif = metcomponents_image_policy::encoding('avif', 'graphic', 'auto');
expect('AVIF is always 4:2:0 (iOS Safari cannot decode 4:4:4): photos and graphics alike', $photoAvif['quality'] === 60 && !$photoAvif['chroma444'] && !$graphicAvif['chroma444'] && !$graphicAvif['lossless']);
expect('graphics are LOSSLESS WebP (lossy WebP smears thin coloured lines), photos lossy', metcomponents_image_policy::encoding('webp', 'graphic', 'auto')['lossless'] && !metcomponents_image_policy::encoding('webp', 'photo', 'auto')['lossless']);
expect('fidelity="lossless" is lossless everywhere; "high" raises quality', metcomponents_image_policy::encoding('avif', 'photo', 'lossless')['lossless']
    && metcomponents_image_policy::encoding('webp', 'photo', 'lossless')['lossless']
    && metcomponents_image_policy::encoding('avif', 'photo', 'high')['quality'] > $photoAvif['quality']);
expect('unknown fidelity falls back to auto', metcomponents_image_policy::normalizeFidelity('nonsense') === 'auto');
setConf('image_formats', 'webp, avif, jxl, webp');
expect('the administrator\'s format order is the <picture>\'s order (unknown and repeated names dropped)', metcomponents_image_policy::formats() === ['webp', 'avif'], json_encode(metcomponents_image_policy::formats()));
resetConf();

// ---------------------------------------------------------------------------
echo "\nsource: which media an authored src is\n";
$wikiUrl = static fn (string $path): ?string => metcomponents_image_source::mediaId($path);
expect('a media ID', $wikiUrl('wiki:dokuwiki-128.png') === 'wiki:dokuwiki-128.png' && $wikiUrl(':wiki:dokuwiki-128.png') === 'wiki:dokuwiki-128.png');
expect('a fetch.php URL, relative or on this host', $wikiUrl('/lib/exe/fetch.php?media=wiki:a.png') === 'wiki:a.png' && $wikiUrl('http://localhost/lib/exe/fetch.php?media=wiki:a.png') === 'wiki:a.png');
expect('a _media URL', $wikiUrl('/_media/wiki/a.png') === 'wiki:a.png');
expect('the pretty /media/ URL production figures use', $wikiUrl(DOKU_BASE . 'media/projects/a%20b.png') === 'projects:a b.png' || $wikiUrl(DOKU_BASE . 'media/projects/a.png') === 'projects:a.png');
expect('another host, a page URL and a data URL are not local media', $wikiUrl('https://elsewhere.example/lib/exe/fetch.php?media=a:b.png') === null && $wikiUrl('/some/page') === null && $wikiUrl('data:image/png;base64,AAAA') === null);
expect('a URL that already asks for a size is the author\'s rendition: left alone', $wikiUrl('/lib/exe/fetch.php?media=wiki:a.png&w=500&tok=abc123') === null);
expect('a sized _media or /media/ URL is the author\'s rendition too', $wikiUrl('/_media/wiki/a.png?w=200') === null && $wikiUrl(DOKU_BASE . 'media/wiki/a.png?w=200&tok=abc') === null);
expect('an old revision is never optimized from the current file', $wikiUrl('/lib/exe/fetch.php?media=wiki:a.png&rev=1690000000') === null && $wikiUrl('/_media/wiki/a.png?rev=1690000000') === null);
expect('the path-info fetch.php URL (userewrite=2) is local media', $wikiUrl('/lib/exe/fetch.php/wiki:a.png') === 'wiki:a.png');
$derivativeUrl = metcomponents_image_source::mediaUrl('/_media/wiki:a.png?w=640&f=avif&fd=l&tok=abc123');
expect('a derivative URL in any rewrite shape yields its media ID and parameters (pre-encoding)', ($derivativeUrl['id'] ?? null) === 'wiki:a.png' && ($derivativeUrl['query']['f'] ?? null) === 'avif' && ($derivativeUrl['query']['w'] ?? null) === '640', json_encode($derivativeUrl));
expect('path traversal is not a media ID', $wikiUrl('/lib/exe/fetch.php?media=../../conf/local.php') === null && $wikiUrl(DOKU_BASE . 'media/../conf/users.auth.php') === null);

echo "\nsource: what can be turned into derivatives\n";
$gd = extension_loaded('gd');
if (!$gd) {
    skip('fixture images', 'GD is not installed');
}
$files = [];
if ($gd) {
    $files[] = putMedia('imgtest:photo.jpg', gdBytes(photo(1600, 1000), 'jpg'));
    $files[] = putMedia('imgtest:plot.png', gdBytes(plot(1200, 600), 'png'));
    $files[] = putMedia('imgtest:alpha.png', gdBytes(plot(1000, 500, true), 'png'));
    $files[] = putMedia('imgtest:anim.gif', animatedGif());
    $files[] = putMedia('imgtest:anim.png', animatedPng());
    $files[] = putMedia('imgtest:bomb.png', pngHeaderOnly(30000, 30000));
    $files[] = putMedia('imgtest:tiny.png', gdBytes(imagecreatetruecolor(100, 100), 'png'));
    $files[] = putMedia('imgtest:icon.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300"/></svg>' . str_repeat(' ', 9000));
    $files[] = putMedia('imgtest:orient.jpg', jpegWithOrientation(photo(900, 300), 6));
    foreach (['photo.jpg', 'plot.png', 'alpha.png'] as $name) {
        $d = metcomponents_image_source::describe('imgtest:' . $name);
        expect("$name is described and eligible", $d !== null && metcomponents_image_source::eligible($d), json_encode($d));
    }
    expect('an animated GIF is never transcoded', (metcomponents_image_source::describe('imgtest:anim.gif')['animated'] ?? false) === true);
    expect('an APNG is never transcoded', (metcomponents_image_source::describe('imgtest:anim.png')['animated'] ?? false) === true);
    $bomb = metcomponents_image_source::describe('imgtest:bomb.png');
    expect('a decompression bomb (900 MP header) is ineligible', $bomb !== null && !metcomponents_image_source::eligible($bomb));
    $tiny = metcomponents_image_source::describe('imgtest:tiny.png');
    expect('a tiny image is ineligible (served as it is)', $tiny !== null && !metcomponents_image_source::eligible($tiny));
    $oriented = metcomponents_image_source::describe('imgtest:orient.jpg');
    expect('a JPEG stored sideways (EXIF orientation 6) is described as displayed: 300x900, not 900x300', $oriented !== null && $oriented['width'] === 300 && $oriented['height'] === 900, json_encode($oriented));
    expect('an unrotated JPEG keeps its stored size', (metcomponents_image_source::describe('imgtest:photo.jpg')['width'] ?? 0) === 1600);
    expect('an SVG is not a raster source at all', metcomponents_image_source::describe('imgtest:icon.svg') === null);
    expect('a missing file is not a source', metcomponents_image_source::describe('imgtest:missing.png') === null);
}

// ---------------------------------------------------------------------------
echo "\ncodecs: runtime capability detection\n";
metcomponents_image_codecs::useEncoders([new FakeEncoder(['webp'], 'only-webp'), new FakeEncoder(['avif', 'webp'], 'both')]);
expect('the first encoder that really writes a format is used', metcomponents_image_codecs::encoderFor('webp')?->name() === 'only-webp' && metcomponents_image_codecs::encoderFor('avif')?->name() === 'both');
metcomponents_image_codecs::useEncoders([]);
expect('no encoder: no format is supported', !metcomponents_image_codecs::supports('avif') && !metcomponents_image_codecs::supports('webp'));
metcomponents_image_codecs::useEncoders([new FakeEncoder(['avif', 'webp'])]);
setConf('image_optimize', 0);
expect('the master switch disables everything', !metcomponents_image_policy::enabled());
resetConf();
expect('magic bytes tell AVIF from WebP from nonsense', metcomponents_image_codecs::looksLike('avif', "\0\0\0\x1cftypavif\0\0\0\0")
    && metcomponents_image_codecs::looksLike('webp', 'RIFF' . pack('V', 4) . 'WEBPVP8 ')
    && !metcomponents_image_codecs::looksLike('avif', 'RIFF....WEBP') && !metcomponents_image_codecs::looksLike('webp', '<html>'));

// ---------------------------------------------------------------------------
echo "\nstore: the derivative cache\n";
$conf['cachedir'] = $tmpCache;
metcomponents_image_codecs::useEncoders([$fake = new FakeEncoder()]);
$photo = metcomponents_image_source::describe('imgtest:photo.jpg');
$photo ??= ['id' => 'imgtest:photo.jpg', 'file' => mediaFN('imgtest:photo.jpg'), 'mtime' => 1, 'size' => 1, 'mime' => 'image/jpeg', 'width' => 1600, 'height' => 1000, 'ext' => 'jpg', 'animated' => false];
$path = metcomponents_image_store::path($photo, 640, 'avif', 'auto');
expect('the cache key is deterministic', $path === metcomponents_image_store::path($photo, 640, 'avif', 'auto'));
expect('width, format, fidelity and a replaced source (mtime) each change it', count(array_unique([
    $path,
    metcomponents_image_store::path($photo, 480, 'avif', 'auto'),
    metcomponents_image_store::path($photo, 640, 'webp', 'auto'),
    metcomponents_image_store::path($photo, 640, 'avif', 'high'),
    metcomponents_image_store::path(['mtime' => $photo['mtime'] + 1] + $photo, 640, 'avif', 'auto'),
])) === 5);
expect('it lives under the configured cache dir, in the plugin\'s own tree', str_starts_with($path, $tmpCache . '/metcomponents-img/'));
$made = metcomponents_image_store::obtain($photo, 640, 'avif', 'auto');
expect('the first request encodes and publishes the derivative atomically', $made === $path && is_file($path) && $fake->encodes === 1 && glob(dirname($path) . '/*.tmp*') === []);
expect('the second is a cache hit: nothing is encoded again', metcomponents_image_store::obtain($photo, 640, 'avif', 'auto') === $path && $fake->encodes === 1);
metcomponents_image_store::obtain($photo, 640, 'webp', 'auto');
expect('every derivative of one source sits in one directory', count(glob(dirname($path) . '/*.{avif,webp}', GLOB_BRACE)) === 2);
metcomponents_image_handler::purge('imgtest:photo.jpg');
expect('replacing or deleting the source purges all its derivatives', !is_dir(dirname($path)));

$fake->sawFailMarker = false;
metcomponents_image_store::obtain($photo, 800, 'avif', 'auto');
$later = metcomponents_image_store::path($photo, 800, 'avif', 'auto');
expect('a failure marker exists WHILE encoding (an uncatchable fatal cannot loop) and is gone after success', $fake->sawFailMarker && !is_file($later . '.fail'));
expect('the photo/graphic decision is made once per source and kept beside its derivatives', is_file(dirname($later) . '/class.txt')
    && str_starts_with((string) file_get_contents(dirname($later) . '/class.txt'), $photo['mtime'] . ':'));
metcomponents_image_handler::purge('imgtest:photo.jpg');

$fake->encodes = 0;
@mkdir(dirname($path), 0777, true);
$lock = fopen($path . '.lock', 'c');
flock($lock, LOCK_EX);
expect('a variant another request is already encoding is not waited for (caller falls back to the original)', metcomponents_image_store::obtain($photo, 640, 'avif', 'auto') === null && $fake->encodes === 0);
flock($lock, LOCK_UN);
fclose($lock);
@unlink($path . '.lock');

$fake->fail = true;
expect('an encoder failure yields no derivative, never an exception', metcomponents_image_store::obtain($photo, 800, 'avif', 'auto') === null);
$fake->fail = false;
$encodesAfterFailure = $fake->encodes;
expect('a failed variant is not retried on every request (failure marker)', metcomponents_image_store::obtain($photo, 800, 'avif', 'auto') === null && $fake->encodes === $encodesAfterFailure);
metcomponents_image_handler::purge('imgtest:photo.jpg');

$bad = new class (['avif']) extends FakeEncoder {
    public function encode(string $file, string $dest, int $width, array $spec): void
    {
        file_put_contents($dest, 'not an image at all, just text');
    }
};
metcomponents_image_codecs::useEncoders([$bad]);
expect('output that is not the promised format is rejected, never published', metcomponents_image_store::obtain($photo, 640, 'avif', 'auto') === null && glob($tmpCache . '/metcomponents-img/*/*/*.avif') === []);
metcomponents_image_handler::purge('imgtest:photo.jpg');
metcomponents_image_codecs::useEncoders([new FakeEncoder()]);

$conf['cachedir'] = '/dev/null/unwritable';
expect('an unwritable cache directory degrades to "no derivative"', metcomponents_image_store::obtain($photo, 640, 'avif', 'auto') === null);
$conf['cachedir'] = $tmpCache;

// garbage collection
echo "\nstore: garbage collection\n";
$root = metcomponents_image_store::root();
@mkdir("$root/aa/old", 0777, true);
@mkdir("$root/bb/orphan", 0777, true);
file_put_contents("$root/bb/orphan/source.txt", 'imgtest:deleted-long-ago.png');
file_put_contents("$root/bb/orphan/x.avif", 'x');
file_put_contents("$root/aa/old/source.txt", 'imgtest:photo.jpg');
foreach ([0 => 5000, 1 => 4000, 2 => 3000, 3 => 2000, 4 => 1000] as $i => $age) {
    file_put_contents("$root/aa/old/v$i.avif", str_repeat('x', 400 * 1024));
    touch("$root/aa/old/v$i.avif", time() - $age);
}
file_put_contents("$root/aa/old/leftover.avif.tmp123", 'x');
touch("$root/aa/old/leftover.avif.tmp123", time() - 7200);
file_put_contents("$root/aa/old/encoding.avif.tmp456", str_repeat('x', 400 * 1024));
touch("$root/aa/old/encoding.avif.tmp456", time() - 9000, time() - 60);
touch("$root/aa/old/encoding.avif.tmp456", time() - 60);
setConf('image_cache_max_mb', 1);
metcomponents_image_store::maybeCollect(true);
$left = array_map('basename', glob("$root/aa/old/v*.avif"));
expect('over the size limit the least recently used files go first, down to 80%', in_array('v4.avif', $left, true) && !in_array('v0.avif', $left, true) && count($left) < 5, json_encode($left));
expect('stale temp files and derivatives of vanished media are swept', !is_file("$root/aa/old/leftover.avif.tmp123") && !is_dir("$root/bb/orphan"));
expect('an encode in progress (a young temp file) is never evicted to make room', is_file("$root/aa/old/encoding.avif.tmp456"));
@unlink("$root/aa/old/encoding.avif.tmp456");
$stamp = filemtime("$root/.gc");
metcomponents_image_store::maybeCollect();
expect('collection is throttled (not on every request)', filemtime("$root/.gc") === $stamp);
resetConf();
if ($gd) {
    metcomponents_image_codecs::useEncoders([new FakeEncoder()]);
    $used = metcomponents_image_store::obtain($photo, 640, 'avif', 'auto');
    $longAgo = time() - 3 * 86400;
    touch((string) $used, $longAgo, $longAgo);
    clearstatcache();
    metcomponents_image_store::hit($photo, 640, 'avif', 'auto');
    clearstatcache();
    expect('a cache hit records use in the access time; the mtime (Last-Modified/ETag) never moves', $used !== null && filemtime($used) === $longAgo && fileatime($used) > $longAgo);
    metcomponents_image_handler::purge('imgtest:photo.jpg');
}

// ---------------------------------------------------------------------------
echo "\nhandler: serving through fetch.php's MEDIA_RESIZE\n";
$INPUT = new \dokuwiki\Input\Input();
$data = static fn (array $over = []): array => $over + [
    'media' => 'imgtest:photo.jpg', 'file' => mediaFN('imgtest:photo.jpg'), 'orig' => 'photo.jpg', 'mime' => 'image/jpeg',
    'ext' => 'jpg', 'width' => 640, 'height' => 0, 'fit' => false, 'status' => 200, 'cache' => -1, 'ispublic' => true,
];
$run = static function (array $params, array $d) use (&$INPUT): array {
    $_REQUEST = $_GET = [];
    $INPUT = new \dokuwiki\Input\Input();
    foreach ($params as $k => $v) {
        $INPUT->set($k, $v);
    }
    $ok = metcomponents_image_handler::resize($d);
    return [$ok, $d];
};
if ($gd) {
    metcomponents_image_codecs::useEncoders([$fake = new FakeEncoder()]);
    [$ok, $d] = $run(['f' => 'avif'], $data());
    expect('a valid request swaps in the derivative with its own mime, extension and download name', $ok && $d['mime'] === 'image/avif' && $d['ext'] === 'avif' && $d['orig'] === 'photo.avif' && str_ends_with($d['file'], '.avif') && is_file($d['file']));
    expect('a served derivative keeps core\'s cache lifetime', $d['cache'] === -1);
    metcomponents_image_codecs::useEncoders([]);
    metcomponents_image_source::forget();
    [$ok, $hitData] = $run(['f' => 'avif'], $data());
    expect('a cached derivative is served on the stat alone (no decoding, no encoder needed)', $ok && $hitData['file'] === $d['file']);
    metcomponents_image_codecs::useEncoders([$fake]);
    [, $declined] = $run(['f' => 'avif'], $data(['width' => 777]));
    [, $plain] = $run([], $data());
    expect('a declined AVIF/WebP request is cached for a minute only (a busy encoder must not stick for a day)', $declined['cache'] === 60 && $plain['cache'] === -1);
    foreach ([
        'no format asked: core\'s own resize runs' => [[], $data()],
        'an unknown format is ignored' => [['f' => 'jxl'], $data()],
        'a traversal-looking format is ignored' => [['f' => '../../etc/passwd'], $data()],
        'a width off the ladder is not ours (bounded cache)' => [['f' => 'avif'], $data(['width' => 777])],
        'no width at all (a full-size transcode) is refused' => [['f' => 'avif'], $data(['width' => 0])],
        'a crop (w and h) is core\'s' => [['f' => 'avif'], $data(['height' => 300])],
        'an old revision is core\'s' => [['f' => 'avif', 'rev' => '1234'], $data()],
        'a request core already rejected is left alone' => [['f' => 'avif'], $data(['status' => 403])],
        'external media never reaches us (SSRF)' => [['f' => 'avif'], $data(['media' => 'https://evil.example/a.png'])],
        'an animated source is never transcoded' => [['f' => 'avif'], $data(['media' => 'imgtest:anim.gif', 'file' => mediaFN('imgtest:anim.gif'), 'width' => 320])],
        'a decompression bomb is refused' => [['f' => 'avif'], $data(['media' => 'imgtest:bomb.png', 'file' => mediaFN('imgtest:bomb.png'), 'width' => 640])],
        'a file that is not the described media is refused' => [['f' => 'avif'], $data(['file' => '/etc/passwd'])],
    ] as $label => [$params, $payload]) {
        [$ok, $d] = $run($params, $payload);
        expect($label, !$ok && $d['file'] === $payload['file']);
    }
    $fake->fail = true;
    [$ok, $d] = $run(['f' => 'webp'], $data(['width' => 480]));
    expect('when encoding fails the original request is untouched (core serves the original)', !$ok && $d['mime'] === 'image/jpeg');
    metcomponents_image_codecs::useEncoders([new FakeEncoder(['webp'])]);
    [$ok] = $run(['f' => 'avif'], $data(['width' => 480]));
    expect('a format this server cannot encode is declined, not faked', !$ok);
    setConf('image_formats', 'webp');
    metcomponents_image_codecs::useEncoders([new FakeEncoder()]);
    [$ok] = $run(['f' => 'avif'], $data(['width' => 320]));
    expect('a format the administrator switched off is declined', !$ok);
    resetConf();
}

echo "\naction: hooks are wired\n";
$GLOBALS['recordedHooks'] = [];
$controller = new class () extends \dokuwiki\Extension\EventHandler {
    public function __construct()
    {
    }

    public function register_hook($event, $advise, $obj, $method, $param = null, $seq = 0)
    {
        $GLOBALS['recordedHooks'][$event . ' ' . $advise] = $method;
    }
};
$hooks = &$GLOBALS['recordedHooks'];
(new action_plugin_metcomponents())->register($controller);
expect('MEDIA_RESIZE, upload, delete and page-cache hooks are registered', ($hooks['MEDIA_RESIZE BEFORE'] ?? null) === 'serveImageDerivative'
    && ($hooks['MEDIA_UPLOAD_FINISH AFTER'] ?? null) === 'purgeReplacedImage'
    && ($hooks['MEDIA_DELETE_FILE AFTER'] ?? null) === 'purgeDeletedImage'
    && ($hooks['PARSER_CACHE_USE BEFORE'] ?? null) === 'dependOnPageMedia', json_encode($hooks));

// ---------------------------------------------------------------------------
echo "\nencoding fidelity (real encoder)\n";
metcomponents_image_codecs::useEncoders(null);
$realWebp = $gd && metcomponents_image_codecs::supports('webp');
if (!$realWebp) {
    skip('fidelity of real encodes', 'no installed encoder writes WebP');
} else {
    $encoder = metcomponents_image_codecs::encoderFor('webp');
    $encode = static function (string $id, int $width, string $fidelity = 'auto') use ($encoder): ?string {
        $source = metcomponents_image_source::describe($id);
        return $source === null ? null : metcomponents_image_store::obtain($source, $width, 'webp', $fidelity);
    };
    $out = $encode('imgtest:photo.jpg', 640);
    $size = $out === null ? false : getimagesize($out);
    expect('a photo derivative has exactly the requested width and the source aspect ratio', is_array($size) && $size[0] === 640 && abs($size[1] - 400) <= 1 && $size['mime'] === 'image/webp', json_encode($size));
    $original = (int) filesize(mediaFN('imgtest:photo.jpg'));
    expect('and is smaller than the original', $out !== null && filesize($out) < $original);

    $plotOut = $encode('imgtest:plot.png', 600);
    $decoded = $plotOut === null ? false : imagecreatefromwebp($plotOut);
    $reference = imagescale(imagecreatefrompng(mediaFN('imgtest:plot.png')), 600, -1, IMG_BICUBIC);
    $exact = $decoded !== false;
    if ($exact) {
        for ($y = 0; $y < imagesy($reference) && $exact; $y += 7) {
            for ($x = 0; $x < imagesx($reference); $x += 5) {
                if ((imagecolorat($reference, $x, $y) & 0xFFFFFF) !== (imagecolorat($decoded, $x, $y) & 0xFFFFFF)) {
                    $exact = false;
                    break;
                }
            }
        }
    }
    expect('a graphic/plot is encoded LOSSLESSLY: every sampled pixel is identical to the resized original', $exact);

    $alphaOut = $encode('imgtest:alpha.png', 480);
    $alphaImg = $alphaOut === null ? false : imagecreatefromwebp($alphaOut);
    expect('transparency survives (a corner of the cut-out is still transparent)', $alphaImg !== false && ((imagecolorat($alphaImg, 1, 1) >> 24) & 0x7F) > 100);

    if (function_exists('exif_read_data')) {
        $o = $encode('imgtest:orient.jpg', 320);
        $s = $o === null ? false : getimagesize($o);
        expect('EXIF orientation is applied (a 900x300 "rotate 90" photo comes out portrait)', is_array($s) && $s[1] > $s[0], json_encode($s));
        // A red block in the stored top-left corner: transposed (5) it stays
        // top-left, transversed (7) it ends bottom-right.
        $marked = imagecreatetruecolor(900, 300);
        imagefill($marked, 0, 0, imagecolorallocate($marked, 0, 0, 255));
        imagefilledrectangle($marked, 0, 0, 149, 49, imagecolorallocate($marked, 255, 0, 0));
        $red = static function (string $file, int $x, int $y): bool {
            $im = imagecreatefromwebp($file);
            $c = imagecolorat($im, $x, $y);
            return (($c >> 16) & 0xFF) > 200 && ($c & 0xFF) < 80;
        };
        foreach ([5 => [true, false], 7 => [false, true]] as $orientation => [$topLeft, $bottomRight]) {
            putMedia("imgtest:orient$orientation.jpg", jpegWithOrientation($marked, $orientation));
            $o = $encode("imgtest:orient$orientation.jpg", 300);
            $s = $o === null ? false : getimagesize($o);
            expect("mirrored EXIF orientation $orientation is applied (portrait, marker where the camera put it)", is_array($s) && $s[1] > $s[0]
                && $red($o, 5, 5) === $topLeft && $red($o, $s[0] - 5, $s[1] - 5) === $bottomRight, json_encode($s));
        }
    } else {
        skip('EXIF orientation', 'exif extension missing');
    }
    $source = metcomponents_image_source::describe('imgtest:photo.jpg');
    $big = metcomponents_image_store::obtain($source, 1280, 'webp', 'auto');
    expect('1280 is produced from a 1600 source, 2560 refused (never upscaled)', $big !== null && !metcomponents_image_policy::isAllowedWidth(2560, 1600));

    $lossyPhoto = imagecreatefromwebp($out);
    $ref = imagescale(imagecreatefromjpeg(mediaFN('imgtest:photo.jpg')), 640, -1, IMG_BICUBIC);
    $mse = 0;
    $n = 0;
    for ($y = 0; $y < imagesy($ref); $y += 3) {
        for ($x = 0; $x < imagesx($ref); $x += 3) {
            $a = imagecolorat($ref, $x, $y);
            $b = imagecolorat($lossyPhoto, $x, $y);
            foreach ([16, 8, 0] as $shift) {
                $mse += ((($a >> $shift) & 255) - (($b >> $shift) & 255)) ** 2;
                $n++;
            }
        }
    }
    $psnr = 10 * log10(255 ** 2 / max(1e-9, $mse / $n));
    expect('a lossy photo derivative stays close to its source (PSNR > 20 dB on noisy test content)', $psnr > 20, sprintf('%.1f dB', $psnr));
    $kinds = [
        'imgtest:photo.jpg' => 'photo',
        'imgtest:plot.png' => 'graphic',
        'imgtest:alpha.png' => 'graphic',
    ];
    $kindOk = true;
    foreach ($kinds as $id => $expected) {
        $d = metcomponents_image_source::describe($id);
        $kindOk = $kindOk && metcomponents_image_classifier::classify($encoder, $d['file'], $d['mime']) === $expected;
    }
    expect('photos and graphics are told apart (JPEG, flat plot, transparent cut-out)', $kindOk);
    $noisePng = putMedia('imgtest:noise.png', gdBytes(photo(900, 600), 'png'));
    $files[] = $noisePng;
    $d = metcomponents_image_source::describe('imgtest:noise.png');
    expect('a PNG that is really a photograph is encoded as a photo', metcomponents_image_classifier::classify($encoder, $d['file'], $d['mime']) === 'photo');
    $flat = imagecreatetruecolor(900, 600);
    imagefilledrectangle($flat, 0, 0, 900, 600, imagecolorallocate($flat, 250, 250, 250));
    imagestring($flat, 5, 40, 40, 'Figure 3: spectra', imagecolorallocate($flat, 10, 10, 10));
    $jpegPlot = putMedia('imgtest:jpegplot.jpg', gdBytes($flat, 'jpg'));
    $files[] = $jpegPlot;
    $d = metcomponents_image_source::describe('imgtest:jpegplot.jpg');
    expect('a JPEG that is overwhelmingly flat colour (a plot saved as JPEG) is a graphic', metcomponents_image_classifier::classify($encoder, $d['file'], $d['mime']) === 'graphic');
}
metcomponents_image_handler::purge('imgtest:photo.jpg');
metcomponents_image_handler::purge('imgtest:plot.png');

// ---------------------------------------------------------------------------
echo "\nmarkup: server-rendered, crawlable responsive HTML\n";
metcomponents_image_codecs::useEncoders([new FakeEncoder()]);
resetConf();
$render = static function (string $wiki): string {
    metcomponents_image_markup::reset();
    $info = [];
    return p_render('xhtml', p_get_instructions($wiki), $info);
};
$photoUrl = ml('imgtest:photo.jpg', '', true, '&', false);
$html = $render("<met figure src=\"$photoUrl\" alt=\"A\" width=\"500\">\n\n<met figure src=\"$photoUrl\" alt=\"B\" width=\"500\">");
expect('a figure\'s fallback is a <picture> with AVIF and WebP sources and a genuine <img src>', preg_match('#<picture slot="met-fallback"><source type="image/avif" srcset="[^"]*f=avif[^"]*"[^>]*><source type="image/webp" srcset="[^"]*f=webp[^"]*"[^>]*><img src="' . preg_quote($photoUrl, '#') . '"#', $html) === 1, $html);
expect('the first image is the LCP candidate: eager, fetchpriority=high, no sizes=auto', preg_match('#<img src="[^"]*" srcset="[^"]*" sizes="min\(500px, 100vw\)" alt="A" width="1600" height="1000" fetchpriority="high" loading="eager"#', $html) === 1);
expect('later images are lazy with sizes="auto, <accurate fallback>" on the <source>s too', substr_count($html, 'sizes="auto, min(500px, 100vw)"') === 3 && str_contains($html, 'alt="B" width="1600" height="1000" loading="lazy" decoding="async"'));
expect('the source images are the real dimensions (no layout shift)', str_contains($html, 'width="1600" height="1000"'));
preg_match_all('#fetch\.php\?f=avif&amp;w=(\d+)&amp;tok=([0-9a-f]{6})&amp;media=imgtest:photo\.jpg (\d+)w#', $html, $m);
expect('every candidate is a token-signed, explicit format URL whose width descriptor is its width', $m[1] !== [] && $m[1] === $m[3] && max($m[1]) <= 1280 && $m[2] === array_map(static fn (string $w): string => media_get_token('imgtest:photo.jpg', (int) $w, 0), $m[1]));
expect('the authored URL stays the <img src> and the lightbox full size is untouched', !str_contains($html, 'full-src=') && str_contains($html, '<met-figure src="' . htmlspecialchars($photoUrl, ENT_QUOTES) . '"'));

metcomponents_image_codecs::useEncoders([new FakeEncoder(['webp'])]);
$onlyWebp = $render("<met figure src=\"$photoUrl\" alt=\"A\">");
expect('a format this server cannot write is simply not offered', str_contains($onlyWebp, 'image/webp') && !str_contains($onlyWebp, 'image/avif'));
expect('a figure without a width is sized to the content column, not the viewport', str_contains($onlyWebp, 'sizes="min(1200px, 100vw)"'));
metcomponents_image_codecs::useEncoders([]);
$none = $render("<met figure src=\"$photoUrl\" alt=\"A\">");
expect('with no encoder the plain <img> (and its resized same-format srcset) is all that is written', !str_contains($none, '<picture') && !str_contains($none, '<source') && str_contains($none, '<img slot="met-fallback"'));
metcomponents_image_codecs::useEncoders([new FakeEncoder()]);
setConf('image_optimize', 0);
$disabled = $render("<met figure src=\"$photoUrl\" alt=\"A\">");
expect('the master switch writes today\'s markup: no sources, no srcset, real dimensions kept', !str_contains($disabled, '<picture') && !str_contains($disabled, 'srcset=') && str_contains($disabled, 'width="1600"'));
resetConf();
ob_start();
imagewebp(photo(1600, 1000), null, 80);
$files[] = putMedia('imgtest:already.webp', (string) ob_get_clean());
metcomponents_image_source::forget();
metcomponents_image_markup::reset();
metcomponents_image_codecs::useEncoders([new FakeEncoder()]);
$webpPlan = metcomponents_image_markup::plan(ml('imgtest:already.webp', '', true, '&', false), null);
$webpEntry = null;
foreach ($webpPlan['sources'] ?? [] as $candidate) {
    if ($candidate['type'] === 'image/webp') {
        $webpEntry = $candidate['srcset'];
    }
}
expect('a WebP source keeps its own original as the WebP set\'s full-size candidate', $webpEntry !== null && str_contains($webpEntry, 'media=imgtest:already.webp 1600w') && !str_contains($webpEntry, 'f=webp&w=1600'), (string) $webpEntry);
expect('image-optimize="off" opts a single figure out', !str_contains($render("<met figure src=\"$photoUrl\" alt=\"A\" image-optimize=\"off\">"), '<picture'));
expect('image-fidelity="high" and "lossless" travel in the URLs (own cache variants)', str_contains($render("<met figure src=\"$photoUrl\" alt=\"A\" image-fidelity=\"high\">"), 'fd=h')
    && str_contains($render("<met figure src=\"$photoUrl\" alt=\"A\" image-fidelity=\"lossless\">"), 'fd=l'));
expect('an authored srcset is respected: no sources, no auto candidates', !str_contains($render("<met figure src=\"$photoUrl\" srcset=\"/a.jpg 1x\" alt=\"A\">"), '<picture'));
expect('external images and SVG are written exactly as before', !str_contains($render('<met figure src="https://example.org/a.jpg" alt="A">'), '<picture')
    && !str_contains($render('<met figure src="' . ml('imgtest:icon.svg', '', true, '&', false) . '" alt="A">'), '<picture'));
expect('an animated GIF keeps its original (animation preserved)', !str_contains($render('<met figure src="' . ml('imgtest:anim.gif', '', true, '&', false) . '" alt="A">'), '<picture'));
$carousel = $render("<met carousel>\n<met carousel-slide src=\"$photoUrl\" title=\"S1\">\n</met>\n<met carousel-slide src=\"$photoUrl\" title=\"S2\">\n</met>\n</met>");
expect('carousel slides get sources sized to the content column', substr_count($carousel, '<picture slot="met-fallback">') === 2 && str_contains($carousel, '(min-width: 75rem) 70rem, 100vw'), substr($carousel, 0, 1500));
expect('carousel slides never get sizes="auto" (the carousel loads slides in script, where it cannot apply)', !str_contains($carousel, 'sizes="auto'));
$eagerCard = $render("<met card image=\"$photoUrl\" title=\"C\" href=\"/x\" loading=\"eager\">");
expect('a card marked loading="eager" is eager in its fallback too (one file chosen, not two)', str_contains($eagerCard, 'loading="eager"') && !str_contains($eagerCard, 'sizes="auto'));
ob_start();
imagepng(photo(400, 300));
putMedia('imgtest:small.png', (string) ob_get_clean());
$small = $render('<met figure src="' . ml('imgtest:small.png', '', true, '&', false) . '" alt="A" width="400">' . "\n\n" . '<met figure src="' . ml('imgtest:small.png', '', true, '&', false) . '" alt="B" width="400">');
expect('an image with no smaller same-format rung still gives its <source>s a sizes (else browsers assume 100vw)', preg_match('#<source type="image/avif" srcset="[^"]+" sizes="min\(400px, 100vw\)">#', $small) === 1 && !preg_match('#<img src="[^"]+" sizes=#', $small), $small);
$card = $render("<met card image=\"$photoUrl\" title=\"C\" href=\"/x\">");
expect('a card image is responsive too (it had no srcset at all before)', str_contains($card, '<picture slot="met-fallback">') && str_contains($card, '(min-width: 64rem) 33vw'));
$logo = $render("<met logo-grid>\n<met logo src=\"imgtest:photo.jpg\" alt=\"L\" width=\"200\">\n</met>");
expect('a logo gets a plain (slot-less) <picture>', str_contains($logo, '<li class="met-logo"><picture><source') && !str_contains($logo, 'slot='));
expect('no-JavaScript view: the <img> inside the <picture> carries a real src, alt and size', preg_match('#<picture[^>]*>(?:<source[^>]*>)+<img src="[^"]+" srcset="[^"]+" sizes="[^"]+" alt="A" width="\d+" height="\d+"#', $html) === 1);

echo "\nmarkup: page-cache integration\n";
$renderer = new Doku_Renderer_metadata();
$renderer->meta = [];
$renderer->persistent = [];
foreach (p_get_instructions("<met figure src=\"$photoUrl\" alt=\"A\">\n\n<met figure src=\"https://example.org/a.png\" alt=\"E\">") as $instruction) {
    call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
}
expect('a page records which local media files it shows (and not external ones)', array_keys($renderer->meta['plugin_metcomponents']['media'] ?? []) === ['imgtest:photo.jpg'], json_encode($renderer->meta['plugin_metcomponents'] ?? null));
p_set_metadata('imgtest:cachepage', ['plugin_metcomponents' => ['media' => ['imgtest:photo.jpg' => true]]], false, true);
$cacheObject = (object) ['mode' => 'xhtml', 'page' => 'imgtest:cachepage', 'depends' => []];
(new action_plugin_metcomponents())->dependOnPageMedia(new \dokuwiki\Extension\Event('PARSER_CACHE_USE', $cacheObject));
expect('the page\'s HTML cache then depends on those files (replace one and it renders again)', ($cacheObject->depends['files'] ?? []) === [mediaFN('imgtest:photo.jpg')], json_encode($cacheObject));
$other = (object) ['mode' => 'metadata', 'page' => 'imgtest:cachepage', 'depends' => []];
(new action_plugin_metcomponents())->dependOnPageMedia(new \dokuwiki\Extension\Event('PARSER_CACHE_USE', $other));
expect('other cache modes are left alone', $other->depends === []);

// ---------------------------------------------------------------------------
echo "\nHTTP: ACLs, conditional requests and failure behaviour through the real fetch.php\n";
$confFiles = ['conf/local.php', 'conf/acl.auth.php', 'conf/users.auth.php'];
$backup = [];
foreach ($confFiles as $f) {
    $backup[$f] = is_file(DOKU_INC . $f) ? file_get_contents(DOKU_INC . $f) : null;
}
$restore = static function () use ($confFiles, $backup): void {
    foreach ($confFiles as $f) {
        $backup[$f] === null ? @unlink(DOKU_INC . $f) : file_put_contents(DOKU_INC . $f, $backup[$f]);
    }
};
$port = random_int(20000, 40000);
$server = null;
if (!$realWebp || !function_exists('proc_open')) {
    skip('HTTP tests', 'need a WebP encoder and proc_open');
} else {
    file_put_contents(DOKU_INC . 'conf/local.php', "<?php\n\$conf['useacl']=1;\n\$conf['authtype']='authplain';\n\$conf['superuser']='admin';\n\$conf['cachetime']=3600;\n");
    file_put_contents(DOKU_INC . 'conf/users.auth.php', '');
    $acl = static fn (bool $privateOpen): string => "*\t@ALL\t1\nimgtest_private:*\t@ALL\t" . ($privateOpen ? '1' : '0') . "\n";
    file_put_contents(DOKU_INC . 'conf/acl.auth.php', $acl(false));
    putMedia('imgtest_private:secret.jpg', gdBytes(photo(1200, 800), 'jpg'));
    $files[] = mediaFN('imgtest_private:secret.jpg');
    $server = proc_open([PHP_BINARY, '-S', "127.0.0.1:$port", '-t', rtrim(DOKU_INC, '/')], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
    $deadline = microtime(true) + 5;
    while (microtime(true) < $deadline && !@fsockopen('127.0.0.1', $port)) {
        usleep(100000);
    }
    $get = static function (string $path, array $headers = []) use ($port): array {
        $context = stream_context_create(['http' => ['ignore_errors' => true, 'timeout' => 30, 'header' => implode("\r\n", $headers)]]);
        $body = @file_get_contents("http://127.0.0.1:$port$path", false, $context);
        $status = 0;
        $h = [];
        foreach ($http_response_header ?? [] as $line) {
            if (preg_match('#^HTTP/\S+ (\d+)#', $line, $m)) {
                $status = (int) $m[1];
            } elseif (str_contains($line, ':')) {
                [$k, $v] = explode(':', $line, 2);
                $h[strtolower(trim($k))] = trim($v);
            }
        }
        return [$status, $h, (string) $body];
    };
    $url = static fn (string $id, int $w, string $f = 'webp', ?string $tok = null): string => '/lib/exe/fetch.php?f=' . $f . '&w=' . $w . '&tok=' . ($tok ?? media_get_token($id, $w, 0)) . '&media=' . $id;

    [$status, $h, $body] = $get($url('imgtest:photo.jpg', 640));
    expect('public media: a derivative is served as WebP (cold encode)', $status === 200 && ($h['content-type'] ?? '') === 'image/webp' && metcomponents_image_codecs::looksLike('webp', $body), "$status " . json_encode($h));
    expect('with DokuWiki\'s own public cache headers and no-transform', str_contains($h['cache-control'] ?? '', 'public') && str_contains($h['cache-control'] ?? '', 'no-transform') && str_contains($h['cache-control'] ?? '', 'max-age'), $h['cache-control'] ?? '-');
    [$status2, $h2] = $get($url('imgtest:photo.jpg', 640));
    expect('a warm hit is served the same way', $status2 === 200 && ($h2['etag'] ?? '') === ($h['etag'] ?? 'x'));
    [$status3] = $get($url('imgtest:photo.jpg', 640), ['If-None-Match: ' . ($h['etag'] ?? '')]);
    expect('a conditional request is answered 304 without a body', $status3 === 304, (string) $status3);
    [$status4, $h4] = $get($url('imgtest:photo.jpg', 640), ['Range: bytes=0-15']);
    expect('range requests work (core delivery)', $status4 === 206, (string) $status4);

    [$status] = $get($url('imgtest:photo.jpg', 640, 'webp', '000000'));
    expect('a forged resize token is refused by core before we are involved', $status >= 400, (string) $status);
    [$status, $h] = $get($url('imgtest:photo.jpg', 777));
    expect('a width off the ladder is not encoded; core serves its ordinary resize', $status === 200 && ($h['content-type'] ?? '') !== 'image/webp');
    [$status, $h] = $get($url('imgtest:photo.jpg', 640, 'bmp'));
    expect('an unknown format parameter changes nothing', $status === 200 && ($h['content-type'] ?? '') !== 'image/webp');

    // ACLs: the derivative cache must never become a way around them.
    $secret = metcomponents_image_source::describe('imgtest_private:secret.jpg');
    $cached = metcomponents_image_store::obtain($secret, 640, 'webp', 'auto');
    $cacheNote = $cached !== null && is_file($cached);
    [$status, $h, $body] = $get($url('imgtest_private:secret.jpg', 640));
    expect('private media: an anonymous request for a derivative that is ALREADY cached is refused', $cacheNote && in_array($status, [401, 403], true) && !metcomponents_image_codecs::looksLike('webp', $body), "$status");
    [$status] = $get($url('imgtest_private:secret.jpg', 640), ['If-None-Match: *', 'If-Modified-Since: ' . gmdate('D, d M Y H:i:s', time() + 3600) . ' GMT']);
    expect('...and a conditional request cannot turn that into a 304', in_array($status, [401, 403], true), (string) $status);
    metcomponents_image_handler::purge('imgtest_private:secret.jpg');
    [$status] = $get($url('imgtest_private:secret.jpg', 480));
    expect('...and nothing is encoded for an unauthorised request (cold)', in_array($status, [401, 403], true) && !is_dir(dirname(metcomponents_image_store::path($secret, 480, 'webp', 'auto'))));

    file_put_contents(DOKU_INC . 'conf/acl.auth.php', $acl(true));
    [$status] = $get($url('imgtest_private:secret.jpg', 640));
    expect('(control) once the namespace is opened the same URL is served', $status === 200, (string) $status);
    file_put_contents(DOKU_INC . 'conf/acl.auth.php', $acl(false));
    [$status, $h2, $body2] = $get($url('imgtest_private:secret.jpg', 640), ['If-None-Match: ' . ($h2['etag'] ?? '')]);
    expect('public -> private: the cached derivative is refused again at once (ACL is checked on every request)', in_array($status, [401, 403], true) && !metcomponents_image_codecs::looksLike('webp', $body2), (string) $status);

    // Encoder failure over HTTP: a request for a format nobody can write must still give a picture.
    [$status, $h, $body] = $get($url('imgtest:photo.jpg', 480, 'avif'));
    $avifHere = metcomponents_image_codecs::encoderFor('avif') !== null;
    expect('no AVIF encoder here: an avif URL still returns a valid image (the original), never an error', $avifHere || ($status === 200 && str_starts_with($h['content-type'] ?? '', 'image/') && strlen($body) > 100), "$status " . ($h['content-type'] ?? ''));
}
if (is_resource($server)) {
    proc_terminate($server);
    proc_close($server);
}
$restore();

// ---------------------------------------------------------------------------
foreach ($files as $file) {
    @unlink($file);
}
foreach (glob(dirname(mediaFN('imgtest:x.png')) . '/*') ?: [] as $leftover) {
    @unlink($leftover);
}
@rmdir(dirname(mediaFN('imgtest:x.png')));
@rmdir(dirname(mediaFN('imgtest_private:x.png')));
metcomponents_image_handler::purge('imgtest:photo.jpg');
exec('rm -rf ' . escapeshellarg($tmpCache));
$conf['cachedir'] = $realCacheDir;
metcomponents_image_codecs::useEncoders(null);

foreach (array_reverse(array_diff($pageStore(), $pagesAtStart)) as $added) {
    echo "  NOTE  removed a page seeded into the wiki while this suite ran: $added\n";
    is_dir($added) ? @rmdir($added) : @unlink($added);
}
echo "\n" . ($failures === 0 ? 'ALL CHECKS PASSED' : "$failures CHECK(S) FAILED") . ($skipped > 0 ? " ($skipped skipped)" : '') . "\n";
exit($failures === 0 ? 0 : 1);

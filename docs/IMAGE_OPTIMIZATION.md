# Responsive image optimization

How the DokuWiki plugin turns the images authors already wrote into AVIF/WebP,
width-appropriate, cache-friendly responses — with no change to any page.
Code: `dokuwiki-plugin/metcomponents/inc/image/`. Tests:
`dokuwiki-plugin/metcomponents/test-images.php` (PHP), the `responsive*` /
`Figure` / `Card` / `CarouselSlideView` vitest suites (upgrade side) and
`tests/browser/responsive-picture.spec.ts`. Author-facing guide: Storybook
*Guides › Images and performance* (`src/components/ImageDelivery.mdx`).

## What an author gets (no migration)

Existing markup is optimized the next time its page is rendered: figures,
carousel slides and cards whose image is one of this wiki's media URLs (in any
shape DokuWiki writes — `lib/exe/fetch.php?media=…`, `lib/exe/fetch.php/…`,
`_media/…`, the pretty `/site/media/…`, relative or on this host), and logos,
which also take a bare media ID (`src="ns:file.png"`). A URL that already asks
for a size (`w`, `h`, `tok`) or a revision (`rev`) is the author's own
rendition and is left as written. Nothing in the wiki text, the site's
`lib/styles/user/` or `lib/scripts/user/` needs to change, so **existing
production markup requires no migration.** (Pages already in DokuWiki's page
cache keep their old markup until the cache is rebuilt; `?purge=true` or a
touch of `conf/local.php` refreshes all of them at once.)

Optional controls on `figure`, `carousel-slide`, `card` and `logo`:

| Attribute | Values | Effect |
| --- | --- | --- |
| `image-optimize` | `auto` (default), `off` | `off` writes the image exactly as authored. |
| `image-fidelity` | `auto` (default), `high`, `lossless` | `high` raises quality (4:4:4 chroma); `lossless` keeps every pixel in WebP and is visually lossless in AVIF (q100 4:4:4). |
| `fetch-priority`, `loading`, `sizes`, `srcset` | as before | An authored `srcset` is always respected: no sources, no auto behavior. `fetch-priority="high"` or `loading="eager"` makes the image eager on the server too. |

Server settings (Configuration Manager, plugin `metcomponents`): `image_optimize`
(master switch), `image_formats` (`avif,webp` — also the order of the
`<source>`s), `image_cache_max_mb` (512),
`image_max_pixels` (50 000 000), `image_max_encodes` (2).

## Markup

```html
<met-figure src="/lib/exe/fetch.php?media=ns:plot.png" …>
  <picture slot="met-fallback">
    <source type="image/avif" srcset="…f=avif&w=320… 320w, …&w=640… 640w, …" sizes="auto, min(1200px, 100vw)">
    <source type="image/webp" srcset="…f=webp&w=320… 320w, …" sizes="auto, min(1200px, 100vw)">
    <img src="/lib/exe/fetch.php?media=ns:plot.png" srcset="…w=320… 320w, … 1471w"
         sizes="auto, min(1200px, 100vw)" alt="…" width="1471" height="549"
         loading="lazy" decoding="async">
  </picture>
</met-figure>
```

* The `<img src>` is the authored URL: crawlers, no-JS visitors and non-image-
  aware tools always find a real, original image. Its `srcset` is the same
  format through core DokuWiki's own resizer (capped at 2000 px, where core
  stops resizing).
* Every `<source>` carries the same `sizes` as the image, even when the
  `<img>` has no same-format `srcset` of its own (an AVIF original, a source
  too narrow for a smaller rung). `sizes="auto, <layout>"` only on lazy images
  that carry `width`/`height` (the only case where `auto` is valid); the
  component supplies the layout hint (figure: `min(Wpx, 100vw)` with a
  `width`, else `min(1200px, 100vw)` — the content column; card: `(min-width:
  64rem) 33vw, (min-width: 40rem) 50vw, 100vw`). Carousel slides get
  `(min-width: 75rem) 70rem, 100vw` without `auto`: the carousel loads slides
  in script, where `auto` cannot apply, and server and component must choose
  the same file.
* The first visible image is promoted (`loading="eager"`,
  `fetchpriority="high"`, no `auto`); every other image stays lazy. Inactive
  carousel slides keep their sources inert until activated.
* On upgrade, Figure, Card and the carousel read these sources back from the
  server-rendered fallback and render the **same** `<picture>` with the same
  `sizes` and the server-measured `width`/`height` (when the author gave no
  `intrinsic-*`); the browser keeps the file it already chose (no second
  download, flash or layout shift), and the URLs exist in the HTML once. The
  candidates are checked like an authored `srcset` before use. A figure with
  `fit="original"` is pinned to the file's own pixel width, since width
  descriptors would otherwise rescale it. Only when the fallback `<img src>`
  equals the component's current `src` — a changed `src` never inherits
  another image's candidates. The lightbox always opens the original
  (`full-src` or `src`).
* A card's `sizes` is the layout's best guess (three abreast on wide screens,
  two on medium, one on phones); `sizes="auto"` corrects it to the real width
  for lazy images. An eager card (the first visible one, or `loading="eager"`)
  keeps the guess, so a grid with a different column count may fetch a
  slightly larger or smaller file there.
* Left plain by design: SVG, animated GIF/APNG/WebP/AVIF, external images,
  images under 240 px wide or 8 KB, and the legacy `images` JSON list of
  `<met figure-grid>` (slotted `<met figure>` children of a grid are covered).

## Candidate policy (`inc/image/policy.php`)

* Widths come from one ladder: 320, 480, 640, 800, 960, 1280, 1600, 1920,
  2560. A source is never upscaled (its own width is the last rung when it is
  smaller than the next standard one), neighboring candidates differ by at
  least 50 % (a larger step than the usual 25 % because five rungs instead of seven
  cost only ~7 % more pixels on average across 320–1920 px viewports at 1–3×
  density, and mean fewer encodes, cache files and HTML bytes), the ladder stops at 2× the displayed width (fluid layouts assume
  1200 css px). A request for any other width is refused, so the cache is
  bounded no matter what a client asks for.
* Content-aware encoding. The 16 most common colors of a small thumbnail
  covering ≥ 20 % of the pixels, or any transparency, means graphic (plots,
  diagrams, UI, text). A JPEG is a photo unless those colors cover ≥ 50 % (its
  compression noise spreads the palette, and a dark-background photo must not
  be taken for a diagram).

  | | AVIF | WebP |
  | --- | --- | --- |
  | photo | q60, 4:2:0, speed 6 | q80 lossy |
  | graphic | q75, 4:4:4 | lossless |
  | `high` | photo q70 4:4:4 / graphic q85 | photo q90 |
  | `lossless` | q100 4:4:4 (visually lossless) | lossless |

  Color profiles are kept (CMYK is converted to sRGB), all eight EXIF
  orientations are applied (and the markup's `width`/`height` are the
  displayed, rotated ones),
  alpha is preserved, other metadata is stripped from derivatives (the
  original is never touched).

## Serving (reuses DokuWiki, adds no endpoint)

Derivatives are requested as `lib/exe/fetch.php?media=ID&w=640&f=avif&tok=…`
(`&fd=h|l` for fidelity). Core `fetch.php` has already, before our
`MEDIA_RESIZE` handler runs, parsed the request, checked the media ACL for the
current user and verified the resize token. The handler only swaps which file
is sent; core then does everything else exactly as for any media file: ACL on
**every** request (cache hit or `304`), `Last-Modified`/`ETag`/`304`, `Range`,
X-Sendfile, `Cache-Control` (public only for anonymously readable media — a
media switching from public to private is protected on its next request),
CSP and CORS. The format is an explicit URL parameter, not content
negotiation, so shared caches need no `Vary`.

A cache hit needs only a `stat()` of the source (its mtime and size are part of
the key); nothing is decoded. If anything fails (no codec, unwritable cache,
busy encoder, corrupt source), the handler declines and core serves the
ordinary resize or the original — a visitor gets a picture, never an error —
with a `max-age` of one minute, so a stand-in for a merely busy encoder is not
kept for a day under the AVIF/WebP URL. Because a browser does not fall back
to the next `<source>` after a failed one, sources are only written for
formats this server can really encode — and only when the encoder chosen for
the format also reads the source's type (probed once with a test encode,
cached in `capabilities.json` and re-probed when PHP/GD/Imagick versions
change).

## Cache (`<cachedir>/metcomponents-img/`)

* Layout `aa/<idhash>/<variant>.<fmt>` plus a `source.txt` per media; the
  variant key is a hash of format, width, fidelity, the source's mtime and
  size, and the policy fingerprint (every encoding setting), so editing an
  image or changing the policy produces new keys and leaves nothing stale.
* The photo/graphic decision is made once per source version (`class.txt`
  beside the derivatives). A failure marker is written *before* an encode and
  removed on success, so a source that exhausts memory (an fatal PHP error that cannot be caught)
  is not retried on every request. Cleanup runs after the response is sent.
* Atomic writes (temp file + rename), per-variant non-blocking `flock`, a
  global limit on parallel encodes (`image_max_encodes`; a request that finds
  the encoders busy gets the fallback instead of waiting), output validated
  by magic bytes, failures remembered for an hour (`.fail`).
* Purged when the media is replaced or deleted (`MEDIA_UPLOAD_FINISH`,
  `MEDIA_DELETE_FILE`). Hourly, throttled garbage collection removes temp and
  failure files, derivatives whose source is gone, then least-recently-used
  files down to 80 % of `image_cache_max_mb` (an encode in progress is never
  evicted). Each run starts at a random directory, so a cache too large for
  the 3 s budget is still swept completely over a few runs. "Recently used"
  is the access time, refreshed at most daily on a hit: the mtime — what core
  sends as `Last-Modified`/`ETag` — never changes, so revalidation keeps
  answering `304`.
* The page cache learns which media a page used (page metadata) and depends
  on their mtimes, so replacing an image refreshes the pages that show it.
* First-visit latency: nothing is encoded while a page renders. The first
  request for a candidate encodes it (see timings below); when PHP runs under
  FPM the first visible image's two likely candidates per format are also
  encoded right after the response is sent (≤ 4 files, 6 s budget; any URL
  rewriting mode).

## Security

* Only local media resolved through DokuWiki (`cleanID`, `mediaFN`, ACL);
  external URLs, traversal, `file:`/`php:` wrappers and anything else are
  never read.
* ImageMagick is called with an explicit coder prefix per file type, a path
  allow-pattern, resource limits (memory/map/area/time) and only those
  explicit coders;
  sources over `image_max_pixels` are never decoded (decompression bombs).
* The resize `tok` HMAC covers id, width and height only; `f` and `fd` are
  not signed but allowlisted (2 formats × 3 fidelities), and widths must be
  on the ladder, so the cache per source is bounded (≤ 9 × 2 × 3 variants)
  whatever a client asks for.
* Derivatives are written only under the plugin's cache directory, with
  names derived from hashes, never from request text.

## Production requirements

* DokuWiki Mort, PHP ≥ 8.1 for this feature (older PHP loads nothing here and
  keeps the plain markup). PHP 8.2 with GD (AVIF/WebP/JPEG/PNG/GIF) and
  ImageMagick 7.1 (AVIF/WebP) as deployed is the intended setup; the Imagick
  extension is preferred and GD is the fallback. A server without AVIF still
  gets WebP, one without either gets today's markup. JPEG XL is a one-line
  addition to the format table once the server supports it.
* A writable `cachedir` with space for `image_cache_max_mb`.
* Optional: Apache `mod_xsendfile` (`xsendfile` conf) for cheaper delivery.
* No extra service, cron job or admin action is needed.

### Production smoke test

1. Open any figure page, view source: `<picture>` with AVIF/WebP sources.
2. `curl -sI '<a source URL>'` twice: first `200 image/avif` (slower), then
   fast, with `Last-Modified`, and a conditional request returns `304`.
3. The same URL while logged out for a media in a restricted namespace
   returns the normal denied response, also when the derivative is cached.
4. `php -r 'var_dump((new Imagick)->queryFormats("AVIF"));'` lists AVIF;
   ImageMagick's `heic:chroma` option (4:4:4 for graphics) is the one setting
   not verifiable off-site — if graphics look soft, set
   `image_formats` to `webp` and report back.

## Measured (scripts/benchmark-images.py, real production images)

Pillow/libaom/libwebp, the libraries ImageMagick also uses; cold encodes,
single core. PSNR is against the resized original (flattened over white).

| Image (class) | Width | Original-format resize | WebP | AVIF | AVIF encode |
| --- | --- | --- | --- | --- | --- |
| hydro-column spectra, 1471×549 PNG (graphic, alpha; source 388 KB) | 640 | PNG 92 KB | lossless 60 KB | q75 4:4:4 **19.7 KB**, 39.4 dB | 314 ms |
| | 1200 | PNG 241 KB | lossless 154 KB | q75 4:4:4 **44.9 KB**, 41.2 dB | 530 ms |
| pristine 2688×1600 PNG (4.0 MB source) | 640 | PNG 257 KB | lossless 172 KB | q75 4:4:4 **12.4 KB**, 45.3 dB | 363 ms |
| | 1200 | PNG 890 KB | lossless 654 KB | q75 4:4:4 **35.2 KB**, 45.5 dB | 214 ms |
| group photo 4032×3024 JPEG (3.1 MB source) | 640 | JPEG q75 71 KB | q80 65 KB | q60 **43.9 KB**, 33.2 dB | 173 ms |
| | 1200 | JPEG q75 193 KB | q80 161 KB | q60 **109 KB**, 35.2 dB | 389 ms |

A phone showing the 4 MB PNG figure downloads ~12 KB instead of 4 MB (and the
photo ~44 KB instead of 3.1 MB); a desktop ~35–110 KB. Lossy 4:2:0 AVIF of a
plot visibly smears thin colored lines, which is why graphics use 4:4:4 AVIF
and lossless WebP. Lossless WebP stays large for smooth graphics (654 KB
above) — it is only the fallback for browsers with WebP but no AVIF (rare),
and is the price of exact fidelity there.

End-to-end through the real PHP pipeline in the sandbox (GD, WebP only,
no AVIF): cold ≈ encode time, warm hit ≈ a static file response with `304`
on revalidation; AVIF and Imagick paths are covered by unit tests with a fake
encoder and need the smoke test above on the real server.

## Limits and decisions

* No JPEG XL, no `<link rel=preload>` (the preload scanner already finds the
  server-rendered `<picture>`), no content negotiation, no plugin-owned
  endpoint, no client-side image JavaScript beyond reading the server's
  markup.
* Animated images and SVG are passed through unchanged. A GIF is checked for
  extra frames in its first 4 MB only; a larger one is treated as animated and
  left as authored.
* Pages already in DokuWiki's page cache show the old markup until they are
  rendered again (`?purge=true`, or touching `conf/local.php`, refreshes all).
* SEO: server HTML carries real `<img src>` with accurate dimensions and alt
  text; Open Graph and Schema.org `ImageObject` keep pointing at the original
  file with its real size (derivatives are never advertised as the canonical
  image). There is no image sitemap: DokuWiki's sitemap writer
  (`SITEMAP_GENERATE`) offers no way to declare the `image:` namespace, and
  inventing entries would mean fabricating data.
* Public derivative responses carry core's `max-age` of one day; `ETag` and
  `Last-Modified` keep revalidation cheap.

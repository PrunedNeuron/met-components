#!/usr/bin/env python3
"""Benchmark of the image encoding defaults (docs/IMAGE_OPTIMIZATION.md).

Usage: python3 scripts/benchmark-images.py IMAGE [IMAGE ...] [--widths 640,1200]

For each image and target width it resizes (Lanczos, never upscaling) and
encodes with the plugin's candidate settings through Pillow (libaom/libwebp,
the libraries ImageMagick also uses), printing size, encode time and PSNR
(on the image flattened over white) against the resized original.

It cannot run the plugin's PHP code; it exists to justify the numbers in
inc/image/policy.php. Smoke-test the real pipeline on the production server
(see docs/IMAGE_OPTIMIZATION.md, "Production smoke test").
"""
import io
import math
import os
import sys
import time

from PIL import Image


def flat(img):
    rgba = img.convert("RGBA")
    return Image.alpha_composite(Image.new("RGBA", rgba.size, (255, 255, 255, 255)), rgba).convert("RGB")


def psnr(a, b):
    xa, xb = flat(a).tobytes(), flat(b).tobytes()
    mse = sum((p - q) ** 2 for p, q in zip(xa, xb)) / max(1, len(xa))
    return 99.0 if mse == 0 else 10 * math.log10(255**2 / mse)


CONFIGS = [
    ("png (optimized)", "PNG", dict(optimize=True)),
    ("jpeg q75", "JPEG", dict(quality=75)),
    ("webp q80 (photo)", "WEBP", dict(quality=80, method=4)),
    ("webp lossless (graphic)", "WEBP", dict(lossless=True, method=4)),
    ("avif q60 4:2:0 (photo)", "AVIF", dict(quality=60, speed=6)),
    ("avif q75 4:4:4 (graphic)", "AVIF", dict(quality=75, speed=6, subsampling="4:4:4")),
    ("avif q85 4:4:4 (graphic, high)", "AVIF", dict(quality=85, speed=6, subsampling="4:4:4")),
]


def main(argv):
    widths = [640, 1200]
    paths = []
    it = iter(argv)
    for arg in it:
        if arg == "--widths":
            widths = [int(w) for w in next(it).split(",")]
        else:
            paths.append(arg)
    if not paths:
        sys.exit(__doc__)
    for path in paths:
        src = Image.open(path)
        src.load()
        original = os.path.getsize(path)
        print(f"\n{path}  {src.width}x{src.height} {src.mode}  original {original / 1024:.0f} KB")
        for width in widths:
            if src.width < width:
                continue
            img = src.convert("RGBA" if "A" in src.mode or src.mode == "P" else "RGB")
            img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
            for name, fmt, kwargs in CONFIGS:
                if fmt == "JPEG" and img.mode == "RGBA":
                    continue
                buf = io.BytesIO()
                start = time.perf_counter()
                try:
                    img.save(buf, fmt, **kwargs)
                except Exception as error:  # a codec this Pillow lacks
                    print(f"  {width:5} {name:32} unavailable ({error})")
                    continue
                elapsed = (time.perf_counter() - start) * 1000
                buf.seek(0)
                decoded = Image.open(buf)
                decoded.load()
                print(f"  {width:5} {name:32}{len(buf.getvalue()) / 1024:8.1f} KB {elapsed:7.0f} ms  PSNR {psnr(img, decoded):5.1f} dB")


main(sys.argv[1:])

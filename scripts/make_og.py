#!/usr/bin/env python3
"""Create the 1200x630 social preview image from the prologue art."""

from __future__ import annotations

from pathlib import Path

from PIL import Image

WIDTH, HEIGHT = 1200, 630


def main() -> int:
    source = Path("public/assets/chapters/prologue.webp")
    output = Path("public/assets/og.jpg")
    if not source.is_file():
        raise SystemExit(f"Missing {source}; run sync_public.py first.")

    image = Image.open(source).convert("RGB")
    target_ratio = WIDTH / HEIGHT
    ratio = image.width / image.height

    if ratio > target_ratio:
        new_width = int(image.height * target_ratio)
        left = (image.width - new_width) // 2
        image = image.crop((left, 0, left + new_width, image.height))
    else:
        new_height = int(image.width / target_ratio)
        top = (image.height - new_height) // 2
        image = image.crop((0, top, image.width, top + new_height))

    image = image.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    image.save(output, "JPEG", quality=88, optimize=True, progressive=True)
    print(f"wrote {output} ({output.stat().st_size / 1024:.0f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

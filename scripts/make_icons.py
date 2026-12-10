#!/usr/bin/env python3
"""Draw the Everwold lantern icon and PNG sizes."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 2048
OUT = Path("public/assets")
GOLD = "#d7a54a"
GOLD_DARK = "#9c6f2f"
GLASS = "#f6d28a"
FLAME = "#ffb347"
FLAME_CORE = "#fff3cc"
INK = "#11170f"
RING = "#c79a4b"


def draw() -> Image.Image:
    image = Image.new("RGBA", (SIZE, SIZE), INK)
    draw = ImageDraw.Draw(image)

    # A soft inner field.
    inset = 70
    draw.ellipse(
        (inset + 25, inset + 25, SIZE - inset - 25, SIZE - inset - 25),
        fill="#162015",
    )

    # Outer ring.
    draw.ellipse(
        (inset, inset, SIZE - inset, SIZE - inset),
        outline=RING,
        width=16,
    )

    cx = SIZE // 2

    # Hanging ring.
    draw.ellipse(
        (cx - 62, 250, cx + 62, 374),
        outline=GOLD,
        width=26,
    )

    # Roof.
    draw.polygon(
        [(cx, 335), (cx + 300, 470), (cx - 300, 470)],
        fill=GOLD_DARK,
    )
    draw.polygon(
        [(cx, 365), (cx + 250, 470), (cx - 250, 470)],
        fill=GOLD,
    )

    # Body.
    draw.rounded_rectangle(
        (cx - 270, 470, cx + 270, 1400),
        radius=70,
        fill=GOLD_DARK,
    )
    draw.rounded_rectangle(
        (cx - 245, 495, cx + 245, 1375),
        radius=56,
        fill=GOLD,
    )

    # Glass.
    draw.rounded_rectangle(
        (cx - 190, 560, cx + 190, 1290),
        radius=32,
        fill=GLASS,
    )

    # Bars.
    for x in (cx - 96, cx, cx + 96):
        draw.line((x, 560, x, 1290), fill=GOLD, width=16)

    # Flame.
    draw.ellipse(
        (cx - 105, 790, cx + 105, 1120),
        fill=FLAME,
    )
    draw.polygon(
        [(cx, 720), (cx + 70, 900), (cx - 70, 900)],
        fill=FLAME,
    )
    draw.ellipse(
        (cx - 44, 905, cx + 44, 1035),
        fill=FLAME_CORE,
    )

    # Base.
    draw.rounded_rectangle(
        (cx - 320, 1375, cx + 320, 1490),
        radius=42,
        fill=GOLD_DARK,
    )
    draw.rounded_rectangle(
        (cx - 285, 1375, cx + 285, 1462),
        radius=32,
        fill=GOLD,
    )

    return image


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    image = draw()
    for size in (512, 192, 180):
        resized = image.resize((size, size), Image.Resampling.LANCZOS)
        path = OUT / f"icon-{size}.png"
        resized.save(path, format="PNG")
        print(f"wrote {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

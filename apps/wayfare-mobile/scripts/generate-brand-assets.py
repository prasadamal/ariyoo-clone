#!/usr/bin/env python3
"""Wayfare logo files, all derived from the current logo.

Sources (hand-made, never redrawn here):
  assets/logo-mark.png        the purple Wayfare mark with the orange dot (used inside the app)
  assets/icon.png             the app icon (mark on white); assets/adaptive-icon.png and
                              assets/notification-icon.png are its Android versions

Derived (rewritten by this script):
  store/play-icon-512.png     Google Play icon
  ../../docs/wayfare-favicon.png, ../../docs/wayfare-touch-icon.png   favicons for the web pages
  ../../docs/wayfare-mark.png          purple mark for light pages
  ../../docs/wayfare-mark-white.png    white mark (orange dot kept) for purple headers

The Play feature graphic is drawn by scripts/feature-graphic.mjs.
Run: npm run assets:generate
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
STORE = ROOT / "store"
DOCS = ROOT.parent.parent / "docs"
ORANGE = (254, 159, 65)


def white_mark(mark: Image.Image) -> Image.Image:
    """The mark in white for dark or purple backgrounds; the orange dot stays orange."""
    out = Image.new("RGBA", mark.size, (0, 0, 0, 0))
    src = mark.load()
    dst = out.load()
    for y in range(mark.height):
        for x in range(mark.width):
            r, g, b, a = src[x, y]
            if a == 0:
                continue
            is_orange = r > 200 and 110 < g < 200 and b < 120
            dst[x, y] = (ORANGE + (a,)) if is_orange else (255, 255, 255, a)
    return out


def main() -> None:
    icon = Image.open(ASSETS / "icon.png").convert("RGBA")
    mark = Image.open(ASSETS / "logo-mark.png").convert("RGBA")

    STORE.mkdir(exist_ok=True)
    icon.resize((512, 512), Image.LANCZOS).save(STORE / "play-icon-512.png")

    DOCS.mkdir(exist_ok=True)
    icon.resize((64, 64), Image.LANCZOS).save(DOCS / "wayfare-favicon.png")
    icon.resize((180, 180), Image.LANCZOS).convert("RGB").save(DOCS / "wayfare-touch-icon.png")
    mark.save(DOCS / "wayfare-mark.png")
    white_mark(mark).save(DOCS / "wayfare-mark-white.png")
    print("Wrote", STORE / "play-icon-512.png", "and the web logo files in", DOCS)


if __name__ == "__main__":
    main()

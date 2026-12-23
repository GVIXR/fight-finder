#!/usr/bin/env python3
"""Generate PWA icons (PNG) for Fight Finder.

Chrome's install criteria need raster icons (>=192px and 512px); SVG-only manifests
are not reliably accepted. Output: icon-192.png, icon-512.png, icon-maskable-512.png.
Run: python3 scripts/generate-icons.py (requires Pillow).
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

PUBLIC = Path(__file__).resolve().parent.parent / 'web' / 'public'
BG = (11, 12, 16)
ACCENT = (255, 77, 61)
ACCENT_DARK = (193, 18, 31)
FONT_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def make_icon(size: int, maskable: bool = False) -> Image.Image:
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    radius = 0 if maskable else int(size * 0.19)  # maskable: full bleed, safe zone
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=BG + (255,))
    font_size = int(size * (0.40 if not maskable else 0.32))
    try:
        font = ImageFont.truetype(FONT_PATH, font_size)
    except OSError:
        font = ImageFont.load_default()
    text = 'F'
    bbox = d.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (size - tw) // 2 - bbox[0]
    y = (size - th) // 2 - bbox[1] + int(size * 0.02)
    d.text((x, y), text, font=font, fill=ACCENT + (255,))
    bar_h = max(2, int(size * 0.035))
    bar_w = int(size * 0.34)
    d.rounded_rectangle(
        [(size - bar_w) // 2, int(size * 0.72), (size + bar_w) // 2, int(size * 0.72) + bar_h],
        radius=bar_h // 2,
        fill=ACCENT_DARK + (255,),
    )
    return img


def main() -> None:
    make_icon(512).save(PUBLIC / 'icon-512.png')
    make_icon(192).save(PUBLIC / 'icon-192.png')
    make_icon(180).save(PUBLIC / 'icon-180.png')  # iOS home screen
    make_icon(512, maskable=True).save(PUBLIC / 'icon-maskable-512.png')
    print('icons written:', sorted(p.name for p in PUBLIC.glob('icon-*.png')))


if __name__ == '__main__':
    main()
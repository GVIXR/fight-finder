#!/usr/bin/env python3
"""Generates the native Android loading animation, a copy of <PunchLoader> in web/src/fx.tsx.

It shows while the WebView starts, so both must look alike: change them together.
Run: python3 scripts/generate-loading.py (requires `pip install fonttools brotli` and `npm ci`).
"""
import math
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / 'android' / 'app' / 'src' / 'main' / 'res' / 'drawable'
FONT = TTFont(ROOT / 'node_modules' / '@fontsource' / 'lilita-one' / 'files' / 'lilita-one-latin-400-normal.woff2')
INK, CREAM, YELLOW, RED, BLUE = '#14090a', '#fff4dc', '#ffc531', '#ff3b2f', '#2f6bff'
BEAT = 1600  # ms, same as --beat in styles.css
MITT = 'M34,27C40,9 82,1 102,19c16,15 16,45 2,58c-15,14 -52,13 -70,0z'
CUFF = 'M12,28h22v48H12c-5,0 -8,-3 -8,-8V36c0,-5 3,-8 8,-8z'
BURST = 'M50,2L60,24L82,10L77,35L98,42L79,55L95,76L68,71L66,97L50,78L33,96L31,71L5,77L21,55L2,42L24,35L18,10L40,24z'
BAG = 'M24,46h32a15,15 0 0 1 15,15v88a15,15 0 0 1 -15,15h-32a15,15 0 0 1 -15,-15v-88a15,15 0 0 1 15,-15z'


def path(d, fill=None, stroke=None, width=0):
    attrs = f' android:fillColor="{fill}"' if fill else ''
    if stroke:
        attrs += f' android:strokeColor="{stroke}" android:strokeWidth="{width}" android:strokeLineJoin="round" android:strokeLineCap="round"'
    return f'<path{attrs} android:pathData="{d}" />'


def group(body, name=None, **attrs):
    attr = ''.join(f' android:{k}="{round(v, 3)}"' for k, v in attrs.items())
    return f'<group{f" android:name={chr(34)}{name}{chr(34)}" if name else ""}{attr}>\n{body}\n</group>'


def text_path(text, size, x, y):
    """Outline of a text centred on x with its baseline at y."""
    glyphs, cmap, scale = FONT.getGlyphSet(), FONT.getBestCmap(), size / FONT['head'].unitsPerEm
    pos = x - sum(glyphs[cmap[ord(c)]].width for c in text) * scale / 2
    out = ''
    for c in text:
        pen = SVGPathPen(glyphs, ntos=lambda v: f'{v:.2f}'.rstrip('0').rstrip('.'))
        glyphs[cmap[ord(c)]].draw(TransformPen(pen, (scale, 0, 0, -scale, pos, y)))
        out += pen.getCommands()
        pos += glyphs[cmap[ord(c)]].width * scale
    return out


def glove(color, shade):
    return '\n'.join([
        path(CUFF, CREAM), path('M5,45h29M5,59h29', None, color, 5), path(CUFF, None, INK, 5), path(MITT, color),
        path('M34,77c18,13 55,14 70,0c14,-13 14,-43 -2,-58c8,20 2,40 -14,48c-16,9 -38,8 -54,-1z', shade), path(MITT, None, INK, 5),
        path('M46,47c0,-13 28,-17 36,-5c7,11 -2,22 -16,20c-8,-1 -14,-3 -20,-6', color, INK, 5),
        path('M50,18c9,-5 21,-6 31,-3M91,19l3,2', None, '#ffffff', 6)])


def bag():
    chain = 'M40,2v24M40,24L18,48M40,24l22,24'
    return '\n'.join([
        path(chain, None, INK, 8), path(chain, None, CREAM, 2.5), path(BAG, YELLOW),
        path('M54,48h2a13,13 0 0 1 13,13v88a13,13 0 0 1 -13,13h-2z', '#e0940f'), path('M9,72h62M9,138h62', None, INK, 12),
        path('M12,72h56M12,138h56', None, CREAM, 4), path('M20,88v24', None, '#ffffff', 5), path(BAG, None, INK, 4.5)])


def rays(cx, cy, r):
    out = ''
    for i in range(12):
        a, b = math.radians(i * 30), math.radians(i * 30 + 15)
        out += f'M{cx},{cy}L{cx + r * math.cos(a):.2f},{cy + r * math.sin(a):.2f}A{r},{r} 0 0 1 {cx + r * math.cos(b):.2f},{cy + r * math.sin(b):.2f}z'
    return out


def circle(cx, cy, r):
    return f'M{cx - r},{cy}a{r},{r} 0 1 0 {2 * r},0a{r},{r} 0 1 0 {-2 * r},0z'


# Layers use the CSS positions on the 260 x 210 stage: (left, top, width / viewBox width).
def layer(name, left, top, scale, px, py, body):
    """The named group animates around (px, py), in stage units; the inner one places the art."""
    return group(group(body, translateX=left, translateY=top, scaleX=scale, scaleY=scale), name, pivotX=px, pivotY=py)


pow_text = text_path('POW!', 25, 50, 58)
stage = '\n'.join([
    path(circle(155, 105, 91), '#a81c12'), path(rays(155, 105, 91), '#8f160e'), path(circle(155, 105, 91), None, INK, 5),
    layer('bag', 124, 2, 1.1, 168, 4, bag()),
    layer('star_one', 96, 44, 0.78, 135, 83, path(BURST, CREAM, INK, 4)),
    layer('jab', 12, 58, 92 / 120, 95, 95, glove(BLUE, '#1a3fb0')),
    layer('cross', 0, 108, 104 / 120, 94, 150, glove(RED, '#b91d12')),
    layer('star_two', 82, -4, 1.18, 141, 55, '\n'.join([path(BURST, CREAM, INK, 4), path(pow_text, None, INK, 4), path(pow_text, '#ea3424')])),
])

IN, OUT, SMOOTH = 'accelerate_quad', 'decelerate_quad', 'accelerate_decelerate'
# target: {property: [(time, value, easing of the way there)]}
MOVES = {
    'jab': {'translateX': [(0, 0), (.09, -13, OUT), (.16, 58, IN), (.185, 62), (.34, -4, SMOOTH), (.42, 0, SMOOTH), (1, 0)],
            'scaleX': [(0, 1), (.09, .93, OUT), (.16, 1.1, IN), (.185, .86), (.34, 1, SMOOTH), (1, 1)],
            'scaleY': [(0, 1), (.09, 1.05, OUT), (.16, .93, IN), (.185, 1.09), (.34, 1, SMOOTH), (1, 1)]},
    'cross': {'translateX': [(0, 0), (.24, 0), (.42, -20, SMOOTH), (.5, 66, IN), (.53, 72), (.59, 71), (.8, -5, SMOOTH), (.9, 0, SMOOTH), (1, 0)],
              'translateY': [(0, 0), (.24, 0), (.42, 9, SMOOTH), (.5, -15, IN), (.59, -16), (.8, 3, SMOOTH), (.9, 0, SMOOTH), (1, 0)],
              'rotation': [(0, 0), (.24, 0), (.42, 9, SMOOTH), (.5, -5, IN), (.59, -4), (.8, 2, SMOOTH), (.9, 0, SMOOTH), (1, 0)],
              'scaleX': [(0, 1), (.24, 1), (.42, .92, SMOOTH), (.5, 1.14, IN), (.53, .82), (.59, 1), (1, 1)],
              'scaleY': [(0, 1), (.24, 1), (.42, 1.06, SMOOTH), (.5, .92, IN), (.53, 1.12), (.59, 1), (1, 1)]},
    'bag': {'rotation': [(0, 0), (.16, 0), (.23, -7, OUT), (.37, 4, SMOOTH), (.5, 0, SMOOTH), (.61, -19, OUT), (.77, 9, SMOOTH), (.9, -3, SMOOTH), (1, 0, SMOOTH)]},
    'star_one': {k: [(0, 0), (.155, 0), (.2, 1.05, OUT), (.27, .9), (.31, 0, IN), (1, 0)] for k in ('scaleX', 'scaleY')},
    'star_two': {**{k: [(0, 0), (.495, 0), (.55, 1.14, OUT), (.6, 1), (.7, 1), (.77, 0, IN), (1, 0)] for k in ('scaleX', 'scaleY')},
                 'rotation': [(0, -24), (.495, -24), (.55, -6, OUT), (.7, -8), (1, -8)]},
}


def animator(target, props):
    holders = ''
    for prop, frames in props.items():
        keys = ''.join(
            f'<keyframe android:fraction="{f[0]}" android:value="{f[1]}" android:valueType="floatType" '
            f'android:interpolator="@android:anim/{f[2] if len(f) > 2 else "linear"}_interpolator" />\n' for f in frames)
        holders += f'<propertyValuesHolder android:propertyName="{prop}" android:valueType="floatType">\n{keys}</propertyValuesHolder>\n'
    holders = holders.replace('_quad_interpolator', '_interpolator')
    return (f'<target android:name="{target}">\n<aapt:attr name="android:animation">\n'
            f'<objectAnimator android:duration="{BEAT}" android:repeatCount="infinite" android:interpolator="@android:anim/linear_interpolator">\n'
            f'{holders}</objectAnimator>\n</aapt:attr>\n</target>\n')


HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by scripts/generate-loading.py -->\n'
NS = 'xmlns:android="http://schemas.android.com/apk/res/android"'
(RES / 'loading_punch.xml').write_text(
    f'{HEAD}<animated-vector {NS} xmlns:aapt="http://schemas.android.com/aapt">\n<aapt:attr name="android:drawable">\n'
    f'<vector android:width="299dp" android:height="253dp" android:viewportWidth="260" android:viewportHeight="220">\n'
    f'{group(stage, translateY=6)}\n</vector>\n</aapt:attr>\n' + ''.join(animator(t, p) for t, p in MOVES.items()) + '</animated-vector>\n')

lines = [text_path('FIGHT', 46, 100, 44), text_path('FINDER', 46, 100, 87)]
logo = '\n'.join([group('\n'.join(path(d, INK, INK, 6) for d in lines), translateY=4), *(path(d, INK, INK, 6) for d in lines),
                  path(lines[0], '#ffffff'), path(lines[1], YELLOW)])
(RES / 'loading_logo.xml').write_text(
    f'{HEAD}<vector {NS} android:width="200dp" android:height="110dp" android:viewportWidth="200" android:viewportHeight="110">\n'
    f'{group(logo, rotation=-3, pivotX=100, pivotY=52, translateY=5)}\n</vector>\n')

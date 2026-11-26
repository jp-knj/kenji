#!/usr/bin/env python3
"""Sample the local Syne 700 outlines for hello. (fonttools + brotli).

Run before build-profile-illustrations.mjs when the local font changes.
Runtime and static SVGs share these samples; no font load or mask readback is needed.
"""
import json
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen

ROOT = Path(__file__).resolve().parents[1]
font = TTFont(ROOT / 'public/assets/fonts/syne-variable.woff2')
glyphs = font.getGlyphSet(location={'wght': 700})

class Outline(BasePen):
    def __init__(self):
        super().__init__(glyphs)
        self.contours = []
    def _moveTo(self, p): self.contours.append([p])
    def _lineTo(self, p): self.contours[-1].append(p)
    def _curveToOne(self, a, b, end):
        start = self._getCurrentPoint()
        for i in range(1, 17):
            t = i / 16; u = 1-t
            self._lineTo(tuple(u**3*start[j]+3*u*u*t*a[j]+3*u*t*t*b[j]+t**3*end[j] for j in (0, 1)))
    def _qCurveToOne(self, a, end):
        start = self._getCurrentPoint()
        for i in range(1, 17):
            t = i / 16; u = 1-t
            self._lineTo(tuple(u*u*start[j]+2*u*t*a[j]+t*t*end[j] for j in (0, 1)))
    def _closePath(self): pass
    def _endPath(self): pass

contours = []; advance = 0
for char in 'hello.':
    glyph = glyphs[font.getBestCmap()[ord(char)]]
    pen = Outline(); glyph.draw(pen)
    contours.extend([[(x+advance, y) for x,y in contour] for contour in pen.contours])
    advance += glyph.width
min_y = min(y for contour in contours for x,y in contour)
max_y = max(y for contour in contours for x,y in contour)
# A finer source grid supplies distinct samples for the expanded 4,800-point field.
step = 3 * font['head'].unitsPerEm / 290
points = []
x = 0
while x < advance:
    y = min_y
    while y <= max_y:
        inside = False
        for contour in contours:
            for (ax, ay), (bx, by) in zip(contour, contour[1:] + contour[:1]):
                if (ay > y) != (by > y) and x < (bx-ax)*(y-ay)/(by-ay)+ax:
                    inside = not inside
        if inside: points.append([round(x/advance-.5, 6), round(((min_y+max_y)/2-y)/advance, 6)])
        y += step
    x += step
output = ROOT / 'public/profile-letter-points.js'
output.write_text('// Generated from the local OFL Syne 700 font by scripts/build-profile-letters.py.\nexport const letterPoints = '+json.dumps(points, separators=(',', ':'))+';\n')
print(f'{len(points)} local Syne samples → {output}')

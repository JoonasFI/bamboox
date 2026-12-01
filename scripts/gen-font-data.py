#!/usr/bin/env python3
"""Writes src/box/fontData.ts: the outlines of the lid text's typeface.

The app engraves text into the lid without a font file or a font library: this
script flattens every glyph of Jost Medium into polygons once, and the app only
scales and places them.

    python3 scripts/gen-font-data.py path/to/Jost-500-Medium.ttf

Needs fontTools (pip install fonttools). The font is Jost by indestructible type*,
https://github.com/indestructible-type/Jost, under the SIL Open Font License 1.1.
"""

import json
import math
import sys
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

OUT = Path(__file__).resolve().parent.parent / "src" / "box" / "fontData.ts"

# Printable ASCII, the Latin-1 letters and signs, and a few common extras.
CHARSET = (
    [chr(c) for c in range(0x20, 0x7F)]
    + [chr(c) for c in range(0xA1, 0x100) if c != 0xAD]
    + list("–—‘’“”…•€Šš Žž Œœ".replace(" ", ""))
)

# Largest distance, in font units (1/1000 em), between a curve and its polygon.
TOLERANCE = 2.0


class FlattenPen(BasePen):
    """Collects closed contours as lists of points, with curves as short lines."""

    def __init__(self, glyph_set):
        super().__init__(glyph_set)
        self.contours = []
        self.current = None

    def _moveTo(self, pt):
        self.current = [pt]

    def _lineTo(self, pt):
        self.current.append(pt)

    def _steps(self, *points):
        # A curve strays from its chord by at most a quarter of its control polygon's bulge.
        (x0, y0), (x1, y1) = points[0], points[-1]
        chord = math.hypot(x1 - x0, y1 - y0) or 1.0
        bulge = max(abs((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / chord for x, y in points[1:-1])
        return max(1, math.ceil(math.sqrt(bulge / (4 * TOLERANCE)) * 2))

    def _qCurveToOne(self, c, p):
        p0 = self.current[-1]
        n = self._steps(p0, c, p)
        for k in range(1, n + 1):
            t = k / n
            a, b, d = (1 - t) ** 2, 2 * t * (1 - t), t * t
            self.current.append((a * p0[0] + b * c[0] + d * p[0], a * p0[1] + b * c[1] + d * p[1]))

    def _curveToOne(self, c1, c2, p):
        p0 = self.current[-1]
        n = self._steps(p0, c1, c2, p)
        for k in range(1, n + 1):
            t = k / n
            a, b, c, d = (1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t**3
            self.current.append(
                (a * p0[0] + b * c1[0] + c * c2[0] + d * p[0], a * p0[1] + b * c1[1] + c * c2[1] + d * p[1])
            )

    def _closePath(self):
        if self.current:
            self.contours.append(self.current)
        self.current = None

    _endPath = _closePath


def area(points):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1])) / 2


def tidy(points):
    """Whole font units, no repeated points and no point on the line between its neighbours."""
    points = [(round(x), round(y)) for x, y in points]
    changed = True
    while changed and len(points) > 3:
        changed = False
        kept = []
        n = len(points)
        for i, p in enumerate(points):
            a, b = points[i - 1], points[(i + 1) % n]
            cross = (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])
            span = math.hypot(b[0] - a[0], b[1] - a[1])
            if p == a or (span > 0 and abs(cross) / span < 0.5) or (span == 0):
                changed = True
                # Drop one point at a time per pass around a neighbour, so corners survive.
                kept.extend(points[i + 1 :])
                points = kept
                break
            kept.append(p)
    return points


def inside(point, polygon):
    x, y = point
    hit = False
    for (x0, y0), (x1, y1) in zip(polygon, polygon[1:] + polygon[:1]):
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            hit = not hit
    return hit


def segments_cross(a, b, c, d):
    def side(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])

    return side(a, b, c) * side(a, b, d) < 0 and side(c, d, a) * side(c, d, b) < 0


def crossing(contours):
    """Whether any two edges of the glyph cross: such a glyph cannot be engraved as it is."""
    edges = [
        (k, i, p, q)
        for k, pts in enumerate(contours)
        for i, (p, q) in enumerate(zip(pts, pts[1:] + pts[:1]))
    ]
    for m, (k0, i0, a, b) in enumerate(edges):
        for k1, i1, c, d in edges[m + 1 :]:
            if k0 == k1 and abs(i0 - i1) in (0, 1, len(contours[k0]) - 1):
                continue
            if segments_cross(a, b, c, d):
                return True
    return False


def shapes_of(contours):
    """Groups contours into shapes: an outer loop (counter-clockwise) and its holes (clockwise)."""
    depth = [sum(1 for j, other in enumerate(contours) if j != i and inside(c[0], other)) for i, c in enumerate(contours)]
    if any(d > 1 for d in depth):
        return None
    shapes = []
    for i, contour in enumerate(contours):
        if depth[i] == 0:
            outer = contour if area(contour) > 0 else contour[::-1]
            shapes.append((i, [outer]))
    for i, contour in enumerate(contours):
        if depth[i] == 1:
            hole = contour if area(contour) < 0 else contour[::-1]
            owner = next(s for s in shapes if inside(contour[0], contours[s[0]]))
            owner[1].append(hole)
    return [loops for _, loops in shapes]


def pair_kerning(font, glyph_to_char):
    """Kerning between the glyphs we keep, in font units, from the GPOS pair lookups."""
    pairs = {}
    gpos = font.get("GPOS")
    if gpos is None:
        return pairs
    kern_lookups = {
        index
        for feature in gpos.table.FeatureList.FeatureRecord
        if feature.FeatureTag == "kern"
        for index in feature.Feature.LookupListIndex
    }
    for index in sorted(kern_lookups):
        lookup = gpos.table.LookupList.Lookup[index]
        for sub in lookup.SubTable:
            if sub.LookupType == 9:
                sub = sub.ExtSubTable
            if sub.LookupType != 2:
                continue
            firsts = sub.Coverage.glyphs
            if sub.Format == 1:
                for first, pair_set in zip(firsts, sub.PairSet):
                    for record in pair_set.PairValueRecord:
                        value = record.Value1.XAdvance if record.Value1 else 0
                        key = (first, record.SecondGlyph)
                        if value and key not in pairs:
                            pairs[key] = value
            else:
                class1 = sub.ClassDef1.classDefs
                class2 = sub.ClassDef2.classDefs
                for first in firsts:
                    row = sub.Class1Record[class1.get(first, 0)]
                    for second in glyph_to_char:
                        record = row.Class2Record[class2.get(second, 0)]
                        value = record.Value1.XAdvance if record.Value1 else 0
                        key = (first, second)
                        if value and key not in pairs:
                            pairs[key] = value
    out = {}
    for (first, second), value in pairs.items():
        for a in glyph_to_char.get(first, []):
            for b in glyph_to_char.get(second, []):
                out[a + b] = value
    return out


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    font = TTFont(sys.argv[1])
    upm = font["head"].unitsPerEm
    if upm != 1000:
        sys.exit(f"Expected 1000 units per em, got {upm}")
    cmap = font.getBestCmap()
    glyph_set = font.getGlyphSet()
    glyphs = {}
    glyph_to_char = {}
    skipped = []
    for char in CHARSET:
        name = cmap.get(ord(char))
        if name is None:
            skipped.append(char)
            continue
        pen = FlattenPen(glyph_set)
        glyph_set[name].draw(pen)
        contours = [c for c in (tidy(c) for c in pen.contours) if len(c) >= 3 and abs(area(c)) > 1]
        shapes = None if crossing(contours) else shapes_of(contours)
        if shapes is None:
            skipped.append(char)
            continue
        glyphs[char] = {
            "a": glyph_set[name].width,
            "s": [[[v for point in loop for v in point] for loop in shape] for shape in shapes],
        }
        glyph_to_char.setdefault(name, []).append(char)
    kerning = pair_kerning(font, glyph_to_char)
    name = font["name"].getDebugName(4).replace("*", "").strip()
    data = {
        "name": name,
        "capHeight": font["OS/2"].sCapHeight,
        "xHeight": font["OS/2"].sxHeight,
        "glyphs": glyphs,
        "kerning": dict(sorted(kerning.items())),
    }
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    OUT.write_text(
        "// Generated by scripts/gen-font-data.py. Do not edit by hand.\n"
        "// Outlines of Jost (https://github.com/indestructible-type/Jost), Copyright 2020 The Jost\n"
        "// Project Authors, under the SIL Open Font License 1.1: see licenses/Jost-OFL.txt.\n"
        "// Lengths are in thousandths of an em. Each glyph has its advance (a) and its\n"
        "// shapes (s): an outer loop, counter-clockwise, followed by its holes, clockwise,\n"
        "// each as a flat list of x, y pairs.\n\n"
        "export interface GlyphData {\n  a: number;\n  s: number[][][];\n}\n\n"
        "export interface FontData {\n  name: string;\n  capHeight: number;\n  xHeight: number;\n"
        "  glyphs: Record<string, GlyphData>;\n  kerning: Record<string, number>;\n}\n\n"
        f"export const FONT: FontData = {body};\n",
        encoding="utf-8",
    )
    points = sum(len(loop) // 2 for g in glyphs.values() for shape in g["s"] for loop in shape)
    print(f"{len(glyphs)} glyphs, {points} points, {len(kerning)} kerning pairs, {OUT.stat().st_size // 1024} kB")
    if skipped:
        print("Left out:", " ".join(skipped))


if __name__ == "__main__":
    main()

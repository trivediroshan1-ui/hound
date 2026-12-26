#!/usr/bin/env python3
"""Turns the letters that stand in the home page's 3D world into flat outlines
and triangles, and writes site/world/letters.js. world.js gives them depth.

    python3 tools/site-world/build-letters.py /path/to/Inter-ExtraBold.otf

Needs fontTools. Inter is under the SIL Open Font License."""
import json, os, sys
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen

FONT = sys.argv[1] if len(sys.argv) > 1 else '/usr/share/fonts/opentype/inter/InterDisplay-ExtraBold.otf'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../site/world/letters.js')
CHARS = '?ACEFGHKLMOPRSTUVWY'

font = TTFont(FONT); gs = font.getGlyphSet(); cmap = font.getBestCmap()
CAP = font['OS/2'].sCapHeight

class Flat(BasePen):
    def __init__(s, g): super().__init__(g); s.c = []
    def _moveTo(s, p): s.c.append([p])
    def _lineTo(s, p): s.c[-1].append(p)
    def _curveToOne(s, a, b, c):
        p = s._getCurrentPoint(); n = 7
        for i in range(1, n + 1):
            t = i / n; u = 1 - t
            s.c[-1].append(tuple(u*u*u*p[k] + 3*u*u*t*a[k] + 3*u*t*t*b[k] + t*t*t*c[k] for k in (0, 1)))
    def _closePath(s): pass

area = lambda c: sum(a[0]*b[1] - b[0]*a[1] for a, b in zip(c, c[1:] + c[:1])) / 2
cross = lambda o, a, b: (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0])

def tidy(c):
    out = []
    for p in c:
        if not out or abs(p[0]-out[-1][0]) + abs(p[1]-out[-1][1]) > 1e-4: out.append(p)
    if abs(out[0][0]-out[-1][0]) + abs(out[0][1]-out[-1][1]) < 1e-4: out.pop()
    return out

def ears(outer, holes):
    """Cut a shape with holes into triangles; indices into outer + holes in order."""
    pts = [p for c in [outer] + holes for p in c]
    poly = list(range(len(outer))); base = len(outer); hs = []
    for h in holes: hs.append(list(range(base, base + len(h)))); base += len(h)
    for h in sorted(hs, key=lambda h: -max(pts[i][0] for i in h)):
        k = max(range(len(h)), key=lambda i: pts[h[i]][0]); m = pts[h[k]]
        def clear(i):
            q = pts[poly[i]]
            for c in [poly] + hs:
                for a, b in zip(c, c[1:] + c[:1]):
                    if len({a, b, poly[i], h[k]}) < 4: continue
                    A, B = pts[a], pts[b]
                    if cross(m, q, A) * cross(m, q, B) < 0 and cross(A, B, m) * cross(A, B, q) < 0: return False
            return True
        j = min((i for i in range(len(poly)) if clear(i)), key=lambda i: (pts[poly[i]][0]-m[0])**2 + (pts[poly[i]][1]-m[1])**2)
        poly = poly[:j+1] + h[k:] + h[:k+1] + poly[j:]
    tri = []
    while len(poly) > 3:
        for i in range(len(poly)):
            a, b, c = poly[i-1], poly[i], poly[(i+1) % len(poly)]
            A, B, C = pts[a], pts[b], pts[c]
            if cross(A, B, C) <= 1e-9: continue
            if any(cross(A, B, pts[p]) > -1e-9 and cross(B, C, pts[p]) > -1e-9 and cross(C, A, pts[p]) > -1e-9
                   for p in poly if p not in (a, b, c) and pts[p] not in (A, B, C)): continue
            tri += [a, b, c]; poly.pop(i); break
        else:
            i = min(range(len(poly)), key=lambda i: abs(cross(pts[poly[i-1]], pts[poly[i]], pts[poly[(i+1) % len(poly)]])))
            poly.pop(i)
    return tri + poly

out = {}
for ch in CHARS:
    pen = Flat(gs); g = gs[cmap[ord(ch)]]; g.draw(pen)
    cs = [tidy([(x / CAP, y / CAP) for x, y in c]) for c in pen.c]
    sign = 1 if area(max(cs, key=lambda c: abs(area(c)))) > 0 else -1
    cs = [c if sign > 0 else c[::-1] for c in cs]            # outers anticlockwise, holes clockwise
    outer = [c for c in cs if area(c) > 0]; holes = [c for c in cs if area(c) < 0]
    order, tri = [], []                                      # a question mark is two outers, an O is one with a hole
    for o in outer:
        box = lambda c: (min(p[0] for p in c), min(p[1] for p in c), max(p[0] for p in c), max(p[1] for p in c))
        a = box(o); mine = [h for h in holes if box(h)[0] >= a[0] and box(h)[1] >= a[1] and box(h)[2] <= a[2] and box(h)[3] <= a[3]]
        base = sum(len(c) for c in order); tri += [base + i for i in ears(o, mine)]; order += [o] + mine
    out[ch] = {'w': round(g.width / CAP, 4), 'c': [[round(v, 4) for p in c for v in p] for c in order], 't': tri}
with open(OUT, 'w') as f:
    f.write('// Made by tools/site-world/build-letters.py from Inter (SIL Open Font License). Do not edit by hand.\n')
    f.write('window.HOUND_LETTERS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print({k: len(v['t']) // 3 for k, v in out.items()}, os.path.getsize(OUT) // 1024, 'KB')

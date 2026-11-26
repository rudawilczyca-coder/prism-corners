# Corner markers, the paper crane, and the small dressing pieces.

import math
import random

import bmesh
from mathutils import Vector

from lib import Obj, Part, box, hull, hx, lathe, lathe2, lerp, pane, prism, raw, rock, seed, smooth, tube
from pieces_a import IRON, IRON_KW, PAPER, RED, ROPE, STONES, WOOD, WOOD_DARK, WOOD_LIGHT, foot_stones, glow

PI = math.pi
BOOKS = [hx(0x7a3f46), hx(0x3f5b7a), hx(0x5d6b3c), hx(0x8a6a3a), hx(0x5a4672), hx(0x8a8598), hx(0x6f4a3a)]


# ---------------------------------------------------------------- markers

def marker_stone():
    seed(61)
    R = random.Random(61)
    o = Obj('marker_stone')
    # A low, wide name stone: an irregular field stone leaning back, with a pale face for a name.
    # Deliberately NOT an arched headstone: this is a garden, and not every companion here is gone.
    d = 0.2
    pts = [(-0.31, 0), (0.33, 0), (0.37, 0.19), (0.26, 0.35), (0.03, 0.41), (-0.21, 0.36), (-0.34, 0.21)]
    st = prism(pts, -d / 2, d / 2)  # outline in XY, depth in Z for now
    bm = st.bm
    bm.normal_update()
    front = max(bm.faces, key=lambda f: f.normal.z)
    r = bmesh.ops.inset_region(bm, faces=[front], thickness=0.07, depth=-0.014, use_even_offset=True)
    rim = set(r['faces'])
    es = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-5 and any(abs(f.normal.z) < 0.1 for f in e.link_faces) 
          and (e.verts[0].co.y > 1e-4 or e.verts[1].co.y > 1e-4)]
    bmesh.ops.bevel(bm, geom=es, offset=0.035, offset_type='OFFSET', segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
    st.paint(STONES[0], jit=0.06, grad=(0.85, 1.08), axis=1)
    bm.normal_update()
    plate = max((f for f in bm.faces if f.calc_center_median().z < d / 2 - 0.005), key=lambda f: f.normal.z * f.calc_area())
    st.paint(hx(0xb9b2bf), jit=0.0, grad=(0.92, 1.05), faces=[plate], axis=1)  # the pale face where a name would be cut
    st.tf(rot=(PI / 2, 0, 0))  # stand it up: local Z (front) -> -Y
    st.tf(loc=(0, -0.04, -0.02), rot=(-0.42, 0.03, -0.05))
    o.add(st)
    foot_stones(o, R, [(0.36, -0.12, 0.9), (-0.36, 0.06, 0.8), (0.22, -0.2, 0.5), (-0.2, -0.19, 0.6)], size=0.08)
    o.weather(moss=1.0, moss_h=0.26, moss_top=0.5, top_from=0.5, ground_h=0.3, nscale=7, vnoise=0.07)
    o.ao(dist=0.16, floor=0.45)
    return o.finish(lod=0.6)


# marker_post (the name board hanging from a post) is in pieces_c.py now, with the other signs.


def marker_bench():
    seed(63)
    R = random.Random(63)
    o = Obj('marker_bench')
    sh = 0.4
    for i, y in enumerate((-0.078, 0.078)):
        o.add(box(0.92 + (0.02 if i else 0), 0.14, 0.04, WOOD_LIGHT if i else WOOD, bevel=0.012, jit=0.07, grad=(1, 1))
              .tf(loc=(R.uniform(-0.01, 0.01), y, sh + 0.02), rot=(R.uniform(-0.012, 0.012), 0, R.uniform(-0.012, 0.012))))
    for sx in (-1, 1):
        x = sx * 0.34
        for sy in (-1, 1):
            a, b = Vector((x + sx * 0.03, sy * 0.15, 0)), Vector((x, sy * 0.09, sh))
            d = b - a
            leg = box(0.055, 0.055, d.length, WOOD_DARK, taper=(0.85, 0.85), jit=0.08, grad=(0.75, 1.05)).drop((0, 0, -1))
            leg.tf(rot=(-math.atan2(d.y, d.z), math.atan2(d.x, d.z), 0)).tf(loc=tuple((a + b) / 2))
            o.add(leg)
        o.add(box(0.045, 0.3, 0.05, WOOD_DARK, jit=0.08).tf(loc=(x, 0, sh - 0.03)))
        o.add(box(0.035, 0.24, 0.035, WOOD, jit=0.08).tf(loc=(x + sx * 0.018, 0, 0.14)))
    o.add(box(0.68, 0.035, 0.04, WOOD, jit=0.08).tf(loc=(0, 0, 0.14)))
    # someone left a book, and a folded note under a pebble
    o.add(box(0.13, 0.17, 0.028, BOOKS[1], bevel=0.005, jit=0.05).tf(loc=(0.25, -0.01, sh + 0.055), rot=(0, 0, 0.35)))
    o.add(box(0.118, 0.16, 0.02, hx(0xe9e2d0), jit=0.02).tf(loc=(0.253, -0.008, sh + 0.055), rot=(0, 0, 0.35)))
    o.add(box(0.1, 0.07, 0.004, PAPER, jit=0.03).tf(loc=(-0.2, 0.02, sh + 0.043), rot=(0, 0, -0.3)))
    o.add(rock(R, 0.025, 0.02, 0.014, 8, STONES[1], sink=0.3).tf(loc=(-0.2, 0.02, sh + 0.045)))
    o.weather(moss=0.6, moss_h=0.1, ground_h=0.25, vnoise=0.08)
    o.ao(dist=0.14, floor=0.45)
    return o.finish(lod=0.6)


def marker_books():
    seed(64)
    R = random.Random(64)
    o = Obj('marker_books')
    w, h, d, z0 = 0.5, 0.3, 0.2, 0.42
    t = 0.025
    for sx in (-1, 1):
        for sy in (-1, 1):
            o.add(box(0.045, 0.045, z0 + 0.02, WOOD_DARK, taper=(0.9, 0.9), base=True, jit=0.08, grad=(0.72, 1.05)).drop((0, 0, -1)).tf(loc=(sx * (w / 2 - 0.04), sy * (d / 2 - 0.035), 0), rot=(sy * 0.04, -sx * 0.05, 0)))
        o.add(box(0.03, d - 0.05, 0.03, WOOD, jit=0.08).tf(loc=(sx * (w / 2 - 0.045), 0, 0.17)))
    o.add(box(w - 0.1, 0.03, 0.03, WOOD, jit=0.08).tf(loc=(0, 0, 0.17)))
    case = Part()
    case.add(box(w, d, t, WOOD_LIGHT, bevel=0.007, jit=0.06).tf(loc=(0, 0, t / 2)))
    case.add(box(w, t, h, WOOD * 0.8, jit=0.05).tf(loc=(0, d / 2 - t / 2, h / 2)))
    for sx in (-1, 1):
        case.add(box(t, d, h, WOOD_LIGHT, bevel=0.007, jit=0.06).tf(loc=(sx * (w / 2 - t / 2), 0, h / 2)))
    # little pitched roof with an overhang
    rw = w / 2 + 0.06
    for sx in (-1, 1):
        ang = 0.42
        L = rw / math.cos(ang)
        case.add(box(L, d + 0.09, 0.022, hx(0x5a4350), bevel=0.006, jit=0.08).tf(loc=(sx * rw / 2, -0.012, h + 0.012 + (rw / 2) * math.tan(ang) - 0.035), rot=(0, sx * ang, 0)).tf(loc=(0, 0, 0)))
    tri = [(-w / 2, d / 2 - t, h), (w / 2, d / 2 - t, h), (0, d / 2 - t, h + (w / 2) * math.tan(0.42))]
    tri += [(x, d / 2, z) for x, y, z in tri]
    case.add(raw(tri, [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], WOOD * 0.8, jit=0.04))
    # the books
    x = -w / 2 + t + 0.012
    n = 6
    for i in range(n):
        bw = R.uniform(0.032, 0.056)
        bh = R.uniform(0.17, 0.235)
        bd = R.uniform(0.11, 0.14)
        c = BOOKS[i % len(BOOKS)] * 1.25
        lean = 0.0
        if i == n - 1:
            lean = 0.33
            x += 0.062
        bk = Part()
        bk.add(box(bw, bd, bh, c, base=True, jit=0.05, grad=(0.9, 1.08)))
        bk.add(box(bw - 0.008, bd - 0.004, bh - 0.008, hx(0xe6dcc6), base=True, jit=0.02).tf(loc=(0, 0.004, 0.004)))  # page block peeking at the top
        bk.add(box(bw + 0.002, 0.004, 0.02, hx(0xd8c690), jit=0.02).tf(loc=(0, -bd / 2, bh * 0.78)))  # a title band on the spine
        bk.tf(rot=(0, -lean, 0)).tf(loc=(x + bw / 2, -d / 2 + bd / 2 + 0.012 + R.uniform(0, 0.012), t))
        case.add(bk)
        x += bw + 0.004
    case.tf(loc=(0, 0, z0), rot=(0, 0, 0))
    o.add(case)
    foot_stones(o, R, [(0.3, 0.02, 0.8), (-0.28, -0.1, 0.6)], size=0.07)
    o.weather(moss=0.5, moss_h=0.1, ground_h=0.25, vnoise=0.07)
    o.ao(dist=0.16, floor=0.42)
    return o.finish(lod=0.5)


# ---------------------------------------------------------------- the paper crane
# Written in glTF axes (x right, y up, z forward) and converted, so it lines up with the flight code.

def _g(v):
    return (v[0], -v[2], v[1])


def _crane_shade(light=1.0):
    def f(co, n):
        return PAPER * light
    return f


# Proportions of a real orizuru (25 Nov 2026 rebuild). A crane folded from a 15 cm square is roughly 17 cm across the
# wings and 15 cm nose to tail; the body between the wings is a thin diamond seen from the side, about a quarter of
# the length and a sixth of the span tall, with a sharp keel underneath. Neck and tail are long thin points rising at
# 50-60 degrees, the neck ending in a short reverse-folded head. The wings sit nearly level, drooping a touch at the
# tips, and their trailing edge is slightly concave. The old model was twice this size with the wings raised 65 degrees,
# which read as a tulip. All sizes here are metres of garden (the flight code scales by 1.1).
CRANE_KEEL = 0.034  # how far the keel hangs below the origin; crane_rest is lifted by this to sit on the ground


def _crane_body_part():
    # the body: a diamond from the side, a narrow V from the front
    P1, P2 = (0, 0.03, 0.052), (0, 0.03, -0.048)  # the ridge the wings hinge on, nearly the body's whole length (y ~ 0.03 matches the wing root)
    R, L = (0.017, 0.004, 0.0), (-0.017, 0.004, 0.0)  # the two layers bulging apart at mid-body
    F, B = (0, -0.006, 0.075), (0, -0.006, -0.07)  # where the neck and the tail leave the body
    K = (0, -CRANE_KEEL, 0.004)  # the keel
    verts = [P1, P2, R, L, F, B, K]
    faces = [(0, 1, 2), (1, 0, 3),  # top, either side of the ridge
             (4, 0, 2), (4, 3, 0), (5, 2, 1), (5, 1, 3),  # front and back slopes
             (4, 2, 6), (2, 5, 6), (5, 3, 6), (3, 4, 6)]  # belly to the keel
    body = raw([_g(v) for v in verts], faces)
    bmesh.ops.recalc_face_normals(body.bm, faces=body.bm.faces[:])
    body.paint(PAPER, jit=0.07, grad=(0.86, 1.04))

    def blade(a, b, c, tip, mid=0.55, bulge=0.006):
        """A tapering folded point: triangle base a-b-c (c is the top fold) running out to a tip, with one crease ring."""
        A, Bv, C, T = (Vector(q) for q in (a, b, c, tip))
        cen = (A + Bv + C) / 3
        m = [lerp(q, T, mid) + (q - cen).normalized() * bulge * 0.3 for q in (A, Bv, C)]
        vs = [A, Bv, C] + m + [T]
        fs = [(0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5), (3, 4, 6), (4, 5, 6), (5, 3, 6)]
        p = raw([_g(v) for v in vs], fs)
        bmesh.ops.recalc_face_normals(p.bm, faces=p.bm.faces[:])
        return p

    # the neck: 0.15 long at 58 degrees, from the front of the body
    neck_tip = Vector((0, -0.006 + 0.15 * math.sin(math.radians(58)), 0.075 + 0.15 * math.cos(math.radians(58))))
    neck = blade((-0.011, -0.012, 0.07), (0.011, -0.012, 0.07), (0, 0.02, 0.05), neck_tip)
    neck.paint(PAPER * 1.03, jit=0.06, grad=(0.84, 1.05))
    # the head: a reverse fold near the tip, a short beak pointing forward and a little down
    hb = neck_tip + Vector((0, -0.028, -0.017))  # where the fold starts, back down the neck
    beak = neck_tip + Vector((0, -0.012, 0.038))
    hv = [neck_tip + Vector((0, 0.002, -0.002)), hb + Vector((-0.004, -0.005, 0.004)), hb + Vector((0.004, -0.005, 0.004)), beak, hb + Vector((0, 0.005, -0.005))]
    head = raw([_g(v) for v in hv], [(0, 1, 3), (0, 3, 2), (1, 2, 3), (0, 4, 1), (0, 2, 4), (1, 4, 2)])
    bmesh.ops.recalc_face_normals(head.bm, faces=head.bm.faces[:])
    head.paint(PAPER, jit=0.08, grad=(0.9, 1.04))
    # the tail: a touch longer, at 52 degrees, from the back
    tail_tip = (0, -0.006 + 0.16 * math.sin(math.radians(52)), -0.07 - 0.16 * math.cos(math.radians(52)))
    tail = blade((-0.011, -0.012, -0.065), (0.011, -0.012, -0.065), (0, 0.02, -0.046), tail_tip, mid=0.5)
    tail.paint(PAPER * 0.97, jit=0.06, grad=(0.84, 1.05))
    out = Part()
    out.add(body, neck, head, tail)
    return out


def _crane_wing_part():
    # one wing, root along the body ridge at x = 0 (the flight code hinges it about z), tip out at +x
    y = 0.03
    th = 0.004
    span = 0.19
    Rf, Rb = (0, y, 0.055), (0, y, -0.05)  # root chord: a real crane's wing is folded along the whole body, so it is a broad triangle
    Tp = (span, y - 0.006, -0.03)  # the tip, swept a little back and drooping a touch
    Rm = (0, y + 0.005, 0.004)  # root, at the crease
    C1 = (0.095, y + 0.008, -0.01)  # the crease on its way to the tip, the fold's slight ridge
    Lm = (0.1, y + 0.001, 0.012)  # leading edge midpoint (straight edge, swept back)
    Tm = (0.1, y - 0.001, -0.028)  # trailing edge midpoint, pulled forward of the straight line: the concave edge of a real crane's wing
    top = [Rf, Rb, Tp, Rm, C1, Lm, Tm]
    und = [(v[0], v[1] - th * (1 - v[0] / span), v[2]) for v in top]
    verts = top + und
    tf = [(0, 5, 4, 3), (5, 2, 4), (3, 4, 6, 1), (4, 2, 6)]
    faces = list(tf) + [tuple(7 + i for i in reversed(f)) for f in tf]
    # close the edges
    faces += [(0, 7, 12, 5), (5, 12, 9, 2), (2, 9, 13, 6), (6, 13, 8, 1), (1, 8, 10, 3), (3, 10, 7, 0)]
    p = raw([_g(v) for v in verts], faces)
    # the tip is one point top and bottom: merge
    bmesh.ops.remove_doubles(p.bm, verts=p.bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(p.bm, faces=p.bm.faces[:])

    def shade(co, n):
        # brighter along the central crease, a touch greyer toward the edges
        return PAPER * lerp(0.9, 1.06, smooth(0.035, 0.0, abs(-co.y - 0.004)))
    p.paint(shade, jit=0.05, grad=(1.0, 0.93), axis=0)
    return p


CRANE_REST_FLAP = math.radians(22)  # wings nearly level, the way a folded crane sits; garden.ts perches with the same angle


def crane():
    seed(71)
    body = Obj('crane_body', 'paper')
    body.add(_crane_body_part())
    body.ao(dist=0.05, floor=0.62, ground=False)
    body.finish(sharp=20)
    wing = Obj('crane_wing', 'paper')
    wing.add(_crane_wing_part())
    wing.ao(dist=0.03, floor=0.8, ground=False)
    wing.finish(sharp=20)
    seed(71)
    rest = Obj('crane_rest', 'paper')
    rest.add(_crane_body_part())
    up = CRANE_REST_FLAP
    rest.add(_crane_wing_part().tf(rot=(0, -up, 0)))  # glTF +Z rotation = Blender -Y rotation
    rest.add(_crane_wing_part().tf(scale=(-1, 1, 1)).tf(rot=(0, up, 0)))
    rest.tf(loc=(0, 0, CRANE_KEEL + 0.002))
    rest.ao(dist=0.06, floor=0.55, ground=True)
    return rest.finish(sharp=20)


# ---------------------------------------------------------------- dressing

def dressing():
    seed(81)
    R = random.Random(81)
    for name, (sx, sy, sz, n) in (('edge_stone_a', (0.2, 0.14, 0.13, 16)), ('edge_stone_b', (0.15, 0.12, 0.1, 14)), ('edge_stone_c', (0.23, 0.13, 0.11, 18))):
        o = Obj(name)
        o.add(rock(R, sx, sy, sz, n, STONES[R.randrange(4)], sink=0.3, jit=0.07))
        o.weather(moss=0.8, moss_h=0.05, moss_top=0.45, ground_h=0.1, nscale=9)
        o.ao(dist=0.1, floor=0.55)
        o.finish(sharp=16)
    for name, (sx, sy, sz) in (('pebble_a', (0.06, 0.045, 0.03)), ('pebble_b', (0.045, 0.04, 0.028))):
        o = Obj(name)
        o.add(rock(R, sx, sy, sz, 8, STONES[1], sink=0.3, jit=0.08))
        o.weather(ground_h=0.04, nscale=12)
        o.ao(dist=0.04, floor=0.6)
        o.finish(sharp=16)
    o = Obj('stepping_stone')
    out = [(0.31 * (1 + R.uniform(-0.14, 0.12)) * math.cos(k * 2 * PI / 8), 0.27 * (1 + R.uniform(-0.14, 0.12)) * math.sin(k * 2 * PI / 8)) for k in range(8)]
    o.add(prism(out, -0.01, 0.055, STONES[0], bevel=0.02, edges='top', jit=0.05, grad=(0.8, 1.05)).drop((0, 0, -1)))
    o.weather(moss=0.9, moss_h=0.03, moss_top=0.3, ground_h=0.08, nscale=8)
    o.ao(dist=0.08, floor=0.6)
    o.finish()
    for name, size, npts, lumps in (('rock_a', 0.26, 44, 1), ('rock_b', 0.46, 64, 2), ('rock_c', 0.75, 70, 3)):
        o = Obj(name)
        o.add(rock(R, size, size * 0.8, size * 0.72, npts, STONES[2], sink=0.2, cuts=4, rough=0.06, jit=0.13, grad=(0.82, 1.08)))
        for k in range(lumps - 1):
            s = size * R.uniform(0.45, 0.62)
            a = R.uniform(0, 6.28)
            o.add(rock(R, s, s * 0.85, s * 0.7, 30, STONES[R.randrange(4)], sink=0.22, cuts=3, rough=0.06, jit=0.13).tf(loc=(math.cos(a) * size * 0.85, math.sin(a) * size * 0.75, 0), rot=(0, 0, R.uniform(0, 6))))
        o.weather(moss=1.0, moss_h=size * 0.3, moss_top=0.9, top_from=size * 0.5, ground_h=size * 0.6, nscale=3.2 / size * 0.5 + 2, vnoise=0.08)
        o.ao(dist=size * 0.7, floor=0.45)
        o.finish(sharp=16)

    # floating lantern
    o = Obj('lantern_float')
    g = Obj('lantern_float_glass', 'glass')
    for i in range(4):
        o.add(box(0.075, 0.33 + R.uniform(-0.02, 0.02), 0.022, WOOD_LIGHT if i % 2 else WOOD, bevel=0.005, jit=0.08).tf(loc=(-0.12 + i * 0.08, R.uniform(-0.01, 0.01), 0.008)))
    for y in (-0.11, 0.11):
        o.add(box(0.31, 0.03, 0.014, WOOD_DARK, jit=0.06).tf(loc=(0, y, 0.025)))
    hw, z0, z1 = 0.095, 0.03, 0.27
    for k in range(4):
        a = PI / 4 + k * PI / 2
        c = (hw * 1.414 * math.cos(a), hw * 1.414 * math.sin(a))
        o.add(box(0.014, 0.014, z1 - z0 + 0.012, WOOD_DARK, base=True, jit=0.08).tf(loc=(c[0], c[1], z0)))
        a2 = a + PI / 2
        c2 = (hw * 1.414 * math.cos(a2), hw * 1.414 * math.sin(a2))
        o.add(tube([(c[0], c[1], z1), (c2[0], c2[1], z1)], 0.007, 4, WOOD_DARK, caps=False, jit=0.08))
        k_in = 0.94
        g.add(pane((c[0] * k_in, c[1] * k_in, z0), (c2[0] * k_in, c2[1] * k_in, z0), (c2[0] * k_in, c2[1] * k_in, z1 - 0.004), (c[0] * k_in, c[1] * k_in, z1 - 0.004), 2, 2))
    g.paint(glow((0, 0, 0.11), 0.11, 0.12, lo=0.55), jit=0.02, grad=(1, 1))
    o.weather(ground_h=0.02, ground_dark=0.8, vnoise=0.06)
    o.ao(dist=0.06, floor=0.55, ground=False)
    g.ao(dist=0.03, floor=0.85, ground=False)
    o.finish()
    g.finish()

    # lily pad, and one in flower
    def pad(seedv):
        Rr = random.Random(seedv)
        m = 11
        vs = [(0, 0, 0.004)]
        for j in range(m):
            a = 0.35 + j * (2 * PI - 0.7) / (m - 1)
            r = 0.23 * (1 + Rr.uniform(-0.06, 0.06))
            vs.append((r * math.cos(a), r * math.sin(a), 0.012 + Rr.uniform(0, 0.012)))
        fs = [(0, 1 + j, 2 + j) for j in range(m - 1)]
        G0, G1 = hx(0x6faa6a), hx(0x35684a)
        return raw(vs, fs, lambda co, n: lerp(G0, G1, min(1.0, co.length / 0.23) ** 1.5), jit=0.09, grad=(1, 1))
    o = Obj('lily_pad')
    o.add(pad(5))
    o.finish(sharp=60)
    o = Obj('lily_flower')
    o.add(pad(6).tf(rot=(0, 0, 2.0)))
    PET, PET2 = hx(0xf3e7ee), hx(0xe2c3d6)
    for ringi, (cnt, ln, tilt, wd) in enumerate(((7, 0.085, 0.45, 0.03), (5, 0.07, 0.95, 0.025))):
        for k in range(cnt):
            a = k * 2 * PI / cnt + ringi * 0.4
            v = [(0.008, 0, 0), (ln * 0.55, -wd, 0.012), (ln, 0, 0), (ln * 0.55, wd, 0.012)]
            pt = raw(v, [(0, 1, 2, 3), (3, 2, 1, 0)], lambda co, n: lerp(PET2, PET, min(1.0, co.x / ln)), jit=0.05, grad=(1, 1))
            pt.tf(rot=(0, -tilt, 0)).tf(rot=(0, 0, a)).tf(loc=(0.03, 0.02, 0.02))
            o.add(pt)
    o.add(lathe([(0.012, 0.0), (0.016, 0.03), (0, 0.04)], 5, hx(0xe8c45a), jit=0.06).tf(loc=(0.03, 0.02, 0.02)))
    o.finish(sharp=60)

    # pond rim: a ring of flat stones round a pond of radius 4
    o = Obj('pond_rim')
    n = 22
    a = 0.0
    spans = [R.uniform(0.75, 1.3) for _ in range(n)]
    k = 2 * PI / sum(spans)
    for i in range(n):
        da = spans[i] * k
        a0, a1 = a + 0.012, a + da - 0.012
        am = (a0 + a1) / 2
        ri = 3.97 + R.uniform(-0.05, 0.07)
        ro = 4.62 + R.uniform(-0.18, 0.16)
        pts = [(ri, a0), (ri - R.uniform(0.0, 0.06), am), (ri, a1), (ro - R.uniform(0.02, 0.1), a1 - da * 0.08), (ro + R.uniform(0, 0.08), am), (ro - R.uniform(0.02, 0.1), a0 + da * 0.08)]
        # ordered counter-clockwise: inner edge runs with the angle, so walk out, back along the outside
        outline = [(r * math.cos(t), r * math.sin(t)) for r, t in (pts[0], pts[5], pts[4], pts[3], pts[2], pts[1])]
        h = R.uniform(0.08, 0.17)
        st = prism(outline, -0.03, h, STONES[R.randrange(4)] * R.uniform(0.92, 1.08), bevel=0.03, edges='top', jit=0.05, grad=(0.78, 1.05)).drop((0, 0, -1))
        o.add(st)
        a += da
    o.weather(moss=0.9, moss_h=0.05, moss_top=0.4, ground_h=0.12, nscale=1.6, vnoise=0.08)
    o.ao(dist=0.2, floor=0.5)
    o.finish()
    # (the finger-post is in pieces_c.py now, with the other signs)


ALL = [marker_stone, marker_bench, marker_books, crane, dressing]

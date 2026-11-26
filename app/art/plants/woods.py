"""Trees for the woods around the garden, the great tree, and small ground dressing."""
import math

from mathutils import Vector

from lib import LANCE, ROUND, UP, Mesh, along, arc, hx, mix, mul, pol
from species import BARK, BARK_D, LEAF, LEAF_D, LEAF_L, SAGE, STEM, STONE, TAU, V, WHITE, birch_tree, frond

CON_D, CON, CON_L = hx('23483f'), hx('2f5f4e'), hx('5c8f72')


# ---------------------------------------------------------------- conifers
def pine_a(seed=21, q=1.0):
    """A spruce: tiers of drooping boughs with upturned tips around a dark core."""
    m = Mesh(seed, q)
    H = 7.6
    m.tube([V(0, 0, 0), V(0.03, 0.9, 0), V(0, 2.0, 0.02), V(0, H * 0.6, 0)], [0.2, 0.15, 0.13, 0.05], m.sides(6), BARK_D, BARK,
           cap=False)
    m.tube([V(0, 0, 0), V(0, 0.16, 0)], [0.3, 0.19], m.sides(6), mul(BARK_D, 0.8), BARK_D, cap=False)
    # the core, so the tree is never see-through
    m.tube([V(0, 1.5, 0), V(0, 2.6, 0), V(0, 4.6, 0), V(0, 6.6, 0), V(0, H, 0)], [0.25, 0.85, 0.6, 0.28, 0.02], m.sides(6),
           mul(CON_D, 0.75), CON_D, 0.1, 0.5, smooth=False, cap=False)
    tiers = m.n(9, 5)
    for i in range(tiers):
        t = i / (tiers - 1)
        y = 1.55 + (H - 2.2) * t
        ln = 2.25 * (1 - t) ** 0.85 + 0.38
        nb = max(4, round((7 - 3 * t) * (1 if q >= 1 else 0.75)))
        for k in range(nb):
            a = TAU * (k + 0.5 * (i % 2)) / nb + m.rnd(-0.12, 0.12)
            el = -0.3 + 0.75 * t
            l2 = ln * m.rnd(0.85, 1.08)
            c0 = m.jit(mul(CON_D, 0.85), 0.05)
            c1 = m.jit(mix(CON, CON_L, 0.45 + 0.4 * t), 0.06)
            wv = 0.12 + 0.3 * t
            # each bough is one long lozenge, folded like a roof, its tip turned up
            m.diamond(V(0, y + m.rnd(-0.1, 0.1), 0), pol(a, el), l2, l2 * 0.66, c0, c1, wv, wv + 0.3, fold=-0.42,
                      droop=-0.16 + 0.08 * t, widest=0.58, value=m.rnd(0.86, 1.12))
        if i < tiers - 1:  # a shorter, darker layer between tiers fills the gaps
            for k in range(max(3, nb - 2)):
                a = TAU * (k + 0.25) / max(3, nb - 2) + i
                l2 = ln * 0.62
                m.diamond(V(0, y + 0.32, 0), pol(a, el + 0.2), l2, l2 * 0.7, mul(CON_D, 0.75), m.jit(CON, 0.05), wv, wv + 0.2,
                          fold=-0.42, droop=-0.12, widest=0.58, value=m.rnd(0.84, 1.06))
    m.spindle(V(0, H - 0.45, 0), UP, 0.75, 0.13, CON, CON_L, 0.5, 0.6, sides=4, profile=(1.0, 0.6, 0.0))
    return m


def pad(m, c, r, flat=0.42, w=0.3, n=20):
    """A Scots-pine foliage pad: a flat cloud of needle sprays with upturned tips."""
    m.foliage(c, (r, r * flat, r * 0.9), CON_D, mix(CON, CON_L, 0.75), n=n, leaf=r * 0.62, width=0.5, w=w, w_tip=w + 0.25,
              mid=False, lo=-0.2, droop=-0.15, fold=0.4, out=0.55, smooth=False)


def pine_b(seed=22, q=1.0):
    """A Scots pine: a tall leaning red-brown trunk, bare below, with flat clouds of needles at the top."""
    m = Mesh(seed, q)
    red, red_l = hx('7a5546'), hx('a9735a')
    trunk = [V(0, 0, 0), V(0.1, 1.3, 0.04), V(0.28, 2.7, 0.0), V(0.3, 4.0, -0.1), V(0.14, 5.2, -0.12), V(0.05, 6.1, -0.05)]
    m.tube(trunk, [0.22, 0.17, 0.15, 0.12, 0.09, 0.04], m.sides(6), BARK_D, red_l, 0.0, 0.2, wpow=3)
    m.tube([V(0, 0, 0), V(0.01, 0.18, 0)], [0.33, 0.2], m.sides(6), mul(BARK_D, 0.8), BARK_D, cap=False)
    limbs = [(0.4, 3.6, 1.7, 0.35), (2.5, 4.3, 1.5, 0.45), (4.4, 4.8, 1.25, 0.5), (1.4, 5.3, 1.0, 0.6), (3.5, 5.7, 0.9, 0.7)]
    pads = [(trunk[-1] + V(0, 0.25, 0), 1.3)]
    for az, y, ln, el in limbs:
        p, d = along(trunk, y / 6.1)
        pts = arc(p, pol(az, el + 0.3), pol(az, el - 0.3), ln, 3)
        m.tube(pts, (0.07, 0.03), m.sides(5), red, red_l, 0.05, 0.25, cap=False)
        pads.append((pts[-1] + V(0, 0.12, 0), ln * 0.8))
    # a dead snag low on the trunk
    p, d = along(trunk, 0.42)
    m.tube(arc(p, pol(5.3, 0.3), pol(5.3, 0.6), 0.55, 2), (0.045, 0.012), 3, BARK_D, BARK, 0, 0)
    for c, r in pads:
        pad(m, c, r)
        if q >= 1:
            a = m.rnd(0, TAU)
            pad(m, c + V(math.cos(a) * r * 0.55, r * 0.3, math.sin(a) * r * 0.55), r * 0.62, n=9)
    return m


# ---------------------------------------------------------------- broadleaf
def broad_a(seed=23, q=1.0):
    m = Mesh(seed, q)
    trunk = [V(0, 0, 0), V(0.05, 0.8, 0.02), V(-0.04, 1.7, 0.0), V(0.0, 2.4, 0.03)]
    m.tube(trunk, [0.26, 0.2, 0.18, 0.16], m.sides(7), BARK_D, BARK, cap=False)
    m.tube([V(0, 0, 0), V(0.01, 0.22, 0)], [0.42, 0.26], m.sides(7), mul(BARK_D, 0.8), BARK_D, cap=False)
    limbs = [(0.5, 1.9, 0.75), (2.0, 2.1, 0.85), (3.6, 1.8, 0.7), (5.1, 2.0, 0.95), (1.2, 2.3, 1.3)]
    clumps = []
    for i, (az, ln, el) in enumerate(limbs):
        pts = arc(trunk[-1] - V(0, 0.15 * (i % 2), 0), pol(az, el + 0.3), pol(az, el - 0.25), ln, 4)
        m.tube(pts, (0.12, 0.035), m.sides(5), BARK, mix(BARK, LEAF_D, 0.25), 0.0, 0.25, cap=False)
        clumps.append((pts[-1] + V(0, 0.25, 0), m.rnd(1.05, 1.3)))
        if q >= 1:
            p, d = along(pts, 0.6)
            sub = arc(p, pol(az + 1.1, el), pol(az + 1.1, el - 0.3), ln * 0.55, 2)
            m.tube(sub, (0.05, 0.02), 3, BARK, mix(BARK, LEAF_D, 0.25), 0.1, 0.25, cap=False)
            clumps.append((sub[-1] + V(0, 0.2, 0), m.rnd(0.75, 0.9)))
    clumps.append((V(0, 4.9, 0), 1.25))
    for c, r in clumps:
        m.foliage(c, (r, r * 0.72, r), LEAF_D, mix(LEAF, LEAF_L, 0.6), n=20, leaf=r * 0.66, width=0.62, w=0.28, w_tip=0.48,
                  shape=ROUND, lo=-0.45)
    return m


def tree_birch(seed=24, q=1.0):
    m = Mesh(seed, q)
    birch_tree(m, 8.0, 1.8, 10 if q >= 1 else 6, 0.42, 26, trunk_r=0.13, twigs=2, segs=6, sides=5, marks=5, bsegs=3, t0=0.36,
               tsegs=1)
    return m


def great_tree(seed=25, q=1.0):
    """The old tree at the heart of a grove: wide, low-limbed, roots above the ground."""
    m = Mesh(seed, q)
    bark_l = hx('8a7361')
    moss = hx('5f8a5a')
    trunk = [V(0, 0, 0), V(0.05, 0.7, 0.03), V(-0.06, 1.5, 0.0), V(0.03, 2.3, -0.05), V(0.0, 2.9, 0.0)]
    m.tube(trunk, [0.95, 0.72, 0.64, 0.62, 0.66], m.sides(9), mul(BARK_D, 0.9), BARK, cap=False)
    # roots: they leave the trunk, run along the ground and dive
    nr = m.n(7, 5)
    for i in range(nr):
        a = TAU * i / nr + m.rnd(-0.2, 0.2)
        ln = m.rnd(1.5, 2.4)
        o = pol(a, 0)
        pts = [o * 0.55 + UP * 0.75, o * 0.95 + UP * 0.3, o * (0.95 + ln * 0.4) + UP * 0.14,
               o * (0.95 + ln * 0.75) + pol(a + 1.57, 0) * m.rnd(-0.3, 0.3) + UP * 0.05, o * (0.95 + ln) - UP * 0.12]
        m.tube(pts, [0.3, 0.26, 0.17, 0.11, 0.05], m.sides(5), BARK_D, mix(BARK, moss, 0.35), cap=False)
    # a hollow, and moss on the north side
    m.blob(V(0.0, 1.05, 0.66), (0.2, 0.3, 0.1), hx('241d22'), hx('1b161b'), sub=1, noise=0.1, w=0.0)
    for (a, y, r) in ((3.4, 0.5, 0.3), (2.9, 1.3, 0.24), (3.9, 0.95, 0.2)):
        m.blob(V(math.cos(a) * 0.68, y, math.sin(a) * 0.68), (r, r * 1.2, r * 0.5), hx('7fb06a'), moss, sub=1, noise=0.25, w=0.0)
    limbs = [(0.3, 2.9, 0.6), (1.5, 2.6, 0.75), (2.7, 3.0, 0.55), (4.0, 2.7, 0.7), (5.2, 2.9, 0.5), (0.9, 3.0, 1.25)]
    clumps = []
    for i, (az, ln, el) in enumerate(limbs):
        pts = arc(trunk[-1] - V(0, 0.3 * (i % 2), 0), pol(az, el + 0.35), pol(az, el - 0.4), ln, 5)
        m.tube(pts, (0.36, 0.1), m.sides(6), BARK, bark_l, 0.0, 0.2, wpow=2, cap=False)
        clumps.append((pts[-1] + V(0, 0.4, 0), m.rnd(1.45, 1.7)))
        for k, (da, tt) in enumerate(((0.9, 0.5), (-0.8, 0.72))):
            p, d = along(pts, tt)
            sub = arc(p, pol(az + da, el + 0.3), pol(az + da, el - 0.1), ln * 0.55, 3)
            m.tube(sub, (0.16, 0.05), m.sides(5), BARK, bark_l, 0.08, 0.22, cap=False)
            clumps.append((sub[-1] + V(0, 0.35, 0), m.rnd(1.1, 1.35)))
    clumps.append((V(0.2, 7.5, 0.0), 1.8))
    clumps.append((V(-0.9, 6.6, 1.0), 1.6))
    clumps.append((V(1.0, 6.5, -1.1), 1.6))
    for c, r in clumps:
        m.foliage(c, (r, r * 0.66, r), LEAF_D, mix(LEAF, LEAF_L, 0.6), n=26, leaf=r * 0.62, width=0.6, w=0.25, w_tip=0.45,
                  shape=ROUND, lo=-0.45)
    return m


# ---------------------------------------------------------------- far silhouettes (lod2)
def _cone(m, y0, y1, r, sides, c0, c1, w, rot=0.0):
    vs = [V(0, y1, 0)] + [V(math.cos(TAU * i / sides + rot) * r, y0, math.sin(TAU * i / sides + rot) * r) for i in range(sides)]
    m.add(vs, [c1] + [c0] * sides, [w] * (sides + 1), [(0, 1 + (i + 1) % sides, 1 + i) for i in range(sides)], False)


def _trunk(m, h, r, col):
    m.tube([V(0, 0, 0), V(0, h, 0)], (r, r * 0.7), 3, mul(col, 0.8), col, cap=False)


def lod2_pine_a():
    m = Mesh(1)
    _trunk(m, 1.8, 0.2, BARK_D)
    _cone(m, 1.5, 5.2, 2.3, 5, CON_D, CON, 0.2)
    _cone(m, 3.6, 7.6, 1.5, 5, CON_D, mix(CON, CON_L, 0.5), 0.35, 0.6)
    return m


def lod2_pine_b():
    m = Mesh(2)
    m.tube([V(0, 0, 0), V(0.12, 5.8, -0.05)], (0.2, 0.08), 3, BARK_D, hx('a9735a'), cap=False)
    m.blob(V(0.1, 6.0, 0), (1.9, 0.75, 1.7), mix(CON, CON_L, 0.5), CON_D, sub=0, noise=0.2, w=0.3)
    _cone(m, 4.3, 4.95, 1.2, 5, CON_D, mix(CON, CON_L, 0.5), 0.3)
    for i in range(len(m.v) - 6, len(m.v)):
        m.v[i] += V(0.95, 0, 0.5)
    return m


def lod2_broad_a():
    m = Mesh(3)
    _trunk(m, 2.6, 0.24, BARK)
    m.blob(V(0, 4.1, 0), (2.7, 2.0, 2.6), mix(LEAF, LEAF_L, 0.4), mul(LEAF_D, 0.75), sub=0, noise=0.2, w=0.3)
    return m


def lod2_birch():
    m = Mesh(4)
    _trunk(m, 5.5, 0.13, hx('e9e6dc'))
    m.blob(V(0, 5.6, 0), (1.9, 2.6, 1.9), hx('c3dba0'), hx('6f9f62'), sub=0, noise=0.25, w=0.4)
    return m


# ---------------------------------------------------------------- ground dressing
def bush_a(seed=31, q=1.0):
    m = Mesh(seed, q)
    for c, r in ((V(0, 0.27, 0), (0.52, 0.4, 0.48)), (V(0.38, 0.2, 0.22), (0.34, 0.3, 0.32))):
        m.foliage(c, r, LEAF_D, mix(LEAF, LEAF_L, 0.6), n=20, leaf=0.23, width=0.58, w=0.2, w_tip=0.45, lo=-0.45)
    return m


def bush_b(seed=32, q=1.0):
    """A fountain of long arching leaves with a few pale seed heads."""
    m = Mesh(seed, q)
    n = m.n(26, 10)
    for i in range(n):
        a = i * 2.399
        el = 1.25 - 0.9 * ((i * 0.618) % 1)
        ln = m.rnd(0.55, 0.85)
        m.leaf(V(math.cos(a) * 0.05, 0, math.sin(a) * 0.05), pol(a, el), ln, 0.09, mul(LEAF_D, 0.8),
               m.jit(mix(LEAF, SAGE, 0.5), 0.06), 0.0, 0.75, fold=0.35, droop=0.55, segs=3, mid=True)
    for i in range(m.n(4, 2)):
        a = i * 1.7 + 0.4
        pts = arc(V(0, 0, 0), pol(a, 1.4), pol(a, 1.0), 0.95, 2)
        m.tube(pts, 0.008, 3, SAGE, hx('c9c29a'), 0.0, 0.8, cap=False)
        m.spindle(pts[-1], pol(a, 0.9), 0.16, 0.025, hx('c9c29a'), hx('efe6c4'), 0.8, 0.95, sides=3, profile=(0.5, 1.0, 0.0))
    return m


def grass_tuft(seed, blades, h, segs, width=0.035, pale=0.0):
    def make(_seed=seed, q=1.0):
        m = Mesh(_seed, q)
        c0 = mul(LEAF_D, 0.85)
        for i in range(blades):
            a = i * 2.399 + m.rnd(-0.3, 0.3)
            lean = m.rnd(0.03, 0.3)
            c1 = m.jit(mix(LEAF_L, hx('c9d79a'), pale + m.rnd(0, 0.3)), 0.06)
            m.blade(V(math.cos(a) * 0.025, 0, math.sin(a) * 0.025), a, lean, h * m.rnd(0.65, 1.1), width, c0, c1, 0.9, segs=segs,
                    curve=m.rnd(0.3, 0.8))
        return m
    return make


def fern_small(seed=36, q=1.0):
    m = Mesh(seed, q)
    for i in range(5):
        az = TAU * i / 5 + m.rnd(-0.2, 0.2)
        frond(m, V(0, 0, 0), az, m.rnd(0.36, 0.46), el0=1.3, el1=-0.3, pinn=5, scale=0.7)
    return m


def flower_small(seed, petal, heart):
    def make(_seed=seed, q=1.0):
        m = Mesh(_seed, q)
        for i in range(4):
            a = i * 1.7 + 0.3
            r = 0.03 + 0.05 * (i > 0)
            h = m.rnd(0.14, 0.24)
            base = V(math.cos(a) * r, 0, math.sin(a) * r)
            top = base + V(math.cos(a) * 0.04, h, math.sin(a) * 0.04)
            side = pol(a + 1.57, 0) * 0.006
            m.add([base - side, base + side, top], [mul(STEM, 0.8), mul(STEM, 0.8), STEM], [0, 0, 0.8], [(0, 1, 2)], False)
            nrm = (UP + pol(a, 0) * 0.5).normalized()
            pts = [(math.cos(TAU * k / 5), math.sin(TAU * k / 5)) for k in range(5)]
            m.fan(top, nrm, pts, 0.042, heart, m.jit(petal, 0.04), w=0.85, lift=-0.3)
        for i in range(3):
            m.blade(V(0, 0, 0), i * 2.1 + 1, 0.5, 0.13, 0.04, LEAF_D, LEAF, 0.6, segs=2, curve=0.8)
        return m
    return make


def leaf_litter(seed=39, q=1.0):
    m = Mesh(seed, q)
    cols = [hx('c9953f'), hx('a5522e'), hx('b8742f'), hx('8a5a3a'), hx('d4a94e'), hx('9c4a32')]
    for i in range(6):
        a = i * 2.399
        d = 0.08 + 0.26 * ((i * 0.618) % 1)
        p = V(math.cos(a) * d, 0.012, math.sin(a) * d)
        dr = pol(m.rnd(0, TAU), m.rnd(0.02, 0.12))
        c = cols[i]
        m.leaf(p, dr, m.rnd(0.09, 0.13), 0.07, mul(c, 0.7), m.jit(c, 0.05), 0.0, 0.0, fold=0.3, droop=m.rnd(-0.1, 0.25), segs=3,
               mid=True, shape=LANCE, cmid=mul(c, 0.8))
    return m


def mushrooms(seed=40, q=1.0):
    m = Mesh(seed, q)
    cap_c, cap_l, stalk = hx('b9825a'), hx('ecd9b4'), hx('efe6d2')
    for x, z, h, r, tilt in ((0.0, 0.0, 0.12, 0.062, 0.1), (0.09, 0.04, 0.075, 0.042, -0.25), (-0.05, 0.08, 0.05, 0.03, 0.3)):
        base = V(x, 0, z)
        top = base + V(tilt * h, h, 0)
        m.tube([base, (base + top) / 2 + V(0.004, 0, 0), top], [r * 0.3, r * 0.22, r * 0.2], 5, mul(stalk, 0.75), stalk, cap=False)
        ax = (top - base).normalized()
        # cap: a dome with a pale rim; the dark gills show from below
        pts = [top - ax * r * 0.12, top + ax * r * 0.25, top + ax * r * 0.62, top + ax * r * 0.75]
        m.tube(pts, [r, r * 0.9, r * 0.5, r * 0.04], 7, cap_l, cap_c, cap=False)
        m.star(top - ax * r * 0.1, ax, r * 0.97, hx('8a6a52'), hx('c9ad8a'), w=0.0, points=7, inner=0.92, cup=0.5)
    return m


def reed(seed=41, q=1.0):
    m = Mesh(seed, q)
    g0, g1 = hx('4f7a55'), hx('a9c48a')
    for i in range(12):
        a = i * 2.399
        r = 0.04 + 0.1 * ((i * 0.618) % 1)
        m.blade(V(math.cos(a) * r, 0, math.sin(a) * r), a + m.rnd(-0.4, 0.4), m.rnd(0.02, 0.2), m.rnd(0.7, 1.25), 0.05, mul(g0, 0.8),
                m.jit(g1, 0.06), 0.85, segs=4, curve=m.rnd(0.25, 0.75))
    for i, (a, h) in enumerate(((0.5, 1.25), (2.6, 1.05), (4.4, 1.15), (1.6, 0.9))):
        base = V(math.cos(a) * 0.07, 0, math.sin(a) * 0.07)
        pts = arc(base, pol(a, 1.5), pol(a, 1.35), h, 3)
        m.tube(pts, 0.009, 3, g0, hx('8a9a6a'), 0.0, 0.7, cap=False, wpow=1.5)
        p, d = along(pts, 0.78)
        m.spindle(p, d, 0.2, 0.028, hx('5a3d2e'), hx('8a5f45'), 0.6, 0.7, sides=5, profile=(0.5, 1.0, 1.0, 1.0, 0.45))
    return m


WOODS = {
    'tree_pine_a': pine_a, 'tree_pine_b': pine_b, 'tree_broad_a': broad_a, 'tree_birch': tree_birch,
}
LOD2 = {'tree_pine_a': lod2_pine_a, 'tree_pine_b': lod2_pine_b, 'tree_broad_a': lod2_broad_a, 'tree_birch': lod2_birch}
GREAT = {'great_tree': great_tree}
DRESSING = {
    'bush_a': bush_a, 'bush_b': bush_b,
    'grass_tuft_a': grass_tuft(33, 7, 0.36, 3), 'grass_tuft_b': grass_tuft(34, 9, 0.52, 3, 0.04),
    'grass_tuft_c': grass_tuft(35, 6, 0.3, 2, 0.045, pale=0.3),
    'fern_small': fern_small,
    'flower_small_a': flower_small(37, hx('f3ecd8'), hx('f2c861')),
    'flower_small_b': flower_small(38, hx('a58bd6'), hx('f1e3a0')),
    'leaf_litter': leaf_litter, 'mushrooms': mushrooms, 'reed': reed,
}

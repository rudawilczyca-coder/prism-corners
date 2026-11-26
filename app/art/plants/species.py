"""The twelve corner plants. Each function returns a lib.Mesh; q < 1 builds the thinner LOD."""
import math

from mathutils import Vector

from lib import LANCE, ROUND, UP, Mesh, along, arc, hx, mix, mul, pol

TAU = math.pi * 2
LEAF = hx('5f9a63')
LEAF_D = hx('3d7350')
LEAF_L = hx('8dbf7c')
SAGE = hx('6f8f73')
STEM = hx('6c8f63')
BARK = hx('6b5648')
BARK_D = hx('4a3c36')
STONE = hx('8a8598')
STONE_L = hx('a6a2b4')
WHITE = hx('f6f1e4')


def V(x, y, z):
    return Vector((x, y, z))


# ---------------------------------------------------------------- fern
def frond(m, base, az, length, el0=1.2, el1=-0.5, pinn=9, wmax=0.8, scale=1.0):
    pts = arc(base, pol(az, el0), pol(az, el1), length, 6)
    m.tube(pts, (0.011 * scale, 0.003 * scale), 3, mul(LEAF_D, 0.8), LEAF, 0.0, wmax, cap=False, wpow=1.5)
    side = Vector((-math.sin(az), 0, math.cos(az)))
    n = m.n(pinn, 4)
    for i in range(n):
        t = 0.14 + 0.83 * i / (n - 1)
        p, d = along(pts, t)
        ln = length * 0.3 * math.sin(math.pi * (0.12 + 0.85 * t) ** 0.75) + 0.02
        wv = wmax * t ** 1.5
        nrm = side.cross(d).normalized()
        c0 = mix(LEAF_D, LEAF, t * 0.7)
        c1 = mix(LEAF, LEAF_L, 0.35 + 0.65 * t)
        for sg in (-1, 1):
            dd = (side * sg + d * 0.55 - nrm * 0.25).normalized()
            m.leaf(p, dd, ln, ln * 0.42, m.jit(c0), m.jit(c1), wv, min(1, wv + 0.12), up=nrm, fold=0.0,
                   droop=0.25, segs=2, mid=False)
    p, d = along(pts, 0.999)
    m.leaf(pts[-1], d, length * 0.1, length * 0.05, LEAF, LEAF_L, wmax, wmax, segs=2, mid=False)


def fern(seed=1, q=1.0):
    m = Mesh(seed, q)
    n = m.n(9, 5)
    for i in range(n):
        az = TAU * i / n + m.rnd(-0.25, 0.25)
        inner = i % 3 == 2
        ln = m.rnd(0.6, 0.72) if inner else m.rnd(0.8, 0.98)
        frond(m, V(math.cos(az) * 0.03, 0, math.sin(az) * 0.03), az, ln, el0=1.45 if inner else 1.3,
              el1=0.25 if inner else -0.5, pinn=9 if q >= 1 else 12)
    # two young fiddleheads, still curled
    if q >= 1:
        for k in range(2):
            az = 1.0 + k * 2.6
            pts = []
            for j in range(9):
                t = j / 8
                h = 0.34 * min(1, t * 1.6)
                curl = max(0, t - 0.6) / 0.4
                ang = curl * 4.2
                r = 0.035 * (1 - curl * 0.55)
                c = V(math.cos(az) * 0.06, 0, math.sin(az) * 0.06) + UP * h
                pts.append(c + pol(az, 0) * (r * math.sin(ang)) + UP * (r * (1 - math.cos(ang))) if curl > 0 else c)
            m.tube(pts, (0.012, 0.008), 3, LEAF_D, LEAF_L, 0, 0.4)
    return m


# ---------------------------------------------------------------- foxglove
def foxglove(seed=2, q=1.0):
    m = Mesh(seed, q)
    pink, pink_d, pale = hx('d58bb8'), hx('c377a6'), hx('f3d3e6')
    spires = [(0.0, 0.0, 1.42, 0.3), (0.2, 0.12, 1.08, 1.9), (-0.16, 0.19, 0.84, 3.6)]
    for si, (x, z, h, face) in enumerate(spires):
        lean = pol(face + 0.4, 0) * 0.07
        pts = [V(x, 0, z) + lean * (t * t) * h + UP * (h * t) for t in (0, 0.25, 0.5, 0.75, 1.0)]
        m.tube(pts, (0.02, 0.006), 4, mul(STEM, 0.8), mix(STEM, pink_d, 0.3), 0.0, 0.75, wpow=1.6)
        nb = m.n(int(6 + h * 4.5), 4)
        for i in range(nb):
            t = 0.42 + 0.5 * i / (nb - 1)
            p, d = along(pts, t)
            a = face + ((i % 3) - 1) * 0.62 + m.rnd(-0.1, 0.1)
            size = (1.0 - 0.55 * i / (nb - 1)) * (0.9 + 0.2 * (h / 1.4)) * m.fat ** 0.7
            axis = pol(a, -0.55)
            b0 = p + pol(a, 0) * 0.012
            ln = 0.105 * size
            col = m.jit(pink if i % 2 else pink_d, 0.05)
            wv = 0.75 * t ** 1.6
            # the bell: narrow at the stem, flaring to a pale mouth
            m.ao_floor = 0.8
            m.tube([b0, b0 + axis * ln * 0.45, b0 + axis * ln], [0.012 * size, 0.03 * size, 0.04 * size], 4,
                   mul(col, 0.85), mix(col, pale, 0.75), wv, wv + 0.1, cap=False)
            m.ao_floor = 0.0
        # closed buds up to the tip
        for i in range(m.n(4, 2)):
            t = 0.93 + 0.07 * i / 3
            p, d = along(pts, t)
            a = face + (i % 2 - 0.5) * 1.0
            m.spindle(p, pol(a, -0.1 + 0.4 * i / 3), 0.04 - i * 0.006, 0.013, mix(STEM, pink_d, 0.5), pink, 0.75, 0.8, sides=3)
        # a few leaves up the stem
        for i in range(m.n(3, 2)):
            t = 0.1 + 0.11 * i
            p, d = along(pts, t)
            a = face + 2.2 + i * 2.1
            m.leaf(p, pol(a, 0.45), 0.2 - i * 0.03, 0.08, LEAF_D, LEAF, 0.02, 0.3, fold=0.3, droop=0.35, segs=3)
    # basal rosette: big soft grey-green leaves
    n = m.n(8, 5)
    for i in range(n):
        a = TAU * i / n + m.rnd(-0.2, 0.2)
        m.leaf(V(math.cos(a) * 0.04 + 0.03, 0.01, math.sin(a) * 0.04 + 0.08), pol(a, 0.32), m.rnd(0.26, 0.36), 0.14,
               m.jit(LEAF_D), m.jit(mix(LEAF, SAGE, 0.4)), 0.0, 0.25, fold=0.3, droop=0.42, segs=3)
    return m


# ---------------------------------------------------------------- rowan
def pinnate(m, base, d, length, c0, c1, w, pairs=4, up=UP, leaflet=0.3):
    """A compound leaf: leaflets in pairs along a thin rib, one at the tip."""
    d = Vector(d).normalized()
    side = d.cross(Vector(up))
    if side.length < 1e-4:
        side = Vector((1, 0, 0))
    side.normalize()
    nrm = side.cross(d).normalized()
    pairs = m.n(pairs, 2)
    for i in range(pairs):
        t = (i + 0.6) / (pairs + 0.6)
        p = base + d * (length * t) - nrm * (0.25 * length * t * t)
        for sg in (-1, 1):
            dd = (side * sg + d * 0.5 - nrm * 0.2).normalized()
            m.leaf(p, dd, length * leaflet, length * leaflet * 0.45, c0, c1, w, min(1, w + 0.15), up=nrm, fold=0.0, droop=0.3,
                   segs=2, mid=False)
    p = base + d * length - nrm * (0.25 * length)
    m.leaf(base + d * (length * 0.75) - nrm * (0.14 * length), d, length * 0.42, length * leaflet * 0.5, c0, c1, w,
           min(1, w + 0.15), up=nrm, fold=0.0, droop=0.3, segs=2, mid=False)


def berries(m, center, n, r, col, w):
    for i in range(n):
        a = TAU * i / n + m.rnd(0, 1)
        k = 0.0 if i == 0 else 1.0
        p = Vector(center) + V(math.cos(a) * r * 1.5 * k, m.rnd(-r, r * 0.3) - r * (1 - k), math.sin(a) * r * 1.5 * k)
        m.gem(p, r * (1.15 if i == 0 else 1.0), mix(col, hx('ffb09a'), 0.4), mul(col, 0.7), w)


def rowan(seed=3, q=1.0):
    m = Mesh(seed, q)
    red = hx('e0564f')
    trunk = [V(0, 0, 0), V(0.03, 0.5, 0.02), V(-0.04, 1.0, 0.0), V(0.02, 1.45, -0.03)]
    m.tube(trunk, [0.085, 0.07, 0.06, 0.05], m.sides(6), BARK_D, BARK, cap=False)
    m.tube([V(0, 0.0, 0), V(0, 0.07, 0)], [0.13, 0.085], m.sides(6), mul(BARK_D, 0.85), BARK_D, cap=False)
    limbs = [(0.3, 0.95, 1.25), (2.3, 1.05, 1.15), (4.3, 0.85, 1.3), (1.2, 0.45, 1.5), (5.4, 0.6, 1.0)]
    heads = []
    for i, (az, out, ln) in enumerate(limbs):
        start = trunk[3] if i < 4 else trunk[2]
        pts = arc(start, pol(az, 1.1), pol(az, 0.35 if out > 0.8 else 0.9), ln, 4)
        m.tube(pts, (0.045, 0.014), m.sides(5), BARK, mix(BARK, LEAF_D, 0.3), 0.0, 0.3, cap=False)
        heads.append(pts[-1])
        if False:
            p, d = along(pts, 0.55)
            tw = arc(p, pol(az + 1.3, 0.8), pol(az + 1.3, 0.2), ln * 0.5, 3)
            m.tube(tw, (0.02, 0.008), 3, BARK, mix(BARK, LEAF_D, 0.3), 0.1, 0.35, cap=False)
            heads.append(tw[-1])
    for i, h in enumerate(heads):
        r = m.rnd(0.58, 0.72)
        c = h + V(0, 0.1, 0)
        m.foliage(c, (r, r * 0.62, r), LEAF_D, mix(LEAF, LEAF_L, 0.5), n=24, leaf=r * 0.6, width=0.5, w=0.3, w_tip=0.5)
        # compound leaves spraying out of each mass: the rowan's signature
        nl = m.n(6, 3)
        for k in range(nl):
            a = TAU * k / nl + m.rnd(-0.3, 0.3)
            d = pol(a, m.rnd(-0.3, 0.4))
            b2 = c + Vector((d.x * r * 0.75, d.y * r * 0.45, d.z * r * 0.75))
            pinnate(m, b2, d, m.rnd(0.42, 0.54), m.jit(LEAF_D), m.jit(mix(LEAF, LEAF_L, 0.7)), 0.45, pairs=3)
        # berry clusters hanging under the leaves
        for k in range(2 if q >= 1 else 1):
            a = i * 1.9 + k * 2.7
            b2 = c + V(math.cos(a) * r * 0.8, -r * 0.4, math.sin(a) * r * 0.8)
            berries(m, b2, 4 if q >= 1 else 3, 0.045 * m.fat, red, 0.4)
    return m


# ---------------------------------------------------------------- moss
def moss(seed=4, q=1.0):
    m = Mesh(seed, q)
    R = (0.34, 0.21, 0.27)
    C = V(0, 0.17, 0)
    m.blob(C, R, STONE_L, mul(STONE, 0.75), sub=1, noise=0.24, w=0.0, smooth=False, flat_bottom=0.5)
    m.blob(V(0.33, 0.07, 0.2), (0.14, 0.09, 0.12), STONE_L, mul(STONE, 0.7), sub=0, noise=0.25, w=0.0, smooth=False,
           flat_bottom=0.5)
    moss_d, moss_l, moss_y = hx('3f6f47'), hx('7fb06a'), hx('b5cf7d')
    spots = [(0.3, 1.2, 0.2), (2.0, 0.9, 0.17), (3.6, 1.15, 0.19), (5.0, 0.7, 0.15), (1.1, 0.45, 0.13), (4.3, 0.35, 0.12),
             (2.9, 0.25, 0.1)]
    tops = []
    for i, (az, el, r) in enumerate(spots[:m.n(7, 4)]):
        u = pol(az, el)
        p = C + Vector((u.x * R[0], u.y * R[1], u.z * R[2])) * 0.95
        m.blob(p, (r, r * 0.55, r), m.jit(mix(moss_l, moss_y, 0.3), 0.05), m.jit(moss_d, 0.05), sub=1, noise=0.2, w=0.0,
               flat_bottom=0.3)
        tops.append((p, r))
    # moss creeping onto the ground
    for az, d, r in ((0.8, 0.36, 0.11), (3.9, 0.4, 0.13), (5.6, 0.3, 0.09)):
        m.blob(V(math.cos(az) * d, 0.015, math.sin(az) * d), (r, r * 0.35, r * 0.8), moss_l, moss_d, sub=0, noise=0.2, w=0.0,
               flat_bottom=0.6)
    # sporophytes: hair-thin stalks with a tiny capsule
    k = 0
    for p, r in tops[:3]:
        for j in range(m.n(3, 1)):
            a = k * 2.4
            k += 1
            b = p + V(math.cos(a) * r * 0.45, r * 0.45, math.sin(a) * r * 0.45)
            h = m.rnd(0.05, 0.09)
            tip = b + V(math.cos(a) * 0.012, h, math.sin(a) * 0.012)
            m.tube([b, tip], (0.003 * m.fat, 0.002 * m.fat), 3, hx('8a6a4a'), hx('b98a5e'), 0.0, 0.7, cap=False)
            m.spindle(tip, pol(a, 0.9), 0.02, 0.006 * m.fat, hx('b98a5e'), hx('d9c08a'), 0.7, 0.8, sides=3, profile=(0.6, 1.0, 0.0))
    # a few blades of grass against the stone
    for a in (0.2, 2.6, 4.6, 5.9):
        for j in range(2):
            m.blade(V(math.cos(a) * 0.36, 0, math.sin(a) * 0.31), a + j * 0.8 - 0.4, 0.15, m.rnd(0.14, 0.22), 0.022, LEAF_D,
                    LEAF_L, 0.8, segs=2, curve=0.7)
    return m


# ---------------------------------------------------------------- lavender
def lavender(seed=5, q=1.0):
    m = Mesh(seed, q)
    lav, lav_d, lav_l = hx('a58bd6'), hx('8f74c7'), hx('c9b8ea')
    silver = mix(SAGE, hx('b9c9b4'), 0.6)
    # a dome of narrow silver-green leaves
    m.foliage(V(0, 0.1, 0), (0.26, 0.2, 0.26), mul(SAGE, 0.8), silver, n=40, leaf=0.2, width=0.22, w=0.05, w_tip=0.35,
              lo=-0.35, droop=0.15, fold=0.25, out=0.55)
    n = m.n(24, 9)
    for i in range(n):
        rr = math.sqrt((i + 0.5) / n)
        az = i * 2.399 + m.rnd(-0.1, 0.1)
        lean = 0.06 + 0.62 * rr + m.rnd(-0.06, 0.06)
        ln = 0.4 - 0.1 * rr + m.rnd(-0.03, 0.05)
        base = V(math.cos(az) * 0.17 * rr, 0.2 + 0.1 * (1 - rr), math.sin(az) * 0.17 * rr)
        pts = arc(base, pol(az, math.pi / 2 - lean), pol(az, math.pi / 2 - lean * 0.6), ln, 2)
        m.tube(pts, (0.007 * m.fat, 0.005 * m.fat), 3, mul(SAGE, 0.8), mix(SAGE, lav_d, 0.25), 0.1, 0.7, cap=False)
        d = (pts[-1] - pts[-2]).normalized()
        c = lav if i % 2 else lav_d
        m.spindle(pts[-1], d, m.rnd(0.13, 0.18), 0.021 * m.fat, m.jit(mul(c, 0.8), 0.04), m.jit(lav_l, 0.04), 0.7, 0.95,
                  sides=4, profile=(0.45, 1.0, 0.8, 0.0) if q >= 1 else (0.5, 1.0, 0.0), cmid=c)
    return m


# ---------------------------------------------------------------- birch sapling
def birch_tree(m, height, crown_r, n_branch, leaf_len, leaves_per, trunk_r=0.05, twigs=2, segs=8, sides=6, marks=9,
               bsegs=4, t0=0.3, tsegs=2):
    white, mark = hx('e9e6dc'), hx('3b3644')
    green, green_l, green_d = hx('9cc47f'), hx('c3dba0'), hx('6f9f62')
    trunk = [V(math.sin(i * 1.7) * 0.035 * height / 3, height * 0.96 * i / segs, math.cos(i * 2.3) * 0.03 * height / 3)
             for i in range(segs + 1)]
    trunk[0] = V(0, 0, 0)
    radii = [trunk_r * (1 - 0.82 * i / segs) for i in range(segs + 1)]
    m.tube(trunk, radii, m.sides(sides), mul(white, 0.86), white, 0.0, 0.25, wpow=2.5)
    m.tube([V(0, 0, 0), V(0, trunk_r * 1.4, 0)], [trunk_r * 1.7, trunk_r * 1.02], m.sides(sides), mul(mark, 1.2),
           mul(white, 0.8), cap=False)
    # lenticels: short dark bands, a little proud of the bark
    nm = m.n(marks, 4)
    for i in range(nm):
        t = 0.05 + 0.6 * i / (nm - 1) + m.rnd(-0.02, 0.02)
        p, d = along(trunk, t)
        r = trunk_r * (1 - 0.82 * t) * 1.07
        a0 = i * 2.1
        hh = trunk_r * m.rnd(0.2, 0.45)
        span = m.rnd(1.0, 2.0)
        vs, cs = [], []
        for j in range(4):
            a = a0 + span * j / 3
            for dy in (-hh, hh):
                k = 1.0 if 0 < j < 3 else 0.97
                vs.append(p + V(math.cos(a) * r * k, dy * (1.0 if 0 < j < 3 else 0.3), math.sin(a) * r * k))
                cs.append(mark)
        m.add(vs, cs, [0] * 8, [(0, 1, 3, 2), (2, 3, 5, 4), (4, 5, 7, 6)], True)
    for i in range(n_branch):
        f = i / (n_branch - 1)
        t = t0 + (0.96 - t0) * f
        p, d = along(trunk, t)
        az = i * 2.399 + 0.5
        ln = crown_r * (1.15 - 0.7 * f) * m.rnd(0.85, 1.1)
        pts = arc(p, pol(az, 0.95), pol(az, -0.85), ln * 1.5, bsegs)
        wb = 0.25 * t ** 2.5
        m.tube(pts, (trunk_r * 0.3 * (1.2 - t), trunk_r * 0.06), 3, mix(white, mark, 0.55), mix(mark, green_d, 0.4), wb, 0.6,
               cap=False)
        hang = []
        for k in range(twigs):
            tt = 0.45 + 0.5 * k / max(1, twigs - 1)
            bp, bd = along(pts, tt)
            tw = arc(bp, pol(az + (k - 0.5) * 1.6, -0.3), V(0, -1, 0), ln * m.rnd(0.45, 0.65), tsegs)
            m.tube(tw, (0.006 * height / 3 * m.fat, 0.003 * height / 3 * m.fat), 3, mix(mark, green_d, 0.4), green_d,
                   0.3 + 0.3 * tt, 0.85, cap=False)
            hang.append(tw)
        nl = m.n(leaves_per, 4)
        for k in range(nl):
            if k % 2 == 0:
                bp, bd = along(pts, 0.25 + 0.75 * m.rnd())
                wv = 0.55
            else:
                tw = hang[k % len(hang)]
                bp, bd = along(tw, m.rnd(0.05, 1.0))
                wv = 0.85
            a = m.rnd(0, TAU)
            d = (pol(a, m.rnd(-1.2, -0.2)) + bd * 0.3).normalized()
            c1 = m.jit(mix(green, green_l, m.rnd()), 0.06)
            ll = leaf_len * m.rnd(0.85, 1.25)
            m.diamond(bp, d, ll, ll * 0.74, m.jit(green_d, 0.05), c1, wv, min(1, wv + 0.15), up=pol(a + 1.5, 0.3),
                      fold=0.5, droop=0.1, widest=0.42)
    top = trunk[-1]
    for k in range(m.n(14, 6)):
        a = k * 2.399
        d = pol(a, 0.9 - 1.5 * ((k * 0.618) % 1))
        m.diamond(top - UP * (0.12 * crown_r * (k % 4)), d, leaf_len * 1.15, leaf_len * 0.85, m.jit(green_d, 0.05), m.jit(green_l, 0.06),
                  0.6, 0.85, fold=0.5, droop=0.3, widest=0.42)


def birch(seed=6, q=1.0):
    m = Mesh(seed, q)
    birch_tree(m, 3.2, 0.75, 9 if q >= 1 else 5, 0.17, 36, trunk_r=0.05, twigs=2, bsegs=3, marks=7)
    return m


# ---------------------------------------------------------------- night jasmine
def jasmine(seed=7, q=1.0):
    m = Mesh(seed, q)
    wood, wood_l = hx('7a6455'), hx('9a8472')
    dark, dark_l = hx('2f5f47'), hx('4f8a63')
    # a little fan trellis
    for x, lean in ((-0.2, -0.1), (0.0, 0.0), (0.2, 0.1)):
        top = V(x + lean * 1.6, 1.28 if x == 0 else 1.18, 0)
        m.tube([V(x * 0.45, 0, 0), top], (0.016, 0.013), 4, mul(wood, 0.8), wood_l, cap=True, smooth=False, roll=0.785)
    for y, hw in ((0.4, 0.2), (0.8, 0.3), (1.1, 0.36)):
        m.tube([V(-hw, y, 0.014), V(hw, y, 0.014)], 0.011, 4, wood, wood_l, cap=False, smooth=False, roll=0.785)
    # twining stems
    for k in range(2):
        pts = []
        for j in range(9):
            t = j / 8
            a = t * 7.5 + k * 3.14
            pts.append(V((k - 0.5) * 0.2 * (1 - t) + math.cos(a) * 0.05 + (k - 0.5) * 0.3 * t, 0.02 + t * 1.12,
                         math.sin(a) * 0.05))
        m.tube(pts, (0.012, 0.005), 3, mul(dark, 0.7), dark, 0.0, 0.3, cap=False)
    masses = [(V(0, 0.34, 0.03), (0.36, 0.28, 0.27)), (V(-0.17, 0.68, 0.02), (0.26, 0.22, 0.21)),
              (V(0.2, 0.84, -0.02), (0.26, 0.22, 0.2)), (V(0.0, 1.1, 0.0), (0.22, 0.17, 0.17))]
    for c, r in masses:
        # glossy pointed leaves, shingled
        m.foliage(c, r, mul(dark, 0.9), dark_l, n=20, leaf=0.24, width=0.52, w=0.2, w_tip=0.45, mid=True, lo=-0.6, fold=0.4,
                  droop=0.35, out=0.45, depth=0.55)
    # white stars scattered over the leaves, each with a warm yellow heart
    nf = m.n(26, 12)
    m.ao_floor = 0.9
    for i in range(nf):
        c, r = masses[i % 4]
        y = 0.9 - 1.3 * ((i * 0.618 + 0.2) % 1)
        u = pol(i * 2.399 + 0.7, math.asin(y))
        p = c + Vector((u.x * r[0], u.y * r[1], u.z * r[2])) * 1.08
        m.star(p, (u + V(0, 0.25, 0)).normalized(), m.rnd(0.04, 0.054) * m.fat, hx('f2d27a'), WHITE, w=0.4, spin=m.rnd(0, 1))
    return m


# ---------------------------------------------------------------- heather
def heather(seed=8, q=1.0):
    m = Mesh(seed, q)
    h1, h2, h_l = hx('c98bc0'), hx('a973b4'), hx('e3b9da')
    green = hx('4c6f55')
    R = (0.36, 0.2, 0.33)
    # a low dome, furred all over with tiny sprigs: green at the foot of each, in flower at the tip
    m.blob(V(0, 0.03, 0), (R[0] * 0.8, R[1] * 0.8, R[2] * 0.8), mix(green, LEAF_D, 0.5), mul(green, 0.6), sub=1, noise=0.15,
           w=0.05, flat_bottom=0.9)
    n = m.n(190, 50)
    for i in range(n):
        az = i * 2.399 + m.rnd(-0.2, 0.2)
        y = 1 - (i + 0.5) / n * 0.97
        u = pol(az, math.asin(y))
        base = Vector((u.x * R[0], u.y * R[1], u.z * R[2])) * 0.72 + V(0, 0.03, 0)
        d = (u * 0.8 + UP * 0.7 + pol(az + m.rnd(-1, 1), 0) * 0.2).normalized()
        col = m.jit(h1 if i % 3 else h2, 0.06)
        ln = m.rnd(0.085, 0.135)
        m.leaf(base, d, ln, ln * 0.5, mix(green, col, 0.15), mix(col, h_l, m.rnd(0.2, 0.8)), 0.1, 0.6, fold=0.5, droop=m.rnd(-0.1, 0.25),
               segs=2, mid=False, cmid=col, shape=ROUND)
    # taller flowering spikes break the outline
    for i in range(m.n(22, 6)):
        az = i * 2.399 + 1
        y = 0.95 - 0.8 * ((i * 0.618) % 1)
        u = pol(az, math.asin(y))
        base = Vector((u.x * R[0], u.y * R[1], u.z * R[2])) * 0.8 + V(0, 0.03, 0)
        d = (u * 0.6 + UP).normalized()
        col = h1 if i % 2 else h2
        m.spindle(base, d, m.rnd(0.11, 0.16), 0.022 * m.fat, mix(green, col, 0.3), h_l, 0.2, 0.75, sides=4, profile=(0.7, 1.0, 0.9, 0.35),
                  cmid=col)
    return m


# ---------------------------------------------------------------- ivy
IVY = [(0.0, -0.42), (0.5, -0.3), (0.26, 0.05), (0.42, 0.34), (0.14, 0.3), (0.0, 0.72), (-0.14, 0.3), (-0.42, 0.34),
       (-0.26, 0.05), (-0.5, -0.3)]
IVY3 = [(0.0, -0.42), (0.5, -0.25), (0.2, 0.15), (0.0, 0.72), (-0.2, 0.15), (-0.5, -0.25)]


def ivy(seed=9, q=1.0):
    m = Mesh(seed, q)
    # a small leaning pillar of three old blocks, and one that fell
    y = 0.0
    lean = (0.06, 0.09)
    blocks = [(0.3, 0.42, 0.27, 0.1), (0.26, 0.36, 0.24, -0.12), (0.23, 0.3, 0.21, 0.2)]
    centers = []
    for i, (sx, sy, sz, rot) in enumerate(blocks):
        c = V(lean[1] * (y + sy / 2), y + sy / 2, lean[0] * (y + sy / 2))
        m.box(c, (sx, sy - 0.012, sz), mul(STONE, 0.88 + 0.06 * i), rot_y=rot, tilt=lean, col_top=STONE_L, jitter=0.012)
        centers.append((c, sx, sy, sz, rot))
        y += sy
    m.box(V(0.1, y + 0.035, 0.08), (0.3, 0.07, 0.28), STONE_L, rot_y=0.3, tilt=(0.1, 0.05), col_top=hx('b4b0c0'), jitter=0.008)
    top_y = y + 0.07
    m.box(V(-0.42, 0.07, 0.25), (0.25, 0.17, 0.2), mul(STONE, 0.85), rot_y=0.8, tilt=(0.25, -0.1), col_top=STONE_L, jitter=0.015)
    vine_c = hx('5a4a3c')
    leaves = []
    # vines spiralling up the pillar
    for k in range(3):
        pts = []
        turns = 1.6 + 0.4 * k
        for j in range(11):
            t = j / 10
            a = k * 2.1 + t * turns * TAU
            yy = t * (top_y + 0.02 - 0.2 * (k == 2))
            r = 0.195 - 0.045 * t
            p = V(math.cos(a) * r + lean[1] * yy, yy, math.sin(a) * r * 0.9 + lean[0] * yy)
            pts.append(p)
            if j > 0:
                leaves.append((p, Vector((math.cos(a), 0.25, math.sin(a))).normalized(), 0.35))
                leaves.append(((p + pts[-2]) / 2 + V(0, 0.03, 0), Vector((math.cos(a - 0.4), 0.1, math.sin(a - 0.4))).normalized(), 0.35))
        m.tube(pts, (0.012, 0.005), 3, mul(vine_c, 0.8), mix(vine_c, LEAF_D, 0.5), 0.0, 0.1, cap=False)
    # a spray over the top, and runners along the ground
    for a in (0.5, 2.4, 4.4):
        pts = arc(V(lean[1] * top_y + 0.1, top_y, lean[0] * top_y + 0.08), pol(a, 0.6), pol(a, -1.3), 0.4, 4)
        m.tube(pts, (0.007, 0.004), 3, vine_c, LEAF_D, 0.1, 0.6, cap=False)
        for j in range(1, 5):
            leaves.append((pts[j], (pol(a + (j % 2 - 0.5) * 2, 0.2)), 0.2 + 0.1 * j))
    for a, ln in ((0.9, 0.62), (3.3, 0.5), (5.0, 0.55), (2.1, 0.4)):
        pts = [V(math.cos(a + 0.5 * math.sin(t * 5)) * (0.16 + ln * t), 0.015, math.sin(a + 0.5 * math.sin(t * 5)) * (0.16 + ln * t))
               for t in (0, 0.25, 0.5, 0.75, 1)]
        m.tube(pts, (0.008, 0.004), 3, vine_c, LEAF_D, 0, 0, cap=False)
        for j in range(1, 5):
            leaves.append((pts[j] + V(0, 0.012, 0), (UP + pol(a + j, 0) * 0.35).normalized(), 0.15))
            leaves.append(((pts[j] + pts[j - 1]) / 2 + V(0.03, 0.02, 0.03), (UP + pol(a + j + 2, 0) * 0.5).normalized(), 0.15))
    keep = m.n(min(len(leaves), 74), 22)
    step = len(leaves) / keep
    for i in range(keep):
        p, nrm, wv = leaves[int(i * step)]
        s = m.rnd(0.085, 0.125) * m.fat
        c_in = m.jit(mix(LEAF_L, hx('c9dba0'), 0.3), 0.05)  # pale veins at the heart of the leaf
        c_out = m.jit(LEAF_D if i % 3 else LEAF, 0.06)
        x = Vector((m.rnd(-1, 1), m.rnd(-0.3, 0.3), m.rnd(-1, 1)))
        m.fan(p + nrm * 0.035, nrm, IVY if q >= 1 else IVY3, s, c_in, c_out, w=wv, lift=0.12, xaxis=x)
    return m


# ---------------------------------------------------------------- poppy
def poppy(seed=10, q=1.0):
    m = Mesh(seed, q)
    red, red_d, red_l = hx('e0564f'), hx('b83a3c'), hx('f58a6c')
    dark = hx('2b2236')
    stems = [(0.0, 0.0, 0.82, 0.2, 'open'), (0.17, 0.1, 0.63, 1.4, 'open'), (-0.16, 0.08, 0.72, 3.3, 'open'),
             (0.04, -0.19, 0.5, 4.6, 'open'), (-0.07, 0.2, 0.58, 2.3, 'bud'), (0.2, -0.12, 0.7, 5.6, 'pod')]
    if q < 1:
        stems = stems[:3] + stems[4:]
    for x, z, h, az, kind in stems:
        base = V(x, 0, z)
        if kind == 'bud':  # the bud nods on a crooked neck
            pts = arc(base, pol(az, 1.45), pol(az, 1.2), h * 0.85, 3)
            pts += arc(pts[-1], pol(az, 0.9), pol(az, -1.3), h * 0.2, 3)[1:]
        else:
            pts = arc(base, pol(az, 1.35), pol(az + 0.6, 1.5), h, 4)
        m.tube(pts, (0.011 * m.fat, 0.007 * m.fat), 3, mul(STEM, 0.75), STEM, 0.0, 0.8, cap=False, wpow=1.5)
        tip = pts[-1]
        d = (pts[-1] - pts[-2]).normalized()
        if kind == 'open':
            tilt = (d + pol(az, 0) * 0.55).normalized()
            m.ao_floor = 0.8
            x_ax = tilt.cross(UP).normalized()
            y_ax = tilt.cross(x_ax)
            r = m.rnd(0.1, 0.125) * m.fat ** 0.5
            for ring, (cnt, el, ln, off) in enumerate(((4, 0.12, 1.0, 0.0), (2 if q >= 1 else 0, 0.5, 0.8, 0.8))):
                for k in range(cnt):
                    a = off + TAU * k / max(1, cnt) + m.rnd(-0.12, 0.12)
                    out = x_ax * math.cos(a) + y_ax * math.sin(a)
                    pd = (out * math.cos(el) + tilt * math.sin(el)).normalized()
                    m.leaf(tip, pd, r * ln, r * 1.75, mul(red_d, 0.75), m.jit(red_l if ring == 0 else red, 0.03), 0.8, 0.95,
                           up=tilt, fold=0.25, droop=-0.38, segs=3, shape=ROUND, cmid=red)
            # dark blotch and the seed capsule in the middle
            m.star(tip + tilt * 0.004, tilt, r * 0.42, dark, dark, w=0.8, points=5, inner=0.7, cup=0.25)
            m.spindle(tip, tilt, 0.035, 0.016, hx('6f8a5a'), hx('c8cf8a'), 0.8, 0.8, sides=4, profile=(0.6, 1.0, 0.9, 0.0))
            m.ao_floor = 0.0
        elif kind == 'bud':
            m.spindle(tip - d * 0.01, d, 0.075, 0.025, mul(STEM, 0.9), mix(STEM, hx('a9c08a'), 0.5), 0.8, 0.9, sides=5,
                      profile=(0.4, 1.0, 0.85, 0.0))
            m.leaf(tip + d * 0.05, d, 0.035, 0.03, red_d, red, 0.9, 0.9, segs=2, mid=False, fold=0.6)
        else:  # seed head: a ribbed capsule with a flat crown
            pod = hx('9aa27a')
            m.spindle(tip - d * 0.005, d, 0.07, 0.03, mul(pod, 0.8), pod, 0.8, 0.85, sides=6, profile=(0.35, 0.9, 1.0, 0.75))
            m.star(tip + d * 0.07, d, 0.036, mix(pod, dark, 0.4), mul(pod, 1.15), w=0.85, points=6, inner=0.75, cup=0.2)
    # grey-green cut leaves at the base
    n = m.n(9, 4)
    for i in range(n):
        a = TAU * i / n + 0.3
        m.leaf(V(math.cos(a) * 0.05, 0.01, math.sin(a) * 0.05), pol(a, m.rnd(0.4, 0.9)), m.rnd(0.2, 0.3), 0.09,
               mul(SAGE, 0.7), mix(SAGE, LEAF, 0.5), 0.0, 0.4, fold=0.3, droop=0.5, segs=4 if q >= 1 else 2,
               shape=lambda t: LANCE(t) * (0.55 + 0.45 * abs(math.sin(t * 9.4))))
    return m


# ---------------------------------------------------------------- thistle
def thistle(seed=11, q=1.0):
    m = Mesh(seed, q)
    purple, purple_l, purple_d = hx('a58bd6'), hx('d4c2f2'), hx('7d5fb8')
    grey = hx('7d9a86')
    grey_d = hx('4a6b5a')
    spiny = lambda t: LANCE(t) * (0.35 + 0.65 * abs(math.cos(t * 12.57)))
    stems = [(0.0, 0.0, 1.08, 0.4, 1.0), (0.14, -0.08, 0.8, 5.2, 0.85), (-0.12, 0.1, 0.62, 2.6, 0.7)]
    for si, (x, z, h, az, sc) in enumerate(stems):
        pts = arc(V(x, 0, z), pol(az, 1.42), pol(az + 1, 1.5), h, 4)
        m.tube(pts, (0.022 * sc, 0.012 * sc), m.sides(5), grey_d, grey, 0.0, 0.55, wpow=1.5, cap=False)
        tip = pts[-1]
        d = (pts[-1] - pts[-2]).normalized()
        heads = [(tip, d, sc)]
        if si == 0:  # a side head on a short branch
            p, dd = along(pts, 0.68)
            br = arc(p, pol(az + 2.5, 0.7), pol(az + 2.5, 1.3), 0.26, 3)
            m.tube(br, (0.013, 0.009), 3, grey_d, grey, 0.3, 0.5, cap=False)
            heads.append((br[-1], (br[-1] - br[-2]).normalized(), 0.75))
        for hp, hd, hs in heads:
            wv = 0.55
            r = 0.058 * hs
            # the globe: scaly bracts, darker between
            m.spindle(hp - hd * 0.01, hd, r * 2.0, r, grey_d, mix(grey, purple_d, 0.35), wv, wv, sides=7,
                      profile=(0.45, 0.95, 1.0, 0.62), smooth=False, cmid=grey)
            if q >= 1:
                for k in range(7):  # bract tips standing off the globe
                    a = TAU * k / 7
                    xa = hd.cross(UP + V(0.01, 0, 0)).normalized()
                    ya = hd.cross(xa)
                    o = xa * math.cos(a) + ya * math.sin(a)
                    m.leaf(hp + hd * r * 0.7 + o * r * 0.9, (o + hd * 0.3).normalized(), r * 0.55, r * 0.4, grey, hx('b9cbb0'),
                           wv, wv, segs=2, mid=False, fold=0.0, droop=0.0)
            # the tuft: a flaring brush of purple
            top = hp + hd * (r * 1.9)
            m.tube([top, top + hd * r * 0.55, top + hd * r * 1.15], [r * 0.6, r * 0.95, r * 1.3], 8 if q >= 1 else 5, purple_d,
                   purple_l, wv, wv + 0.2, cap=False, smooth=False)
            m.star(top + hd * r * 0.95, hd, r * 1.2, purple, purple_l, w=wv + 0.2, points=8 if q >= 1 else 5, inner=0.8, cup=0.35)
        # spiny leaves up the stem
        nl = m.n(int(5 * sc) + 1, 2)
        for i in range(nl):
            t = 0.06 + 0.6 * i / nl
            p, dd = along(pts, t)
            a = az + i * 2.3 + si
            ln = (0.36 - 0.2 * t) * sc
            m.leaf(p, pol(a, 0.55 - 0.3 * t), ln, ln * 0.42, grey_d, m.jit(mix(grey, hx('a9c0aa'), 0.5), 0.05), 0.55 * t ** 1.5,
                   0.5, fold=0.3, droop=0.5, segs=6 if q >= 1 else 3, shape=spiny)
    # basal rosette
    n = m.n(7, 4)
    for i in range(n):
        a = TAU * i / n + 0.2
        ln = m.rnd(0.3, 0.4)
        m.leaf(V(math.cos(a) * 0.03, 0.01, math.sin(a) * 0.03), pol(a, 0.22), ln, ln * 0.42, grey_d, mix(grey, hx('a9c0aa'), 0.4),
               0.0, 0.3, fold=0.3, droop=0.3, segs=6 if q >= 1 else 3, shape=spiny)
    return m


# ---------------------------------------------------------------- white rose
def rose_bloom(m, c, axis, r, wv, q):
    axis = Vector(axis).normalized()
    xa = axis.cross(UP + V(0.013, 0, 0)).normalized()
    ya = axis.cross(xa)
    cream, shade = hx('fbf7ec'), hx('eadfc2')
    m.ao_floor = 0.82
    rings = ((5, 0.2, 1.0, 0.0, -0.35), (4, 0.7, 0.8, 0.6, -0.5), (3, 1.15, 0.55, 0.2, -0.3))
    if q < 1:
        rings = ((4, 0.3, 1.0, 0.0, -0.3), (3, 1.0, 0.7, 0.5, -0.4))
    for cnt, el, ln, off, droop in rings:
        for k in range(cnt):
            a = off + TAU * k / cnt
            o = xa * math.cos(a) + ya * math.sin(a)
            d = (o * math.cos(el) + axis * math.sin(el)).normalized()
            m.leaf(c, d, r * ln, r * 1.25 * ln, shade, m.jit(cream, 0.02), wv, wv, up=axis, fold=0.4, droop=droop,
                   segs=2, shape=ROUND, cmid=mix(shade, cream, 0.6))
    m.spindle(c, axis, r * 0.62, r * 0.3, hx('ecd9a4'), cream, wv, wv, sides=5, profile=(0.7, 1.0, 0.75, 0.0))
    m.ao_floor = 0.0
    # sepals
    for k in range(m.n(5, 3)):
        a = TAU * k / 5 + 0.3
        o = xa * math.cos(a) + ya * math.sin(a)
        m.leaf(c - axis * 0.004, (o - axis * 0.35).normalized(), r * 0.55, r * 0.28, LEAF_D, LEAF, wv, wv, segs=2, mid=False,
               fold=0.0, droop=0.2)


def rose(seed=12, q=1.0):
    m = Mesh(seed, q)
    cane, cane_l = hx('4b3f35'), hx('5d6b4a')
    dk = hx('35684a')
    canes = [(0.3, 0.98, 1.2), (1.7, 0.86, 1.05), (3.0, 1.02, 1.15), (4.3, 0.8, 0.95), (5.4, 0.9, 1.1)]
    tips = []
    for i, (az, ln, el) in enumerate(canes):
        base = V(math.cos(az) * 0.05, 0, math.sin(az) * 0.05)
        pts = arc(base, pol(az, el + 0.25), pol(az, el - 0.55), ln, 4)
        m.tube(pts, (0.02, 0.008), m.sides(4), mul(cane, 0.8), cane_l, 0.0, 0.45, wpow=1.5, cap=False)
        tips.append((pts, az))
        # thorns
        if q >= 1:
            for k in range(3):
                p, d = along(pts, 0.15 + 0.2 * k)
                o = pol(az + 1.6 + k * 2, 0.3)
                m.add([p + d * 0.012, p - d * 0.012, p + o * 0.035 - d * 0.008], [cane, cane, hx('a8866a')], [0, 0, 0], [(0, 1, 2)], False)
    masses = [(V(0, 0.42, 0), (0.4, 0.3, 0.38)), (V(0.24, 0.62, 0.1), (0.27, 0.22, 0.25)),
              (V(-0.2, 0.66, -0.1), (0.28, 0.22, 0.25)), (V(0.02, 0.8, -0.05), (0.23, 0.18, 0.23))]
    for c, r in masses:
        m.foliage(c, r, mul(dk, 0.85), mix(dk, LEAF, 0.75), n=17, leaf=0.25, width=0.55, w=0.2, w_tip=0.45, mid=True,
                  lo=-0.55, fold=0.3, droop=0.35, out=0.45, depth=0.55)
    # blooms: at cane tips and tucked in the foliage
    blooms = []
    for pts, az in tips[:5]:
        tip = pts[-1]
        blooms.append((tip, (UP * 0.9 + pol(az, 0) * 0.6), 0.1, 0.45))
    blooms.append((V(0.05, 0.72, 0.36), V(0.2, 0.6, 1), 0.095, 0.3))
    if q < 1:
        blooms = blooms[:5]
    for p, ax, r, wv in blooms:
        rose_bloom(m, p, ax, r * m.fat ** 0.5, wv, q)
    # buds
    for (az, y, rr) in ((0.8, 0.98, 0.32), (2.4, 0.93, 0.36), (4.9, 0.8, 0.4))[:m.n(3, 2)]:
        b = V(math.cos(az) * rr, y - 0.1, math.sin(az) * rr)
        d = (UP + pol(az, 0) * 0.5).normalized()
        m.tube([b - d * 0.1, b], 0.006, 3, cane_l, LEAF_D, 0.3, 0.45, cap=False)
        m.spindle(b, d, 0.07, 0.022, LEAF_D, WHITE, 0.45, 0.5, sides=4, profile=(0.5, 1.0, 0.7, 0.0), cmid=mix(LEAF, WHITE, 0.6))
    return m


PLANTS = {
    'plant_fern': fern, 'plant_foxglove': foxglove, 'plant_rowan': rowan, 'plant_moss': moss,
    'plant_lavender': lavender, 'plant_birch': birch, 'plant_jasmine': jasmine, 'plant_heather': heather,
    'plant_ivy': ivy, 'plant_poppy': poppy, 'plant_thistle': thistle, 'plant_rose': rose,
}

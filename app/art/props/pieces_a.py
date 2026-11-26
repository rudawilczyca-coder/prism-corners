# The well and the four lamps.

import math
import random

from mathutils import Vector

from lib import Obj, Part, box, hull, hx, lathe, lathe2, lerp, pane, prism, raw, rock, seed, smooth, tube

PI = math.pi
STONES = [hx(0x8a8598), hx(0x9a95a8), hx(0x77808f), hx(0x938a94)]
IRON = hx(0x2b2836)
WOOD = hx(0x6b5648)
WOOD_DARK = hx(0x5a4638)
WOOD_LIGHT = hx(0x8c7361)
SHINGLE = hx(0x5a4350)
ROPE = hx(0xa89878)
PAPER = hx(0xf4efe6)
RED = hx(0x7a3f46)
IRON_KW = dict(wear=2.3, jit=0.1, grad=(0.9, 1.25))


def glow(center, sx, sz, lo=0.55):
    """Near-white vertex colour for an emitter: brightest round the flame, dimmer toward the frame."""
    c = Vector(center)

    def f(co, n):
        d = co - c
        r2 = (d.x * d.x + d.y * d.y) / (sx * sx) + (d.z * d.z) / (sz * sz)
        v = lo + (1 - lo) * math.exp(-r2)
        return Vector((v, v * 0.985, v * 0.95))

    return f


def foot_stones(o, R, spots, size=0.09):
    for x, y, s in spots:
        o.add(rock(R, size * s, size * s * 0.8, size * s * 0.6, 9, STONES[R.randrange(4)], jit=0.08, cuts=1).tf(loc=(x, y, 0), rot=(0, 0, R.uniform(0, 6))), detail=True)


# ---------------------------------------------------------------- the well

def well():
    seed(11)
    R = random.Random(11)
    o = Obj('well')
    n = 11
    r_in, r_out = 1.03, 1.40
    z = 0.0
    for ci, h in enumerate((0.33, 0.30, 0.29)):
        off = ci * 0.5 + R.uniform(-0.12, 0.12)
        for k in range(n):
            w = R.uniform(-0.06, 0.06) / n * 2 * PI  # uneven joints
            a0 = (k + off) / n * 2 * PI + 0.006 + w
            a1 = (k + 1 + off) / n * 2 * PI - 0.006
            ro = r_out + R.uniform(-0.035, 0.03) - 0.015 * ci
            ri = r_in + R.uniform(-0.015, 0.015)
            hh = h - 0.012 + R.uniform(-0.008, 0.004)
            outline = [(ri * math.cos(a0), ri * math.sin(a0)), (ro * math.cos(a0), ro * math.sin(a0)),
                       (ro * math.cos(a1), ro * math.sin(a1)), (ri * math.cos(a1), ri * math.sin(a1))]
            c = STONES[R.randrange(4)] * R.uniform(0.9, 1.08)
            o.add(prism(outline, z + 0.004, z + hh, c, bevel=0.032, wear=1.22, jit=0.05, grad=(0.9, 1.05)),
                  low=prism(outline, z, z + h, c, jit=0.05, grad=(0.9, 1.05)).drop((0, 0, -1)))
        z += h
    # coping
    for k in range(n):
        a0 = (k + 0.27) / n * 2 * PI + 0.008
        a1 = (k + 1.27) / n * 2 * PI - 0.008
        ro = 1.50 + R.uniform(-0.03, 0.03)
        ri = 0.97 + R.uniform(-0.015, 0.015)
        outline = [(ri * math.cos(a0), ri * math.sin(a0)), (ro * math.cos(a0), ro * math.sin(a0)),
                   (ro * math.cos(a1), ro * math.sin(a1)), (ri * math.cos(a1), ri * math.sin(a1))]
        c = STONES[1] * R.uniform(0.92, 1.08)
        o.add(prism(outline, z, z + 0.13 + R.uniform(-0.01, 0.012), c, bevel=0.038, wear=1.2, jit=0.05), low=prism(outline, z, z + 0.13, c * 1.05, jit=0.05))
    top = z + 0.13
    # water, with a little of the sky in the middle of it
    m = 12
    wv = [(0, 0, 0.62)] + [(1.05 * math.cos(j * 2 * PI / m), 1.05 * math.sin(j * 2 * PI / m), 0.62) for j in range(m)]
    wf = [(0, 1 + j, 1 + (j + 1) % m) for j in range(m)]
    o.add(raw(wv, wf, lambda co, nn: lerp(hx(0x3a3d66), hx(0x0d0e1c), min(1.0, co.length / 1.0)), jit=0.03, grad=(1, 1)))

    # timber frame
    px = 1.235
    for s in (-1, 1):
        o.add(box(0.3, 0.3, 0.07, STONES[2], bevel=0.02, base=True).tf(loc=(s * px, 0, top - 0.01)), detail=True)
        o.add(box(0.17, 0.17, 1.52, WOOD_DARK, bevel=0.022, base=True, jit=0.08, grad=(0.8, 1.08)).tf(loc=(s * px, 0, top + 0.05), rot=(0, 0, s * 0.03)),
              low=box(0.17, 0.17, 1.57, WOOD_DARK, base=True, jit=0.08, grad=(0.8, 1.08)).drop((0, 0, 1)).drop((0, 0, -1)).tf(loc=(s * px, 0, top), rot=(0, 0, s * 0.03)))
        # knee brace up to the tie beam
        a, b = Vector((s * px, 0, 2.02)), Vector((s * 0.80, 0, 2.47))
        d = b - a
        o.add(box(0.085, 0.085, d.length, WOOD, jit=0.08).tf(loc=tuple((a + b) / 2), rot=(0, math.atan2(d.x, d.z), 0)), detail=True)
    o.add(box(3.05, 0.14, 0.15, WOOD_DARK, bevel=0.022, jit=0.08).tf(loc=(0, 0, 2.53)), low=box(3.05, 0.14, 0.15, WOOD_DARK, jit=0.08).tf(loc=(0, 0, 2.53)))

    # roof: ridge along X, slopes to -Y and +Y
    half, rise, eave_z = 1.05, 0.70, 2.55
    L = math.hypot(half, rise)
    phi = math.atan2(rise, half)
    ridge = (0, 0, eave_z + rise)
    for side in (0, 1):
        spin = (0, 0, side * PI)

        def on_slope(p):  # local: x along the ridge, y down the slope, z out of the roof
            return p.tf(rot=(-phi, 0, 0)).tf(loc=ridge, rot=spin)

        o.add(on_slope(box(3.3, L, 0.03, WOOD_DARK * 0.8, jit=0.04).tf(loc=(0, L / 2, -0.015))))
        for row in range(4):
            o.add_low(on_slope(box(3.4, 0.43, 0.036, SHINGLE * (0.9 + 0.08 * row), jit=0.08, grad=(1.12, 0.8), axis=1).drop((0, 0, -1)).drop((0, -1, 0)).tf(rot=(math.radians(5), 0, 0)).tf(loc=(0, row * 0.31 + 0.2, 0.042))))
            x = -1.70
            rowlen = 0.40 + (0.03 if row == 3 else 0)
            widths = [R.uniform(0.44, 0.68) for _ in range(6)]
            k = 3.40 / sum(widths)
            for wd in widths:
                wd *= k
                ln = rowlen + R.uniform(-0.035, 0.03)
                c = SHINGLE * R.uniform(0.82, 1.2)
                if R.random() < 0.12:
                    c = lerp(c, hx(0x8a7a86), 0.5)  # a newer, paler shingle
                sh = box(wd - 0.014, ln, 0.036, c, jit=0.06, grad=(1, 1)).drop((0, 0, -1)).drop((0, -1, 0))
                sh.paint(c, jit=0.06, grad=(1.12, 0.8), axis=1)  # weathered pale at the top, dark at the drip edge
                sh.tf(loc=(0, 0, 0), rot=(math.radians(5) + R.uniform(-0.015, 0.015), 0, R.uniform(-0.02, 0.02)))
                sh.tf(loc=(x + wd / 2, row * 0.31 + ln / 2 + 0.0, 0.042))
                o.add(on_slope(sh), detail=True)
                x += wd
        # barge boards on the gable ends
        for ex in (-1.68, 1.68):
            o.add(on_slope(box(0.05, L + 0.1, 0.11, WOOD, jit=0.06).tf(loc=(ex, L / 2 + 0.03, 0.0))))
    o.add(box(3.46, 0.1, 0.075, WOOD_DARK, bevel=0.018).tf(loc=(0, 0, eave_z + rise + 0.045)), low=box(3.46, 0.1, 0.075, WOOD_DARK).tf(loc=(0, 0, eave_z + rise + 0.045)))
    for ex in (-1.5, 1.5):  # gable infill
        s = 1 if ex > 0 else -1
        v = [(ex, -0.93, eave_z + 0.03), (ex, 0.93, eave_z + 0.03), (ex, 0, eave_z + rise - 0.05)]
        v += [(ex - s * 0.035, a[1], a[2]) for a in v]
        f = [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1)] if s > 0 else [(2, 1, 0), (3, 4, 5), (1, 4, 3, 0)]
        o.add(raw(v, f, WOOD_LIGHT * 0.85, jit=0.04))

    # windlass, crank, rope and bucket
    wz = 1.74
    drum = lathe([(0.05, -1.16), (0.05, -0.79), (0.15, -0.79), (0.15, -0.74), (0.10, -0.74), (0.10, 0.74), (0.15, 0.74), (0.15, 0.79), (0.05, 0.79), (0.05, 1.42)],
                 8, WOOD, cap_bottom=True, cap_top=True, jit=0.08, grad=(1, 1))
    coil = lathe([(0.10, -0.30), (0.128, -0.26), (0.115, -0.2), (0.13, -0.14), (0.115, -0.08), (0.13, -0.02), (0.115, 0.04), (0.128, 0.1), (0.10, 0.14)], 8, ROPE, jit=0.1, grad=(1, 1))
    o.add(drum.tf(rot=(0, PI / 2, 0)).tf(loc=(0, 0, wz)), low=lathe([(0.1, -1.16), (0.1, 1.16)], 5, WOOD, jit=0.08).tf(rot=(0, PI / 2, 0)).tf(loc=(0, 0, wz)))
    o.add(coil.tf(rot=(0, PI / 2, 0)).tf(loc=(0.12, 0, wz)), detail=True)
    o.add(tube([(1.41, 0, wz), (1.41, -0.17, wz - 0.2), (1.44, -0.17, wz - 0.2), (1.66, -0.17, wz - 0.2)], [0.024, 0.024, 0.022, 0.022], 4, IRON, **IRON_KW), detail=True)
    o.add(lathe([(0.036, 0), (0.04, 0.08), (0.036, 0.16)], 6, WOOD_LIGHT, cap_bottom=True, cap_top=True).tf(rot=(0, PI / 2, 0)).tf(loc=(1.5, -0.17, wz - 0.2)), detail=True)
    bx = 0.18
    bucket = Part()
    bucket.add(lathe([(0.125, 0.0), (0.165, 0.28), (0.145, 0.28), (0.112, 0.035)], 8, WOOD_LIGHT, cap_bottom=True, cap_top=False, jit=0.12, grad=(0.85, 1.1)))
    bucket.add(lathe([(0.112, 0.035), (0, 0.035)], 8, hx(0x2a2433), jit=0.02))
    for bz in (0.05, 0.21):
        r = 0.125 + 0.04 * bz / 0.28 + 0.006
        bucket.add(lathe([(r, bz), (r + 0.004, bz + 0.028)], 8, IRON, **IRON_KW))
    arc = [(0.158 * math.cos(t), 0, 0.26 + 0.2 * math.sin(t)) for t in [PI * i / 6 for i in range(7)]]
    bucket.add(tube(arc, 0.011, 3, IRON, **IRON_KW))
    bucket.tf(rot=(0.07, 0.1, 0.4)).tf(loc=(bx, 0.03, 0.98))
    o.add(bucket, low=lathe([(0.125, 0.0), (0.165, 0.28), (0, 0.28)], 5, WOOD_LIGHT, jit=0.1).tf(loc=(bx, 0.03, 0.98)))
    o.add(tube([(bx - 0.02, 0.0, wz - 0.11), (bx - 0.01, 0.03, 1.445)], 0.016, 4, ROPE, caps=False, jit=0.1), low=tube([(bx - 0.02, 0.0, wz - 0.11), (bx - 0.01, 0.03, 1.26)], 0.02, 3, ROPE, caps=False))

    foot_stones(o, R, [(1.5, -0.55, 1.6), (1.62, -0.28, 1.0), (-1.45, 0.75, 1.8), (-0.9, -1.33, 1.2)], size=0.1)
    o.weather(moss=0.85, moss_h=0.42, moss_top=0.55, ground_h=0.5, ground_dark=0.72, nscale=2.6)
    o.ao(dist=0.55, floor=0.42)
    return o.finish(lod=0.85)


# ---------------------------------------------------------------- iron post lantern

def lamp_iron():
    seed(21)
    R = random.Random(21)
    o = Obj('lamp_iron')
    g = Obj('lamp_iron_glass', 'glass')
    # stone footing
    oct8 = [(0.27 * math.cos(PI / 8 + k * PI / 4), 0.27 * math.sin(PI / 8 + k * PI / 4)) for k in range(8)]
    o.add(prism(oct8, 0, 0.07, STONES[0], bevel=0.022, edges='top', jit=0.07))
    zb = 1.76  # lantern floor
    prof = [(0.16, 0.06), (0.16, 0.10), (0.115, 0.13), (0.095, 0.2), (0.06, 0.27), (0.048, 0.38), (0.066, 0.41), (0.066, 0.44), (0.04, 0.47),
            (0.031, 1.36), (0.058, 1.39), (0.058, 1.42), (0.031, 1.45), (0.028, zb - 0.1), (0.05, zb - 0.045), (0.09, zb - 0.02)]
    o.add(lathe(prof, 8, IRON, phase=PI / 8, **IRON_KW))
    # ladder bar with knobs
    o.add(tube([(-0.2, 0, 1.405), (0.2, 0, 1.405)], 0.013, 4, IRON, **IRON_KW))
    for s in (-1, 1):
        o.add(lathe([(0, -0.024), (0.024, -0.008), (0.024, 0.008), (0, 0.024)], 5, IRON, **IRON_KW).tf(loc=(s * 0.21, 0, 1.405)), detail=True)
        # scrolled brackets under the lantern
        pts = []
        for i in range(11):
            t = i / 10
            a = -PI / 2 + t * PI * 2.1
            r = lerp(0.085, 0.022, t)
            pts.append((s * (0.03 + 0.085 + r * math.cos(a) * -1 * 1.0), 0, zb - 0.16 + r * math.sin(a) + 0.0))
        o.add(tube(pts, [lerp(0.013, 0.008, i / 10) for i in range(11)], 3, IRON, **IRON_KW), detail=True)
    # lantern: floor tray, tapered cage, frame, roof, vent, finial
    q = PI / 4
    o.add(lathe([(0.08, zb - 0.03), (0.135, zb), (0.135, zb + 0.022), (0.118, zb + 0.022)], 4, IRON, phase=q, cap_top=True, **IRON_KW))
    rb, rt, z0, z1 = 0.122, 0.20, zb + 0.022, zb + 0.34
    cor = lambda r, k, z: (r * math.cos(q + k * PI / 2), r * math.sin(q + k * PI / 2), z)
    for k in range(4):
        o.add(tube([cor(rb, k, z0), cor(rt, k, z1)], 0.012, 4, IRON, caps=False, **IRON_KW))
        a0, a1 = Vector(cor(rb, k, z0)), Vector(cor(rb, (k + 1) % 4, z0))
        b0, b1 = Vector(cor(rt, k, z1)), Vector(cor(rt, (k + 1) % 4, z1))
        o.add(tube([tuple((a0 + a1) / 2), tuple((b0 + b1) / 2)], 0.006, 3, IRON, caps=False, **IRON_KW), detail=True)  # glazing bar
        h = 0.62
        o.add(tube([tuple(lerp(a0, b0, h)), tuple(lerp(a1, b1, h))], 0.006, 3, IRON, caps=False, **IRON_KW), detail=True)
        # glass pane, just inside the bars
        k_in = 0.955
        g.add(pane(tuple(a0 * k_in + Vector((0, 0, a0.z * (1 - k_in)))), tuple(a1 * k_in + Vector((0, 0, a1.z * (1 - k_in)))),
                   tuple(b1 * k_in + Vector((0, 0, b1.z * (1 - k_in)))), tuple(b0 * k_in + Vector((0, 0, b0.z * (1 - k_in)))), 2, 3))
    g.add(lathe([(0, z0 + 0.004), (rb * 0.95, z0 + 0.004)], 4, phase=q).tf(scale=(1, 1, 1)))
    g.paint(glow((0, 0, zb + 0.13), 0.13, 0.17, lo=0.5), jit=0.0, grad=(1, 1))
    o.add(lathe([(rt - 0.005, z1 - 0.012), (rt + 0.012, z1 - 0.005), (rt + 0.012, z1 + 0.02), (rt - 0.01, z1 + 0.026)], 4, IRON, phase=q, **IRON_KW))
    o.add(lathe([(rt + 0.045, z1 + 0.012), (rt + 0.045, z1 + 0.028), (0.15, z1 + 0.085), (0.085, z1 + 0.125), (0.085, z1 + 0.16), (0.11, z1 + 0.168), (0.06, z1 + 0.2), (0.022, z1 + 0.215)],
                4, IRON, phase=q, cap_bottom=True, **IRON_KW))
    ft = z1 + 0.21
    o.add(lathe([(0.02, ft), (0.034, ft + 0.02), (0.034, ft + 0.04), (0.014, ft + 0.06), (0.014, ft + 0.085), (0.03, ft + 0.105), (0.03, ft + 0.125), (0, ft + 0.142)], 6, IRON, **IRON_KW))
    foot_stones(o, R, [(0.3, 0.12, 0.8), (-0.26, -0.2, 0.6)])
    o.weather(moss=0.7, moss_h=0.1, ground_h=0.2, vnoise=0.07, sky=1.25)
    o.ao(dist=0.16, floor=0.5)
    g.ao(dist=0.05, floor=0.8, ground=False)
    o.props = dict(light_y=round(zb + 0.17, 3), perch_y=round(ft + 0.142, 3), perch_x=0.0, perch_z=0.0)
    g.finish()
    return o.finish(lod=0.5)


# ---------------------------------------------------------------- paper lantern on a bent bamboo

def lamp_paper():
    seed(31)
    R = random.Random(31)
    o = Obj('lamp_paper')
    g = Obj('lamp_paper_glass', 'glass')
    BAMBOO = hx(0x8f8a5e)
    # (y, z). The pole ends a hand's breadth past the point the lantern hangs from. It used to run 20 cm on and down
    # toward the lantern, and that pale tip, a few centimetres from the light, burned out to a white spike.
    P = [Vector((0.58, 0)), Vector((0.56, 1.45)), Vector((0.5, 2.66)), Vector((-0.075, 2.36))]

    def bez(t):
        u = 1 - t
        return P[0] * u ** 3 + P[1] * 3 * u * u * t + P[2] * 3 * u * t * t + P[3] * t ** 3

    nodes = [0.1, 0.24, 0.4, 0.55, 0.69, 0.82]
    # Plain samples that fall inside a node's little swelling are dropped: they made the path step backward
    # (0.698 then 0.692), which folded the tube over itself.
    ts = sorted(set(t for t in (i / 13 for i in range(14)) if all(abs(t - k) > 0.02 for k in nodes)) | set(nodes))
    path, rad = [], []
    for t in ts:
        base = lerp(0.036, 0.015, t)
        if t in nodes:
            for dt, k in ((-0.008, 1.0), (0.0, 1.28), (0.008, 1.0)):
                b = bez(t + dt)
                path.append((0, b.x, b.y))
                rad.append(base * k)
        else:
            b = bez(t)
            path.append((0, b.x, b.y))
            rad.append(base)
    AGED = hx(0x4a4030)  # the bamboo darkens toward its thin end, and the lashing is tarred: nothing pale sits right over the light

    def cane(co, n):
        return lerp(BAMBOO, AGED, smooth(1.5, 2.25, co.z) * (0.55 + 0.45 * smooth(0.45, 0.1, co.y)))

    o.add(tube(path, rad, 5, cane, jit=0.12, grad=(0.82, 1.06)))
    # where the pole passes over the middle
    lo, hi = 0.0, 1.0
    for _ in range(30):
        mid = (lo + hi) / 2
        if bez(mid).x > 0:
            lo = mid
        else:
            hi = mid
    hang = bez(lo)
    hz = hang.y
    TARRED = hx(0x3a3128)
    o.add(lathe([(0.02, -0.02), (0.027, -0.006), (0.027, 0.01), (0.02, 0.024)], 5, TARRED, jit=0.1).tf(rot=(-0.9, 0, 0)).tf(loc=(0, 0, hz - 0.005)))  # lashing
    zt = hz - 0.27
    o.add(tube([(0, 0, hz - 0.02), (0, 0, zt)], 0.006, 3, TARRED, caps=False))
    LAC = hx(0x2e2a38)
    o.add(lathe([(0, zt + 0.012), (0.03, zt + 0.012), (0.092, zt), (0.1, zt - 0.03), (0.088, zt - 0.045)], 8, LAC, wear=1, jit=0.1, grad=(0.9, 1.6)))
    H, rm, rc = 0.52, 0.215, 0.088
    zc = zt - 0.045 - H / 2
    prof = []
    for i in range(7):
        t = i / 6
        a = (t - 0.5) * PI
        prof.append((rc + (rm - rc) * math.cos(a) ** 0.8 if 0 < i < 6 else rc, zc + (H / 2) * math.sin(a)))
    g.add(lathe(prof, 10))
    g.paint(glow((0, 0, zc - 0.05), 0.5, 0.2, lo=0.58), jit=0.035, grad=(1, 1))
    for i in (1, 2, 3, 4, 5):  # the ribs
        r, z = prof[i]
        o.add(lathe([(r + 0.004, z - 0.007), (r + 0.007, z), (r + 0.004, z + 0.007)], 10, hx(0x4a3c36), jit=0.1, grad=(1, 1)), detail=True)
    zb = zc - H / 2
    o.add(lathe([(0.088, zb), (0.1, zb - 0.015), (0.092, zb - 0.04), (0.03, zb - 0.05), (0, zb - 0.05)], 8, LAC, wear=1, jit=0.1, grad=(1.5, 0.9)))
    o.add(tube([(0, 0, zb - 0.05), (0, 0, zb - 0.1)], 0.005, 3, RED, caps=False))
    o.add(lathe([(0.006, zb - 0.09), (0.02, zb - 0.105), (0.016, zb - 0.125), (0.03, zb - 0.24), (0, zb - 0.235)], 5, RED, jit=0.12, grad=(0.8, 1.15)))
    foot_stones(o, R, [(0.13, 0.55, 1.3), (-0.1, 0.66, 0.9), (-0.08, 0.47, 0.7)])
    o.weather(moss=0.6, moss_h=0.12, ground_h=0.25, vnoise=0.07)
    o.ao(dist=0.14, floor=0.5)
    g.ao(dist=0.04, floor=0.85, ground=False)
    o.props = dict(light_y=round(zc, 3), perch_y=round(hz + 0.02, 3), perch_x=0.0, perch_z=0.0)
    g.finish()
    return o.finish(lod=0.5)


# ---------------------------------------------------------------- stone lantern

def lamp_stone():
    seed(41)
    R = random.Random(41)
    o = Obj('lamp_stone')
    g = Obj('lamp_stone_glass', 'glass')
    S0, S1, S2 = STONES[0], STONES[1], STONES[2]
    kw = dict(jit=0.07, wear=1.0)
    o.add(lathe([(0.37, 0), (0.37, 0.065), (0.345, 0.09), (0.28, 0.09), (0.28, 0.145), (0.255, 0.17), (0.16, 0.2), (0.12, 0.2)], 6, S2, **kw))
    o.add(lathe([(0.118, 0.19), (0.104, 0.4), (0.13, 0.425), (0.13, 0.465), (0.104, 0.49), (0.116, 0.71)], 8, S0, **kw))
    o.add(lathe([(0.118, 0.7), (0.2, 0.765), (0.295, 0.79), (0.3, 0.85), (0.275, 0.875), (0.15, 0.875)], 6, S1, **kw))
    z0, z1, rp = 0.875, 1.15, 0.2
    for k in range(6):
        a = k * PI / 3
        o.add(box(0.05, 0.045, z1 - z0, S0, base=True, jit=0.07).drop((0, 0, 1)).drop((0, 0, -1)).tf(rot=(0, 0, a)).tf(loc=(rp * math.cos(a), rp * math.sin(a), z0)))
        # window: a plain cross-bar on every other face, a round "moon" hint left open on the rest
        a2 = a + PI / 6
        rm = rp * math.cos(PI / 6) - 0.01
        c = Vector((rm * math.cos(a2), rm * math.sin(a2), 0))
        tdir = Vector((-math.sin(a2), math.cos(a2), 0))
        if k % 2 == 0:
            o.add(tube([tuple(c + Vector((0, 0, z0 + 0.03))), tuple(c + Vector((0, 0, z1 - 0.03)))], 0.009, 4, S2, caps=False, jit=0.05), detail=True)
            o.add(tube([tuple(c - tdir * 0.085 + Vector((0, 0, (z0 + z1) / 2))), tuple(c + tdir * 0.085 + Vector((0, 0, (z0 + z1) / 2)))], 0.009, 4, S2, caps=False, jit=0.05), detail=True)
        g.add(pane(tuple(Vector((0.178 * math.cos(a), 0.178 * math.sin(a), z0 + 0.02))), tuple(Vector((0.178 * math.cos(a + PI / 3), 0.178 * math.sin(a + PI / 3), z0 + 0.02))),
                   tuple(Vector((0.178 * math.cos(a + PI / 3), 0.178 * math.sin(a + PI / 3), z1 - 0.02))), tuple(Vector((0.178 * math.cos(a), 0.178 * math.sin(a), z1 - 0.02))), 2, 2))
    g.paint(glow((0, 0, (z0 + z1) / 2 - 0.02), 0.2, 0.13, lo=0.5), jit=0.0, grad=(1, 1))
    o.add(lathe([(0.17, z0), (0.215, z0), (0.215, z0 + 0.028), (0.18, z0 + 0.028)], 6, S1, **kw))
    o.add(lathe([(0.18, z1 - 0.03), (0.215, z1 - 0.03), (0.215, z1), (0.17, z1)], 6, S1, **kw))
    # the cap: six-sided, corners swept up
    def ring(rc, zc, lift=0.0, out=1.0):
        pts = []
        for j in range(12):
            a = j * PI / 6
            corner = j % 2 == 0
            r = rc * (out if corner else math.cos(PI / 6))
            pts.append((r * math.cos(a), r * math.sin(a), zc + (lift if corner else 0)))
        return pts
    zc = z1
    cap = lathe2([ring(0.17, zc), ring(0.47, zc + 0.03, 0.075, 1.07), ring(0.47, zc + 0.07, 0.085, 1.07), ring(0.33, zc + 0.125, 0.03), ring(0.2, zc + 0.19, 0.012), ring(0.1, zc + 0.235)], S0, **kw)
    o.add(cap)
    zf = zc + 0.23
    o.add(lathe([(0.1, zf), (0.065, zf + 0.02), (0.055, zf + 0.045), (0.092, zf + 0.085), (0.085, zf + 0.135), (0.04, zf + 0.185), (0, zf + 0.205)], 6, S1, **kw))
    foot_stones(o, R, [(0.42, -0.1, 1.2), (-0.38, 0.22, 0.9), (0.2, 0.42, 0.7)])
    o.weather(moss=0.95, moss_h=0.2, moss_top=0.75, top_from=0.05, ground_h=0.35, nscale=6, vnoise=0.07, sky=1.16)
    o.ao(dist=0.22, floor=0.42)
    g.ao(dist=0.06, floor=0.75, ground=False)
    o.props = dict(light_y=round((z0 + z1) / 2, 3), perch_y=round(zf + 0.205, 3), perch_x=0.0, perch_z=0.0)
    g.finish()
    return o.finish(lod=0.5)


# ---------------------------------------------------------------- glass jar on a shepherd's crook

def lamp_glass():
    seed(51)
    R = random.Random(51)
    o = Obj('lamp_glass')
    g = Obj('lamp_glass_glass', 'glass')
    fy, top, rr = 0.40, 1.5, 0.18
    path = [(0, fy, 0.0), (0, fy, 0.5), (0, fy, 1.0), (0, fy, top)]
    for i in range(1, 10):
        a = i * (PI * 1.18) / 9
        path.append((0, fy - rr + rr * math.cos(a), top + rr * math.sin(a)))
    ey, ez = path[-1][1], path[-1][2]
    cy, cz = 0.0, ez + 0.012  # the trough the lantern hangs in sits over the origin
    r2 = abs(ey - cy)
    for i in range(1, 7):
        a = i * (PI * 1.35) / 6
        path.append((0, cy + r2 * math.cos(a) * (1 - i * 0.05), cz - r2 * math.sin(a) * (1 - i * 0.05)))
    trough = min(p[2] for p in path[-6:])
    o.add(tube(path, [0.019] * 4 + [0.017] * 9 + [lerp(0.016, 0.009, i / 5) for i in range(6)], 5, IRON, **IRON_KW))
    o.add(lathe([(0.018, 0.86), (0.034, 0.885), (0.026, 0.91), (0.034, 0.935), (0.018, 0.96)], 6, IRON, **IRON_KW).tf(loc=(0, fy, 0)))
    o.add(tube([(0, fy, 0.16), (0.17, fy, 0.16), (0.17, fy, 0.0)], 0.015, 4, IRON, **IRON_KW))  # the step you tread it in by
    # the jar, modelled small then scaled up
    s = 1.38
    jar = Part()
    lid = hx(0x5c5868)
    jar.add(lathe([(0.066, 0.238), (0.08, 0.242), (0.08, 0.278), (0.062, 0.29), (0, 0.292)], 8, lid, jit=0.1, wear=1, grad=(0.85, 1.3)))
    bail = [(0.082 * math.cos(t), 0, 0.262 + 0.15 * math.sin(t)) for t in [PI * i / 6 for i in range(7)]]
    jar.add(tube(bail, 0.006, 3, IRON, **IRON_KW))
    for k in range(4):
        a = PI / 4 + k * PI / 2
        w = [(r * math.cos(a), r * math.sin(a), z) for r, z in ((0.082, 0.245), (0.101, 0.2), (0.101, 0.035), (0.08, 0.0), (0.0, -0.006))]
        jar.add(tube(w, 0.006, 3, IRON, caps=False, **IRON_KW))
    jar.add(lathe([(0.102, 0.108), (0.105, 0.118), (0.102, 0.128)], 8, IRON, **IRON_KW))
    # a ribbon tied where the bail meets the lid
    for sx in (-1, 1):
        v = [(0.08, 0, 0.262), (0.08 + 0.05, 0.02 * sx, 0.3), (0.08 + 0.065, 0.035 * sx, 0.255), (0.08 + 0.04, 0.012 * sx, 0.2)]
        jar.add(raw(v, [(0, 1, 2), (2, 1, 0), (0, 2, 3), (3, 2, 0)], RED * 1.3, jit=0.15))
    top_y = trough - 0.012
    jz = top_y - (0.262 + 0.15) * s
    jar.tf(scale=s).tf(loc=(0, 0, jz))
    o.add(jar)
    glass = lathe([(0, 0.0), (0.078, 0.002), (0.096, 0.03), (0.096, 0.118), (0.096, 0.2), (0.08, 0.235), (0.066, 0.24)], 8)
    glass.paint(glow((0, 0, 0.1), 0.12, 0.11, lo=0.55), jit=0.0, grad=(1, 1))
    g.add(glass.tf(scale=s).tf(loc=(0, 0, jz)))
    foot_stones(o, R, [(0.12, fy + 0.05, 1.1), (-0.1, fy - 0.07, 0.8)])
    o.weather(moss=0.6, moss_h=0.1, ground_h=0.2, vnoise=0.08, sky=1.25)
    o.ao(dist=0.12, floor=0.5)
    g.ao(dist=0.04, floor=0.85, ground=False)
    o.props = dict(light_y=round(jz + 0.11 * s, 3), perch_y=round(top + rr + 0.018, 3), perch_x=0.0, perch_z=round(-(fy - rr), 3))
    g.finish()
    return o.finish(lod=0.5)


ALL = [well, lamp_iron, lamp_paper, lamp_stone, lamp_glass]

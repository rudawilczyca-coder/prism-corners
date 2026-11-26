"""Small mesh-building kit for the Prism Garden plants (runs inside Blender's Python).

Everything is built Y-up, in metres, as plain lists. Each vertex carries a painted colour (sRGB) and a
wind weight (0 = rigid .. 1 = sways freely). build_plants.py turns a Mesh into a Blender object, bakes
ambient occlusion into the colour and writes COLOR_0 = (albedo x AO, 1 - wind).
"""
import math
import random

from mathutils import Vector

UP = Vector((0, 1, 0))


def hx(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def mul(a, k):
    return tuple(max(0.0, min(1.0, x * k)) for x in a)


def pol(az, el):
    """Unit vector from azimuth (around Y) and elevation above the horizon, radians."""
    return Vector((math.cos(az) * math.cos(el), math.sin(el), math.sin(az) * math.cos(el)))


def arc(base, d0, d1, length, n):
    """A curve that leaves `base` along d0 and bends towards d1. Returns n+1 points."""
    pts = [Vector(base)]
    d0 = Vector(d0).normalized()
    d1 = Vector(d1).normalized()
    for i in range(n):
        d = d0.lerp(d1, (i + 0.5) / n).normalized()
        pts.append(pts[-1] + d * (length / n))
    return pts


def along(pts, t):
    """Point and direction at parameter t (0..1) along a polyline."""
    n = len(pts) - 1
    f = max(0.0, min(0.9999, t)) * n
    i = int(f)
    d = pts[i + 1] - pts[i]
    return pts[i] + d * (f - i), d.normalized()


_ICO = {}


def ico(sub):
    if sub in _ICO:
        return _ICO[sub]
    t = (1 + 5 ** 0.5) / 2
    v = [Vector(p).normalized() for p in (
        (-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
        (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1))]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
         (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10),
         (8, 6, 7), (9, 8, 1)]
    for _ in range(sub):
        cache = {}
        nf = []

        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in cache:
                v.append(((v[a] + v[b]) / 2).normalized())
                cache[k] = len(v) - 1
            return cache[k]

        for a, b, c in f:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
            nf += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = nf
    _ICO[sub] = (v, f)
    return _ICO[sub]


LANCE = lambda t: math.sin(math.pi * t ** 0.7) ** 0.85  # widest a third of the way up
ROUND = lambda t: math.sin(math.pi * t ** 0.9) ** 0.5
STRAP = lambda t: (1 - t) ** 0.6 * min(1.0, 0.45 + t * 4)  # grass blade: wide low, tapering


class Mesh:
    def __init__(self, seed=1, q=1.0):
        self.v = []
        self.c = []
        self.w = []
        self.f = []
        self.sm = []
        self.R = random.Random(seed)
        self.q = q  # 1 = full detail; lower = LOD (fewer, fatter pieces)
        self.aof = []  # per vertex: the darkest the baked occlusion may make it
        self.ao_floor = 0.0  # set > 0 while adding petals, so blooms stay bright inside

    # ----- detail helpers -----
    def n(self, count, least=1):
        """Scale a count by the detail level."""
        return max(least, int(round(count * self.q)))

    @property
    def fat(self):
        """Width multiplier so a thinned-out LOD keeps its mass."""
        return 1.0 if self.q >= 1 else 1.0 / math.sqrt(max(self.q, 0.08))

    def sides(self, s):
        return s if self.q >= 1 else max(3, s - 2)

    def rnd(self, a=0.0, b=1.0):
        return a + (b - a) * self.R.random()

    def jit(self, col, amt=0.07):
        k = 1 + (self.R.random() - 0.5) * 2 * amt
        h = (self.R.random() - 0.5) * amt
        return (max(0, min(1, col[0] * k + h)), max(0, min(1, col[1] * k)), max(0, min(1, col[2] * k - h)))

    def add(self, verts, cols, winds, faces, smooth=True):
        o = len(self.v)
        self.v += [Vector(p) for p in verts]
        self.c += list(cols)
        self.w += list(winds)
        self.aof += [self.ao_floor] * len(verts)
        for f in faces:
            self.f.append(tuple(o + i for i in f))
            self.sm.append(smooth)

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    # ----- primitives -----
    def tube(self, pts, radii, sides=5, c0=(1, 1, 1), c1=None, w0=0.0, w1=0.0, smooth=True, cap=True, wpow=1.0,
             roll=0.0, flat_y=1.0):
        """Swept tube. radii: number, (r0, r1) or one per point. Colour and wind run c0->c1, w0->w1."""
        pts = [Vector(p) for p in pts]
        n = len(pts)
        if isinstance(radii, (int, float)):
            radii = [radii] * n
        elif len(radii) == 2 and n != 2:
            radii = [radii[0] + (radii[1] - radii[0]) * i / (n - 1) for i in range(n)]
        c1 = c1 or c0
        verts, cols, winds, faces = [], [], [], []
        prev = None
        t = UP
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            if prev is None:
                a = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 0, 1))
                nrm = t.cross(a).normalized()
            else:
                nrm = prev - t * prev.dot(t)
                nrm = nrm.normalized() if nrm.length > 1e-6 else prev
            prev = nrm
            b = t.cross(nrm)
            k = i / (n - 1)
            for j in range(sides):
                a = 2 * math.pi * j / sides + roll
                verts.append(p + (nrm * math.cos(a) + b * math.sin(a) * flat_y) * radii[i])
                cols.append(mix(c0, c1, k))
                winds.append(w0 + (w1 - w0) * k ** wpow)
        for i in range(n - 1):
            for j in range(sides):
                a = i * sides + j
                b2 = i * sides + (j + 1) % sides
                faces.append((a, a + sides, b2 + sides, b2))
        if cap and radii[-1] > 1e-5:
            verts.append(pts[-1] + t * radii[-1] * 0.6)
            cols.append(c1)
            winds.append(w1)
            tip = len(verts) - 1
            o = (n - 1) * sides
            for j in range(sides):
                faces.append((o + j, tip, o + (j + 1) % sides))
        self.add(verts, cols, winds, faces, smooth)

    def leaf(self, base, d, length, width, c0, c1, w0=0.0, w1=0.5, up=UP, fold=0.25, droop=0.3, segs=3, shape=LANCE,
             mid=True, smooth=True, cmid=None):
        """A leaf card: a spine with left/right edges, folded along the spine and bending over its length.
        fold > 0 lifts the edges (a V), fold < 0 drops them (a roof). droop > 0 bends the tip down."""
        base = Vector(base)
        d = Vector(d).normalized()
        up = Vector(up)
        side = d.cross(up)
        if side.length < 1e-4:
            side = d.cross(Vector((1, 0, 0.3)))
        side.normalize()
        nrm = side.cross(d).normalized()
        width *= self.fat
        verts, cols, winds, rows = [base], [c0], [w0], [[0]]
        for i in range(1, segs + 1):
            t = i / segs
            p = base + d * (length * t) - nrm * (droop * length * t * t)
            col = mix(c0, c1, t)
            wv = w0 + (w1 - w0) * t
            if i == segs:
                verts.append(p)
                cols.append(c1)
                winds.append(w1)
                rows.append([len(verts) - 1])
                break
            hw = width * 0.5 * shape(t)
            lift = nrm * (fold * hw)
            row = []
            ecol = mix(col, c1, 0.35)
            verts.append(p - side * hw + lift)
            row.append(len(verts) - 1)
            cols.append(ecol)
            winds.append(wv)
            if mid:
                verts.append(p)
                row.append(len(verts) - 1)
                cols.append(cmid or mix(col, c0, 0.4))
                winds.append(wv)
            verts.append(p + side * hw + lift)
            row.append(len(verts) - 1)
            cols.append(ecol)
            winds.append(wv)
            rows.append(row)
        faces = []
        for a, b in zip(rows, rows[1:]):
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                for k in range(len(b) - 1):
                    faces.append((a[0], b[k], b[k + 1]))
            elif len(b) == 1:
                for k in range(len(a) - 1):
                    faces.append((a[k], b[0], a[k + 1]))
            else:
                for k in range(len(a) - 1):
                    faces.append((a[k], b[k], b[k + 1], a[k + 1]))
        self.add(verts, cols, winds, faces, smooth)

    def diamond(self, base, d, length, width, c0, c1, w0=0.0, w1=0.5, up=UP, fold=0.3, droop=0.1, widest=0.5,
                value=None):
        """A lozenge leaf: four corners (stem, two shoulders, tip) folded along the midrib into two flat facets.
        Two triangles, flat shaded, each facet with its own shade, so a canopy reads as cut paper, not as a blob.
        fold lifts the shoulders (a shallow V; negative makes a roof), droop bends the tip down, `widest` is where
        along the midrib the shoulders sit. `value` multiplies the colour (default: a little random per leaf)."""
        base = Vector(base)
        d = Vector(d).normalized()
        up = Vector(up)
        side = d.cross(up)
        if side.length < 1e-4:
            side = d.cross(Vector((1, 0, 0.3)))
        side.normalize()
        nrm = side.cross(d).normalized()
        hw = width * 0.5 * self.fat
        tip = base + d * length - nrm * (droop * length)
        mid = base + d * (length * widest) - nrm * (droop * length * widest * widest)
        lift = nrm * (fold * hw)
        left = mid - side * hw + lift
        right = mid + side * hw + lift
        v = self.rnd(0.84, 1.14) if value is None else value
        edge = mix(c0, c1, 0.55)
        wm = w0 + (w1 - w0) * widest
        # the facet turned to the light is a touch lighter and warmer than its twin
        a = (mul(c0, v), mul(c1, v * 1.02), mul(edge, v * 1.04))
        b = (mul(c0, v * 0.96), mul(c1, v * 0.95), mul(edge, v * 0.93))
        self.add([base, tip, left, base, right, tip], [a[0], a[1], a[2], b[0], b[2], b[1]], [w0, w1, wm, w0, wm, w1],
                 [(0, 1, 2), (3, 4, 5)], False)

    def blade(self, base, az, lean, length, width, c0, c1, w1=0.9, segs=3, curve=0.9):
        """A grass blade: a tapering strip that leans and curves over."""
        base = Vector(base)
        out = Vector((math.cos(az), 0, math.sin(az)))
        side = Vector((-math.sin(az), 0, math.cos(az)))
        verts, cols, winds, faces = [], [], [], []
        p = base.copy()
        a = lean
        for i in range(segs + 1):
            t = i / segs
            hw = width * 0.5 * (1 - t) ** 0.7 * self.fat
            if i == segs:
                verts.append(p.copy())
                cols.append(c1)
                winds.append(w1)
            else:
                verts += [p - side * hw, p + side * hw]
                cols += [mix(c0, c1, t)] * 2
                winds += [w1 * t ** 1.3] * 2
            a += curve / segs
            p = p + (UP * math.cos(a) + out * math.sin(a)) * (length / segs)
        for i in range(segs - 1):
            o = i * 2
            faces.append((o, o + 1, o + 3, o + 2))
        o = (segs - 1) * 2
        faces.append((o, o + 1, o + 2))
        self.add(verts, cols, winds, faces, True)

    def blob(self, center, radii, c_top, c_bot, sub=1, noise=0.16, w=0.4, smooth=True, flat_bottom=0.0, w_top=None):
        """A lumpy rounded mass (canopy clump, moss cushion, stone)."""
        if self.q < 1 and sub > 0:
            sub -= 1
        vs, fs = ico(sub)
        center = Vector(center)
        if isinstance(radii, (int, float)):
            radii = (radii, radii, radii)
        ph = [self.rnd(0, 6.28) for _ in range(6)]
        verts, cols, winds = [], [], []
        for u in vs:
            k = 1 + noise * (math.sin(u.x * 3.1 + ph[0]) * math.sin(u.y * 2.7 + ph[1]) + 0.6 * math.sin(u.z * 4.3 + ph[2])
                             + 0.5 * math.sin(u.x * 5.7 + u.y * 4.1 + ph[3]))
            y = u.y
            if flat_bottom and y < 0:
                y *= (1 - flat_bottom)
            verts.append(center + Vector((u.x * radii[0] * k, y * radii[1] * k, u.z * radii[2] * k)))
            t = u.y * 0.5 + 0.5
            lump = 0.5 + 0.5 * math.sin(u.x * 6.3 + ph[4]) * math.sin(u.z * 5.9 + ph[5])
            cols.append(mul(mix(c_bot, c_top, t ** 0.8), 0.9 + 0.2 * lump))
            winds.append(w if w_top is None else w + (w_top - w) * t)
        self.add(verts, cols, winds, [(a, c, b) for a, b, c in fs], smooth)

    def gem(self, center, r, c_top, c_bot, w=0.0):
        """A tiny rounded bead (a berry): an octahedron, smooth shaded."""
        c = Vector(center)
        vs = [c + Vector(d) * r for d in ((0, 1, 0), (1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1), (0, -1, 0))]
        mid_c = mix(c_top, c_bot, 0.5)
        self.add(vs, [c_top, mid_c, mid_c, mid_c, mid_c, c_bot], [w] * 6,
                 [(0, 2, 1), (0, 3, 2), (0, 4, 3), (0, 1, 4), (5, 1, 2), (5, 2, 3), (5, 3, 4), (5, 4, 1)], True)

    def foliage(self, center, radii, c0, c1, n=24, leaf=0.4, width=0.55, w=0.3, w_tip=0.5, segs=2, mid=False, shape=LANCE,
                core=0.5, droop=0.4, fold=0.3, lo=-0.4, out=0.5, smooth=True, dense=1.5, hang=0.3, depth=0.0):
        """A clump of leaves: lozenge leaves (see diamond) shingled over a dark faceted core, each one lying on the
        clump with its face turned outward, so whole diamonds show. Darker low and inside, lighter at the tips and on
        top, and every leaf a slightly different value. This is what canopies and shrubs are made of.
        (segs, mid, shape, smooth and out are kept for the callers' sake; lozenges do not use them.)
        depth > 0 (shrubs seen up close): the core shrinks and roughens, a second, deeper shell of smaller, darker
        leaves fills the gaps (depth = its share of the outer count), and the outer leaves stand at a wider spread of
        heights, so a gap shows shadowed leaves and the outline breaks up instead of reading as a ball with leaves on."""
        center = Vector(center)
        if isinstance(radii, (int, float)):
            radii = (radii, radii, radii)
        if core:
            if depth:
                self.blob(center, tuple(r * 0.52 for r in radii), mul(c0, 0.78), mul(c0, 0.5), sub=0, noise=0.3, w=w,
                          smooth=False)
            else:
                k = max(core, 0.68)
                self.blob(center, tuple(r * k for r in radii), mul(c0, 0.92), mul(c0, 0.58), sub=0, noise=0.12, w=w,
                          smooth=False)
        down = Vector((0, -1, 0))
        if depth:
            # the inner shell: smaller leaves, lower in value, sitting between core and skin
            ni = self.n(n * dense * depth, 5)
            ph = self.rnd(0, 6.28)
            for i in range(ni):
                y = 1 - (i + 0.5) / ni * (1 - lo)
                az = i * 2.399 + ph
                u = pol(az, math.asin(max(-1.0, min(1.0, y))))
                t = (y - lo) / (1 - lo)
                ln = leaf * self.rnd(0.6, 0.8) * (1.0 if self.q >= 1 else 1.25)
                h = pol(az + self.rnd(-1.5, 1.5), self.rnd(-0.3, 0.4)) + down * (hang * 0.6)
                tang = h - u * h.dot(u)
                if tang.length < 1e-3:
                    tang = pol(az + 1.57, 0)
                d = (tang.normalized() + u * 0.35).normalized()
                skin = center + Vector((u.x * radii[0], u.y * radii[1], u.z * radii[2])) * self.rnd(0.58, 0.7)
                p = skin - d * (ln * 0.4)
                base_c = self.jit(mul(c0, 0.62 + 0.14 * t), 0.05)
                tip_c = self.jit(mul(mix(c0, c1, 0.5), 0.6 + 0.16 * t), 0.05)
                self.diamond(p, d, ln, ln * max(width, 0.3) * 1.1, base_c, tip_c, w, w_tip * 0.8, up=u,
                             fold=abs(fold) * 0.8 + 0.08, droop=0.1 + droop * 0.15, value=self.rnd(0.78, 1.0))
        n = self.n(n * dense, 7)
        ph = self.rnd(0, 6.28)
        r_lo, r_hi = (0.74, 1.0) if depth else (0.76, 0.9)
        for i in range(n):
            y = 1 - (i + 0.5) / n * (1 - lo)
            az = i * 2.399 + ph
            u = pol(az, math.asin(max(-1.0, min(1.0, y))))
            t = (y - lo) / (1 - lo)
            ln = leaf * self.rnd(0.8, 1.05) * (1.0 if self.q >= 1 else 1.25)
            # The leaf lies on the clump's skin like a shingle: along the surface (sideways and a little down),
            # its tip lifted just clear, its face turned outward.
            h = pol(az + self.rnd(-1.3, 1.3), self.rnd(-0.2, 0.3)) + down * (hang * (1.2 - 0.7 * t))
            tang = h - u * h.dot(u)
            if tang.length < 1e-3:
                tang = pol(az + 1.57, 0)
            d = (tang.normalized() + u * 0.22).normalized()
            skin = center + Vector((u.x * radii[0], u.y * radii[1], u.z * radii[2])) * self.rnd(r_lo, r_hi)
            p = skin - d * (ln * 0.42)
            base_c = self.jit(mix(mul(c0, 0.8), c0, t), 0.05)
            tip_c = self.jit(mix(mul(c1, 0.74), c1, t), 0.06)
            self.diamond(p, d, ln, ln * max(width, 0.3) * 1.15, base_c, tip_c, w, w_tip, up=u, fold=abs(fold) * 0.8 + 0.08,
                         droop=0.1 + droop * 0.15, value=self.rnd(0.8, 1.16) * (0.88 + 0.16 * t))

    def spindle(self, base, d, length, radius, c0, c1, w0=0.0, w1=0.0, sides=4, profile=(0.35, 1.0, 0.75, 0.0),
                smooth=True, cmid=None):
        """A closed bud/spike shape along d: a tube whose radius follows `profile`."""
        base = Vector(base)
        d = Vector(d).normalized()
        n = len(profile)
        pts = [base + d * (length * i / (n - 1)) for i in range(n)]
        radii = [max(radius * p, 1e-5) for p in profile]
        o = len(self.c)
        self.tube(pts, radii, self.sides(sides), c0, c1, w0, w1, smooth=smooth, cap=False)
        if cmid:
            s = self.sides(sides)
            for i in range(1, n - 1):
                for j in range(s):
                    self.c[o + i * s + j] = mix(cmid, self.c[o + i * s + j], 0.35)

    def fan(self, center, normal, pts2d, size, c_center, c_edge, w=0.5, lift=0.0, xaxis=None, smooth=False):
        """A flat polygon given as 2D outline points (x across, y along), fanned from a centre point.
        Used for lobed leaves, star flowers and petals. lift raises the centre (a cup or a dome)."""
        center = Vector(center)
        normal = Vector(normal).normalized()
        x = Vector(xaxis) if xaxis is not None else normal.cross(UP)
        if x.length < 1e-4:
            x = Vector((1, 0, 0))
        x = (x - normal * x.dot(normal)).normalized()
        y = normal.cross(x)
        verts = [center + normal * (lift * size)]
        cols = [c_center]
        for px, py in pts2d:
            verts.append(center + (x * px + y * py) * size)
            cols.append(c_edge)
        n = len(pts2d)
        faces = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
        self.add(verts, cols, [w] * len(verts), faces, smooth)

    def star(self, center, normal, r, c_center, c_edge, w=0.5, points=5, inner=0.42, cup=-0.25, spin=0.0):
        pts = []
        for i in range(points * 2):
            a = math.pi * i / points + spin
            rr = 1.0 if i % 2 == 0 else inner
            pts.append((math.cos(a) * rr, math.sin(a) * rr))
        if self.q < 1:
            pts = pts[::2]
            r *= 0.85
        self.fan(center, normal, pts, r, c_center, c_edge, w, lift=cup)

    def box(self, center, size, col, rot_y=0.0, tilt=(0.0, 0.0), w=0.0, col_top=None, jitter=0.0):
        """A block (stone, stake). Flat shaded. tilt = (lean about x, lean about z)."""
        c = Vector(center)
        sx, sy, sz = (s * 0.5 for s in size)
        cy, sn = math.cos(rot_y), math.sin(rot_y)
        verts, cols = [], []
        for dy in (-1, 1):
            for dx, dz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                k = 1 - 0.08 * (dy > 0)
                x, y, z = dx * sx * k, dy * sy, dz * sz * k
                x += y * tilt[1]
                z += y * tilt[0]
                if jitter:
                    x += self.rnd(-jitter, jitter)
                    y += self.rnd(-jitter, jitter) * 0.5
                    z += self.rnd(-jitter, jitter)
                verts.append(c + Vector((x * cy - z * sn, y, x * sn + z * cy)))
                cols.append(self.jit(col_top if (dy > 0 and col_top) else col, 0.05))
        faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
        self.add(verts, cols, [w] * 8, faces, False)

    def merge(self, other, offset=(0, 0, 0), scale=1.0, rot_y=0.0):
        c, s = math.cos(rot_y), math.sin(rot_y)
        o = Vector(offset)
        vs = [Vector((p.x * c - p.z * s, p.y, p.x * s + p.z * c)) * scale + o for p in other.v]
        base = len(self.v)
        self.v += vs
        self.c += other.c
        self.w += other.w
        self.aof += other.aof
        self.f += [tuple(base + i for i in f) for f in other.f]
        self.sm += other.sm

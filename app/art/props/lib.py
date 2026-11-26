# Small modelling kit for the Prism Garden hero props (Blender 4.5, bpy + bmesh).
# Everything is built from code, painted into one corner colour attribute ("Col", linear RGB,
# alpha 1) and darkened by a ray-cast ambient-occlusion pass. No textures, no UVs.
#
# Blender space: Z up, front = -Y. The glTF exporter turns that into +Y up, front = +Z.

import math
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

COL = 'Col'
RNG = random.Random(1)


def seed(n):
    RNG.seed(n)


def _lin(c):
    return ((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92


def hx(h):
    """0xRRGGBB (sRGB) -> linear Vector."""
    return Vector((_lin(((h >> 16) & 255) / 255), _lin(((h >> 8) & 255) / 255), _lin((h & 255) / 255)))


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(e0, e1, x):
    if e0 == e1:
        return 0.0 if x < e0 else 1.0
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


class Part:
    """A piece of geometry being built. Paint first, then transform, then add it to an Obj."""

    def __init__(self):
        self.bm = bmesh.new()
        self.bm.loops.layers.float_color.new(COL)
        self.wear = set()

    def col(self):
        return self.bm.loops.layers.float_color[COL]

    def tf(self, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
        s = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
        m = Matrix.LocRotScale(Vector(loc), Euler(rot, 'XYZ'), Vector(s))
        self.bm.transform(m)
        if s[0] * s[1] * s[2] < 0:
            bmesh.ops.reverse_faces(self.bm, faces=self.bm.faces[:])
        return self

    def bevel(self, w, which='all'):
        bm = self.bm
        bm.normal_update()
        orig = [f.normal.copy() for f in bm.faces]
        es = bm.edges[:]
        if which != 'all':
            zs = [v.co.z for v in bm.verts]
            z0, z1, eps = min(zs), max(zs), 1e-5

            def cls(e):
                a, b = e.verts[0].co.z, e.verts[1].co.z
                if a > z1 - eps and b > z1 - eps:
                    return 'top'
                if a < z0 + eps and b < z0 + eps:
                    return 'bottom'
                return 'vertical'

            if which == 'notbottom':
                es = [e for e in es if cls(e) != 'bottom']
            else:
                es = [e for e in es if cls(e) == which]
        bmesh.ops.bevel(bm, geom=es, offset=w, offset_type='OFFSET', segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
        bm.normal_update()
        self.wear = {f for f in bm.faces if max(f.normal.dot(n) for n in orig) < 0.995}
        return self

    def paint(self, color, jit=0.06, grad=(0.88, 1.06), wear=1.25, faces=None, axis=2):
        """color: linear Vector, or f(co, normal) -> Vector. grad: bottom/top multiplier along axis."""
        bm = self.bm
        bm.normal_update()
        col = self.col()
        vs = [v.co[axis] for v in bm.verts]
        z0 = min(vs)
        span = max(max(vs) - z0, 1e-6)
        for f in (faces if faces is not None else bm.faces):
            fj = 1 + RNG.uniform(-jit, jit)
            w = wear if f in self.wear else 1.0
            for l in f.loops:
                co = l.vert.co
                base = color(co, f.normal) if callable(color) else color
                c = base * (fj * w * lerp(grad[0], grad[1], (co[axis] - z0) / span))
                l[col] = (c[0], c[1], c[2], 1.0)
        return self

    def drop(self, direction, tol=0.9):
        """Delete faces looking along `direction` (hidden undersides and the like)."""
        d = Vector(direction).normalized()
        self.bm.normal_update()
        gone = [f for f in self.bm.faces if f.normal.dot(d) > tol]
        bmesh.ops.delete(self.bm, geom=gone, context='FACES')
        return self

    def add(self, *parts):
        for p in parts:
            me = bpy.data.meshes.new('tmp')
            p.bm.to_mesh(me)
            self.bm.from_mesh(me)
            bpy.data.meshes.remove(me)
            p.bm.free()
        return self

    def tris(self):
        return sum(len(f.verts) - 2 for f in self.bm.faces)


def _finish(p, color, bevel=0.0, edges='all', **kw):
    if bevel:
        p.bevel(bevel, edges)
    if color is not None:
        p.paint(color, **kw)
    return p


def box(sx, sy, sz, color=None, taper=None, base=False, **kw):
    """Centred box. base=True puts its foot on z=0. taper=(tx, ty) scales the top face."""
    p = Part()
    bmesh.ops.create_cube(p.bm, size=1.0)
    for v in p.bm.verts:
        top = v.co.z > 0
        v.co.x *= sx * (taper[0] if taper and top else 1)
        v.co.y *= sy * (taper[1] if taper and top else 1)
        v.co.z = v.co.z * sz + (sz / 2 if base else 0)
    return _finish(p, color, **kw)


def lathe2(rings, color=None, cap_bottom=False, cap_top=False, **kw):
    """rings: list of rings, each a list of n (x, y, z) points going round counter-clockwise (seen from +Z),
    rings ordered so the surface normal is 'ring direction x profile direction'. A ring of one point is a pole."""
    p = Part()
    bm = p.bm
    vr = [[bm.verts.new(q) for q in ring] for ring in rings]
    for a, b in zip(vr, vr[1:]):
        n = max(len(a), len(b))
        for j in range(n):
            k = (j + 1) % n
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[k], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[j], a[k], b[0]))
            else:
                bm.faces.new((a[j], a[k], b[k], b[j]))
    if cap_bottom and len(vr[0]) > 2:
        bm.faces.new(vr[0][::-1])
    if cap_top and len(vr[-1]) > 2:
        bm.faces.new(vr[-1])
    return _finish(p, color, **kw)


def lathe(profile, n, color=None, phase=0.0, **kw):
    """profile: [(r, z), ...] going up the outside (or down the inside). r == 0 makes a pole."""
    rings = []
    for r, z in profile:
        if r < 1e-6:
            rings.append([(0, 0, z)])
        else:
            rings.append([(r * math.cos(phase + j * 2 * math.pi / n), r * math.sin(phase + j * 2 * math.pi / n), z) for j in range(n)])
    return lathe2(rings, color, **kw)


def tube(path, radius, n, color=None, caps=True, **kw):
    pts = [Vector(q) for q in path]
    m = len(pts)
    rad = list(radius) if isinstance(radius, (list, tuple)) else [radius] * m
    T = []
    for i in range(m):
        a = pts[max(0, i - 1)]
        b = pts[min(m - 1, i + 1)]
        T.append((b - a).normalized())
    N = T[0].orthogonal().normalized()
    rings = []
    for i in range(m):
        N = (N - T[i] * N.dot(T[i])).normalized()
        B = T[i].cross(N)
        rings.append([tuple(pts[i] + (N * math.cos(j * 2 * math.pi / n) + B * math.sin(j * 2 * math.pi / n)) * rad[i]) for j in range(n)])
    # lathe2's winding wants "round x along" = outward, which is what N -> B round T gives.
    return lathe2(rings, color, cap_bottom=caps, cap_top=caps, **kw)


def prism(outline, z0, z1, color=None, **kw):
    """Counter-clockwise outline [(x, y), ...] extruded from z0 to z1."""
    p = Part()
    bm = p.bm
    b = [bm.verts.new((x, y, z0)) for x, y in outline]
    t = [bm.verts.new((x, y, z1)) for x, y in outline]
    n = len(b)
    bm.faces.new(b[::-1])
    bm.faces.new(t)
    for i in range(n):
        k = (i + 1) % n
        bm.faces.new((b[i], b[k], t[k], t[i]))
    return _finish(p, color, **kw)


def raw(verts, faces, color=None, **kw):
    p = Part()
    vs = [p.bm.verts.new(v) for v in verts]
    for f in faces:
        try:
            p.bm.faces.new([vs[i] for i in f])
        except ValueError:  # the back of a two-sided leaf: bmesh wants its own vertices
            p.bm.faces.new([p.bm.verts.new(verts[i]) for i in f])
    return _finish(p, color, **kw)


def hull(points, color=None, **kw):
    p = Part()
    bm = p.bm
    vs = [bm.verts.new(q) for q in points]
    r = bmesh.ops.convex_hull(bm, input=vs)
    junk = [g for g in r['geom_interior'] + r['geom_unused'] if isinstance(g, bmesh.types.BMVert)]
    if junk:
        bmesh.ops.delete(bm, geom=list(set(junk)), context='VERTS')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(p, color, **kw)


def rock(R, sx, sy, sz, npts, color=None, sink=0.25, cuts=2, rough=0.17, **kw):
    """A faceted stone: the convex hull of points on a lumpy ball, chiselled flat on a few sides, part-sunk."""
    planes = []
    for _ in range(cuts):
        d = Vector((R.gauss(0, 1), R.gauss(0, 1), R.uniform(-0.1, 0.9))).normalized()
        planes.append((d, R.uniform(0.55, 0.8)))
    pts = []
    for _ in range(npts):
        v = Vector((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1))).normalized() * (1 + R.uniform(-rough, rough * 0.7))
        for d, off in planes:
            k = v.dot(d)
            if k > off:
                v -= d * (k - off)
        z = v.z * sz + sz * (1 - 2 * sink)
        pts.append((v.x * sx, v.y * sy, max(z, -0.01)))
    return hull(pts, color, **kw)


def pane(p00, p10, p11, p01, nu, nv, color=None, **kw):
    """A flat grid of quads; the normal is u x v."""
    a, b, c, d = Vector(p00), Vector(p10), Vector(p11), Vector(p01)
    verts = []
    for j in range(nv + 1):
        for i in range(nu + 1):
            u, v = i / nu, j / nv
            verts.append(tuple(lerp(lerp(a, b, u), lerp(d, c, u), v)))
    faces = []
    for j in range(nv):
        for i in range(nu):
            k = j * (nu + 1) + i
            faces.append((k, k + 1, k + nu + 2, k + nu + 1))
    return raw(verts, faces, color, **kw)


_DIRS = None


def _hemi(n=28):
    global _DIRS
    if _DIRS is None:
        R = random.Random(99)
        _DIRS = []
        for i in range(n):
            u, v = (i + R.random()) / n, R.random()
            r, a = math.sqrt(u), 2 * math.pi * v
            _DIRS.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - u)))))
    return _DIRS


MOSS = (hx(0x5f9a63), hx(0x3d7350))
OBJECTS = []  # every finished bpy object, in build order


def _weather(bm, sky=1.12, under=0.8, ground_h=0.3, ground_dark=0.74, moss=0.0, moss_h=0.22, moss_top=0.0, nscale=5.0, vnoise=0.05, top_from=0.0):
    bm.normal_update()
    col = bm.loops.layers.float_color[COL]
    for f in bm.faces:
        nz = f.normal.z
        s = 1 + (sky - 1) * nz if nz >= 0 else 1 + (under - 1) * (-nz)
        for l in f.loops:
            co = l.vert.co
            c = Vector(l[col][:3]) * s
            c *= lerp(ground_dark, 1.0, smooth(0.0, ground_h, co.z))
            nv = noise.noise(co * nscale)
            c *= 1 + vnoise * 2 * nv
            if moss > 0:
                foot = smooth(moss_h, 0.0, co.z)
                top = moss_top * smooth(0.35, 0.85, l.vert.normal.z) * (1.0 if co.z >= top_from else 0.0)
                m = moss * max(foot, top) * smooth(-0.35, 0.25, noise.noise(co * nscale * 1.7 + Vector((7.1, 3.3, 1.7))))
                if m > 0:
                    mc = lerp(MOSS[1], MOSS[0], 0.5 + 0.5 * nv) * (0.75 + 0.3 * max(0.0, nz))
                    c = lerp(c, mc, min(1.0, m))
            l[col] = (c[0], c[1], c[2], 1.0)


def _ao(bm, dist=0.3, floor=0.5, ground=True, power=1.0):
    if not bm.faces:
        return
    bm.normal_update()
    bm.verts.index_update()
    tree = BVHTree.FromBMesh(bm, epsilon=0.0)
    col = bm.loops.layers.float_color[COL]
    dirs = _hemi()
    cache = {}
    for f in bm.faces:
        n = f.normal
        if n.length < 0.5:
            continue
        t = n.orthogonal().normalized()
        b = n.cross(t)
        cen = f.calc_center_median()
        for l in f.loops:
            key = (l.vert.index, round(n.x * 2), round(n.y * 2), round(n.z * 2))
            m = cache.get(key)
            if m is None:
                o = l.vert.co + n * 0.004 + (cen - l.vert.co) * 0.06
                occ = 0.0
                for d in dirs:
                    w = t * d.x + b * d.y + n * d.z
                    hit = tree.ray_cast(o, w, dist)
                    if hit[0] is not None:
                        occ += 1 - 0.7 * hit[3] / dist
                    elif ground and w.z < -1e-4:
                        tt = -o.z / w.z
                        if 0 <= tt < dist:
                            occ += 0.8 * (1 - 0.7 * tt / dist)
                m = floor + (1 - floor) * max(0.0, 1 - occ / len(dirs)) ** power
                cache[key] = m
            c = l[col]
            l[col] = (c[0] * m, c[1] * m, c[2] * m, 1.0)


class Obj(Part):
    """A finished prop. It keeps a second, plainer copy of itself for `<name>_lod1`: parts added with
    detail=True are left out of it, and `low=` swaps in a cheaper stand-in (an unbevelled block, say)."""

    def __init__(self, name, mat='kit'):
        super().__init__()
        self.name = name
        self.mat = mat
        self.props = {}
        self.low = Part()

    def add(self, *parts, detail=False, low=None):
        for p in parts:
            me = bpy.data.meshes.new('tmp')
            p.bm.to_mesh(me)
            self.bm.from_mesh(me)
            if low is None and not detail:
                self.low.bm.from_mesh(me)
            bpy.data.meshes.remove(me)
            p.bm.free()
        if low is not None:
            self.low.add(low)
        return self

    def add_low(self, *parts):
        self.low.add(*parts)
        return self

    def tf(self, **kw):
        Part.tf(self.low, **kw)
        return Part.tf(self, **kw)

    def weather(self, **kw):
        """The hand-painted pass, in final space: lighter where a face looks at the sky, darker underneath and
        near the ground, a little low-frequency colour drift, and moss creeping up from the foot / onto tops."""
        _weather(self.bm, **kw)
        _weather(self.low.bm, **kw)
        return self

    def ao(self, **kw):
        _ao(self.bm, **kw)
        _ao(self.low.bm, **kw)
        return self

    def finish(self, sharp=50, lod=None):
        """Makes the bpy object (and `<name>_lod1` when lod is a decimate ratio for the plain copy)."""
        out = []
        for name, bm, ratio in ((self.name, self.bm, None),) + (((self.name + '_lod1', self.low.bm, lod),) if lod else ()):
            me = bpy.data.meshes.new(name)
            bm.to_mesh(me)
            for p in me.polygons:
                p.use_smooth = True
            me.set_sharp_from_angle(angle=math.radians(sharp))
            me.color_attributes.active_color_name = COL
            me.color_attributes.render_color_index = me.color_attributes.find(COL)
            me.materials.append(material(self.mat))
            ob = bpy.data.objects.new(name, me)
            bpy.context.scene.collection.objects.link(ob)
            if ratio and ratio < 1:
                d = ob.modifiers.new('lod', 'DECIMATE')
                d.ratio = ratio
            wn = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
            wn.keep_sharp = True
            for k, v in self.props.items():
                ob[k] = v
            OBJECTS.append(ob)
            out.append(ob)
        return out[0]


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = COL
    nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9 if name != 'paper' else 0.7
    if name == 'glass':
        # Tinted and made emissive at runtime; lit here too so the preview renders show it glowing.
        nt.links.new(vc.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = 1.0
    return m


def tri_count(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    ev.to_mesh_clear()
    return n

# The signs (round 4): the finger-post in a clearing, the hanging name board on its post (the "post" marker),
# and the low name board that stands by a lamp. All three are made of the same things: sawn planks with
# chamfered edges, a slight bow, grain and end grain, iron nails, and a post seated in a little mound of soil.
#
# The grain is real: it is sampled from Poly Haven's "Oak Veneer 01" (CC0, art/vendor/polyhaven/oak_veneer_01,
# fetched by art/props/fetch_wood.py) into the planks' vertex colours, then tinted to our own wood colours.
# The kit still has no UVs and ships no wood texture. Without the file the grain is painted from noise instead.
#
# `marker_post` and `name_board` carry the four corners of the face a name is painted on, as custom
# properties s0x … s3z in glTF axes (x right, y up, z toward the viewer): bottom-left, bottom-right,
# top-right, top-left. The garden lays a painted quad there for the corners near the visitor.

import math
import os
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

from lib import Obj, Part, box, hx, lathe, lathe2, lerp, prism, rock, seed, smooth, tube
from pieces_a import IRON, IRON_KW, STONES, foot_stones

PI = math.pi
HERE = os.path.dirname(os.path.abspath(__file__))
GRAIN_FILE = os.path.join(HERE, '..', 'vendor', 'polyhaven', 'oak_veneer_01', 'oak_veneer_01_diff_1k.jpg')

POST = hx(0x5c4a3c)  # old dark timber
BOARD = hx(0x735846)  # the board a name is painted on: dark enough that light paint reads, light enough to show its grain at dusk
FINGER = hx(0x7d6552)  # the finger-post's arms: paler, weathered
SOIL = hx(0x3b2f29)
CREAM = hx(0xd9cdb4)

_GRAIN = None


def _grain_image():
    """The oak photograph as a luminance array (rows = along the grain), or False when it is not there."""
    global _GRAIN
    if _GRAIN is None:
        _GRAIN = False
        if os.path.exists(GRAIN_FILE):
            try:
                import numpy as np
                img = bpy.data.images.load(GRAIN_FILE)
                w, h = img.size
                px = np.empty(w * h * 4, dtype=np.float32)
                img.pixels.foreach_get(px)
                bpy.data.images.remove(img)
                px = px.reshape(h, w, 4)
                _GRAIN = px[:, :, 0] * 0.3 + px[:, :, 1] * 0.59 + px[:, :, 2] * 0.11
            except Exception as e:  # an unreadable file is not worth failing the build for
                print('grain: could not read', GRAIN_FILE, e)
        else:
            print('grain: no', GRAIN_FILE, '(run art/props/fetch_wood.py); painting it from noise instead')
    return _GRAIN


def grain_fn(R, length, width, nu, nv, strength=1.0):
    """f(u, v) -> brightness around 1: the grain of one board, u along it, v across."""
    amp = 0.4 * strength
    g = _grain_image()
    if g is False:
        ox, oy = R.uniform(0, 50), R.uniform(0, 50)

        def f(u, v):
            wob = noise.noise(Vector((u * 1.3 * length * 4, oy, ox))) * 0.5
            return 1 + amp * 1.6 * noise.noise(Vector((v * width * 60 + wob + ox, u * length * 1.5, oy)))
        return f
    h, w = g.shape
    # A window of the photograph, about 1 px per millimetre across the grain. It is read in small blocks (the mesh
    # is far coarser than the photo), and the blocks' own darkest and palest set the contrast, so the grain shows
    # however quiet the photograph is.
    span_x = min(w - 2, max(48, int(width / 0.001)))
    span_y = min(h - 2, max(96, int(length / 0.0016)))
    x0 = R.randrange(0, w - span_x)
    y0 = R.randrange(0, h - span_y)
    win = g[y0:y0 + span_y, x0:x0 + span_x]
    gw, gh = max(4, nv * 3), max(3, nu * 2)
    grid = []
    for j in range(gh):
        ya, yb = int(span_y * j / gh), max(int(span_y * (j + 1) / gh), int(span_y * j / gh) + 1)
        row = []
        for i in range(gw):
            xa, xb = int(span_x * i / gw), max(int(span_x * (i + 1) / gw), int(span_x * i / gw) + 1)
            row.append(float(win[ya:yb, xa:xb].mean()))
        grid.append(row)
    flat = sorted(q for row in grid for q in row)
    lo, hi = flat[int(len(flat) * 0.06)], flat[int(len(flat) * 0.94)]
    span = max(hi - lo, 1e-5)

    def f(u, v):
        x = max(0.0, min(1.0, v)) * (gw - 1)
        y = max(0.0, min(1.0, u)) * (gh - 1)
        i, j = min(int(x), gw - 2), min(int(y), gh - 2)
        fx, fy = x - i, y - j
        val = lerp(lerp(grid[j][i], grid[j][i + 1], fx), lerp(grid[j + 1][i], grid[j + 1][i + 1], fx), fy)
        t = max(0.0, min(1.0, (val - lo) / span))
        t = t * t * (3 - 2 * t)  # push the bands apart: early wood pale, late wood dark
        return 1 + amp * (t * 2 - 1)
    return f


def plank(R, outline, thick, color, nu=7, nv=5, chamfer=0.006, bow=0.004, cup=0.0, twist=0.0, grain=1.0, tip=None,
          back_plain=True, all_faces=False):
    """A sawn board. `outline` is [(x, z)], counter-clockwise seen from the front; the front face looks along -Y and
    sits at y = -thick / 2. Chamfered all round, its faces sliced nu x nv (the cuts across the width unevenly
    spaced, like growth rings) so it can bow and carry grain, painted, then bent: bow pushes the middle of its
    length toward the viewer, cup does the same across its width, twist winds it.
    tip = (u_from, colour): old paint on the far end (a way-mark).
    back_plain: nobody reads the back, so it is one flat face. all_faces: a post, seen from every side, keeps its
    slices on the narrow faces too."""
    xs = [p[0] for p in outline]
    zs = [p[1] for p in outline]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    length, width = x1 - x0, z1 - z0
    p = prism([(x, z) for x, z in outline], -thick / 2, thick / 2)
    p.tf(rot=(PI / 2, 0, 0))  # outline y -> z, the prism's top (z = +thick/2) -> the front (y = -thick/2)
    bm = p.bm
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if chamfer:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=chamfer, offset_type='OFFSET', segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
    for i in range(1, nu):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=(x0 + length * i / nu, 0, 0), plane_no=(1, 0, 0))
    for j in range(1, nv):
        zc = z0 + width * (j + R.uniform(-0.28, 0.28)) / nv
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=(0, 0, zc), plane_no=(0, 0, 1))
    bm.normal_update()
    if back_plain:
        back = [f for f in bm.faces if f.normal.y > 0.99]
        if len(back) > 1:
            bmesh.ops.dissolve_faces(bm, faces=back, use_verts=False)
            bm.normal_update()
    if not all_faces:
        # The narrow faces and the chamfers do not need the slices: melt them back into long faces. The corners
        # they share with the sliced faces stay, so there are no cracks.
        keep = [f for f in bm.faces if abs(f.normal.y) > 0.99 and len(f.verts) == 4]
        kv = {v for f in keep for v in f.verts}
        ke = {e for f in keep for e in f.edges}
        bmesh.ops.dissolve_limit(bm, angle_limit=0.02, use_dissolve_boundaries=False, verts=[v for v in bm.verts if v not in kv],
                                 edges=[e for e in bm.edges if e not in ke], delimit=set())
        bm.normal_update()
    g = grain_fn(R, length, width, nu, nv, grain)
    ring = 2 * PI / max(width / max(nv, 1) * 2.0, 1e-4)
    tone = R.uniform(0.94, 1.06)

    def col(co, n):
        u = (co.x - x0) / length
        v = (co.z - z0) / width
        if abs(n.z) > 0.9:  # a narrow face: its own run of grain
            v = 0.15 + 0.7 * (co.y / thick + 0.5)
        k = g(u, v) * tone
        c = color * k
        # dark streaks get a touch redder, pale ones a touch greyer: weathered timber, not paint
        c = Vector((c.x * (1 + 0.3 * (1 - k)), c.y, c.z * (1 - 0.35 * (1 - k))))
        if abs(n.y) > 0.9:
            pass
        elif abs(n.z) > 0.9:
            c *= 0.86
        elif abs(n.y) < 0.35:  # an end, square or cut to a point: the rings show, and it has drunk the rain
            c = color * (0.6 + 0.2 * (0.5 + 0.5 * math.sin(co.z * ring + co.y * ring * 1.7)))
        else:
            c *= 1.25  # a worn edge
        if tip and u > tip[0] + 0.05 * noise.noise(Vector((v * 6, 3.1, tone * 9))) and abs(n.y) > 0.3:
            flake = 0.55 + 0.45 * smooth(-0.25, 0.1, noise.noise(Vector((u * 14, v * 9, tone * 5))))
            c = lerp(c, tip[1] * (0.86 + 0.14 * k), 0.82 * flake)
        return c

    p.paint(col, jit=0.0, grad=(1, 1), wear=1.0)
    for vtx in bm.verts:
        u = (vtx.co.x - x0) / length
        v = (vtx.co.z - z0) / width
        vtx.co.y -= bow * (1 - (2 * u - 1) ** 2) + cup * (1 - (2 * v - 1) ** 2)
        if twist:
            a = twist * (u - 0.5)
            zc = vtx.co.z - (z0 + z1) / 2
            y, z = vtx.co.y, zc
            vtx.co.y = y * math.cos(a) - z * math.sin(a)
            vtx.co.z = y * math.sin(a) + z * math.cos(a) + (z0 + z1) / 2
    return p


def timber(R, height, side, color, depth=None, nu=5, grain=0.9, sink=0.08):
    """A square post standing on z = -sink .. height, with grain running up it."""
    depth = depth or side
    p = plank(R, [(-sink, -side / 2), (height, -side / 2), (height, side / 2), (-sink, side / 2)], depth, color, nu=nu, nv=3,
              chamfer=min(side, depth) * 0.12, bow=0.0, grain=grain, back_plain=False, all_faces=True)
    p.tf(rot=(0, -PI / 2, 0))  # x -> up
    return p


def post_cap(side, z, color, depth=None, rise=None):
    """The top of a post cut to four slopes, so the rain runs off. Its end grain shows as rings."""
    depth = depth or side
    rise = rise or side * 0.42
    hx_, hy_ = side / 2, depth / 2
    rings = [
        [(-hx_, -hy_, z), (hx_, -hy_, z), (hx_, hy_, z), (-hx_, hy_, z)],
        [(-hx_ * 0.5, -hy_ * 0.5, z + rise * 0.55), (hx_ * 0.5, -hy_ * 0.5, z + rise * 0.55), (hx_ * 0.5, hy_ * 0.5, z + rise * 0.55), (-hx_ * 0.5, hy_ * 0.5, z + rise * 0.55)],
        [(0, 0, z + rise)],
    ]

    def col(co, n):
        r = math.hypot(co.x, co.y) / max(hx_, hy_)
        return color * (0.74 + 0.3 * (0.5 + 0.5 * math.cos(r * 9.5)))
    return lathe2(rings, col, jit=0.03, grad=(1, 1))


def mound(R, r, h, hug, n=8):
    """Soil heaped and trodden round the foot of a post."""
    rings = []
    for k, (rr, zz) in enumerate(((r, -0.01), (r * 0.72, h * 0.5), (hug * 1.5, h * 0.92), (hug * 0.9, h))):
        ring = []
        for j in range(n):
            a = j * 2 * PI / n + 0.2 * k
            q = rr * (1 + (R.uniform(-0.16, 0.16) if k < 2 else R.uniform(-0.05, 0.05)))
            ring.append((q * math.cos(a), q * math.sin(a), zz + (R.uniform(-0.008, 0.008) if 0 < k < 3 else 0)))
        rings.append(ring)

    def col(co, n_):
        return SOIL * (0.85 + 0.3 * (0.5 + 0.5 * noise.noise(co * 14)))
    return lathe2(rings, col, jit=0.06, grad=(0.9, 1.08))


def nail(x, y, z, r=0.009):
    """An iron nail head on a face that looks along -Y."""
    return lathe([(r, 0), (r * 0.8, r * 0.55), (0, r * 0.8)], 4, IRON, phase=0.6, **IRON_KW).tf(rot=(PI / 2, 0, 0)).tf(loc=(x, y, z))


class Frame:
    """Four points that go through the same moves as the board they belong to (see Part.tf)."""

    def __init__(self, pts):
        self.pts = [Vector(q) for q in pts]

    def tf(self, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
        m = Matrix.LocRotScale(Vector(loc), Euler(rot, 'XYZ'), Vector((scale, scale, scale)))
        self.pts = [m @ q for q in self.pts]
        return self

    def props(self):
        out = {}
        for i, q in enumerate(self.pts):
            out[f's{i}x'], out[f's{i}y'], out[f's{i}z'] = round(q.x, 4), round(q.z, 4), round(-q.y, 4)  # Blender -> glTF
        return out


SIGN_ASPECT = 3.2  # width : height of the painted face, the same on every board (the garden's text slots match it)


def face_frame(fw, thick, bow):
    """The part of a board's front a name is painted on, fw wide: a hair in front of where the bow stands proudest."""
    y = -thick / 2 - bow - 0.0035
    hw, hh = fw / 2, fw / SIGN_ASPECT / 2
    return Frame([(-hw, y, -hh), (hw, y, -hh), (hw, y, hh), (-hw, y, hh)])


# ---------------------------------------------------------------- the finger-post in a clearing

def signpost():
    seed(91)
    R = random.Random(91)
    o = Obj('signpost')
    ps = 0.105
    H = 1.82
    lean = (0.018, -0.022, 0.12)
    post = Part()
    post.add(timber(R, H, ps, POST, nu=6))
    post.add(post_cap(ps * 0.99, H - 0.001, POST * 1.25))
    # an iron band under the cap, with its clasp
    b = ps / 2 + 0.004
    post.add(lathe([(b * 1.414, H - 0.11), (b * 1.414 + 0.003, H - 0.1), (b * 1.414 + 0.003, H - 0.075), (b * 1.414, H - 0.065)], 4, IRON, phase=PI / 4, **IRON_KW))
    post.add(box(0.03, 0.012, 0.05, IRON, **IRON_KW).tf(loc=(0.02, -b - 0.004, H - 0.087)))
    low = box(ps, ps, H + 0.04, POST, base=True, jit=0.06, grad=(0.75, 1.1)).drop((0, 0, -1))
    # the arms: (height, length, width, which face, tilt, old paint on the tip)
    arms = ((1.56, 0.74, 0.165, 'front', 0.035, True), (1.34, 0.66, 0.15, 'back', -0.05, False), (1.13, 0.58, 0.14, 'side', 0.02, True))
    th = 0.03
    # Where words go on each arm (garden-fingers.ts paints them): both faces, between the post and the old
    # paint on the tip. Exported as w<arm><a|b><0..3><xyz>, corner order bottom-left, bottom-right, top-right,
    # top-left as read by someone standing in front of that face, so the words run towards the tip on face a
    # and away from it on face b, the way a finger-post is lettered.
    frames = []
    for k, (z, ln, wd, face, tilt, painted) in enumerate(arms):
        back_, point = -0.13, 0.115
        outline = [(back_, -wd / 2), (ln - point, -wd / 2), (ln, 0.0), (ln - point, wd / 2), (back_, wd / 2)]
        arm = Part()
        arm.add(plank(R, outline, th, FINGER * R.uniform(0.9, 1.08), nu=7, nv=6, chamfer=0.0065, bow=0.007, cup=0.002, twist=R.uniform(-0.05, 0.05), grain=1.15,
                      tip=(0.8, CREAM) if painted else None, back_plain=False))
        for nx, nz in ((-0.028, 0.034), (0.03, -0.036)):
            arm.add(nail(nx, -th / 2 - 0.001, nz))
        arm_low = prism(outline, -th / 2, th / 2, FINGER, jit=0.05, grad=(1, 1)).tf(rot=(PI / 2, 0, 0))
        x0 = ps / 2 + 0.03
        x1 = (back_ + 0.8 * (ln - back_) - 0.02) if painted else (ln - point - 0.025)
        hz = wd * 0.34
        ya = -th / 2 - 0.007 - 0.004
        yb = th / 2 + 0.007 + 0.004
        fa = Frame([(x0, ya, -hz), (x1, ya, -hz), (x1, ya, hz), (x0, ya, hz)])
        fb = Frame([(x1, yb, -hz), (x0, yb, -hz), (x0, yb, hz), (x1, yb, hz)])
        off = ps / 2 + th / 2 + 0.001
        for q in (arm, arm_low, fa, fb):
            q.tf(rot=(0, -tilt, 0))
            if face == 'front':
                q.tf(loc=(0, -off, z))
            elif face == 'back':
                q.tf(rot=(0, 0, PI)).tf(loc=(0, off, z))
            else:
                q.tf(rot=(0, 0, -PI / 2)).tf(loc=(-off, 0, z))
        post.add(arm)
        low.add(arm_low)
        frames.append((k, 'a', fa))
        frames.append((k, 'b', fb))
    post.tf(rot=lean)
    low.tf(rot=lean)
    for k, side, fr in frames:
        fr.tf(rot=lean)
        for key, v in fr.props().items():
            o.props[f'w{k}{side}{key[1:]}'] = v
    o.add(post, low=low)
    o.add(mound(R, 0.25, 0.085, ps / 2))
    # two wedge stones driven in beside the post, and a few lying about
    for a, d, s in ((0.5, 0.1, 1.0), (3.5, 0.105, 0.85)):
        o.add(rock(R, 0.05 * s, 0.035 * s, 0.07 * s, 10, STONES[R.randrange(4)], sink=0.12, cuts=2, jit=0.08).tf(loc=(math.cos(a) * d, math.sin(a) * d, 0.035), rot=(0.25 * math.sin(a), -0.25 * math.cos(a), a)), detail=True)
    foot_stones(o, R, [(0.24, 0.1, 1.2), (-0.2, -0.17, 1.0), (0.03, 0.27, 0.8), (-0.26, 0.12, 0.6)], size=0.08)
    o.weather(moss=0.8, moss_h=0.06, moss_top=0.0, ground_h=0.34, ground_dark=0.7, vnoise=0.06, sky=1.16)
    o.ao(dist=0.16, floor=0.48)
    return o.finish(lod=0.9)


# ---------------------------------------------------------------- the "post" marker: a name board hanging from an arm

def marker_post():
    seed(92)
    R = random.Random(92)
    o = Obj('marker_post')
    px = -0.28
    ps = 0.085
    H = 1.25
    az = 0.99  # the arm
    lean = (0.0, -0.022, 0.07)
    g, low = Part(), Part()
    g.add(timber(R, H, ps, POST, nu=5))
    g.add(post_cap(ps * 0.99, H - 0.001, POST * 1.25))
    low.add(box(ps, ps, H + 0.03, POST, base=True, jit=0.06, grad=(0.75, 1.1)).drop((0, 0, -1)))
    # the arm: a through tenon, pegged
    arm_l, arm_h, arm_t, tail = 0.8, 0.062, 0.05, 0.12
    g.add(plank(R, [(-tail, -arm_h / 2), (arm_l - tail, -arm_h / 2), (arm_l - tail, arm_h / 2), (-tail, arm_h / 2)], arm_t, POST * 1.14, nu=5, nv=2,
                chamfer=0.006, bow=0.0, back_plain=False).tf(loc=(0, 0, az)))
    low.add(box(arm_l, arm_t, arm_h, POST * 1.14, jit=0.05).tf(loc=(arm_l / 2 - tail, 0, az)))
    g.add(lathe([(0.011, 0), (0.011, 0.012), (0.007, 0.016), (0, 0.016)], 6, POST * 1.5, jit=0.05).tf(rot=(PI / 2, 0, 0)).tf(loc=(0.0, -ps / 2, az)))
    # an iron stay from the head of the post down to the arm, the way an inn sign is hung
    sa, sb = (ps / 2 - 0.004, 0, H - 0.07), (0.4, 0, az + arm_h / 2 - 0.002)
    g.add(tube([sa, sb], 0.0065, 4, IRON, caps=False, **IRON_KW))
    low.add(tube([sa, sb], 0.008, 3, IRON, caps=False, **IRON_KW))
    for q in (sa, sb):
        g.add(lathe([(0, -0.012), (0.013, -0.004), (0.013, 0.004), (0, 0.012)], 5, IRON, **IRON_KW).tf(loc=q))

    # the board, hung on two iron hooks
    bw, bh, bt, bow = 0.56, 0.2, 0.026, 0.004
    hang = 0.05
    bcx = 0.1 + bw / 2
    bcz = az - arm_h / 2 - hang - bh / 2
    sway = (0.045, 0.0, -0.028)
    board = Part()
    board.add(plank(R, [(-bw / 2, -bh / 2), (bw / 2, -bh / 2), (bw / 2, bh / 2), (-bw / 2, bh / 2)], bt, BOARD, nu=6, nv=8, chamfer=0.007, bow=bow, cup=0.0015, grain=1.0))
    for sx in (-1, 1):
        for sz in (-1, 1):
            board.add(nail(sx * (bw / 2 - 0.02), -bt / 2 - 0.001, sz * (bh / 2 - 0.022), r=0.0065))
    frame = face_frame(bw - 0.08, bt, bow)
    board_low = box(bw, bt, bh, BOARD, jit=0.04)
    for q in (board, board_low, frame):
        q.tf(rot=sway).tf(loc=(bcx, 0, bcz))
    g.add(board)
    low.add(board_low)
    for sx in (-1, 1):
        x = bcx + sx * (bw / 2 - 0.085)
        g.add(tube([(x, 0, az - arm_h / 2 + 0.004), (x + 0.003, 0, bcz + bh / 2 - 0.012 + sx * 0.007)], 0.0055, 4, IRON, caps=False, **IRON_KW))
        g.add(lathe([(0.011, -0.007), (0.0145, 0), (0.011, 0.007)], 5, IRON, **IRON_KW).tf(rot=(PI / 2, 0, 0)).tf(loc=(x, 0, az - arm_h / 2 - 0.004)))
        low.add(tube([(x, 0, az - arm_h / 2), (x, 0, bcz + bh / 2 - 0.01)], 0.007, 3, IRON, caps=False, **IRON_KW))
    for q in (g, low, frame):
        q.tf(rot=lean).tf(loc=(px, 0, 0))
    o.add(g, low=low)
    o.add(mound(R, 0.2, 0.07, ps / 2).tf(loc=(px, 0, 0)))
    foot_stones(o, R, [(px + 0.17, 0.08, 1.0), (px - 0.13, -0.1, 0.8), (px + 0.04, -0.18, 0.6)], size=0.07)
    o.weather(moss=0.75, moss_h=0.05, ground_h=0.3, ground_dark=0.72, vnoise=0.05, sky=1.14)
    o.ao(dist=0.12, floor=0.5)
    o.props = frame.props()
    return o.finish(lod=0.9)


# ---------------------------------------------------------------- the low name board that stands by a lamp

def name_board():
    seed(93)
    R = random.Random(93)
    o = Obj('name_board')
    bw, bh, bt, bow = 0.62, 0.205, 0.026, 0.004
    back = 0.3  # how far it leans back, radians: it is read from above
    cz = 0.4  # middle of the board, along the stake
    sw, sd, sl = 0.06, 0.045, 0.6
    part, low = Part(), Part()
    stake = timber(R, sl, sw, POST, depth=sd, nu=2, grain=0.8, sink=0.1)
    stake.add(post_cap(sw * 0.99, sl - 0.001, POST * 1.25, depth=sd * 0.99, rise=0.028))
    stake.tf(loc=(0.0, bt / 2 + sd / 2, 0))
    part.add(stake)
    low.add(box(sw, sd, sl + 0.02, POST, base=True, jit=0.06).drop((0, 0, -1)).tf(loc=(0, bt / 2 + sd / 2, 0)))
    part.add(plank(R, [(-bw / 2, -bh / 2), (bw / 2, -bh / 2), (bw / 2, bh / 2), (-bw / 2, bh / 2)], bt, BOARD, nu=5, nv=7, chamfer=0.007, bow=bow, cup=0.0015,
                   twist=0.012, grain=1.0).tf(rot=(0, 0.022, 0)).tf(loc=(0, 0, cz)))
    low.add(box(bw, bt, bh, BOARD, jit=0.04).tf(rot=(0, 0.022, 0)).tf(loc=(0, 0, cz)))
    for sx in (-1, 1):  # two nails at each end: it is nailed to a batten across the stake
        for sz in (-1, 1):
            part.add(nail(sx * (bw / 2 - 0.02), -bt / 2 - 0.001, cz + sz * (bh / 2 - 0.024) + sx * 0.022 * (bw / 2), r=0.0065))
    frame = face_frame(bw - 0.08, bt, bow).tf(rot=(0, 0.022, 0)).tf(loc=(0, 0, cz))
    for q in (part, low, frame):
        q.tf(rot=(-back, 0, 0)).tf(loc=(0, -0.02, 0))
    o.add(part, low=low)
    foot_y = bt / 2 + sd / 2 - 0.02
    o.add(mound(R, 0.15, 0.05, 0.04, n=6).tf(loc=(0, foot_y + 0.01, 0)))
    foot_stones(o, R, [(0.13, foot_y + 0.05, 0.8), (-0.11, foot_y - 0.07, 0.6)], size=0.06)
    o.weather(moss=0.7, moss_h=0.04, ground_h=0.22, ground_dark=0.74, vnoise=0.05, sky=1.14)
    o.ao(dist=0.1, floor=0.52)
    o.props = frame.props()
    return o.finish(lod=0.9)


ALL = [signpost, marker_post, name_board]

"""Builds public/models/kit-plants.glb: the twelve corner plants, the woods, and ground dressing.

Run from app/:
    ~/.local/bin/blender -b -P art/build_plants.py                 # build + export the raw GLB
    ~/.local/bin/blender -b -P art/build_plants.py -- --preview    # also render contact sheets to art/preview/
    npx gltf-transform meshopt art/plants/build/kit-plants.raw.glb public/models/kit-plants.glb

Everything is generated from the code in art/plants/ (seeded, so a rebuild gives the same meshes).
Vertex colour COLOR_0: RGB = painted albedo x baked ambient occlusion, A = 1 - wind weight.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'plants'))
import lib  # noqa: E402
import species  # noqa: E402
import woods  # noqa: E402

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
BUILD = os.path.join(HERE, 'plants', 'build')
PREVIEW = os.path.join(HERE, 'preview')
LOD1_Q = 0.3


def srgb2lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


# ---------------------------------------------------------------- ambient occlusion
def _hemisphere(n=20):
    out = []
    for i in range(n):
        z = (i + 0.5) / n  # cosine-ish spread
        r = math.sqrt(1 - z * z)
        a = i * 2.39996
        out.append((math.cos(a) * r, math.sin(a) * r, z))
    return out


HEMI = _hemisphere()


def bake_ao(m):
    """Returns one factor per vertex (0.45 .. 1): how open the sky is around it, counting the ground."""
    nv = len(m.v)
    normals = [Vector((0, 0, 0)) for _ in range(nv)]
    for f in m.f:
        a, b, c = m.v[f[0]], m.v[f[1]], m.v[f[2]]
        n = (b - a).cross(c - a)
        for i in f:
            normals[i] += n
    ymax = max(p.y for p in m.v)
    g = 60.0
    verts = [tuple(p) for p in m.v] + [(-g, -0.004, -g), (g, -0.004, -g), (g, -0.004, g), (-g, -0.004, g)]
    faces = list(m.f) + [(nv, nv + 1, nv + 2, nv + 3)]
    tree = BVHTree.FromPolygons(verts, faces, all_triangles=False, epsilon=0.0)
    reach = max(0.12, min(1.6, ymax * 0.45))
    eps = max(0.002, reach * 0.01)
    out = []
    for i in range(nv):
        n = normals[i]
        if n.length < 1e-12:
            out.append(1.0)
            continue
        n = n.normalized()
        t = n.cross(Vector((0, 1, 0)) if abs(n.y) < 0.9 else Vector((1, 0, 0))).normalized()
        b = n.cross(t)
        best = 0.0
        for sign in (1, -1):
            o = m.v[i] + n * (eps * sign)
            open_ = 0.0
            for hx_, hy, hz in HEMI:
                d = t * hx_ + b * hy + n * (hz * sign)
                hit = tree.ray_cast(o, d, reach)
                open_ += 1.0 if hit[0] is None else (hit[3] / reach) ** 1.5
            best = max(best, open_ / len(HEMI))
        out.append(max(m.aof[i], 0.45 + 0.55 * best ** 0.9))
    return out


# ---------------------------------------------------------------- Blender objects
def material():
    mat = bpy.data.materials.get('kit')
    if mat:
        return mat
    mat = bpy.data.materials.new('kit')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.85
    col = nt.nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Col'
    nt.links.new(col.outputs['Color'], bsdf.inputs['Base Color'])
    # Alpha carries the wind weight. Wiring it into the shader is what makes the glTF exporter write COLOR_0 as RGBA.
    nt.links.new(col.outputs['Alpha'], bsdf.inputs['Alpha'])
    return mat


def to_object(name, m):
    ao = bake_ao(m)
    me = bpy.data.meshes.new(name)
    me.from_pydata([(p.x, -p.z, p.y) for p in m.v], [], m.f)
    me.polygons.foreach_set('use_smooth', m.sm)
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    flat = []
    for i in range(len(m.v)):
        c = m.c[i]
        flat += [srgb2lin(c[0]) * ao[i], srgb2lin(c[1]) * ao[i], srgb2lin(c[2]) * ao[i], 1.0 - max(0.0, min(1.0, m.w[i]))]
    attr.data.foreach_set('color', flat)
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = 0
    me.materials.append(material())
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def build_all():
    table = []

    def emit(name, m):
        to_object(name, m)
        ys = [p.y for p in m.v]
        rs = [math.hypot(p.x, p.z) for p in m.v]
        table.append({'name': name, 'tris': m.tris(), 'verts': len(m.v), 'height': round(max(ys), 2), 'radius': round(max(rs), 2),
                      'min_y': round(min(ys), 3)})

    for group in (species.PLANTS, woods.WOODS, woods.GREAT):
        for name, fn in group.items():
            emit(name, fn(q=1.0))
            emit(name + '_lod1', fn(q=LOD1_Q))
            if name in woods.LOD2:
                emit(name + '_lod2', woods.LOD2[name]())
    for name, fn in woods.DRESSING.items():
        emit(name, fn(q=1.0))
    return table


def export(path):
    props = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    want = dict(
        filepath=path, export_format='GLB', export_yup=True, export_apply=True, export_cameras=False, export_lights=False,
        export_animations=False, export_texcoords=False, export_normals=True, export_tangents=False, export_materials='EXPORT',
        export_vertex_color='MATERIAL', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_extras=False, export_skins=False, export_morph=False, use_selection=False,
    )
    bpy.ops.export_scene.gltf(**{k: v for k, v in want.items() if k in props})
    # The alpha link exists only to get RGBA out of the exporter: the kit is opaque (alpha is wind, not coverage).
    nt = material().node_tree
    for link in list(nt.links):
        if link.to_socket.name == 'Alpha':
            nt.links.remove(link)
    import struct
    with open(path, 'rb') as f:
        head = f.read(12)
        n, kind = struct.unpack('<I4s', f.read(8))
        doc = json.loads(f.read(n))
        rest = f.read()
    for mat in doc.get('materials', []):
        mat.pop('alphaMode', None)
        mat['doubleSided'] = True
    raw = json.dumps(doc, separators=(',', ':')).encode()
    raw += b' ' * (-len(raw) % 4)
    with open(path, 'wb') as f:
        f.write(head[:8] + struct.pack('<I', 12 + 8 + len(raw) + len(rest)))
        f.write(struct.pack('<I4s', len(raw), kind) + raw + rest)


# ---------------------------------------------------------------- contact sheets
def preview(table):
    import numpy as np

    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 40
    sc.cycles.use_denoising = False
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 8
    sc.view_settings.view_transform = 'Standard'
    T = int(os.environ.get('PRISM_TILE', '400'))
    sc.render.resolution_x = sc.render.resolution_y = T
    sc.render.image_settings.file_format = 'PNG'
    world = bpy.data.worlds.new('dusk')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.33, 0.3, 0.55, 1)
    bg.inputs[1].default_value = 0.9
    sc.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 2.6
    sun.data.color = (1.0, 0.82, 0.62)
    sun.data.angle = 0.15
    sun.rotation_euler = (math.radians(58), 0, math.radians(-40))
    sc.collection.objects.link(sun)
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.03, 0.06, 0.045, 1)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.002))
    ground = bpy.context.object
    ground.data.materials.append(gm)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    sc.collection.objects.link(cam)
    sc.camera = cam
    info = {r['name']: r for r in table}
    kit = [o for o in bpy.data.objects if o.name in info]

    def shot(name, tmp):
        for o in kit:
            o.hide_render = o.name != name
        r = info[name]
        h = max(r['height'], 0.08)
        size = max(h, r['radius'] * 2) * 1.18
        centre = Vector((0, 0, h * 0.5))
        d = Vector((0.75, -1.45, 0.62)).normalized()
        cam.location = centre + d * 40
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        cam.data.ortho_scale = size
        cam.data.clip_end = 200
        sc.render.filepath = tmp
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp)
        px = np.array(img.pixels[:], dtype=np.float32).reshape(T, T, 4)
        bpy.data.images.remove(img)
        return px

    def sheet(file, names, cols):
        rows = (len(names) + cols - 1) // cols
        canvas = np.zeros((rows * T, cols * T, 4), dtype=np.float32)
        canvas[..., 3] = 1
        tmp = os.path.join(BUILD, '_tile.png')
        for i, name in enumerate(names):
            px = shot(name, tmp)
            r, c = divmod(i, cols)
            y0 = (rows - 1 - r) * T
            canvas[y0:y0 + T, c * T:(c + 1) * T] = px
        out = bpy.data.images.new('sheet', cols * T, rows * T)
        out.pixels.foreach_set(canvas.ravel())
        out.filepath_raw = os.path.join(PREVIEW, file)
        out.file_format = 'PNG'
        out.save()
        bpy.data.images.remove(out)
        print('sheet', file, names)

    only = [a for a in ARGS if not a.startswith('--')]
    if only:
        sheet('plants-pick.png', only, min(4, len(only)))
        return
    sheet('plants-species-1.png', list(species.PLANTS)[:6], 3)
    sheet('plants-species-2.png', list(species.PLANTS)[6:], 3)
    sheet('plants-woods.png', list(woods.WOODS) + list(woods.GREAT) + ['bush_a', 'bush_b', 'reed'], 4)
    sheet('plants-dressing.png', [n for n in woods.DRESSING if n not in ('bush_a', 'bush_b', 'reed')], 4)
    sheet('plants-lod.png', [n + '_lod1' for n in species.PLANTS] + [n + s for n in woods.WOODS for s in ('_lod1', '_lod2')]
          + ['great_tree_lod1'], 7)


def main():
    os.makedirs(BUILD, exist_ok=True)
    os.makedirs(PREVIEW, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    table = build_all()
    out = os.path.join(BUILD, 'kit-plants.raw.glb')
    export(out)
    with open(os.path.join(BUILD, 'manifest.json'), 'w') as f:
        json.dump(table, f, indent=1)
    print('\n%-22s %6s %6s %7s %7s' % ('node', 'tris', 'verts', 'height', 'radius'))
    for r in table:
        print('%-22s %6d %6d %7.2f %7.2f' % (r['name'], r['tris'], r['verts'], r['height'], r['radius']))
    print('total tris', sum(r['tris'] for r in table), '->', out, os.path.getsize(out), 'bytes')
    if '--preview' in ARGS:
        preview(table)


main()

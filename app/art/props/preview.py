# Contact sheets of the props under a rough stand-in for the garden's dusk light (Cycles, CPU).
# Only for judging the models; the real look comes from the three.js scene.

import math
import os

import bpy
from mathutils import Vector

# name: (objects, gap, yaw, elevation, zoom)
SHEETS = {
    'well': (['well', 'well_lod1'], 0.8, 40, 14, 1.0),
    'well-close': (['well'], 0, 28, 8, 0.8),
    'lamps': (['lamp_iron', 'lamp_paper', 'lamp_stone', 'lamp_glass'], 0.45, 20, 8, 0.85),
    'lamps-side': (['lamp_iron', 'lamp_paper', 'lamp_stone', 'lamp_glass'], 0.8, 62, 8, 0.85),
    'lamps-lod': (['lamp_iron_lod1', 'lamp_paper_lod1', 'lamp_stone_lod1', 'lamp_glass_lod1'], 0.45, 20, 8, 0.85),
    'lamp-heads': (['lamp_iron', 'lamp_stone'], 0.3, 25, 4, 0.55),
    'markers': (['marker_stone', 'marker_post', 'marker_bench', 'marker_books'], 0.3, 22, 16, 0.85),
    'markers-lod': (['marker_stone_lod1', 'marker_post_lod1', 'marker_bench_lod1', 'marker_books_lod1'], 0.3, 22, 16, 0.85),
    'crane': (['crane_rest'], 0, 55, 14, 0.58),
    'crane-front': (['crane_rest'], 0, 15, 28, 0.58),
    'crane-parts': (['crane_body', 'crane_wing'], 0.2, 60, 25, 0.55),
    'rocks': (['edge_stone_a', 'edge_stone_b', 'edge_stone_c', 'pebble_a', 'pebble_b', 'stepping_stone', 'rock_a', 'rock_b', 'rock_c'], 0.12, 20, 20, 0.85),
    'pond-bits': (['lantern_float', 'lily_pad', 'lily_flower'], 0.15, 25, 22, 0.8),
    'signs': (['signpost', 'marker_post', 'name_board'], 0.35, 24, 10, 0.85),
    'signs-side': (['signpost', 'marker_post', 'name_board'], 0.5, 118, 12, 0.85),
    'signs-lod': (['signpost_lod1', 'marker_post_lod1', 'name_board_lod1'], 0.35, 24, 10, 0.85),
    'sign-boards': (['marker_post', 'name_board'], 0.2, 12, 12, 0.5),
    'paper': (['lamp_paper'], 0, 15, 6, 0.8),
    'pond-rim': (['pond_rim'], 0, 20, 30, 0.8),
}
GLASS_OF = {'lamp_iron': 'lamp_iron_glass', 'lamp_paper': 'lamp_paper_glass', 'lamp_stone': 'lamp_stone_glass', 'lamp_glass': 'lamp_glass_glass', 'lantern_float': 'lantern_float_glass'}
TINT = (1.0, 0.62, 0.25)


def render(objects, outdir, only=None):
    only = [o for o in (only or []) if o.startswith('sheet:')]
    only = [o[6:] for o in only]
    os.makedirs(outdir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 32
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1300, 780
    sc.view_settings.view_transform = 'Filmic'
    sc.view_settings.exposure = 1.3
    world = bpy.data.worlds.new('dusk')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.20, 0.17, 0.42, 1)
    bg.inputs['Strength'].default_value = 0.55
    sc.world = world
    sun = bpy.data.objects.new('key', bpy.data.lights.new('key', 'SUN'))
    sun.data.energy = 1.6
    sun.data.color = (1.0, 0.72, 0.5)
    sun.data.angle = 0.2
    sun.rotation_euler = (math.radians(68), 0, math.radians(-55))
    sc.collection.objects.link(sun)
    # glass: glowing, tinted like a resting corner's lamp
    gm = bpy.data.materials.get('glass')
    if gm:
        nt = gm.node_tree
        bsdf = nt.nodes['Principled BSDF']
        mixn = nt.nodes.new('ShaderNodeMixRGB')
        mixn.blend_type = 'MULTIPLY'
        mixn.inputs['Fac'].default_value = 1
        mixn.inputs['Color2'].default_value = (*TINT, 1)
        vc = next(n for n in nt.nodes if n.type == 'VERTEX_COLOR')
        nt.links.new(vc.outputs['Color'], mixn.inputs['Color1'])
        nt.links.new(mixn.outputs['Color'], bsdf.inputs['Emission Color'])
        nt.links.new(mixn.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Emission Strength'].default_value = 9.0
    gme = bpy.data.meshes.new('ground')
    gme.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)])
    ground = bpy.data.objects.new('ground', gme)
    gmat = bpy.data.materials.new('ground')
    gmat.use_nodes = True
    gmat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.03, 0.065, 0.045, 1)
    gmat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1
    gme.materials.append(gmat)
    sc.collection.objects.link(ground)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = 55
    sc.collection.objects.link(cam)
    sc.camera = cam
    by = {o.name: o for o in objects}
    for sheet, (names, gap, yaw, elev_deg, zoom) in SHEETS.items():
        names = [n for n in names if n in by]
        if not names or (only and not any(k in sheet for k in only)):
            continue
        for o in objects:
            o.hide_render = True
            o.location = (0, 0, 0)
        ground.location.z = -0.03 if sheet == 'crane' else 0
        x = 0.0
        lo, hi = Vector((1e9, 1e9, 1e9)), Vector((-1e9, -1e9, -1e9))
        bpy.context.view_layer.update()
        for n in names:
            o = by[n]
            bb = [Vector(c) for c in o.bound_box]
            w = max(c.x for c in bb) - min(c.x for c in bb)
            cx = (max(c.x for c in bb) + min(c.x for c in bb)) / 2
            z = 0.12 if n in ('crane_body', 'crane_wing') else 0
            x += w / 2
            o.location = (x - cx, 0, z)
            o.hide_render = False
            g = by.get(GLASS_OF.get(n.replace('_lod1', ''), ''))
            if g and not n.endswith('_lod1'):
                g.location = o.location
                g.hide_render = False
            for c in bb:
                p = c + Vector(o.location)
                lo = Vector((min(lo.x, p.x), min(lo.y, p.y), min(lo.z, p.z)))
                hi = Vector((max(hi.x, p.x), max(hi.y, p.y), max(hi.z, p.z)))
            x += w / 2 + gap
        cen = (lo + hi) / 2
        size = hi - lo
        aspect = 1500 / 900
        fov_h = 2 * math.atan(18 / 55)
        fov_v = 2 * math.atan(18 / aspect / 55)
        dist = max(size.x * 1.12 / (2 * math.tan(fov_h / 2)), (size.z * 1.25 + size.y * 0.5) / (2 * math.tan(fov_v / 2))) + size.y / 2
        dist *= zoom
        a = math.radians(yaw)
        elev = math.radians(elev_deg)
        d = Vector((math.sin(a) * math.cos(elev), -math.cos(a) * math.cos(elev), math.sin(elev)))
        cam.location = cen + d * dist
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(outdir, f'props-{sheet}.png')
        bpy.ops.render.render(write_still=True)
        print('rendered', sc.render.filepath)

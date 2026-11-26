# Builds the Prism Garden hero props (well, lamps, markers, paper crane, dressing) from code and
# exports them as one meshopt-compressed GLB (art/props/compress.mjs; positions stay float, nodes stay identity).
#
#   cd app && ~/.local/bin/blender -b -P art/build_props.py                # -> public/models/kit-props.glb
#   cd app && ~/.local/bin/blender -b -P art/build_props.py -- --preview   # also renders art/preview/props-*.png
#   ... -- --preview sheet:lamps sheet:crane                               # only the sheets whose name contains these
#
# Sources: art/props/lib.py (modelling + painting + AO kit), pieces_a.py, pieces_b.py, pieces_c.py (the signs). Deterministic (seeded).
# Colours are painted into COLOR_0 (linear RGB x baked AO, alpha 1). No textures, no UVs.

import math
import os
import subprocess
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(HERE, 'props'))
sys.dont_write_bytecode = True

import lib  # noqa: E402
import pieces_a  # noqa: E402
import pieces_b  # noqa: E402
import pieces_c  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
only = [a for a in args if not a.startswith('--') and not a.startswith('sheet:')]
sheets = [a for a in args if a.startswith('sheet:')]

bpy.ops.wm.read_factory_settings(use_empty=True)
for fn in pieces_a.ALL + pieces_b.ALL + pieces_c.ALL:
    if only and fn.__name__ not in only:
        continue
    fn()

print('\n== kit-props ==')
total = 0
for ob in lib.OBJECTS:
    n = lib.tri_count(ob)
    total += n
    extras = {k: ob[k] for k in ob.keys()}
    print(f'{ob.name:22s} {n:5d} tris  {extras if extras else ""}')
print(f'{"total":22s} {total:5d} tris')

build = os.path.join(HERE, 'props', 'build')
os.makedirs(build, exist_ok=True)
rawglb = os.path.join(build, 'kit-props.raw.glb')
bpy.ops.object.select_all(action='DESELECT')
for ob in lib.OBJECTS:
    ob.select_set(True)
bpy.context.view_layer.objects.active = lib.OBJECTS[0]
bpy.ops.export_scene.gltf(
    filepath=rawglb, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_extras=True,
    export_cameras=False, export_lights=False, export_animations=False, export_normals=True, export_texcoords=False,
    export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
    export_materials='EXPORT', export_skins=False, export_morph=False,
)
if not only:
    out = os.path.join(APP, 'public', 'models', 'kit-props.glb')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['node', os.path.join(HERE, 'props', 'compress.mjs'), rawglb, out], cwd=APP, check=True)
    print('wrote', out, os.path.getsize(out), 'bytes')

if '--preview' in args:
    sys.path.insert(0, os.path.join(HERE, 'props'))
    import preview
    preview.render(lib.OBJECTS, os.path.join(HERE, 'preview'), sheets)

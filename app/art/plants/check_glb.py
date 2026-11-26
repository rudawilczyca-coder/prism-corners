#!/usr/bin/env python3
"""Checks a raw (uncompressed) kit GLB: every mesh has an RGBA COLOR_0, no UVs; prints the wind range.
Usage: python3 -I art/plants/check_glb.py art/plants/build/kit-plants.raw.glb"""
import json, struct, sys
f = open(sys.argv[1], 'rb'); f.read(12)
n, _ = struct.unpack('<I4s', f.read(8)); j = json.loads(f.read(n)); f.read(8); b = f.read()
bad = 0; lo, hi = 1.0, 0.0
for m in j['meshes']:
    for p in m['primitives']:
        at = p['attributes']
        a = j['accessors'][at['COLOR_0']] if 'COLOR_0' in at else None
        if not a or a['type'] != 'VEC4' or any(k.startswith('TEXCOORD') for k in at):
            print('BAD', m['name'], a and a['type'], list(at)); bad += 1; continue
        bv = j['bufferViews'][a['bufferView']]
        fmt, div = {5126: ('f', 1.0), 5123: ('H', 65535.0), 5121: ('B', 255.0)}[a['componentType']]
        size = struct.calcsize(fmt) * 4; stride = bv.get('byteStride', size)
        o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        for i in range(a['count']):
            al = struct.unpack_from('<' + fmt * 4, b, o + i * stride)[3] / div
            lo, hi = min(lo, al), max(hi, al)
print('meshes', len(j['meshes']), 'nodes', len(j['nodes']), 'materials', [(x['name'], x.get('alphaMode'), x.get('doubleSided')) for x in j.get('materials', [])])
print('alpha range %.3f .. %.3f (wind weight = 1 - alpha)' % (lo, hi), 'bad', bad)
sys.exit(1 if bad else 0)

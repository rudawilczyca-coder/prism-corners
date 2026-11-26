#!/usr/bin/env python3
"""Fetches the ground textures from Poly Haven (CC0) and writes WebP files for the garden.

Run from app/:   python3 -I art/plants/fetch_textures.py
Needs Pillow. Raw downloads are kept in art/vendor/polyhaven/<asset>/ (untrusted data: only ever
opened as images). Output: public/models/tex/{gravel,grass}_{diff,nor}.webp and water_nor.webp.
water_nor.webp is generated here (a tileable sum of ripples), not downloaded.
"""
import json
import math
import os
import sys
import urllib.request

from PIL import Image

APP = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
VENDOR = os.path.join(APP, 'art', 'vendor', 'polyhaven')
OUT = os.path.join(APP, 'public', 'models', 'tex')
UA = {'User-Agent': 'Mozilla/5.0 (asset fetch script)'}

# output name -> Poly Haven asset id
ASSETS = {'gravel': 'gravel_floor_02', 'grass': 'leafy_grass'}
SIZE = 1024


def get(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r, open(path + '.part', 'wb') as f:
        f.write(r.read())
    os.replace(path + '.part', path)


def fetch(name, asset):
    d = os.path.join(VENDOR, asset)
    os.makedirs(d, exist_ok=True)
    meta = os.path.join(d, 'files.json')
    get(f'https://api.polyhaven.com/files/{asset}', meta)
    files = json.load(open(meta))
    for kind, key, quality in (('diff', 'Diffuse', 68), ('nor', 'nor_gl', 55)):
        entry = files[key]['1k']
        fmt = 'jpg' if 'jpg' in entry else 'png'
        url = entry[fmt]['url']
        if not url.startswith('https://dl.polyhaven.org/'):
            raise SystemExit('unexpected download host: ' + url)
        raw = os.path.join(d, f'{asset}_{kind}_1k.{fmt}')
        get(url, raw)
        im = Image.open(raw).convert('RGB')
        if im.size != (SIZE, SIZE):
            im = im.resize((SIZE, SIZE), Image.LANCZOS)
        out = os.path.join(OUT, f'{name}_{kind}.webp')
        im.save(out, 'WEBP', quality=quality, method=6)
        print(f'{out}  {os.path.getsize(out) / 1024:.0f} kB  <- {url}')


def water_normals(n=512):
    """Tileable ripple normal map (OpenGL convention: +Y up = green)."""
    waves = []
    # integer wave numbers keep it tileable
    for kx, ky, amp, ph in ((3, 1, 1.0, 0.3), (-2, 4, 0.8, 1.7), (5, -3, 0.5, 2.9), (1, 6, 0.45, 4.1),
                            (-7, 2, 0.3, 0.9), (4, 7, 0.25, 5.2), (9, -5, 0.16, 3.3), (-6, -8, 0.14, 1.1)):
        waves.append((kx, ky, amp, ph))
    tau = 2 * math.pi
    im = Image.new('RGB', (n, n))
    px = im.load()
    cs = [[(math.cos(tau * k * i / n), math.sin(tau * k * i / n)) for i in range(n)] for k in range(-9, 10)]
    for y in range(n):
        for x in range(n):
            dx = dy = 0.0
            for kx, ky, amp, ph in waves:
                # d/dx sin(kx*x + ky*y + ph) = kx*cos(...)
                cx, sx = cs[kx + 9][x]
                cy, sy = cs[ky + 9][y]
                c = cx * cy - sx * sy
                s = sx * cy + cx * sy
                cph = c * math.cos(ph) - s * math.sin(ph)
                dx += amp * kx * cph
                dy += amp * ky * cph
            k = 0.02
            nx, ny, nz = -dx * k, -dy * k, 1.0
            l = math.sqrt(nx * nx + ny * ny + nz * nz)
            px[x, n - 1 - y] = (int(127.5 + 127.5 * nx / l), int(127.5 + 127.5 * ny / l), int(127.5 + 127.5 * nz / l))
    out = os.path.join(OUT, 'water_nor.webp')
    im.save(out, 'WEBP', quality=85, method=6)
    print(f'{out}  {os.path.getsize(out) / 1024:.0f} kB  (generated)')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, asset in ASSETS.items():
        fetch(name, asset)
    if '--no-water' not in sys.argv:
        water_normals()

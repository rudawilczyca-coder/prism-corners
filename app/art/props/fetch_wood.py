#!/usr/bin/env python3
"""Fetches the wood-grain source for the signs from Poly Haven (CC0).

Run from app/:   python3 -I art/props/fetch_wood.py
Needs nothing but the standard library. The raw download is kept in art/vendor/polyhaven/oak_veneer_01/
(untrusted data: only ever opened as an image, by Blender, in art/props/pieces_c.py). It is NOT served: the
grain is sampled into the vertex colours of the sign planks when kit-props.glb is built, so the garden still
ships no wood texture file. If the file is missing, the build falls back to a painted (procedural) grain.
"""
import json
import os
import urllib.request

APP = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ASSET = 'oak_veneer_01'
DIR = os.path.join(APP, 'art', 'vendor', 'polyhaven', ASSET)
UA = {'User-Agent': 'Mozilla/5.0 (asset fetch script)'}


def get(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r, open(path + '.part', 'wb') as f:
        f.write(r.read())
    os.replace(path + '.part', path)


def main():
    os.makedirs(DIR, exist_ok=True)
    meta = os.path.join(DIR, 'files.json')
    get(f'https://api.polyhaven.com/files/{ASSET}', meta)
    files = json.load(open(meta))
    entry = files['Diffuse']['1k']
    fmt = 'jpg' if 'jpg' in entry else 'png'
    url = entry[fmt]['url']
    if not url.startswith('https://dl.polyhaven.org/'):
        raise SystemExit('unexpected download host: ' + url)
    raw = os.path.join(DIR, f'{ASSET}_diff_1k.{fmt}')
    get(url, raw)
    print(raw, os.path.getsize(raw), 'bytes  <-', url)


main()

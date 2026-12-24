"""Turns the raw bake into small files for the phone, in assets/.
Usage: python pack.py BAKE_DIR TEX_DIR ASSETS_DIR GLTF_TRANSFORM_COMMAND"""
import sys, os, json, subprocess, shutil, shlex, base64
import numpy as np
from PIL import Image
import pyoidn
bake, tex, out, gt = sys.argv[1:5]; os.makedirs(out, exist_ok=True)
mats = json.load(open(f'{bake}/materials.json')); light = {}
for g in ('shell', 'props', 'table', 'cloth', 'lamp'):
    p = f'{bake}/light_{g}.npy'
    if not os.path.exists(p): continue
    a = np.ascontiguousarray(np.load(p).astype(np.float32)); used = a.max(-1) > 0
    a = np.asarray(pyoidn.denoise(a, hdr=True, filter_type=pyoidn.OIDN_FILTER_TYPE_RT_LIGHTMAP))
    top = float(np.percentile(a[used].max(-1), 99.7)); light[g] = round(top, 5); t = np.clip(a / top, 0, 1)
    s = np.where(t <= .0031308, t * 12.92, 1.055 * t ** (1 / 2.4) - .055); s += np.random.default_rng(0).uniform(-.5, .5, s.shape) / 255 * .8
    Image.fromarray((np.clip(s, 0, 1) * 255 + .5).astype('uint8')).save(f'{out}/light_{g}.webp', quality=90, method=6)
SIZE = {'brick': (2048, 1024, 512), 'floor': (2048, 1024, 1024), 'wood': (2048, 1024, 512), 'leather': (512, 512, 256), 'plaster': (512, 512, 256), 'cloth': (1024, 1024, 256), 'sapele': (2048, 0, 256), 'maple': (1024, 0, 256), 'dart': (512, 256, 128), 'labels': (1024, 0, 0)}
for t in {m['t'] for m in mats.values() if m.get('t')}:
    for k, kind in enumerate('cnr'):
        p = f'{tex}/{t}_{kind}.webp'; n = SIZE.get(t, (4096, 4096, 4096))[k]
        if not os.path.exists(p) or n == 0:
            if os.path.exists(f'{out}/{t}_{kind}.webp'): os.remove(f'{out}/{t}_{kind}.webp')
            continue
        im = Image.open(p).convert('RGB'); im.thumbnail((n, n), Image.LANCZOS); im.save(f'{out}/{t}_{kind}.webp', quality={'c': 74 if t == 'brick' else 84, 'n': 93, 'r': 80}[kind], method=6)
Image.open(f'{tex}/wear_c.webp').save(f'{out}/wear.webp', quality=82, method=6)
for n in ('room',):                                  # the cues are painted in the browser, see js/cues.js
    subprocess.run(shlex.split(gt) + ['meshopt', f'{bake}/{n}.glb', f'{out}/{n}.glb', '--level', 'medium', '--quantize-texcoord', '14', '--quantize-position', '16', '--quantize-normal', '10'], check=True, stdout=subprocess.DEVNULL)
if os.path.exists(f'{bake}/env.hdr'): shutil.copy(f'{bake}/env.hdr', f'{out}/env.hdr')
# Some hosts serve .glb and .hdr only as downloads. As text they load everywhere (and gzip well).
for f in ('room.glb', 'env.hdr'):
    if os.path.exists(f'{out}/{f}'):
        open(f'{out}/{f}.txt', 'wb').write(base64.b64encode(open(f'{out}/{f}', 'rb').read())); os.remove(f'{out}/{f}')
files = {f: os.path.getsize(f'{out}/{f}') for f in sorted(os.listdir(out)) if f.endswith(('.webp', '.txt'))}
json.dump({'materials': mats, 'light': light, 'files': files}, open(f'{out}/files.json', 'w'), indent=1)
print(json.dumps(light), sum(files.values()) // 1024, 'KB')
for f, s in files.items(): print(f'{s // 1024:6} {f}')

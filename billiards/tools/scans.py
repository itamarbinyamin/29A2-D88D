"""Photo-scanned materials and models from Poly Haven (all CC0), turned into the names and directions the room expects.
Usage: python scans.py CACHE_DIR TEX_DIR SUEZ_HEBREW.ttf      after textures.py, before scene.py --scans CACHE_DIR"""
import sys, os, json, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont
cache, tex, suez = sys.argv[1:4]; os.makedirs(cache, exist_ok=True)
UA = 'Mozilla/5.0 (compatible; asset-fetch/1.0)'
#        our name   Poly Haven asset         size  turn  mean colour (linear) to land on, contrast, mean roughness
SCANS = {'brick':   ('red_brick_03',         '2k', 0,    (.150, .052, .032), 1.35, .84),
         'floor':   ('wood_floor',           '2k', 1,    (.180, .090, .038), 1.35, .42),
         'wood':    ('rosewood_veneer1',     '2k', 1,    (.098, .029, .011), 1.00, .31),
         'sapele':  ('sapele_veneer',        '2k', 1,    (.118, .034, .013), 2.3, .34),
         'maple':   ('white_maple_veneer',   '1k', 0,    (.640, .420, .200), 1.60, .30),
         'leather': ('brown_leather',        '1k', 0,    (.092, .019, .011), 1.15, .50),
         'plaster': ('painted_plaster_wall', '1k', 0,    (.712, .712, .700), 1.60, .80)}

def fetch(url, out):
    if not os.path.exists(out): subprocess.run(['curl', '-sf', '--retry', '3', '-m', '120', '-A', UA, url, '-o', out], check=True)
    return out
lin = lambda s: np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
srgb = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - .055)
save = (lambda a, name: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('uint8')).save(f'{tex}/{name}.webp', quality=95, method=4))

for ours, (name, res, turn, mean, contrast, rough) in SCANS.items():
    files = json.load(open(fetch(f'https://api.polyhaven.com/files/{name}', f'{cache}/{name}.json')))
    get = lambda key, k: np.asarray(Image.open(fetch(files[key][res]['jpg']['url'], f'{cache}/{name}_{k}_{res}.jpg')).convert('RGB'), np.float32) / 255
    c = lin(np.rot90(get('Diffuse', 'c'), turn)); m = c.mean((0, 1)); mean = np.array(mean)
    c = mean * (c / m) ** contrast; c *= mean / c.mean((0, 1)); save(srgb(c), ours + '_c')
    n = np.rot90(get('nor_gl', 'n'), turn).copy()
    if turn: x, y = n[..., 0].copy(), n[..., 1].copy(); n[..., 0], n[..., 1] = 1 - y, x      # a quarter turn counter-clockwise turns the slopes too
    save(n, ours + '_n'); r = np.rot90(get('Rough', 'r'), turn); save(r * (rough / r.mean()), ours + '_r')
    print(ours, '<-', name)

# Billiard cloth: a scanned napped fabric without its colour and its large blotches, so that the tile never shows.
from scipy.ndimage import gaussian_filter
files = json.load(open(fetch('https://api.polyhaven.com/files/scuba_suede', f'{cache}/scuba_suede.json')))
get = lambda key, k: np.asarray(Image.open(fetch(files[key]['2k']['jpg']['url'], f'{cache}/scuba_suede_{k}_2k.jpg')).convert('RGB').resize((1024, 1024), Image.LANCZOS), np.float32) / 255
g = lin(get('Diffuse', 'c')).mean(-1); g = g / gaussian_filter(g, 40, mode='wrap'); g = np.clip(.74 * g ** .9 / (g ** .9).mean(), 0, 1)
save(srgb(np.repeat(g[..., None], 3, -1)), 'cloth_c'); n = get('nor_gl', 'n').copy(); n[..., :2] -= n[..., :2].mean((0, 1)) - .5; n[..., :2] = .5 + (n[..., :2] - .5) * .8; save(n, 'cloth_n')
r = get('Rough', 'r'); save(r * (.92 / r.mean()), 'cloth_r'); print('cloth <- scuba_suede')

for name in ('dartboard',):
    d = f'{cache}/{name}'; os.makedirs(d + '/textures', exist_ok=True); g = json.load(open(fetch(f'https://api.polyhaven.com/files/{name}', d + '/files.json')))['gltf']['1k']['gltf']; fetch(g['url'], f'{d}/{name}.gltf')
    for path, f in g['include'].items():
        assert '..' not in path and not path.startswith('/'); fetch(f['url'], f'{d}/{path}')
for ours, name in (('dart', 'dartboard'),):
    for k, kind in (('c', 'diff'), ('n', 'nor_gl'), ('r', 'arm')): Image.open(f'{cache}/{name}/textures/{name}_{kind}_1k.jpg').convert('RGB').save(f'{tex}/{ours}_{k}.webp', quality=95)

# One sheet of labels for the bottles of the house, 4 x 2.
C = 512; sheet = Image.new('RGB', (C * 4, C * 2)); F = lambda size: ImageFont.truetype(suez, size)
LABELS = (('ערק', '1948', '#e9dfc4', '#1d3a63', '#b5342a'), ('ויסקי', '12', '#191410', '#e2b457', '#7a4a18'), ('רום', '1865', '#8f1f16', '#f3e3bd', '#1b1210'), ('וודקה', '40%', '#d9e4dc', '#1f4a3b', '#c69a3c'),
          ('כרמים', '2019', '#efe6d0', '#5a1420', '#5a1420'), ('גליל', '2021', '#f1ece0', '#2b2a28', '#8a7440'), ('ברנדי', 'XO', '#23160e', '#d9a24a', '#5f2413'), ('ליקר', '28', '#dfe6ea', '#20324a', '#4f7a78'))
for i, (word, year, paper, ink, band) in enumerate(LABELS):
    im = Image.new('RGB', (C, C), paper); d = ImageDraw.Draw(im); wine = i in (4, 5); mid = C / 2
    d.rectangle((18, 18, C - 19, C - 19), outline=ink, width=5); d.rectangle((32, 32, C - 33, C - 33), outline=ink, width=2)
    if wine:                                       # a hill with rows of vines
        for k in range(9): d.line([(mid + (k - 4) * 14, 92), (mid + (k - 4) * 44, 190)], fill=ink, width=4)
        d.arc((mid - 190, 74, mid + 190, 330), 205, 335, fill=ink, width=6); d.text((mid, 262), word, font=F(124), fill=ink, anchor='mm'); d.rectangle((mid - 120, 336, mid + 120, 340), fill=band); d.text((mid, 380), 'יין אדום יבש', font=F(46), fill=ink, anchor='mm'); d.text((mid, 442), year, font=ImageFont.load_default(46), fill=band, anchor='mm')
    else:
        d.rectangle((0, 330, C, 404), fill=band); d.text((mid, 205), word, font=F(150), fill=ink, anchor='mm'); d.text((mid, 366), 'בית הביליארד', font=F(46), fill=ink if i in (1, 2, 6) else paper, anchor='mm')
        d.ellipse((mid - 34, 52, mid + 34, 120), fill=ink); d.text((mid, 452), year, font=ImageFont.load_default(44), fill=ink, anchor='mm')
    sheet.paste(im, (i % 4 * C, i // 4 * C))
sheet.save(f'{tex}/labels_c.webp', quality=95)

"""Pictures in the room: four posters (one atlas), and the blurred city night behind the window.
Usage: python pictures.py OUT_DIR SUEZ_HEBREW.ttf SUEZ_LATIN.ttf"""
import sys, math, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import numpy as np
out, heb, lat = sys.argv[1:4]
random.seed(5)
SS = 2; W, H = 512 * SS, 768 * SS
def font(p, s): return ImageFont.truetype(p, int(s * SS))
def text(d, y, s, p, size, fill):
    f = font(p, size); # Pillow's raqm layout already orders right-to-left text
    b = d.textbbox((0, 0), s, font=f); d.text(((W - b[2] - b[0]) / 2, y * SS), s, font=f, fill=fill)
def ball(d, x, y, r, col, n=None, stripe=False):
    x, y, r = x * SS, y * SS, r * SS
    d.ellipse([x - r, y - r, x + r, y + r], fill='#f1e6cd' if stripe else col)
    if stripe:
        k = .55; pts = [(x + r * math.cos(a), y + r * math.sin(a)) for a in np.linspace(-math.asin(k), math.asin(k), 20)]
        pts += [(x - r * math.cos(a), y + r * math.sin(a)) for a in np.linspace(math.asin(k), -math.asin(k), 20)]; d.polygon(pts, fill=col)
    if n:
        d.ellipse([x - r * .46, y - r * .46, x + r * .46, y + r * .46], fill='#f1e6cd')
        f = ImageFont.truetype(lat, int(r * .66)); d.text((x, y), str(n), font=f, fill='#1a1512', anchor='mm')
P = []
im = Image.new('RGB', (W, H), '#c23b22'); d = ImageDraw.Draw(im)            # 1: the eight
ball(d, 256, 330, 190, '#17130f', 8); text(d, 575, 'שמונה', heb, 104, '#f1e6cd'); P.append(im)
im = Image.new('RGB', (W, H), '#12433f'); d = ImageDraw.Draw(im)            # 2: the rack
cols = ['#e2a823', '#23479c', '#c23b22', '#5a2a77', '#d9692a', '#1d6b43', '#7c1f22']
k = 0
for i in range(5):
    for j in range(i + 1):
        n = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15][k]; k += 1
        ball(d, 256 + (j - i / 2) * 84, 130 + i * 73, 41, '#17130f' if n == 8 else cols[(n - 1) % 8 % 7], n, n > 8)
text(d, 520, 'משחק', heb, 92, '#e2a823'); text(d, 620, 'ראשון', heb, 92, '#f1e6cd'); P.append(im)
im = Image.new('RGB', (W, H), '#e7d7b4'); d = ImageDraw.Draw(im)            # 3: bank shot
d.rectangle([60 * SS, 70 * SS, 452 * SS, 560 * SS], fill='#1d6b43')
pts = [(120, 500), (400, 300), (150, 121), (330, 200)]
for a, b in zip(pts, pts[1:]): d.line([a[0] * SS, a[1] * SS, b[0] * SS, b[1] * SS], fill='#f1e6cd', width=5 * SS)
ball(d, 120, 500, 36, '#f1e6cd'); ball(d, 344, 212, 36, '#c23b22')
text(d, 590, 'זוויות', heb, 104, '#7c1f22'); P.append(im)
im = Image.new('RGB', (W, H), '#17130f'); d = ImageDraw.Draw(im)            # 4: open late
d.ellipse([146 * SS, 90 * SS, 366 * SS, 310 * SS], fill='#e2a823'); d.ellipse([196 * SS, 60 * SS, 416 * SS, 280 * SS], fill='#17130f')
text(d, 360, 'פתוח', heb, 100, '#f1e6cd'); text(d, 465, 'עד', heb, 100, '#f1e6cd'); text(d, 570, 'מאוחר', heb, 100, '#e2a823'); P.append(im)
atlas = Image.new('RGB', (1024, 384))
rng = np.random.default_rng(1)
for i, p in enumerate(P):
    a = np.asarray(p.resize((256, 384), Image.LANCZOS)).astype(float)
    g = np.asarray(Image.fromarray((rng.random((48, 32)) * 255).astype('uint8')).resize((256, 384), Image.BICUBIC)).astype(float) / 255
    a = a * (.90 + .12 * g[..., None]) + rng.normal(0, 3, a.shape)
    atlas.paste(Image.fromarray(a.clip(0, 255).astype('uint8')), (i * 256, 0))
atlas.save(f'{out}/posters_c.webp', quality=90)

w, h = 1024, 512                                                            # night city, out of focus
sky = np.zeros((h, w, 3)); t = np.linspace(0, 1, h)[:, None, None]
sky[:] = np.array([8, 14, 34]) * (1 - t) + np.array([38, 44, 74]) * t
im = Image.fromarray(sky.astype('uint8')); d = ImageDraw.Draw(im); x = 0
while x < w:
    bw = random.randint(40, 110); top = random.randint(110, 330); c = random.randint(9, 20)
    d.rectangle([x, top, x + bw, h], fill=(c, c + 2, c + 11))
    for yy in range(top + 10, h, 16):
        for xx in range(x + 6, x + bw - 8, 14):
            if random.random() < .33: d.rectangle([xx, yy, xx + 7, yy + 8], fill=random.choice([(255, 196, 112), (255, 224, 170), (160, 196, 255), (120, 80, 40)]))
    x += bw
im = im.filter(ImageFilter.GaussianBlur(7)); im = Image.fromarray((np.asarray(im).astype(float) * 1.25).clip(0, 255).astype('uint8'))
for _ in range(90):
    r = random.randint(7, 24); X = random.randint(0, w); Y = random.randint(270, h); L = Image.new('RGB', (w, h)); q = random.uniform(.25, .75)
    c = random.choice([(255, 150, 60), (255, 90, 50), (120, 180, 255), (255, 220, 160), (90, 255, 190)])
    ImageDraw.Draw(L).ellipse([X - r, Y - r, X + r, Y + r], fill=tuple(int(v * q) for v in c)); im = ImageChops.screen(im, L.filter(ImageFilter.GaussianBlur(1.2)))
im.filter(ImageFilter.GaussianBlur(.8)).save(f'{out}/city_c.webp', quality=86)

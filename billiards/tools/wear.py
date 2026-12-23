"""What years of play leave on the cloth: chalk, burn marks from the break, dirt at the pockets, the foot spot.
One picture of the whole bed (2.08 x 1.09 m), multiplied with the light; BASE is clean cloth.
Usage: python wear.py TEX_DIR"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
BASE = .84; W, H = 2080, 1090; rng = np.random.default_rng(21)
x = (np.arange(W) + .5) / 1000 - 1.04; y = .545 - (np.arange(H) + .5) / 1000; X, Y = np.meshgrid(x, y); one = np.ones(3)
blur = lambda s: (lambda a: a / a.std())(gaussian_filter(rng.standard_normal((H, W)), s, mode='wrap'))
t = 1 + .014 * blur(70) + .010 * blur(22) + .008 * gaussian_filter(rng.standard_normal((H, W)), (1.2, 9)) * 3
rail = np.minimum(.99 - np.abs(X), .495 - np.abs(Y)); t -= .030 * np.exp(-((rail - .029) / .006) ** 2)          # balls run along the cushions here
for px, py in [(a * 1.0, b * .505) for a in (-1, 1) for b in (-1, 1)] + [(0, .54), (0, -.54)]: t -= .075 * np.exp(-(((X - px) ** 2 + (Y - py) ** 2) / .085 ** 2))
im = t[..., None] * one
def mark(cx, cy, a, b, ang, gain, tint=one, soft=.35):
    r = max(a, b) * 2.2; i0, i1 = max(0, int((cx - r + 1.04) * 1000)), int((cx + r + 1.04) * 1000) + 2; j0, j1 = max(0, int((.545 - cy - r) * 1000)), int((.545 - cy + r) * 1000) + 2
    u, v = X[j0:j1, i0:i1] - cx, Y[j0:j1, i0:i1] - cy; c, s = np.cos(ang), np.sin(ang); d = np.hypot((u * c + v * s) / a, (v * c - u * s) / b)
    im[j0:j1, i0:i1] += (gain * np.clip((1 - d) / soft, 0, 1))[..., None] * tint
chalk = np.array([.55, .85, 1.0])
for _ in range(230):                               # specks that fell off the cue tip, most of them at the head end
    cx = rng.normal(-.52, .30) if rng.random() < .7 else rng.uniform(-.95, .95); r = rng.uniform(.0010, .0030); mark(np.clip(cx, -.97, .97), rng.uniform(-.47, .47), r, r * rng.uniform(.6, 1), rng.uniform(0, 3), rng.uniform(.06, .15), chalk)
for _ in range(16): mark(rng.normal(-.50, .22), rng.uniform(-.44, .44), rng.uniform(.010, .028), rng.uniform(.004, .010), rng.uniform(0, 3), rng.uniform(.025, .055), chalk, 1.0)
for _ in range(34): mark(.495 + rng.normal(0, .075), rng.normal(0, .05), rng.uniform(.0014, .004), .0011, rng.normal(0, .5), rng.uniform(.05, .13))      # burns where the rack stands
for _ in range(9): mark(-.495 + rng.normal(0, .02), rng.normal(0, .02), rng.uniform(.004, .012), .0012, rng.normal(0, .12), rng.uniform(.05, .10))
d = np.hypot(X - .495, Y); spot = np.clip((.0062 - d) / .0008, 0, 1) * (.86 + .10 * np.clip(blur(1.4), -1, 1)); im = im * (1 - spot[..., None]) + .10 * spot[..., None]
im = np.clip(im * BASE, 0, 1)
Image.fromarray((im * 255 + rng.random(im.shape)).clip(0, 255).astype('uint8')).save(f'{sys.argv[1]}/wear_c.webp', quality=90)

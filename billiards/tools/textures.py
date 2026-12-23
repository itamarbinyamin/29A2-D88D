"""Tileable PBR textures (colour, normal, roughness), made from filtered noise.
Usage: python textures.py OUT_DIR"""
import sys, os
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

out = sys.argv[1]; os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(8)

def noise(n, beta=2.0, sx=1.0, sy=1.0, lo=0.0, hi=1e9):
    """Periodic noise with a power-law spectrum; sx, sy stretch it along x, y. Unit variance."""
    f = np.fft.fft2(rng.standard_normal((n, n)))
    ky, kx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing='ij')
    k = np.hypot(kx * sx, ky * sy); k[0, 0] = 1
    a = k ** (-beta / 2) * (k >= lo) * (k <= hi); a[0, 0] = 0
    r = np.fft.ifft2(f * a).real
    return (r - r.mean()) / r.std()

def sample(img, u, v):
    n = img.shape[0]; x = u * n; y = v * n
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = x - x0; fy = y - y0
    if img.ndim == 3: fx = fx[..., None]; fy = fy[..., None]
    g = lambda a, b: img[a % n, b % n]
    return (g(y0, x0) * (1 - fx) + g(y0, x0 + 1) * fx) * (1 - fy) + (g(y0 + 1, x0) * (1 - fx) + g(y0 + 1, x0 + 1) * fx) * fy

def ramp(t, stops):
    t = np.clip(t, 0, 1); xs = [s[0] for s in stops]
    return np.stack([np.interp(t, xs, [int(s[1][i:i + 2], 16) / 255 for s in stops]) for i in (0, 2, 4)], -1)

def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def normal(h, strength):
    """h in texels: slope 1 means 45 degrees. OpenGL convention (green up)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    v = np.stack([-dx, dy, np.ones_like(h)], -1); v /= np.linalg.norm(v, axis=-1, keepdims=True)
    return v * 0.5 + 0.5

def save(name, col, nor, rough, q=88):
    Image.fromarray((np.clip(col, 0, 1) * 255 + 0.5).astype('uint8')).save(f'{out}/{name}_c.webp', quality=q)
    Image.fromarray((np.clip(nor, 0, 1) * 255 + 0.5).astype('uint8')).save(f'{out}/{name}_n.webp', quality=92)
    r = (np.clip(rough, 0, 1) * 255 + 0.5).astype('uint8')
    Image.fromarray(np.stack([np.full_like(r, 255), r, np.zeros_like(r)], -1)).save(f'{out}/{name}_r.webp', quality=82)

def uv(n): a = (np.arange(n) + 0.5) / n; return np.meshgrid(a, a)

def woodgrain(n, rings, stops, warp=0.9, pores=0.10, contrast=1.0):
    """Grain runs along u."""
    u, v = uv(n)
    big = noise(n, 3.4, 7, 1); mid = noise(n, 2.4, 26, 1)
    t = v * rings + big * warp + mid * 0.18
    ring = 0.5 + 0.5 * np.sin(2 * np.pi * t); ring = ring ** 1.6
    fine = noise(n, 0.9, 64, 1, lo=14); streak = smooth(1.1, 2.6, fine)
    chatoy = noise(n, 2.6, 1.2, 3.5)
    tone = 0.52 + contrast * (0.30 * (ring - 0.45) + 0.075 * fine + 0.07 * chatoy)
    c = ramp(tone, stops) * (1 - streak[..., None] * 3.4 * pores)
    return c, -streak * 0.8 + ring * 0.25 + fine * 0.05, tone, streak

# Table wood: polished mahogany / walnut
c, h, t, s = woodgrain(1024, 5, [(0, '1c0c06'), (.3, '3a1b0e'), (.55, '5a2f18'), (.8, '7a4a27'), (1, '966036')], pores=.11, contrast=.8)
save('wood', c, normal(h, .35), .30 + .22 * s + .05 * noise(1024, 2))

# Shaft wood: pale maple
c, h, t, s = woodgrain(512, 4, [(0, 'a8783f'), (.4, 'cfa468'), (.7, 'e2c08a'), (1, 'efd6a8')], warp=.5, pores=.03)
save('maple', c, normal(h, .15), .30 + .08 * s)

# Floor: 8 oak boards, each cut from another part of the grain
n = 2048; u, v = uv(n); boards = 8
gc, gh, _, gs = woodgrain(1024, 6, [(0, '2f1b0d'), (.3, '5a3a1f'), (.55, '7f5830'), (.8, 'a07544'), (1, 'bd9460')], warp=1.0, pores=.16)
b = np.floor(v * boards).astype(int); off = rng.random(boards)[b]; ends = rng.random(boards)[b]
seg = np.floor((u + ends) * 2).astype(int) % 2; pid = b * 2 + seg
gu = u * 1.0 + rng.random(16)[pid]; gv = v * 1.0 + rng.random(16)[pid]
col = sample(gc, gu, gv); hh = sample(gh, gu, gv); st = sample(gs, gu, gv)
tone = (0.78 + 0.42 * rng.random(16))[pid]; warm = (rng.random(16) - .5)[pid] * .10
col = col * tone[..., None] * np.stack([1 + warm, np.ones_like(warm), 1 - warm], -1)
dv = np.abs((v * boards) % 1 - .5); dv = (.5 - dv) / boards * n
du = np.abs(((u + ends) * 2) % 1 - .5); du = (.5 - du) / 2 * n
gap = np.minimum(dv, du); edge = smooth(0.5, 5.5, gap); worn = noise(n, 2.4)
scr = smooth(2.1, 3.2, noise(n, .8, 60, 1, lo=30)) * .5
col = col * (0.18 + 0.82 * smooth(.3, 3.2, gap))[..., None] * (1 + worn * .05)[..., None]
save('floor', col, normal(hh * .5 + edge * 4.0 - scr * .5, .42), .40 + .10 * worn * .6 + .22 * st + .3 * (1 - edge) + .1 * scr, 84)

# Brick, running bond: 8 x 24, 1.8 m square
n = 2048; u, v = uv(n)
wx = noise(n, 2.6, lo=8) * .0016; wy = noise(n, 2.6, lo=8) * .0016
rows, cols = 24, 8; y = (v + wy) * rows; r = np.floor(y).astype(int); x = (u + wx) * cols + .5 * (r % 2); q = np.floor(x).astype(int) % cols
fx = (.5 - np.abs(x % 1 - .5)) * 225; fy = (.5 - np.abs(y % 1 - .5)) * 75
rad = 9; ex = np.minimum(fx - 5, 1e9); ey = fy - 5
d = np.where((ex < rad) & (ey < rad), rad - np.hypot(np.clip(rad - ex, 0, None), np.clip(rad - ey, 0, None)), np.minimum(ex, ey))
rough1 = noise(n, 1.7, lo=6); pits = smooth(1.2, 2.6, noise(n, 1.0, lo=60)); chips = noise(n, 2.2, lo=20)
face = smooth(-1.0, 3.2, d + chips * 1.3); idn = r % rows * cols + q
hue = rng.random(rows * cols)[idn]; lum = (.72 + .5 * rng.random(rows * cols))[idn]
burnt = (rng.random(rows * cols) < .12)[idn]
bc = ramp(hue * .7 + .15 + .10 * rough1, [(0, '5a261a'), (.35, '7c3423'), (.65, '96472f'), (1, 'b26a48')]) * lum[..., None]
bc = np.where(burnt[..., None], bc * np.array([.55, .5, .52]), bc) * (1 - .35 * pits[..., None])
dust = smooth(.4, 2.2, noise(n, 2.2)) * .22
bc = bc * (1 - dust[..., None]) + np.array([.62, .55, .48]) * dust[..., None]
mc = ramp(.5 + .16 * rough1, [(0, '6a6056'), (.5, '938676'), (1, 'b5a898')])
col = bc * face[..., None] + mc * (1 - face[..., None]) * (.55 + .45 * smooth(-6, 2, d))[..., None]
lean = (rng.random(rows * cols) - .5)[idn] * 2.0
save('brick', col, normal(face * (7 + lean) + rough1 * .7 * face + (1 - face) * rough1 * .9 - pits * 1.6 * face, .55), .86 + .05 * rough1, 80)

# Leather: rounded pebbles between creases
n = 1024; u, v = uv(n); pts = rng.random((2600, 2)); tile = np.concatenate([pts + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
q = np.stack([u + noise(n, 2.2, lo=6) * .003, v + noise(n, 2.2, lo=6) * .003], -1).reshape(-1, 2)
dd, _ = cKDTree(tile).query(q, k=2); cr = (dd[:, 1] - dd[:, 0]).reshape(n, n) * n
peb = smooth(0, 7, cr); big = noise(n, 2.6); wr = noise(n, 2.2, 3, 1, lo=3)
tone = .50 + .055 * big + .06 * wr + .16 * (peb - .7)
save('leather', ramp(tone, [(0, '1c0906'), (.35, '3f1710'), (.6, '63281a'), (1, '8f4a2f')]), normal(peb * 2.0 + wr * .4, .6), .44 + .14 * (1 - peb) + .05 * big)

# Plaster wall paint: roller stipple
n = 1024; a = noise(n, 1.3, lo=20, hi=260); big = noise(n, 2.6)
save('plaster', np.ones((n, n, 3)) * (.86 + .018 * big + .012 * a)[..., None], normal(a, .32), .80 + .04 * big)

# Billiard cloth: short directional nap over a tight weave, 6 cm square
n = 512; u, v = uv(n); w = 64
tw = np.sin(2 * np.pi * (u + v) * w) * .5 + np.sin(2 * np.pi * (u - v) * w) * .25; nap = noise(n, .7, 5, 1, lo=10); fz = noise(n, .5, lo=30)
save('cloth', np.ones((n, n, 3)) * np.clip(.86 + .045 * tw + .05 * nap + .035 * fz, 0, 1)[..., None], normal(tw * .6 + nap * .5, .55), .93 + .03 * nap)

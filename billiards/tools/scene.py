"""Builds the pool room in Blender, bakes its light, and exports it for the game.

  python scene.py --tex TEX_DIR --cad CAD_STL_DIR --font SUEZ.ttf --out OUT_DIR [--stage look|bake|env|all] [--quality 1.0]

The table, cue and lamp come from the 3D Builds model as one STL per material. Each static
mesh gets two UV sets: metres on the surface (tiled textures) and a light atlas."""
import bpy, bmesh, sys, os, math, argparse, random, json
from mathutils import Vector, Matrix
import numpy as np

ap = argparse.ArgumentParser()
for a in ('tex', 'cad', 'font', 'out'): ap.add_argument('--' + a, required=True)
ap.add_argument('--scans', required=True, help='models fetched by scans.py'); ap.add_argument('--stage', default='all'); ap.add_argument('--quality', type=float, default=1.0); ap.add_argument('--views', default='room'); ap.add_argument('--groups', default='shell,props,table,cloth,lamp')
A = ap.parse_args(); os.makedirs(A.out, exist_ok=True); random.seed(3)
A.tex, A.cad, A.font, A.out = map(os.path.abspath, (A.tex, A.cad, A.font, A.out))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; col = scene.collection
RX, RY, RZ = 3.4, 2.7, 2.85                       # room half length, half width, height

# --- materials: name -> texture set, metres per tile, tint, roughness factor, metal, emission ------------
M = {
    'floor':      dict(t='floor', s=1.75, c=(.62, .56, .52), r=1.0),
    'brick':      dict(t='brick', s=1.12, c=(.70, .62, .58), r=1.0),
    'plaster':    dict(t='plaster', s=2.0, c=(.055, .115, .10), r=.9),
    'ceiling':    dict(t='plaster', s=2.0, c=(.10, .085, .075), r=1.0),
    'panel':      dict(t='wood', s=1.9, c=(.55, .45, .40), r=1.15),
    'wood':       dict(t='wood', s=1.5, c=(1.0, .88, .80), r=.8),
    'woodbody':   dict(t='sapele', s=.8, c=(.50, .37, .30), r=.8),
    'maple':      dict(t='maple', s=0.5, c=(1, 1, 1), r=.8),
    'leather':    dict(t='leather', s=0.4, c=(.9, .82, .8), r=1.0),
    'rail':       dict(t='sapele', s=.62, c=(.50, .37, .30), r=.45),
    'casting':    dict(c=(.83, .58, .26), r=.20, m=1.0),
    'cloth':      dict(t='cloth', s=.285, c=(.0045, .064, .036), r=1.0),
    'cushion':    dict(t='cloth', s=.285, c=(.0045, .064, .036), r=1.0),
    'brass':      dict(c=(.78, .53, .24), r=.28, m=1.0),
    'blackmetal': dict(c=(.022, .021, .020), r=.38),
    'steel':      dict(c=(.62, .61, .59), r=.25, m=1.0),
    'rubber':     dict(c=(.022, .019, .017), r=.72),
    'pearl':      dict(c=(.86, .83, .76), r=.18),
    'cream':      dict(c=(.80, .74, .62), r=.35),
    'blue':       dict(c=(.06, .16, .38), r=.9),
    'black':      dict(c=(.02, .02, .02), r=.22),
    'glassamber': dict(c=(.20, .065, .010), r=.06),
    'glassgreen': dict(c=(.014, .075, .030), r=.06),
    'glassdark':  dict(c=(.012, .016, .010), r=.06),
    'glassclear': dict(c=(.10, .13, .13), r=.05),
    'label':      dict(c=(.62, .53, .37), r=.8),
    'labelred':   dict(c=(.17, .012, .010), r=.35),
    'labeldark':  dict(c=(.035, .035, .040), r=.6),
    'shade':      dict(c=(.010, .060, .042), r=.16),
    'enamel':     dict(c=(.82, .80, .74), r=.30),
    'liner':      dict(t='leather', s=0.16, c=(.26, .20, .17), r=1.0),
    'labels':     dict(t='labels', uv=True, c=(.80, .77, .70), r=.55),
    'dart':       dict(t='dart', uv=True, c=(1, 1, 1), r=1.0),
    'poster':     dict(t='posters', uv=True, c=(1, 1, 1), r=.55),
    'city':       dict(t='city', uv=True, c=(1, 1, 1), r=1, e=1.15),
    'bulb':       dict(c=(1, .80, .55), e=14.0),
    'strip':      dict(c=(1, .62, .30), e=9.0),
    'neonred':    dict(c=(1, .10, .055), e=11.0),
    'neonblue':   dict(c=(.10, .55, 1), e=12.0),
}
NOLIGHT = {k for k, v in M.items() if 'e' in v}    # drawn at full brightness, no light atlas

def make_material(name, d):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    c = d['c']
    if 'e' in d:
        b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Emission Strength'].default_value = d['e']
        b.inputs['Emission Color'].default_value = (*c, 1)
    else: b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Roughness'].default_value = min(1, d.get('r', .5)); b.inputs['Metallic'].default_value = d.get('m', 0)
    if d.get('t'):
        uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'; mp = nt.nodes.new('ShaderNodeMapping')
        k = 1 if d.get('uv') else 1 / d['s']; mp.inputs['Scale'].default_value = (k, k, 1); nt.links.new(uv.outputs[0], mp.inputs[0])
        def tex(kind, srgb):
            p = f"{A.tex}/{d['t']}_{kind}.webp"
            if not os.path.exists(p): return None
            n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(p, check_existing=True)
            n.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; nt.links.new(mp.outputs[0], n.inputs[0]); return n
        t = tex('c', True)
        if 'e' in d: nt.links.new(t.outputs[0], b.inputs['Emission Color'])
        else:
            mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = c
            nt.links.new(t.outputs[0], mul.inputs[0]); nt.links.new(mul.outputs[0], b.inputs['Base Color'])
        t = tex('r', False)
        if t:
            sp = nt.nodes.new('ShaderNodeSeparateColor'); f = nt.nodes.new('ShaderNodeMath'); f.operation = 'MULTIPLY'; f.inputs[1].default_value = d['r']; f.use_clamp = True
            nt.links.new(t.outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], f.inputs[0]); nt.links.new(f.outputs[0], b.inputs['Roughness'])
        t = tex('n', False)
        if t:
            nm = nt.nodes.new('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'; nt.links.new(t.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    return m
MAT = {k: make_material(k, v) for k, v in M.items()}
OBJ = []                                           # (object, group)

def finish(bm, mat, group, name='o', bevel=0.0, seg=2, angle=35, loc=(0, 0, 0), rot=(0, 0, 0), grain=None):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); col.objects.link(o); me.materials.append(MAT[mat]); o.location = loc; o.rotation_euler = rot
    for p in me.polygons: p.use_smooth = True
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(angle); b.harden_normals = False
    o['mat'] = mat; o['angle'] = angle; o['grain'] = -1 if grain is None else grain; OBJ.append((o, group)); return o

def box(x0, y0, z0, x1, y1, z1, mat, group='props', bevel=.004, seg=2, **k):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); s = Vector((abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)))
    for v in bm.verts: v.co = Vector((v.co.x * s.x, v.co.y * s.y, v.co.z * s.z))
    return finish(bm, mat, group, bevel=min(bevel, min(s) * .45), seg=seg, loc=c, **k)

def lathe(profile, mat, group='props', n=24, angle=35, **k):
    """profile: (radius, z) from bottom to top."""
    bm = bmesh.new(); rings = []
    for r, z in profile:
        rings.append([bm.verts.new((0, 0, z))] if r < 1e-6 else [bm.verts.new((r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z)) for i in range(n)])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            f = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]; f = list(dict.fromkeys(f))
            if len(f) > 2: bm.faces.new(f)
    return finish(bm, mat, group, angle=angle, **k)

def cyl(r, z0, z1, mat, group='props', n=20, **k): return lathe([(0, z0), (r, z0), (r, z1), (0, z1)], mat, group, n, **k)
def rod(a, b, r, mat, group='props', n=12):
    a, b = Vector(a), Vector(b); d = b - a; q = d.to_track_quat('Z', 'Y').to_euler()
    return lathe([(0, 0), (r, 0), (r, d.length), (0, d.length)], mat, group, n, loc=a, rot=q)
def torus(R, r, mat, group='props', n=40, m=10, **k):
    bm = bmesh.new(); g = [[bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))) for b in np.linspace(0, 2 * math.pi, m, endpoint=False)] for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
    for i in range(n):
        for j in range(m): bm.faces.new([g[i][j], g[(i + 1) % n][j], g[(i + 1) % n][(j + 1) % m], g[i][(j + 1) % m]])
    return finish(bm, mat, group, **k)
def quad(p, mat, group, uv=None):
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new(v) for v in p])
    if uv:
        l = bm.loops.layers.uv.new('UVMap')
        for lp, u in zip(f.loops, uv): lp[l].uv = u
    return finish(bm, mat, group)

# --- room shell ------------------------------------------------------------------------------------------
WH = 1.02                                          # wainscot height
quad([(-RX, -RY, 0), (RX, -RY, 0), (RX, RY, 0), (-RX, RY, 0)], 'floor', 'shell')
quad([(-RX, RY, RZ), (RX, RY, RZ), (RX, -RY, RZ), (-RX, -RY, RZ)], 'ceiling', 'shell')
quad([(RX, RY, 0), (RX, -RY, 0), (RX, -RY, RZ), (RX, RY, RZ)][::-1], 'brick', 'shell')
quad([(-RX, -RY, 0), (-RX, RY, 0), (-RX, RY, RZ), (-RX, -RY, RZ)][::-1], 'plaster', 'shell')
quad([(-RX, -RY, 0), (RX, -RY, 0), (RX, -RY, RZ), (-RX, -RY, RZ)], 'brick', 'shell')
WX0, WX1, WZ0, WZ1 = -1.75, .55, 1.12, 2.35        # window opening in the +Y wall
for p in [(-RX, WX0, 0, RZ), (WX1, RX, 0, RZ), (WX0, WX1, 0, WZ0), (WX0, WX1, WZ1, RZ)]:
    quad([(p[1], RY, p[2]), (p[0], RY, p[2]), (p[0], RY, p[3]), (p[1], RY, p[3])], 'plaster', 'shell')
def fix_facing():                                  # shell faces look into the room
    for o, g in OBJ:
        if g != 'shell' or len(o.data.polygons) != 1: continue
        p = o.data.polygons[0]; c = Vector((0, 0, 1.4)) - p.center
        if p.normal.dot(c) < 0: o.data.flip_normals()
fix_facing()
for x in np.linspace(-RX + .55, RX - .55, 6): box(x - .075, -RY, RZ - .17, x + .075, RY, RZ, 'panel', 'shell', bevel=.008)

def wainscot(axis, fixed, a0, a1, sign):
    """Panelled wood along one wall. sign: direction from the wall into the room."""
    def b(u0, u1, z0, z1, d, bev=.004):
        w0, w1 = fixed, fixed + sign * d
        if axis == 'x': box(u0, min(w0, w1), z0, u1, max(w0, w1), z1, 'panel', 'shell', bevel=bev)
        else: box(min(w0, w1), u0, z0, max(w0, w1), u1, z1, 'panel', 'shell', bevel=bev)
    b(a0, a1, 0, .13, .034, .006); b(a0, a1, .13, WH - .05, .012, .001); b(a0, a1, WH - .05, WH, .058, .012); b(a0, a1, WH - .13, WH - .05, .026)
    b(a0, a1, .13, .21, .026)
    n = max(1, round((a1 - a0) / .62)); st = (a1 - a0) / n
    for i in range(n + 1):
        u = a0 + i * st; b(max(a0, u - .045), min(a1, u + .045), .21, WH - .13, .026)
    for i in range(n): b(a0 + i * st + .10, a0 + (i + 1) * st - .10, .265, WH - .185, .022, .010)
wainscot('x', RY, -RX, RX, -1); wainscot('y', -RX, -RY, RY, 1); wainscot('x', -RY, -RX, RX, 1)
for y, s in ((RY, -1), (-RY, 1)): box(-RX, min(y, y + s * .05), RZ - .10, RX, max(y, y + s * .05), RZ, 'panel', 'shell', bevel=.015)

# window: the night outside, frame, bars, sill
quad([(WX1, RY + .10, WZ0), (WX0, RY + .10, WZ0), (WX0, RY + .10, WZ1), (WX1, RY + .10, WZ1)], 'city', 'glow', [(.86, 0), (.14, 0), (.14, .74), (.86, .74)])
f = .055
for z in (WZ0, WZ1 - f): box(WX0, RY - .03, z, WX1, RY + .10, z + f, 'panel', 'props')
for x in np.linspace(WX0, WX1 - f, 4): box(x, RY - .03, WZ0, x + f, RY + .10, WZ1, 'panel', 'props')
box(WX0, RY + .01, (WZ0 + WZ1) / 2 - .015, WX1, RY + .05, (WZ0 + WZ1) / 2 + .015, 'panel', 'props')
box(WX0 - .06, RY - .12, WZ0 - .04, WX1 + .06, RY, WZ0, 'panel', 'props', bevel=.01)
box(WX0 - .09, RY - .035, WZ1, WX1 + .09, RY, WZ1 + .10, 'panel', 'props', bevel=.01)

# scanned models (Poly Haven, CC0), thinned out for phones
def scan(name, part=None, tris=None, keep=None):
    '''One mesh of a scanned model as {material: mesh}, about `tris` triangles in all.'''
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{A.scans}/{name}/{name}.gltf'); new = [o for o in bpy.data.objects if o not in before]
    o = next(o for o in new if o.type == 'MESH' and (part is None or o.name.startswith(part))); src = o.data.copy(); src.transform(Matrix.Diagonal((*o.matrix_world.to_scale(), 1)))
    names = [m.name for m in o.data.materials]
    for x in new: bpy.data.objects.remove(x)
    out = {}
    for i, n in enumerate(names):
        if keep and not any(k in n for k in keep): continue
        bm = bmesh.new(); bm.from_mesh(src); drop = [f for f in bm.faces if f.material_index != i]
        if 'glass' in n: drop += [f for f in bm.faces if f.material_index == i and f.normal.x * f.calc_center_median().x + f.normal.y * f.calc_center_median().y < -.002]    # the inside of the bottle
        bmesh.ops.delete(bm, geom=list(set(drop)), context='FACES')
        for f in bm.faces: f.material_index = 0
        bmesh.ops.triangulate(bm, faces=bm.faces); count = len(bm.faces); me = bpy.data.meshes.new(n); bm.to_mesh(me); bm.free(); me.materials.clear(); want = tris[i] if isinstance(tris, (list, tuple)) else tris
        if want and count > want:
            t = bpy.data.objects.new('t', me); col.objects.link(t); d = t.modifiers.new('d', 'DECIMATE'); d.ratio = want / count; bpy.context.view_layer.update()
            me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t)
        out[n] = me
    return out
def place(me, mat, at, angle=50, group='props'):
    me = me.copy(); me.materials.clear(); me.materials.append(MAT[mat]); o = bpy.data.objects.new(mat, me); col.objects.link(o); o.matrix_world = at
    for p in me.polygons: p.use_smooth = True
    o['mat'] = mat; o['angle'] = angle; o['grain'] = -1; OBJ.append((o, group)); return o
# back bar, at +X
# kind: glass, height, body radius, neck radius, height of the shoulder, length of the shoulder, how round it is, cap, labels
BOTTLES = [(('glassgreen', 'glassdark', 'glassgreen'), .302, .0375, .0140, .195, .030, .55, ('black', 'labelred', 'labeldark'), (4, 5)),       # Bordeaux
           (('glassgreen', 'glassdark', 'glassamber'), .298, .0410, .0140, .135, .100, .95, ('black', 'labelred', 'brass'), (4, 5)),           # Burgundy
           (('glassamber', 'glassamber', 'glassclear'), .262, .0430, .0150, .165, .040, .50, ('black', 'brass', 'wood'), (1, 6)),              # whisky
           (('glassclear', 'glassclear', 'glassgreen'), .305, .0385, .0145, .205, .045, .60, ('steel', 'brass', 'black'), (0, 3, 7)),          # arak, vodka, gin
           (('glassamber', 'glassdark', 'glassamber'), .285, .0400, .0150, .175, .060, .80, ('brass', 'black', 'labelred'), (2, 6))]           # rum, brandy
def bottle(x, y, z):
    glass, H, r, nk, sh, sl, soft, caps, labs = random.choice(BOTTLES); g = random.choice(glass); f = random.uniform(.96, 1.05); H, r, sh, sl = H * f, r * random.uniform(.97, 1.03), sh * f, sl * f; N = 18
    prof = [(0, .004), (r * .80, 0), (r * .94, .0012), (r, .006), (r, sh)]
    for t in (.12, .28, .46, .64, .82, 1): e = t * t * (3 - 2 * t); q = soft * e + (1 - soft) * (1 - math.sqrt(max(0, 1 - t * t))); prof.append((r + (nk - r) * q, sh + sl * t))
    lathe(prof + [(nk * .96, H - .030), (nk * .96, H - .022)], g, 'props', N, loc=(x, y, z), angle=62)
    cap = random.choice(caps); c0 = H - (.056 if cap in ('labelred', 'labeldark') else .024); lathe([(nk * 1.02, c0), (nk * 1.10, c0 + .001), (nk * 1.10, H - .003), (nk * .96, H), (0, H)], cap, 'props', N, loc=(x, y, z), angle=50)
    n = 12; k = random.choice(labs); a0 = math.pi + random.uniform(-.28, .28); hh = (sh - .010) * .84; half = min(1.45, hh / r / 2 * 1.02); hh = half * 2 * r / 1.02; z0 = .010 + (sh - .010 - hh) * .45; q = r + .0009; bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')    # a paper label round the front
    ring = [[bm.verts.new((q * math.cos(a0 + (i / n * 2 - 1) * half), q * math.sin(a0 + (i / n * 2 - 1) * half), h)) for h in (z0, z0 + hh)] for i in range(n + 1)]
    for i in range(n):
        f = bm.faces.new([ring[i][0], ring[i + 1][0], ring[i + 1][1], ring[i][1]])
        for lp, (u, v) in zip(f.loops, ((i, 0), (i + 1, 0), (i + 1, 1), (i, 1))): lp[uv].uv = ((k % 4 + .01 + .98 * u / n) / 4, (1 - k // 4 + .01 + .98 * v) / 2)
    finish(bm, 'labels', 'props', loc=(x, y, z))
BX = RX - .34
box(BX, -1.55, 0, RX, 1.55, .92, 'panel', 'props', bevel=.006); box(BX - .03, -1.60, .92, RX, 1.60, .965, 'wood', 'props', bevel=.010)
for i in range(6): y = -1.55 + i * 3.1 / 6; box(BX - .014, y + .03, .08, BX + .01, y + 3.1 / 6 - .03, .86, 'panel', 'props', bevel=.008); cyl(.012, 0, .02, 'brass', n=10, loc=(BX - .014, y + (.09 if i % 2 else 3.1 / 6 - .09), .55), rot=(0, -math.pi / 2, 0))
for k, z in enumerate((1.36, 1.74)):
    box(RX - .22, -1.42, z, RX, 1.42, z + .035, 'wood', 'props', bevel=.004)
    box(RX - .205, -1.38, z - .008, RX - .19, 1.38, z - .001, 'strip', 'glow', bevel=0)
    for y in (-1.40, -.47, .47, 1.40): box(RX - .195, y - .010, z - .008, RX, y + .010, z, 'blackmetal', 'props', bevel=.001); box(RX - .010, y - .010, z - .13, RX, y + .010, z, 'blackmetal', 'props', bevel=.001)
for z in (.965, 1.395, 1.775):
    y = -1.34
    while y < 1.34:
        if random.random() > .10: bottle(RX - .10 - random.uniform(0, .025), y, z)
        y += random.uniform(.095, .15)
# bar counter and stools
CX = RX - 1.18
box(CX, -1.45, .06, CX + .34, 1.45, 1.02, 'panel', 'props', bevel=.008); box(CX - .14, -1.55, 1.02, CX + .40, 1.55, 1.075, 'wood', 'props', bevel=.018, seg=3)
box(CX + .02, -1.42, 0, CX + .32, 1.42, .06, 'black', 'props', bevel=0)
for i in range(5): y = -1.45 + i * .58; box(CX - .018, y + .07, .16, CX + .01, y + .51, .92, 'panel', 'props', bevel=.012)
rod((CX - .10, -1.45, .20), (CX - .10, 1.45, .20), .018, 'brass', n=14)
for y in (-1.35, -.45, .45, 1.35): rod((CX - .10, y, .20), (CX, y, .20), .011, 'brass')
def stool(x, y, turn):                             # a padded leather seat on four turned legs
    at = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, 'Z')
    def put(o): o.matrix_world = at @ (Matrix.Translation(o.location) @ o.rotation_euler.to_matrix().to_4x4())
    put(lathe([(0, .705), (.172, .705), (.186, .712), (.190, .726), (.187, .742), (.174, .757), (.140, .768), (.070, .774), (0, .775)], 'leather', n=40, angle=80))
    put(torus(.184, .0065, 'brass', n=44, m=8, loc=(0, 0, .706), angle=80)); put(lathe([(.150, .655), (.166, .655), (.168, .700), (.150, .704)], 'wood', n=36))
    put(torus(.183, .0085, 'brass', n=44, m=8, loc=(0, 0, .265), angle=80))
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2; p, q = Vector((.112 * math.cos(a), .112 * math.sin(a), .700)), Vector((.205 * math.cos(a), .205 * math.sin(a), 0)); d = p - q; L = d.length
        put(finish_at(lathe([(0, 0), (.0115, 0), (.0135, .03 * L), (.0150, .20 * L), (.0195, .30 * L), (.0200, .37 * L), (.0150, .42 * L), (.0170, .47 * L), (.0205, .70 * L), (.0205, .90 * L), (.0165, L), (0, L)], 'wood', n=12, angle=80), q, d))
def finish_at(o, base, d): o.matrix_world = Matrix.Translation(base) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4(); return o
for y, a in ((-1.0, .2), (.02, .9), (1.0, .5)): stool(CX - .36, y, a)
box(-RX, -.66 - .36, 1.73 - .36, -RX + .022, -.66 + .36, 1.73 + .36, 'panel', 'props', bevel=.006)
place(list(scan('dartboard', tris=1500).values())[0], 'dart', Matrix.Translation((-RX + .044, -.66, 1.73)) @ Matrix.Rotation(math.pi / 2, 4, 'Z'), angle=40)

# sofas
def pillow(x0, y0, z0, x1, y1, z1, rad, puff):     # a stuffed cushion: round edges, full in the middle
    N = 9; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=N - 1, use_grid_fill=True)
    c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); h = Vector((abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2)); rad = min(rad, min(h) * .98)
    def row(a, half):                              # three rows round each edge, three across the middle
        i = round((a + 1) / 2 * N); k = min(i, N - i); v = half - rad + rad * math.tan(math.pi / 4 * (3 - k) / 3) if k < 3 else (half - rad) * abs(2 * (i - 3) / 3 - 1); return v if i > N / 2 else -v
    for v in bm.verts:
        u = v.co.copy(); p = Vector([row(u[i], h[i]) for i in range(3)]); q = Vector([max(-(h[i] - rad), min(h[i] - rad, p[i])) for i in range(3)]); p = q + (p - q).normalized() * rad
        f = [1 - (p[i] / h[i]) ** 2 for i in range(3)]; k = max(range(3), key=lambda i: abs(u[i])); o = [i for i in range(3) if i != k]; p[k] += math.copysign(puff * f[o[0]] * f[o[1]], u[k]); v.co = p
    return finish(bm, 'leather', 'props', loc=c, angle=180)
def sofa(x, y, L, rot):
    parts = []
    def s(a, b, c, d, e, f, bev): parts.append(box(a, b, c, d, e, f, 'leather', 'props', bevel=bev, seg=4, angle=60))
    s(-L / 2, -.42, .13, L / 2, .42, .34, .03); n = 3 if L > 1.8 else 2; w = (L - .40) / n
    for i in range(n): parts.append(pillow(-L / 2 + .20 + i * w + .002, -.45, .325, -L / 2 + .20 + (i + 1) * w - .002, .24, .470, .055, .022))
    for i in range(n): parts.append(pillow(-L / 2 + .20 + i * w + .002, .15, .43, -L / 2 + .20 + (i + 1) * w - .002, .40, .86, .085, .030))
    for k in (-1, 1): parts.append(pillow(min(k * L / 2, k * (L / 2 - .21)), -.45, .12, max(k * L / 2, k * (L / 2 - .21)), .42, .63, .095, .012))
    parts.append(pillow(-L / 2 + .10, .27, .14, L / 2 - .10, .43, .80, .06, .008))
    for a in (-L / 2 + .1, L / 2 - .1):
        for b in (-.34, .34): parts.append(lathe([(0, 0), (.018, 0), (.028, .13), (0, .13)], 'wood', loc=(a, b, 0), n=14))
    T = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(rot, 4, 'Z')
    for p in parts: p.matrix_world = T @ Matrix.Translation(p.location) @ p.rotation_euler.to_matrix().to_4x4()
sofa(-.60, RY - .52, 2.1, 0); sofa(-RX + .52, .55, 1.7, math.pi / 2)
# side table with a glass
lathe([(0, 0), (.16, 0), (.16, .015), (.02, .03), (.018, .50), (0, .50)], 'blackmetal', loc=(1.0, RY - .42, 0)); lathe([(0, .50), (.24, .50), (.25, .515), (.24, .53), (0, .53)], 'wood', loc=(1.0, RY - .42, 0), n=36)
lathe([(0, 0), (.032, 0), (.036, .10), (0, .10)], 'glassamber', loc=(.93, RY - .46, .53), n=20)

# pictures: +Y wall right of the window, -Y wall
def picture(i, cx, cz, wall, h=.72):
    w = h * 2 / 3; s = -1 if wall > 0 else 1; y = wall + s * .022
    uv = [(i / 4, 0), ((i + 1) / 4, 0), ((i + 1) / 4, 1), (i / 4, 1)]
    a, b = (cx + w / 2, cx - w / 2) if s < 0 else (cx - w / 2, cx + w / 2)     # so that it is not mirrored
    a, b = (b, a) if s < 0 else (a, b)
    pts = [(a, y, cz - h / 2), (b, y, cz - h / 2), (b, y, cz + h / 2), (a, y, cz + h / 2)]
    if s > 0: pts = [(b, y, cz - h / 2), (a, y, cz - h / 2), (a, y, cz + h / 2), (b, y, cz + h / 2)]
    o = quad(pts, 'poster', 'props', uv)
    if o.data.polygons[0].normal.y * s < 0: o.data.flip_normals()
    t = .035
    for x0, x1, z0, z1 in ((cx - w / 2 - t, cx + w / 2 + t, cz + h / 2, cz + h / 2 + t), (cx - w / 2 - t, cx + w / 2 + t, cz - h / 2 - t, cz - h / 2), (cx - w / 2 - t, cx - w / 2, cz - h / 2, cz + h / 2), (cx + w / 2, cx + w / 2 + t, cz - h / 2, cz + h / 2)):
        box(x0, min(wall, wall + s * .04), z0, x1, max(wall, wall + s * .04), z1, 'black' if i % 2 else 'wood', 'props', bevel=.005)
picture(0, 1.30, 1.72, RY); picture(3, 2.02, 1.72, RY); picture(1, -.15, 1.76, -RY, .84); picture(2, .62, 1.76, -RY, .84)

# wall cue rack, -Y wall
QX = 1.75
box(QX - .42, -RY, 1.16, QX + .42, -RY + .035, 1.28, 'wood', 'props', bevel=.006); box(QX - .42, -RY, 1.92, QX + .42, -RY + .035, 2.02, 'wood', 'props', bevel=.006)
box(QX - .42, -RY, 1.06, QX + .42, -RY + .10, 1.10, 'wood', 'props', bevel=.006)
for i in range(6):
    x = QX - .33 + i * .132; y = -RY + .065
    lathe([(0, 0), (.0145, 0), (.0140, .40)], random.choice(['black', 'wood']), loc=(x, y, .90 + .20), n=12); lathe([(.0140, .40), (.0125, .72)], random.choice(['black', 'cream', 'blue']), loc=(x, y, 1.10), n=12); lathe([(.0125, .72), (.0066, 1.42), (0, 1.42)], 'maple', loc=(x, y, 1.10), n=12)

# wall lamps
SCONCE = [(-2.35, -RY, 1), (2.75, -RY, 1), (-2.45, RY, -1), (2.75, RY, -1), (-RX, -1.2, 0), (-RX, 1.75, 0)]
for x, y, s in SCONCE:
    dx, dy = (0, s) if s else (1, 0)
    cyl(.05, 0, .02, 'brass', loc=(x, y, 1.78), rot=(-math.pi / 2 * dy, math.pi / 2 * dx, 0)); px, py = x + dx * .11, y + dy * .11
    rod((x, y, 1.78), (px, py, 1.78), .009, 'brass'); lathe([(.028, 0), (.034, .01), (.060, .12)], 'cream', loc=(px, py, 1.77), n=20)
    lathe([(0, .11), (.052, .112), (0, .113)], 'bulb', 'glow', loc=(px, py, 1.77), n=16)

# neon over the bar
fnt = bpy.data.fonts.load(A.font)
def neon(txt, y, z, size, mat, r):
    cu = bpy.data.curves.new('neon', 'FONT'); cu.body = txt[::-1]; cu.font = fnt; cu.size = size; cu.align_x = 'CENTER'; cu.fill_mode = 'NONE'; cu.bevel_depth = r; cu.bevel_resolution = 1; cu.resolution_u = 3
    o = bpy.data.objects.new('neon', cu); col.objects.link(o); o.location = (RX - .05, y, z); o.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.convert(target='MESH'); o = bpy.context.object
    o.data.materials.clear(); o.data.materials.append(MAT[mat]); o['mat'] = mat; o['angle'] = 80; o['grain'] = -1; OBJ.append((o, 'glow')); return o
neon('ביליארד', 0, 2.24, .42, 'neonred', .0085)

cyl(.006, 0, .060, 'brass', loc=(-1.25, -RY, 1.774), rot=(-math.pi / 2, 0, 0))      # the peg the ball rack hangs on

# --- the table's body, the lamp, rack and cue from the 3D Builds model ---------------------------------------------------------
CAD = {'body_wood': ('woodbody', 'table'), 'metal_trim': ('brass', 'table'),
       'lamp_metal': ('brass', 'lamp'), 'lamp_bulbs': ('bulb', 'glow'), 'rack': ('wood', 'props')}
CUE = {'cue_tip': 'blue', 'cue_ferrule': 'cream', 'cue_shaft': 'maple', 'cue_rings': 'steel', 'cue_wrap': 'black', 'cue_butt': 'wood'}
LAMPX = (-.62, 0, .62)
def stl(name, mat, group, angle=32, at=None, below=9):
    bpy.ops.wm.stl_import(filepath=f'{A.cad}/{name}.stl', global_scale=.001); o = bpy.context.object
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z * o.scale.z > below], context='VERTS'); bm.to_mesh(o.data); bm.free()
    o.data.materials.clear(); o.data.materials.append(MAT[mat]); o['mat'] = mat; o['angle'] = angle; o['grain'] = -1
    if at: o.matrix_world = at @ Matrix.Diagonal((*o.scale, 1))              # keep the millimetres-to-metres scale
    for p in o.data.polygons: p.use_smooth = True
    OBJ.append((o, group)); return o
RACK_AT = Matrix.Translation((-1.25, -RY, 1.62)) @ Matrix.Rotation(-math.pi / 2, 4, 'X') @ Matrix.Rotation(math.pi / 2, 4, 'Z')   # hung on the wall
def turned(name, mat, group):                      # a round part of the model, with its outline read back and turned finely
    a = np.fromfile(f'{A.cad}/{name}.stl', dtype=np.uint8)[84:].reshape(-1, 50)[:, 12:48].copy().view('<f4').reshape(-1, 3) / 1000; a = a[np.abs(a[:, 0]) < .3]; R_ = np.hypot(a[:, 0], a[:, 1]); z0, z1 = a[:, 2].min(), a[:, 2].max()
    zs = z0 + (z1 - z0) * (np.linspace(0, 1, 200)); side = R_ > 1e-3
    prof = [(float(np.max(R_[side & (np.abs(a[:, 2] - z) < .0012)], initial=0)), float(z)) for z in zs]; prof = [q for q in prof if q[0] > 0]; pr = np.array(prof); pr[:, 0] = np.convolve(np.pad(pr[:, 0], 4, 'edge'), np.ones(9) / 9, 'valid')
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(pr, axis=0).T))]; t = np.linspace(0, d[-1], 18); pr = np.stack([np.interp(t, d, pr[:, 0]), np.interp(t, d, pr[:, 1])], 1)
    for x in LAMPX: lathe([tuple(map(float, q)) for q in pr], mat, group, 48, loc=(x, 0, 0), angle=80) if name == 'lamp_shades' else lathe([tuple(map(float, q)) for q in pr[::-1]], mat, group, 48, loc=(x, 0, 0), angle=80)
turned('lamp_shades', 'shade', 'lamp'); turned('lamp_shades_inner', 'enamel', 'lamp')
for n_, (mat, group) in CAD.items(): stl(n_, mat, group, at=RACK_AT if n_ == 'rack' else None, below=.5 if n_ == 'metal_trim' else 9)   # of the trim, only the feet: table.py makes the top
for n_, mat in CUE.items(): stl(n_, mat, 'cue')

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import table; table.build(finish)

# --- light -----------------------------------------------------------------------------------------------
def area(x, y, z, r, power, color, rot=(0, 0, 0), shape='DISK', ry=None, spread=math.pi):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = shape; l.size = r; l.energy = power; l.color = color; l.spread = spread
    if ry: l.size_y = ry
    o = bpy.data.objects.new('a', l); col.objects.link(o); o.location = (x, y, z); o.rotation_euler = rot; o.visible_camera = False; return o
WARM = (1, .80, .57)
def point(x, y, z, r, power, color):
    p = bpy.data.lights.new('p', 'POINT'); p.energy = power; p.color = color; p.shadow_soft_size = r; o = bpy.data.objects.new('p', p); col.objects.link(o); o.location = (x, y, z); o.visible_camera = o.visible_glossy = False
for x in LAMPX: point(x, 0, 1.738, .045, 21, WARM)
for x, y, s in SCONCE:
    point(x + (.13 if s == 0 else 0), y + s * .13, 1.95, .03, 9, (1, .68, .38))
area((WX0 + WX1) / 2, RY + .06, (WZ0 + WZ1) / 2, 2.1, 16, (.36, .52, 1), (-math.pi / 2, 0, 0), 'RECTANGLE', 1.1)
for z in (1.35, 1.73): area(RX - .197, 0, z - .012, .03, 7, (1, .60, .28), (0, 0, 0), 'RECTANGLE', 2.7)
for x in (-1.9, 1.9):                              # dim ceiling spots, so that the corners read
    area(x, -1.5, RZ - .2, .12, 9, (1, .74, .48)); area(x, 1.5, RZ - .2, .12, 9, (1, .74, .48))
w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.010, .010, .012, 1)

# --- apply modifiers, texture UVs in metres, join per (group, material) ----------------------------------
dg = bpy.context.evaluated_depsgraph_get(); buckets = {}
def surface_uv(bm, mat, grain):
    uv = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap'); seen = set(); rnd = random.Random(11)
    if M[mat].get('uv'): return
    for f0 in bm.faces:
        if f0 in seen: continue
        comp = [f0]; seen.add(f0); i = 0
        while i < len(comp):
            for e in comp[i].edges:
                for g in e.link_faces:
                    if g not in seen: seen.add(g); comp.append(g)
            i += 1
        pts = np.array([v.co for f in comp for v in f.verts]); ext = pts.max(0) - pts.min(0)
        g = grain if grain >= 0 else int(np.argmax(ext)); wood = M[mat].get('t') in ('wood', 'maple')
        off = (rnd.random() * 3, rnd.random() * 3) if wood else (0, 0)
        for f in comp:
            n = f.normal; a = max(range(3), key=lambda i: abs(n[i])); oth = [i for i in range(3) if i != a]
            if wood and g in oth: u, v = g, [i for i in oth if i != g][0]
            elif a == 2: u, v = 0, 1
            else: u, v = oth[0], 2
            s = 1
            if not wood and a != 2: s = (1 if n[a] > 0 else -1) * (1 if a == 0 else -1)
            for l in f.loops: l[uv].uv = (l.vert.co[u] * s + off[0], l.vert.co[v] + off[1])
for o, g in OBJ:
    if g == 'glow' and o['mat'] == 'city': pass
    e = o.evaluated_get(dg); me = bpy.data.meshes.new_from_object(e, depsgraph=dg); me.transform(o.matrix_world)
    bm = bmesh.new(); bm.from_mesh(me)
    if o.matrix_world.determinant() < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.normal_update(); surface_uv(bm, o['mat'], o['grain'])
    ang = math.radians(o['angle'])
    for ed in bm.edges: ed.smooth = not (len(ed.link_faces) == 2 and ed.calc_face_angle(0) > ang)
    bm.to_mesh(me); bm.free(); buckets.setdefault((g, o['mat']), []).append(me)
for o, _ in OBJ: bpy.data.objects.remove(o)
FINAL = {}
for (g, mat), meshes in buckets.items():
    obs = []
    for me in meshes: o = bpy.data.objects.new(f'{g}.{mat}', me); col.objects.link(o); obs.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.object; o.name = o.data.name = f'{g}.{mat}'
    wn = o.modifiers.new('w', 'WEIGHTED_NORMAL'); wn.keep_sharp = True; bpy.ops.object.modifier_apply(modifier='w')
    FINAL.setdefault(g, []).append(o)
for o in FINAL['glow']:                            # the lamps light the room; these only show
    o.visible_shadow = False; o.visible_diffuse = 'neon' in o.name
print('TRIS', {g: sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons) for g, obs in FINAL.items()}, flush=True)

# --- Cycles ----------------------------------------------------------------------------------------------
scene.render.engine = 'CYCLES'; cy = scene.cycles; cy.device = 'CPU'; cy.max_bounces = 5; cy.diffuse_bounces = 4; cy.glossy_bounces = 3
cy.caustics_reflective = cy.caustics_refractive = False; cy.sample_clamp_indirect = 4; cy.use_denoising = True
def camera(loc, look, fov=65, pano=False):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); col.objects.link(o); o.location = loc
    if pano: c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; o.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    else: c.angle = math.radians(fov); o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    c.clip_start = .01; scene.camera = o; return o

for o in FINAL['cue']: o.hide_render = True
if A.stage in ('look', 'all'):
    scene.view_settings.view_transform = 'AgX'; scene.view_settings.exposure = .4
    scene.render.resolution_x, scene.render.resolution_y = 800, 500; cy.samples = 32
    VIEWS = [((.55, -.15, 1.15), (1.0, .5, .79)), ((.25, 0, 1.05), (0, .53, .79)), ((.75, .2, .95), (1.02, .53, .79)), ((-1.9, -1.3, 1.3), (-.4, 0, .7))] if A.views == 'table' else None
    for i, (l, t) in enumerate(VIEWS or [((-2.2, .5, 1.35), (.6, -.1, .78)), ((-1.35, .85, 1.12), (-.7, .2, .78)), ((-2.0, 1.9, 1.65), (.6, -1.0, .85)), ((1.0, 0, 1.5), (RX, .1, 1.35)), ((.8, -1.0, 1.4), (-RX, -.2, 1.2))]):
        camera(l, t, 45 if VIEWS else 72); scene.render.filepath = f'{A.out}/look{i}.png'; bpy.ops.render.render(write_still=True)

if A.stage in ('env', 'all'):
    camera((0, 0, .885), None, pano=True); scene.render.resolution_x, scene.render.resolution_y = 1024, 512; cy.samples = int(256 * A.quality)
    scene.render.image_settings.file_format = 'HDR'; scene.render.image_settings.color_mode = 'RGB'
    scene.view_settings.view_transform = 'Raw'; scene.view_settings.exposure = 0; scene.render.filepath = f'{A.out}/env.hdr'; bpy.ops.render.render(write_still=True)

if A.stage in ('bake', 'all', 'export'):
    SIZE = {'shell': 2048, 'props': 2048, 'table': 2048, 'cloth': 2048, 'lamp': 512}; SPP = {'shell': 128, 'props': 128, 'table': 200, 'cloth': 256, 'lamp': 384}
    for m in bpy.data.materials:                   # the game adds the fine relief itself; baked in, it would only alias
        for n_ in [n_ for n_ in m.node_tree.nodes if n_.type == 'NORMAL_MAP']: m.node_tree.nodes.remove(n_)
        for n_ in m.node_tree.nodes:               # metal has no diffuse light to bake, so it would come out black
            if n_.type == 'BSDF_PRINCIPLED': n_.inputs['Metallic'].default_value = 0
    for g in SIZE:
        obs = FINAL.get(g, [])
        if not obs: continue
        for o in obs:
            l = o.data.uv_layers.new(name='Light'); o.data.uv_layers.active = l
        bpy.ops.object.select_all(action='DESELECT')
        for o in obs: o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=3 / SIZE[g], area_weight=0, correct_aspect=False, scale_to_bounds=False)
        bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=3 / SIZE[g], rotate=True, margin_method='FRACTION')
        bpy.ops.object.mode_set(mode='OBJECT')
        if A.stage == 'export' or g not in A.groups.split(','): continue
        n = SIZE[g]; im = bpy.data.images.new('bake_' + g, n, n, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Non-Color'
        for o in obs:
            nt = o.data.materials[0].node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.nodes.active = t; t.select = True
        for o in [o for o in obs if 'labels' not in o.name]: o.cycles.shadow_terminator_offset = .12; o.cycles.shadow_terminator_geometry_offset = .25          # no hard facets where round shapes turn away from a lamp
        cy.samples = max(8, int(SPP[g] * A.quality)); b = scene.render.bake; b.use_pass_direct = b.use_pass_indirect = True; b.use_pass_color = False; b.margin = 6; b.use_clear = True
        bpy.ops.object.bake(type='DIFFUSE', use_clear=True)
        px = np.empty(n * n * 4, np.float32); im.pixels.foreach_get(px); np.save(f'{A.out}/light_{g}.npy', px.reshape(n, n, 4)[::-1, :, :3]); print('BAKED', g, flush=True)
        for o in obs:
            nt = o.data.materials[0].node_tree; nt.nodes.remove(nt.nodes.active)
    CUES = FINAL['cue']
    for o in CUES: o.hide_render = False
    for o in bpy.data.objects: o.select_set(o.type == 'MESH' and o not in CUES)
    for m in bpy.data.materials:                   # the game attaches textures itself, by material name
        m.node_tree.nodes.clear()
    def export(name): bpy.ops.export_scene.gltf(filepath=f'{A.out}/{name}.glb', use_selection=True, export_format='GLB', export_materials='EXPORT', export_apply=False, export_yup=True, export_cameras=False, export_lights=False, export_animations=False)
    export('room'); bpy.ops.object.select_all(action='DESELECT')
    for o in CUES: o.select_set(True)
    export('cue')
    json.dump({k: {**v, 'c': list(v['c'])} for k, v in M.items()}, open(f'{A.out}/materials.json', 'w'))
print('DONE', flush=True)

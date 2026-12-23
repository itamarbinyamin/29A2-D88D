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
    'brick':      dict(t='brick', s=1.9, c=(.62, .55, .52), r=1.0),
    'plaster':    dict(t='plaster', s=2.0, c=(.055, .115, .10), r=.9),
    'ceiling':    dict(t='plaster', s=2.0, c=(.10, .085, .075), r=1.0),
    'panel':      dict(t='wood', s=1.9, c=(.42, .34, .30), r=1.25),
    'wood':       dict(t='wood', s=1.5, c=(1.0, .88, .80), r=.8),
    'woodbody':   dict(t='sapele', s=.8, c=(.50, .37, .30), r=.8),
    'maple':      dict(t='maple', s=0.5, c=(1, 1, 1), r=.8),
    'leather':    dict(t='leather', s=0.4, c=(.9, .82, .8), r=1.0),
    'rail':       dict(t='sapele', s=.62, c=(.50, .37, .30), r=.60),
    'casting':    dict(c=(.36, .17, .040), r=.27, m=1.0),
    'cloth':      dict(t='cloth', s=.285, c=(.006, .092, .042), r=1.0),
    'cushion':    dict(t='cloth', s=.285, c=(.006, .092, .042), r=1.0),
    'brass':      dict(c=(.78, .53, .24), r=.28, m=1.0),
    'blackmetal': dict(c=(.030, .028, .026), r=.42, m=.6),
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
    'labelred':   dict(c=(.36, .035, .022), r=.7),
    'labeldark':  dict(c=(.035, .035, .040), r=.6),
    'shade':      dict(c=(.010, .060, .042), r=.16),
    'enamel':     dict(c=(.82, .80, .74), r=.30),
    'liner':      dict(t='leather', s=0.16, c=(.26, .20, .17), r=1.0),
    'labels':     dict(t='labels', uv=True, c=(.86, .80, .68), r=.62),
    'chair':      dict(t='chair', uv=True, c=(1.5, 1.35, 1.25), r=.85),
    'dart':       dict(t='dart', uv=True, c=(1, 1, 1), r=1.0),
    'poster':     dict(t='posters', uv=True, c=(1, 1, 1), r=.55),
    'city':       dict(t='city', uv=True, c=(1, 1, 1), r=1, e=1.1),
    'bulb':       dict(c=(1, .80, .55), e=14.0),
    'strip':      dict(c=(1, .62, .30), e=9.0),
    'neonred':    dict(c=(1, .10, .055), e=16.0),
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
quad([(WX1, RY + .10, WZ0), (WX0, RY + .10, WZ0), (WX0, RY + .10, WZ1), (WX1, RY + .10, WZ1)], 'city', 'glow', [(1, 0), (0, 0), (0, 1), (1, 1)])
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
def label_cell(me, k):                             # squeeze a label's own 0..1 into its place in the 4 x 2 sheet
    for l in me.uv_layers[0].data: u = [min(.995, max(.005, v)) for v in l.uv]; l.uv = ((k % 4 + u[0]) / 4, (1 - k // 4 + u[1]) / 2)
WINE = []
for k, kind in enumerate(('alsace', 'bordeaux', 'champagne', 'burgundy')):
    p = list(scan('wine_bottles_01', 'wine_bottles_01_' + kind, [300, 110, 1, 70], ('glass', 'seal', 'clearwater', 'vinea', 'intertwine')).values()); label_cell(p[2], (0, 1, 2, 3)[k]); WINE.append(p)

# back bar, at +X
def wine(x, y, z):
    k = random.randrange(4); at = Matrix.Translation((x, y, z)) @ Matrix.Rotation(-math.pi / 2 + random.uniform(-.3, .3), 4, 'Z'); g, cork, lab = WINE[k]
    place(g, random.choice([['glassamber', 'glassclear'], ['glassgreen', 'glassdark'], ['glassgreen', 'glassdark'], ['glassdark', 'glassamber']][k]), at); place(cork, random.choice(['black', 'labelred', 'labeldark', 'brass']), at); place(lab, 'labels', at)
def bottle(x, y, z, kind):
    H = random.uniform(.27, .34); r = random.uniform(.034, .043); g = random.choice(['glassamber', 'glassamber', 'glassgreen', 'glassclear', 'glassclear'])
    nk = random.uniform(.013, .016); sh = random.uniform(.56, .68) * H
    if kind == 1: r *= 1.15; H *= .82; sh = .62 * H
    lathe([(0, 0), (r * .92, 0), (r, .008), (r, sh), (r * .72, sh + .045), (nk, sh + .075), (nk, H - .02), (nk * 1.25, H - .018), (nk * 1.25, H), (0, H)], g, 'props', 14, loc=(x, y, z), angle=50)
    n = 12; k = 4 + random.randrange(4); a0 = math.pi + random.uniform(-.35, .35); half = 1.15; q = r + .0008; bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')    # a paper label round the front
    ring = [[bm.verts.new((q * math.cos(a0 + (i / n * 2 - 1) * half), q * math.sin(a0 + (i / n * 2 - 1) * half), h)) for h in (sh * .16, sh * .86)] for i in range(n + 1)]
    for i in range(n):
        f = bm.faces.new([ring[i][0], ring[i + 1][0], ring[i + 1][1], ring[i][1]])
        for lp, (u, v) in zip(f.loops, ((i, 0), (i + 1, 0), (i + 1, 1), (i, 1))): lp[uv].uv = ((k % 4 + .01 + .98 * u / n) / 4, (1 - k // 4 + .01 + .98 * v) / 2)
    finish(bm, 'labels', 'props', loc=(x, y, z))
    lathe([(nk * 1.4, H - .016), (nk * 1.4, H + .012), (0, H + .012)], random.choice(['brass', 'black', 'black']), 'props', 10, loc=(x, y, z))
BX = RX - .34
box(BX, -1.55, 0, RX, 1.55, .92, 'panel', 'props', bevel=.006); box(BX - .03, -1.60, .92, RX, 1.60, .965, 'wood', 'props', bevel=.010)
for i in range(6): y = -1.55 + i * 3.1 / 6; box(BX - .014, y + .03, .08, BX + .01, y + 3.1 / 6 - .03, .86, 'panel', 'props', bevel=.008); cyl(.012, 0, .02, 'brass', n=10, loc=(BX - .014, y + (.09 if i % 2 else 3.1 / 6 - .09), .55), rot=(0, -math.pi / 2, 0))
for k, z in enumerate((1.36, 1.74)):
    box(RX - .22, -1.42, z, RX, 1.42, z + .035, 'wood', 'props', bevel=.004)
    box(RX - .205, -1.38, z - .008, RX - .19, 1.38, z - .001, 'strip', 'glow', bevel=0)
    for y in (-1.40, -.47, .47, 1.40): box(RX - .20, y - .018, z - .12, RX, y + .018, z, 'blackmetal', 'props')
for z in (.965, 1.395, 1.775):
    y = -1.34
    while y < 1.34:
        if random.random() > .10: (wine if random.random() < .5 else lambda *a: bottle(*a, random.randint(0, 1)))(RX - .10 - random.uniform(0, .025), y, z)
        y += random.uniform(.095, .15)
# bar counter and stools
CX = RX - 1.18
box(CX, -1.45, .06, CX + .34, 1.45, 1.02, 'panel', 'props', bevel=.008); box(CX - .14, -1.55, 1.02, CX + .40, 1.55, 1.075, 'wood', 'props', bevel=.018, seg=3)
box(CX + .02, -1.42, 0, CX + .32, 1.42, .06, 'black', 'props', bevel=0)
for i in range(5): y = -1.45 + i * .58; box(CX - .018, y + .07, .16, CX + .01, y + .51, .92, 'panel', 'props', bevel=.012)
rod((CX - .10, -1.45, .20), (CX - .10, 1.45, .20), .018, 'brass', n=14)
for y in (-1.35, -.45, .45, 1.35): rod((CX - .10, y, .20), (CX, y, .20), .011, 'brass')
CHAIR = list(scan('bar_chair_round_01', tris=4600).values())[0]
for y, a in ((-1.0, 80), (.02, 98), (1.0, 62)): place(CHAIR, 'chair', Matrix.Translation((CX - .36, y, 0)) @ Matrix.Rotation(math.radians(a), 4, 'Z') @ Matrix.Scale(1.08, 4), angle=40)
box(-RX, -.66 - .36, 1.73 - .36, -RX + .022, -.66 + .36, 1.73 + .36, 'panel', 'props', bevel=.006)
place(list(scan('dartboard', tris=1500).values())[0], 'dart', Matrix.Translation((-RX + .044, -.66, 1.73)) @ Matrix.Rotation(math.pi / 2, 4, 'Z'), angle=40)

# sofas
def sofa(x, y, L, rot):
    parts = []
    def s(a, b, c, d, e, f, bev): parts.append(box(a, b, c, d, e, f, 'leather', 'props', bevel=bev, seg=4, angle=60))
    s(-L / 2, -.42, .13, L / 2, .42, .34, .03); n = 3 if L > 1.8 else 2; w = (L - .40) / n
    for i in range(n): s(-L / 2 + .20 + i * w + .004, -.44, .33, -L / 2 + .20 + (i + 1) * w - .004, .22, .47, .050)
    for i in range(n): s(-L / 2 + .20 + i * w + .004, .14, .42, -L / 2 + .20 + (i + 1) * w - .004, .40, .84, .075)
    for k in (-1, 1): s(min(k * L / 2, k * (L / 2 - .21)), -.44, .13, max(k * L / 2, k * (L / 2 - .21)), .42, .62, .080)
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

# --- the table's body, the lamp, rack and cue from the 3D Builds model ---------------------------------------------------------
CAD = {'body_wood': ('woodbody', 'table'), 'metal_trim': ('brass', 'table'),
       'lamp_shades': ('shade', 'lamp'), 'lamp_shades_inner': ('enamel', 'lamp'), 'lamp_metal': ('brass', 'lamp'), 'lamp_bulbs': ('bulb', 'glow'), 'rack': ('wood', 'props')}
CUE = {'cue_tip': 'blue', 'cue_ferrule': 'cream', 'cue_shaft': 'maple', 'cue_rings': 'steel', 'cue_wrap': 'black', 'cue_butt': 'wood'}
LAMPX = (-.62, 0, .62)
def stl(name, mat, group, angle=32, at=None, below=9):
    bpy.ops.wm.stl_import(filepath=f'{A.cad}/{name}.stl', global_scale=.001); o = bpy.context.object
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z * o.scale.z > below], context='VERTS'); bm.to_mesh(o.data); bm.free()
    o.data.materials.clear(); o.data.materials.append(MAT[mat]); o['mat'] = mat; o['angle'] = angle; o['grain'] = -1
    if at: o.matrix_world = at
    for p in o.data.polygons: p.use_smooth = True
    OBJ.append((o, group)); return o
RACK_AT = Matrix.Translation((-1.25, -RY, 1.62)) @ Matrix.Rotation(-math.pi / 2, 4, 'X') @ Matrix.Rotation(math.pi / 2, 4, 'Z')   # hung on the wall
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

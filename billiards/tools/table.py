"""The top of the pool table, built to the same numbers as js/physics.js: bed cloth with its holes, six cushions
wrapped in cloth, lacquered rails, brass pocket castings, leather pocket liners and sights.
The body, legs and feet come from the 3D Builds model. Metres; z = 0 is the floor."""
import math, bmesh
import numpy as np

BED, HL, HW = .79, .99, .495
CORNER, SIDE, DEPTH = .0898, .070, .05            # jaw to corner point, jaw to centre line, nose to wood
CORNERS = [(sx * (HL + .020), sy * (HW + .020), .060, sx, sy) for sx in (-1, 1) for sy in (-1, 1)]
SIDES = [(0, sy * (HW + .058), .058, 0, sy) for sy in (-1, 1)]
T38, T76 = math.radians(38), math.radians(76)
arc = lambda cx, cy, r, a, b, n: [(cx + r * math.cos(t), cy + r * math.sin(t)) for t in np.radians(np.linspace(a, b, n))]

def sheet(bm, pts, z, up=True):
    f = bm.faces.new([bm.verts.new((x, y, z)) for x, y in pts]); f.normal_update()
    if (f.normal.z > 0) != up: f.normal_flip()
    return f

def solid(pts, z0, z1, line=0):
    """A plate with the outline pts. line: how far in from the edge a groove runs around the top."""
    bm = bmesh.new(); a = [bm.verts.new((x, y, z0)) for x, y in pts]; b = [bm.verts.new((x, y, z1)) for x, y in pts]; n = len(pts)
    bm.faces.new(a); top = bm.faces.new(b)
    for i in range(n): bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if line:
        for w, d in ((line, 0), (.0014, -.0013), (.0014, .0013), (.0016, .0009)): bmesh.ops.inset_region(bm, faces=[top], thickness=w, depth=d, use_even_offset=True)
    return bm

def loft(rings, caps=True):
    """rings: lists of 3D points with equal lengths, closed around."""
    bm = bmesh.new(); V = [[bm.verts.new(p) for p in r] for r in rings]; n = len(rings[0])
    for a, b in zip(V, V[1:]):
        for i in range(n): bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    if caps: bm.faces.new(V[0]); bm.faces.new(V[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm

def build(finish):
    # --- bed cloth: flat, and rolled over the rim of every hole
    f = .006; X, Y = HL + DEPTH, HW + DEPTH; bm = bmesh.new(); out = []
    def hole(cx, cy, r, a, b, turn, n):            # cx, cy in the first quadrant; the arc runs through the table side
        out.extend([(px * turn[0], py * turn[1]) for px, py in (arc(cx, cy, r, a, b, n) if turn[0] * turn[1] > 0 else arc(cx, cy, r, b, a, n))])
    rc, rs = .060 + f, .058 + f; cx, cy = HL + .020, HW + .020; sy = HW + .058
    ca, cb = -math.degrees(math.acos((X - cx) / rc)), -360 + math.degrees(math.asin((Y - cy) / rc)); cb = -180 - math.degrees(math.asin((Y - cy) / rc))
    sa = -math.degrees(math.asin((sy - Y) / rs)); sb = -180 - sa
    hole(cx, cy, rc, ca, cb, (1, 1), 40); hole(0, sy, rs, sa, sb, (1, 1), 40); hole(cx, cy, rc, ca, cb, (-1, 1), 40)
    hole(cx, cy, rc, ca, cb, (-1, -1), 40); hole(0, sy, rs, sa, sb, (-1, -1), 40); hole(cx, cy, rc, ca, cb, (1, -1), 40)
    sheet(bm, out, BED)
    for x, y, r, sx, sy_ in CORNERS + SIDES:
        rings = []; a, b = (ca, cb) if sx else (sa, sb)
        for k in range(8):                         # a quarter round, then straight down
            t = math.pi / 2 * min(k, 6) / 6; rr, z = r + f - f * math.sin(t), BED - f + f * math.cos(t) - (.028 if k == 7 else 0)
            rings.append([bm.verts.new((x + (px if sx >= 0 else -px), y + (py if sy_ > 0 else -py), z)) for px, py in arc(0, 0, rr, a, b, 40)])
        for p, q in zip(rings, rings[1:]):
            for i in range(39):
                face = bm.faces.new([p[i], p[i + 1], q[i + 1], q[i]]); face.normal_update(); c = face.calc_center_median()
                if face.normal.z < -1e-4 or (abs(face.normal.z) <= 1e-4 and face.normal.x * (x - c.x) + face.normal.y * (y - c.y) < 0): face.normal_flip()
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); finish(bm, 'cloth', 'cloth', angle=50)

    # --- cushions: rings from the bed up to the nose, over it, and across the top
    RINGS = [(.019, .003, -.0005), (.0105, .0018, .018), (.0036, .0008, .0295), (.0010, .0002, .0336), (0, 0, .0363), (.0009, .0009, .0387), (.0028, .0028, .0405), (.0058, .005, .0416), (.0110, .008, .0424), (.0200, .010, .0430)]
    def cushion(s0, s1, t0, t1, put):
        rings = []
        for dn, df, z in RINGS:
            pts = []
            for s, t, d in ((s0, t0, 1), (s1, t1, -1)):    # d: which way the cushion lies from this end
                corner = lambda u: s + d * (df / math.sin(t) - u / math.tan(t))          # the facing line, pushed in by df
                # the facing leaves the nose outwards for corner pockets and side pockets alike
                line = lambda u: s - d * u / math.tan(t) + d * df / math.sin(t)
                rho = .005; half = t / 2; px, py = line(dn), dn; back = (line(DEPTH + .0005), DEPTH + .0005)
                L = rho * math.tan(half); C = (px + d * L, py + rho); fan = [(C[0] - d * rho * math.sin(q), C[1] - rho * math.cos(q)) for q in np.linspace(t, 0, 8)]
                pts.append([back] + fan)
            loop = pts[0] + pts[1][::-1]; rings.append([(*put(a, b), BED + z) for a, b in loop])
        finish(loft(rings), 'cushion', 'cloth', angle=48)
    cx, cy = HL - CORNER, HW - CORNER
    for q in (1, -1):
        for d in (1, -1): cushion(SIDE, cx, T76, T38, lambda a, b: (d * a, q * (HW + b)))
        cushion(-cy, cy, T38, T38, lambda a, b: (q * (HL + b), a))

    # --- rails: lacquered wood with a round outer edge and a bead
    TOP = .0465; PROFILE = [(.0507, -.018), (.0507, .0410), (.0513, .0424), (.0530, .0432), (.0700, .0445), (.1000, .0460), (.1300, TOP), (.1480, TOP), (.1560, .0452), (.1630, .0415), (.1680, .0355), (.1700, .0280), (.1700, .0080), (.1690, .0060), (.1672, .0050), (.1672, -.0010), (.1690, -.0022), (.1705, -.0050), (.1705, -.0090), (.1690, -.0120), (.1600, -.0180)]
    def rail(a, b, put): finish(loft([[(*put(s, u), BED + z) for u, z in PROFILE] for s in (a, b)]), 'rail', 'table', angle=40, grain=0 if abs(put(1, 0)[0] - put(0, 0)[0]) > .5 else 1)
    for q in (1, -1):
        for d in (1, -1): rail(d * .083, d * .934, lambda s, u: (s, q * (HW + u)))
        rail(-.439, .439, lambda s, u: (q * (HL + u), s))
        for k in (1, 2, 3):                        # sights: thin pearl diamonds
            for d in (1, -1): diamond(finish, d * k * HL / 4, q * (HW + .112), 0)
        for y in (-HW / 2, 0, HW / 2): diamond(finish, q * (HL + .112), y, 1)

    # --- pocket castings, liners and their rolled leather lips
    zt = BED + TOP + .0022; w0, w1 = .0507, .1728; R_ = .046; ri, rh = .0600, .0622          # lip, and the hole in the casting behind it
    for x, y, r, sx, sy_ in CORNERS + SIDES:
        if sx:
            ox, oy = HL + w1, HW + w1; a0 = -math.degrees(math.acos((HL + w0 - abs(x)) / rh)); a1 = 180 - math.degrees(math.asin((HW + w0 - abs(y)) / rh))
            n = 12; bow = [.0125 * math.sin(math.pi * k / n) for k in range(n + 1)]
            pts = [(.930 - e, HW + w0 + (w1 - w0) * k / n) for k, e in enumerate(bow)] + arc(ox - R_, oy - R_, R_, 90, 0, 14) + [(ox - (w1 - w0) * k / n, .435 - e) for k, e in enumerate(bow)] + arc(abs(x), abs(y), rh, a0, a1, 44)
        else:
            oy = HW + w1; a0 = math.degrees(math.asin((HW + w0 - abs(y)) / rh)); a1 = 180 - a0
            n = 12; bow = [.0100 * math.sin(math.pi * k / n) for k in range(n + 1)]
            pts = [(-.0865 - e, HW + w0 + (w1 - w0) * k / n) for k, e in enumerate(bow)] + [(.0865 + e, oy - (w1 - w0) * k / n) for k, e in enumerate(bow)] + arc(0, abs(y), rh, a0, a1, 40)
        fx, fy = (sx or 1), sy_; put = lambda px, py: (fx * px, fy * py)
        finish(solid([put(*p) for p in pts], BED - .0165, zt, .0065), 'casting', 'table', bevel=.0007, seg=2, angle=30)
        A = np.radians(np.linspace(a0 - 1, a1 + 1, 46)); rings = []; tube = .0046
        for i, t in enumerate(A):                  # the lip, closed with round ends
            k = min(1, .35 + .65 * min(i, len(A) - 1 - i) / 2); c = (abs(x) + ri * math.cos(t), abs(y) + ri * math.sin(t))
            rings.append([(*put(c[0] + tube * k * math.cos(p) * math.cos(t), c[1] + tube * k * math.cos(p) * math.sin(t)), zt - .0006 + tube * k * math.sin(p)) for p in np.linspace(0, 2 * math.pi, 12, endpoint=False)])
        finish(loft(rings), 'liner', 'table', angle=60)
        bm = bmesh.new(); N = 72; levels = [(zt - BED - .001, .0590), (.040, .0596), (.0385, .0602), (.030, .0606), (.012, .0607), (-.002, .0607), (-.008, .0606 if sx else .0552), (-.024, .0604 if sx else .0552), (-.060, .0590 if sx else .0550), (-.100, .0560 if sx else .0540), (-.130, .0520), (-.146, .0440), (-.152, .0300)]      # behind a side pocket the body is close
        ang = np.radians(np.linspace(a0 - 2, a0 + 358, N, endpoint=False)); V = [[bm.verts.new((*put(abs(x) + rr * math.cos(t), abs(y) + rr * math.sin(t)), BED + z)) for t in ang] for z, rr in levels]
        for k in range(len(levels) - 1):
            for i in range(N):
                j = (i + 1) % N; mid = math.degrees(ang[i]) + 180 / N
                if levels[k + 1][0] > -.03 and mid > a1 + 2: continue
                bm.faces.new([V[k][i], V[k][j], V[k + 1][j], V[k + 1][i]])
        bm.faces.new(V[-1]); bm.normal_update()
        for face in bm.faces:                      # it is seen from inside
            c = face.calc_center_median(); n = face.normal
            if (n.x * (x - c.x) + n.y * (y - c.y) + n.z * .02) < 0: face.normal_flip()
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); finish(bm, 'liner', 'table', angle=60)

def diamond(finish, x, y, along):
    a, b = .0135, .0066; p = [(a, 0), (0, b), (-a, 0), (0, -b)]
    if along: p = [(q, r) for r, q in p]
    finish(solid([(x + u, y + v) for u, v in p], BED + .044, BED + .04672), 'pearl', 'table', bevel=.0003, seg=1)

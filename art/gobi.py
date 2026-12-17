"""Level 2's desert: what stands in the way, and what is there to be noticed.

Every obstacle keeps level 1's promise of saying what to do at a glance:
- go around: taller than the runner, narrower than its lane (0.68 m)
- jump: right across the trail and under 0.4 m high
- slide: a bar across with 0.6 m clear under it
Within that no two need be alike. The rock is the Gobi's own: red sandstone in beds, worn by wind.
The bones are anybody's: a big plant-eater that died here long before. The trees are dead wood.
"""

import math
import random

from mathutils import Matrix, Vector

from lib.geo import Geo, catmull, clamp01, fbm, lerp, mix, rot, scale, smoothstep, srgb, vnoise

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
BEDS = [srgb(h) for h in ('#b9603a', '#d98a58', '#c46f43', '#e8b07a', '#b5583a', '#dd9a66', '#cf7b4c')]
DUST = srgb('#ecc596')
SHADE = srgb('#8a4630')
BONE = srgb('#fff0c4')
BONE_SHADE = srgb('#e0bf86')
BONE_DARK = srgb('#94704a')
WOOD = srgb('#e0b987')
WOOD_PALE = srgb('#f6dcae')
WOOD_DARK = srgb('#966a42')
STONE_WOOD = [srgb(h) for h in ('#a9553c', '#d9a274', '#7d4a4a', '#e9cfa2', '#93593f')]
SAGE = srgb('#7f8a5c')
SAGE_PALE = srgb('#b9b584')
STRAW = srgb('#d9c088')
EGG = srgb('#cfe0d2')
EGG_SHADE = srgb('#8fb0a6')


def solid(geo, rings, col, smooth=True):
    """A closed skin over a stack of rings, turned so that its outside faces out."""
    n, m = len(rings), len(rings[0])
    mid = sum((p for ring in rings for p in ring), Vector()) / (n * m)
    vote = 0.0
    for i in range(0, n - 1, max(1, n // 6)):
        for j in range(0, m, max(1, m // 8)):
            a, b, c = rings[i][j], rings[i][(j + 1) % m], rings[i + 1][j]
            vote += (b - a).cross(c - a).normalized().dot((a - mid).normalized()) if (b - a).cross(c - a).length > 1e-9 else 0
    geo.add_grid(rings, col, 'prop', close_u=True, flip=vote < 0, smooth=smooth)


def beds(z, p, ph, per=0.135):
    """Sandstone: beds of color, level but never quite straight, paler with blown dust on top."""
    n = fbm((p.x * 1.6 + ph, p.y * 1.6, p.z * 1.6), 1.0, 3)
    v = (z + n * 0.10) / per + ph
    i = math.floor(v)
    c = mix(BEDS[i % len(BEDS)], BEDS[(i + 1) % len(BEDS)], smoothstep(0.82, 1.0, v - i))
    return mix(c, DUST, 0.14 + 0.3 * max(0.0, n))


def worn(geo, seed, height, profile, around=26, rows=24, lean=(0.0, 0.0), ledge=0.10, rough=0.16, per=0.135, at=(0.0, 0.0), ph=None, smooth=False,
         twist=0.0, base=-0.06, cuts=6, tip=0.0):
    """A block of sandstone, carved: a column `height` tall and profile(t) -> (half width, half depth) wide,
    with flat faces sliced off it, set back a little at every seam between beds, its top broken at a slant.
    It breaks into two or three blocks on the way up, and each is sliced its own way. ledge: how deep
    the seams are. tip: 1 for a top that comes to a point."""
    q = random.Random(seed * 101 + 7)
    ph = q.uniform(0, 60) if ph is None else ph
    blocks = []
    z = 0.0
    while z < 1.0:
        z += q.uniform(0.28, 0.55)
        turn = q.uniform(0, 6.283)
        planes = [(turn + 2 * math.pi * (k + q.uniform(-0.28, 0.28)) / cuts, q.uniform(0.66, 0.93), q.uniform(-0.16, 0.20)) for k in range(cuts)]
        blocks.append((z, planes, q.uniform(-0.07, 0.07), q.uniform(-0.07, 0.07), q.uniform(0.92, 1.06)))
    slant = (q.uniform(-0.22, 0.22), q.uniform(-0.22, 0.10))
    closing = 4
    rings = []
    for i in range(rows + closing):
        side = min(1.0, i / (rows - 1))
        inn = max(0, i - rows + 1) / closing                     # the last few rings close over the top
        t = side
        rx, ry = profile(t)
        k = next(n for n, bl in enumerate(blocks) if t <= bl[0] or n == len(blocks) - 1)
        _, planes, ox, oy, big = blocks[k]
        zz = lerp(base, height, t)
        v = zz / per + ph
        f = v - math.floor(v)
        seam = max(smoothstep(0.13, 0.03, f), smoothstep(0.90, 1.0, f))
        ring = []
        for j in range(around):
            a = 2 * math.pi * j / around + twist * t
            x, y = math.cos(a) * 1.02, math.sin(a) * 1.02
            for pa, pd, tilt in planes:
                nx, ny = math.cos(pa), math.sin(pa)
                over = x * nx + y * ny - (pd - tilt * (t - 0.5))
                if over > 0:
                    x, y = x - nx * over, y - ny * over
            m = 1.0 + rough * 0.55 * fbm((x * 1.2 + ph, y * 1.2, zz * 2.0), 1.4, 3)
            m *= big * (1.0 - ledge * 0.9 * seam * clamp01(0.55 + 1.2 * vnoise((x * 1.5 + ph, y * 1.5, math.floor(v) * 1.3))))
            x, y = (x * m + ox) * (1 - inn), (y * m + oy) * (1 - inn)
            top = height * (1 - 0.02) + (x * slant[0] * rx + y * slant[1] * ry) * 2.2 + 0.015 * vnoise((x * 3 + ph, y * 3, 2)) + tip * height * 0.12 * inn
            h_ = min(zz, top) if i < rows - 1 else top
            ring.append(Vector((at[0] + x * rx + lean[0] * t, at[1] + y * ry + lean[1] * t, h_)))
        rings.append(ring)

    def col(i, j, p):
        t = min(1.0, i / (rows - 1))
        c = beds(p.z, p, ph, per)
        c = mix(c, DUST, 0.72 if i >= rows - 1 else smoothstep(0.93, 1.0, t) * 0.4)
        return mix(c, SHADE, smoothstep(0.14, 0.0, t) * 0.35)

    solid(geo, rings, col, smooth)


def curve(pts):
    def f(t):
        i = 0
        while i < len(pts) - 2 and pts[i + 1][0] < t:
            i += 1
        (a, va), (b, vb) = pts[i], pts[i + 1]
        return lerp(va, vb, smoothstep(0, 1, clamp01((t - a) / (b - a))))
    return f


# ---------------------------------------------------------------- go around

def hoodoo(seed=1):
    """A cap of hard rock on a neck the wind has worn away."""
    g = Geo()
    w = curve([(0, 0.275), (0.28, 0.215), (0.58, 0.135), (0.70, 0.155), (0.76, 0.295), (0.90, 0.285), (1.0, 0.17)])
    worn(g, seed, 1.16, lambda t: (w(t), w(t) * 1.05), rows=26, lean=(0.03, 0.02))
    return g


def spire(seed=2):
    g = Geo()
    w = curve([(0, 0.285), (0.18, 0.235), (0.55, 0.185), (0.86, 0.115), (1.0, 0.045)])
    worn(g, seed, 1.34, lambda t: (w(t), w(t) * 0.92), rows=26, lean=(-0.07, 0.03), ledge=0.16, per=0.125, twist=0.35, tip=0.3)
    worn(g, seed + 1, 0.46, lambda t: (0.12 * (1 - t * 0.7), 0.13 * (1 - t * 0.7)), rows=10, around=16, at=(0.165, -0.10))
    return g


def slab(seed=3):
    """A plate of rock on its edge, leaning, with a piece broken off at its foot."""
    g = Geo()
    w = curve([(0, 0.275), (0.5, 0.265), (0.84, 0.205), (1.0, 0.07)])
    worn(g, seed, 1.18, lambda t: (w(t), 0.125 * (1 - 0.35 * t)), rows=18, lean=(0.05, 0.17), ledge=0.05, rough=0.20, per=0.2)
    worn(g, seed + 4, 0.25, lambda t: (0.135 * (1 - t * 0.6), 0.11 * (1 - t * 0.5)), rows=7, around=14, at=(-0.13, -0.21), ledge=0.0)
    return g


def stack(seed=4):
    """Three stones that have somehow not fallen over."""
    g = Geo()
    z = -0.05
    for k, (r, h, dx) in enumerate(((0.285, 0.44, 0.0), (0.225, 0.35, 0.035), (0.165, 0.33, -0.02))):
        one = Geo()
        worn(one, seed + k * 5, h, lambda t, r=r: ((r * math.sqrt(max(0.02, 1 - (2 * t - 1) ** 2 * 0.86)),) * 2), rows=14, ledge=0.0, rough=0.2, base=0.0, cuts=8)
        one.transform(Matrix.Translation(Vector((dx, 0.01 * k, z))) @ rot(X, 0.06 * (1 - k)).to_4x4())
        g.merge(one)
        z += h * 0.93
    return g


def split(seed=5):
    """One boulder, cracked right down the middle."""
    g = Geo()
    for side, h in ((-1, 0.98), (1, 0.84)):
        w = curve([(0, 0.150), (0.45, 0.152), (0.85, 0.105), (1.0, 0.04)])
        worn(g, seed + side, h, lambda t: (w(t), 0.255 * (1 - 0.45 * t * t)), rows=15, around=14, at=(side * 0.158, 0.02 * side), lean=(side * 0.025, 0.0), ph=seed * 1.7)
    return g


def pitted(seed=6):
    """A round boulder the wind has eaten hollows into."""
    g = Geo()
    ph, rows, around = 11.0, 22, 26
    pits = [(0.5, 0.42, 0.20), (1.9, 0.58, 0.17), (-1.25, 0.50, 0.23), (-0.5, 0.70, 0.13), (2.8, 0.36, 0.19), (-2.2, 0.66, 0.16), (-1.7, 0.28, 0.12)]
    rings = []
    for i in range(rows + 1):
        t = i / rows
        ring = []
        for j in range(around):
            a = 2 * math.pi * j / around
            r = 0.325 * math.sqrt(max(0.0, 1 - (max(0.0, t - 0.22) / 0.78) ** 2.3)) * (0.93 + 0.07 * smoothstep(0, 0.2, t))
            r *= 1 + 0.20 * fbm((math.cos(a) + ph, math.sin(a), t * 2.0), 1.2, 2)
            for pa, pt, pr in pits:
                d = math.hypot((math.sin((a - pa) / 2) * 2) * 0.32, (t - pt) * 0.95) / pr
                r -= 0.085 * smoothstep(1.0, 0.55, d) * min(1, r / 0.2)
            ring.append(Vector((math.cos(a) * r * 0.94, math.sin(a) * r, lerp(-0.05, 0.97, t))))
        rings.append(ring)

    def col(i, j, p):
        t, a = i / rows, 2 * math.pi * j / around
        c = beds(p.z, p, ph, 0.2)
        for pa, pt, pr in pits:
            d = math.hypot((math.sin((a - pa) / 2) * 2) * 0.32, (t - pt) * 0.95) / pr
            c = mix(c, SHADE, smoothstep(0.95, 0.5, d) * 0.75)
        return mix(c, DUST, smoothstep(0.78, 1.0, t) * 0.6)

    solid(g, rings, col)
    return g


def stone_stump(seed=7):
    """The stump of a tree that turned to stone, with its rings still showing."""
    g = Geo()
    ph, around, rows = 4.0, 22, 12
    def r_at(a, t):
        return 0.245 * (1 + 0.28 * (1 - t) ** 3) * (1 + 0.07 * math.sin(a * 7 + 1) + 0.04 * math.sin(a * 12)) * (1 + 0.08 * vnoise((math.cos(a) * 2, math.sin(a) * 2, t * 2 + ph)))
    def top(a):
        return 0.90 + 0.13 * vnoise((math.cos(a) * 1.5 + ph, math.sin(a) * 1.5, 0)) + 0.05 * math.sin(a * 5)
    rings = [[Vector((math.cos(a) * r_at(a, t), math.sin(a) * r_at(a, t), lerp(-0.05, top(a), t))) for a in (2 * math.pi * j / around for j in range(around))] for t in (i / rows for i in range(rows + 1))]
    sides = len(rings)
    for k in range(1, 8):
        f = 1 - k / 7
        rings.append([Vector((p.x * f, p.y * f, p.z - 0.05 * (1 - f) + 0.012 * (k % 2))) for p in rings[sides - 1]])
    solid(g, rings, lambda i, j, p: STONE_WOOD[((i - sides) * 2 + 1) % 5] if i >= sides else mix(STONE_WOOD[(j * 2 + int(i / 4)) % 3], STONE_WOOD[4], 0.45 + fbm((p.x * 5, p.y * 5, p.z * 1.2), 1.0, 2)))
    return g


def ridge(seed=8):
    """One formation across two lanes: two heads on a saddle that is still too high to jump."""
    g = Geo()
    ph = 7.3
    for x, h, r in ((-0.335, 1.12, 0.300), (0.0, 0.80, 0.235), (0.330, 0.97, 0.295)):
        w = curve([(0, 1.0), (0.35, 0.90), (0.72, 0.66 if x else 0.8), (0.82, 0.80), (1.0, 0.42)])
        worn(g, seed + int(x * 10), h, lambda t, r=r: (w(t) * r, w(t) * r * 0.95), rows=20, at=(x, 0.05 * math.sin(x * 9)), ph=ph, ledge=0.14)
    return g


# ---------------------------------------------------------------- jump

def driftwood(geo, pts, r0, r1, seed, around=11, n=22, role='prop'):
    ph = seed * 1.31
    path = [catmull(pts, i / (n - 1)) for i in range(n)]
    def rad(t, a):
        r = lerp(r0, r1, t) * (1 + 0.13 * math.sin(a * 3 + t * 7 + ph) + 0.08 * math.sin(a * 5 - t * 11))
        e = min(t, 1 - t)
        return (r * (1 - 0.5 * smoothstep(0.05, 0, e)),) * 2
    def col(t, a, p):
        g_ = fbm((p.x * 9 + ph, p.y * 9, p.z * 9), 1.0, 3) + 0.25 * math.sin(a * 6 + t * 16)
        return mix(WOOD_DARK, mix(WOOD, WOOD_PALE, clamp01(0.5 + g_)), clamp01(0.75 + g_ * 1.2))
    geo.tube(path, rad, col, role, around=around, up_hint=Z if abs((pts[-1] - pts[0]).normalized().z) < 0.8 else Y)


def dead_tree(seed=11):
    """A bleached tree, fallen right across."""
    g = Geo()
    rnd = random.Random(seed)
    trunk = [Vector((-1.75, 0.10, 0.13)), Vector((-0.9, -0.03, 0.175)), Vector((0.0, 0.05, 0.16)), Vector((0.9, -0.05, 0.19)), Vector((1.75, 0.06, 0.14))]
    driftwood(g, trunk, 0.185, 0.115, seed)
    for x, a, ln in ((-1.5, 2.2, 0.75), (-1.15, 0.7, 0.45), (1.2, 1.0, 0.7), (1.5, 2.4, 0.55), (1.62, 1.5, 0.5)):
        b = Vector((x, 0.0, 0.17))
        d = Vector((0.45 * (1 if x > 0 else -1), math.cos(a), math.sin(a))).normalized()
        mid = b + d * ln * 0.5 + Vector((0, rnd.uniform(-0.08, 0.08), 0.06))
        driftwood(g, [b, mid, b + d * ln + Z * 0.08], 0.060, 0.012, seed + int(x * 10), around=7, n=8)
    # the roots, torn up at one end
    for k in range(6):
        a = 2 * math.pi * k / 6 + 0.3
        b = Vector((-1.74, 0.10, 0.14))
        d = Vector((-0.55, math.cos(a), math.sin(a))).normalized()
        driftwood(g, [b, b + d * 0.2, b + d * 0.36 + Vector((-0.05, 0.05 * math.cos(a * 2), 0.05))], 0.055, 0.010, seed + k, around=6, n=7)
    return g


def ledge(seed=12):
    """A bed of hard rock that crosses the trail, broken into blocks."""
    g = Geo()
    rnd = random.Random(seed)
    x = -1.78
    while x < 1.72:
        w = rnd.uniform(0.42, 0.78)
        w = min(w, 1.80 - x)
        h = rnd.uniform(0.25, 0.35)
        sq = lambda t, w=w: (w * 0.56 * (1 - 0.10 * t), rnd.uniform(0.185, 0.20) * (1 - 0.12 * t))
        one = Geo()
        ph = 3.0
        rows, around = 7, 16
        rings = []
        for i in range(rows + 1):
            t = i / rows
            hard = 1.0 if (i % 3) else 0.90
            rx, ry = w * 0.54 * hard * (1 - 0.05 * t), 0.21 * hard * (1 - 0.08 * t)
            ring = []
            for j in range(around):
                a = 2 * math.pi * j / around
                c, s = math.cos(a), math.sin(a)
                px = math.copysign(abs(c) ** 0.42, c) * rx
                py = math.copysign(abs(s) ** 0.42, s) * ry
                k = 1 + 0.10 * fbm((px * 4 + x, py * 4, t), 1.0, 2)
                ring.append(Vector((x + w / 2 + px * k, py * k + 0.03 * math.sin(x * 5), lerp(-0.05, h, t) + 0.012 * vnoise((px * 6 + x, py * 6, 1)))))
            rings.append(ring)
        solid(one, rings, lambda i, j, p: mix(beds(p.z, p, ph, 0.085), DUST, smoothstep(0.7, 1, i / rows) * 0.7), False)
        cap = one.vert(sum(rings[-1], Vector()) / around + Z * 0.008)
        ids = [one.vert(p) for p in rings[-1]]
        for j in range(around):
            one.face([ids[j], ids[(j + 1) % around], cap], mix(DUST, BEDS[3], 0.25), 'prop', smooth=False)
        g.merge(one)
        x += w * 0.97
    return g


def bone_col(p, shade=0.0):
    n = fbm((p.x * 7, p.y * 7, p.z * 7), 1.0, 2)
    return mix(mix(BONE, BONE_SHADE, clamp01(0.30 + n * 1.5)), BONE_DARK, clamp01(shade))


def vertebra(g, c, ax, up, s, spine=1.0):
    """One bone of a back: a spool, with a tall blade on top and a wing each side."""
    side = ax.cross(up).normalized()
    g.tube([c - ax * 0.5 * s, c - ax * 0.22 * s, c + ax * 0.22 * s, c + ax * 0.5 * s], lambda t, a: ((0.42 - 0.13 * math.sin(math.pi * t)) * s,) * 2,
           lambda t, a, p: bone_col(p, 0.25 * max(0, -math.sin(a))), 'prop', around=10, up_hint=up)
    if spine > 0:
        top = c + up * (0.40 + 0.95 * spine) * s
        g.tube([c + up * 0.25 * s, c.lerp(top, 0.6) - ax * 0.05 * s, top - ax * 0.12 * s], lambda t, a: (0.10 * s * (1 + 0.5 * t), 0.24 * s * (1 - 0.1 * t)),
               lambda t, a, p: bone_col(p), 'prop', around=8, up_hint=ax)
    for sd in (-1, 1):
        g.tube([c + side * sd * 0.28 * s, c + side * sd * 0.82 * s + up * 0.16 * s], lambda t, a: (0.11 * s * (1 - 0.3 * t),) * 2, lambda t, a, p: bone_col(p), 'prop', around=6, up_hint=ax)


def backbone(seed=13):
    """A row of back bones from something huge, half out of the sand."""
    g = Geo()
    n = 11
    for i in range(n):
        x = lerp(-1.72, 1.72, i / (n - 1))
        z = 0.075 + 0.035 * math.sin(i * 0.9)
        ax = Vector((1, 0.12 * math.cos(i * 0.8), 0.04 * math.cos(i * 0.9))).normalized()
        up = (Z + Y * 0.20 * math.sin(i * 1.3 + 1)).normalized()
        vertebra(g, Vector((x, 0.06 * math.sin(i * 0.8), z)), ax, up, 0.345 * (1 - 0.14 * abs(i - 4.5) / 4.5), 0.30)
    return g


def stone_row(seed=14):
    """Low stones right across, with dry brush caught between them."""
    g = Geo()
    rnd = random.Random(seed)
    x = -1.72
    k = 0
    while x < 1.68:
        r = rnd.uniform(0.17, 0.27)
        h = rnd.uniform(0.22, 0.36)
        worn(g, seed + k * 3, h, lambda t, r=r: (r * math.sqrt(max(0.05, 1 - t * t * 0.8)), 0.8 * r * math.sqrt(max(0.05, 1 - t * t * 0.8))), rows=9, around=16, cuts=7, at=(x + r * 0.8, rnd.uniform(-0.06, 0.06)), rough=0.22, ledge=0.05, per=0.3)
        x += r * 1.62
        k += 1
    for i in range(26):
        b = Vector((rnd.uniform(-1.6, 1.6), rnd.uniform(-0.16, 0.16), 0.05))
        d = Vector((rnd.uniform(-0.7, 0.7), rnd.uniform(-0.5, 0.5), 1)).normalized()
        g.blade(b, d, Y, rnd.uniform(0.2, 0.36), lambda t: 0.007 * (1 - 0.7 * t), lambda t, s: mix(WOOD_DARK, STRAW, t), 'prop', segs=3, droop=rnd.uniform(-0.5, 0.8))
    return g


# ---------------------------------------------------------------- slide under

def rock_arch(seed=21):
    """A bridge of sandstone, with the sky under it."""
    g = Geo()
    ph = 5.2 + seed * 0.37
    w = (seed - 21) * 2.3          # (another seed is another bridge)
    n, around = 34, 16
    rings = []
    for i in range(n):
        t = i / (n - 1)
        x = lerp(-2.25, 2.25, t)
        e = abs(x) / 2.25
        low = 0.63 + 0.05 * math.sin(x * 2.1 + w) - 1.0 * smoothstep(0.66, 0.94, e)           # the underside, down to the ground at each foot
        high = 1.17 + 0.13 * math.sin(x * 1.7 + 1 + w) + 0.06 * math.sin(x * 4.1 + w) + (0.10 * x if seed != 21 else 0) - 0.50 * smoothstep(0.82, 1.0, e)
        depth = 0.34 + 0.22 * smoothstep(0.6, 1, e)
        ring = []
        for j in range(around):
            a = 2 * math.pi * j / around
            c, s = math.cos(a), math.sin(a)
            k = 1 + 0.17 * fbm((x * 1.8 + ph, c, s), 1.3, 3)
            zz = lerp(low, high, 0.5 + 0.5 * math.copysign(abs(s) ** 0.75, s))
            led = 1 + 0.12 * math.sin(zz / 0.125 * 2 * math.pi)
            y_ = math.copysign(abs(c) ** 0.7, c) * depth * k * led
            if s < -0.2:
                zz = max(zz, 0.605) if e < 0.64 else zz
            ring.append(Vector((x, y_, zz)))
        rings.append(ring)
    g.add_grid(rings, lambda i, j, p: mix(beds(p.z, p, ph, 0.15), DUST, smoothstep(0.75, 1.0, math.sin(2 * math.pi * j / around)) * 0.55), 'prop', close_u=True, flip=False, smooth=False)
    return g


def rib(g, side, y, spread, top, foot_z, r, lean=0.0, length=1.0, role='prop', seed=0):
    """One rib: out from the back bone, round, and down into the sand."""
    pts = []
    for k in range(9):
        t = k / 8 * length
        a = lerp(1.45, -0.28, t)
        pts.append(Vector((side * (spread * math.cos(a) + 0.02), y + lean * t, lerp(foot_z, top, math.sin(max(-0.2, a))))))
    g.tube([catmull(pts, i / 17) for i in range(18)], lambda t, a: (r * (1.0 - 0.45 * t) * (1 + 0.12 * math.sin(t * 9 + seed)), r * 1.5 * (1.0 - 0.40 * t)),
           lambda t, a, p: bone_col(p, 0.35 * smoothstep(0.25, 0.0, p.z)), role, around=8, up_hint=Y)


def ribcage(seed=22):
    """The ribs of something enormous, standing over the trail: run straight through its chest."""
    g = Geo()
    for k, y in enumerate((-0.66, -0.22, 0.22, 0.66)):
        vertebra(g, Vector((0.0, y, 0.985 + 0.02 * math.sin(k * 2))), Y, Z, 0.40, 0.55)
        for side in (-1, 1):
            rib(g, side, y + 0.02 * side, 1.62 + 0.05 * math.sin(k + side), 1.03, -0.05, 0.058, lean=-0.14, seed=k + side)
    return g


def leaning_tree(seed=23):
    """A dead tree come to rest across two rocks."""
    g = Geo()
    q = random.Random(seed)
    tilt = q.choice((-1, 1)) * q.uniform(0.10, 0.17)
    trunk = [Vector((x, q.uniform(-0.06, 0.06), 0.905 + tilt * x * 0.42 + 0.03 * math.sin(x * 2 + seed))) for x in (-2.5, -1.2, 0.0, 1.2, 2.5)]
    driftwood(g, trunk if tilt > 0 else trunk[::-1], 0.272, 0.205, seed, around=14, n=30)
    for k in range(5 + seed % 2):
        x = q.uniform(-2.0, 2.0)
        a, ln = q.uniform(0.7, 2.4), q.uniform(0.4, 0.95)
        b = Vector((x, 0.0, 1.00 + tilt * x * 0.42))
        d = Vector((q.uniform(-0.7, 0.7), math.cos(a) * 0.8, math.sin(a))).normalized()
        driftwood(g, [b, b + d * ln * 0.5 + X * 0.07, b + d * ln], 0.085, 0.014, seed + k * 7, around=7, n=9)
    for side in (-1, 1):
        w = curve([(0, 0.50), (0.5, q.uniform(0.38, 0.46)), (1.0, 0.27)])
        worn(g, seed * 3 + side, 0.80 + tilt * side * 1.98 * 0.42, lambda t: (w(t), w(t) * 0.95), rows=13, at=(side * 1.98, 0.0), ledge=0.12)
    return g


# ---------------------------------------------------------------- to be noticed

def shrub(seed=31, size=1.0, dry=0.3):
    """A joint-fir: a low bush of thin green stems with hardly a leaf. Their kind is as old as this."""
    g = Geo()
    rnd = random.Random(seed)
    for i in range(int(46 * size) + 8):
        a, out = rnd.uniform(0, 6.283), rnd.random() ** 0.7
        d = Vector((math.cos(a) * out * 0.95, math.sin(a) * out * 0.95, 1.0)).normalized()
        ln = size * rnd.uniform(0.26, 0.48) * (1.1 - 0.35 * out)
        c0, c1 = (mix(SAGE, WOOD_DARK, 0.4), mix(SAGE_PALE, STRAW, rnd.random())) if rnd.random() > dry else (WOOD_DARK, STRAW)
        b = Vector((math.cos(a) * 0.07 * size * out, math.sin(a) * 0.07 * size * out, -0.02))
        g.blade(b, d, Vector((-math.sin(a), math.cos(a), 0.2)), ln, lambda t: 0.0085 * size * (1 - 0.72 * t), lambda t, s, c0=c0, c1=c1: mix(c0, c1, t), 'foliage_horsetail', segs=3,
                droop=rnd.uniform(-0.2, 0.5), sway=(0.0, 0.5), phase=rnd.random())
    return g


def scree(seed=32):
    """A few broken stones lying together."""
    g = Geo()
    rnd = random.Random(seed)
    for k in range(6):
        r = rnd.uniform(0.07, 0.22)
        a, d = rnd.uniform(0, 6.283), rnd.uniform(0.0, 0.42)
        worn(g, seed + k, r * rnd.uniform(0.8, 1.4), lambda t, r=r: (r * math.sqrt(max(0.06, 1 - t * t * 0.85)), r * 0.85 * math.sqrt(max(0.06, 1 - t * t * 0.85))), rows=6, around=12, cuts=6, at=(math.cos(a) * d, math.sin(a) * d), rough=0.3, ledge=0.0,
             per=0.4, base=-0.04)
    return g


def skeleton(seed=33):
    """A giant plant-eater that lay down here long ago: ribs taller than the runner, a tail trailing
    off into the sand, and a long neck. It lies along the trail, off to one side."""
    g = Geo()
    n = 30
    def back(t):      # tail to neck
        y = lerp(-5.2, 5.0, t)
        return Vector((0.55 * math.sin(y * 0.42), y, 0.16 + 1.25 * math.exp(-((y + 0.1) / 2.15) ** 2) + 0.25 * smoothstep(3.0, 5.0, y)))
    for i in range(n):
        t = (i + 0.5) / n
        c = back(t)
        ax = (back(min(1, t + 0.01)) - back(max(0, t - 0.01))).normalized()
        s = lerp(0.14, 0.50, math.exp(-((c.y) / 2.7) ** 2))
        up = (Z - ax * Z.dot(ax) + X * 0.10 * math.sin(i)).normalized()
        vertebra(g, c, ax, up, s, 0.8)
    for k in range(9):
        y = lerp(-1.35, 1.65, k / 8)
        c = back((y + 5.2) / 10.2)
        big = math.sin(math.pi * lerp(0.2, 0.9, k / 8))
        for side in (-1, 1):
            one = Geo()
            rib(one, side, 0.0, 0.55 + 0.75 * big, c.z, -0.25, 0.062, lean=-0.35, length=1.0 if (k + side) % 4 else 0.62, seed=k)
            one.transform(Matrix.Translation(Vector((c.x, y, 0.0))))
            g.merge(one)
    # the hip, and a leg bone lying beside it
    h = back(0.36)
    for side in (-1, 1):
        g.tube([h + Vector((side * 0.10, -0.35, 0.10)), h + Vector((side * 0.30, 0.0, 0.20)), h + Vector((side * 0.24, 0.42, 0.02))], lambda t, a: (0.07, 0.24 * math.sin(math.pi * lerp(0.2, 0.8, t))),
               lambda t, a, p: bone_col(p), 'prop', around=9, up_hint=Z)
    b0, b1 = Vector((1.75, -1.5, 0.09)), Vector((2.0, 0.05, 0.10))
    g.tube([b0.lerp(b1, i / 9) for i in range(10)], lambda t, a: ((0.085 + 0.085 * (smoothstep(0.22, 0.0, t) + smoothstep(0.78, 1.0, t))),) * 2, lambda t, a, p: bone_col(p, 0.2 * max(0, -math.sin(a))), 'prop', around=10)
    return g


def nest(seed=34):
    """A ring of long eggs in a low mound of sand, the way Oviraptor's kin laid them."""
    g = Geo()
    rings = []
    for i in range(9):
        t = i / 8
        r = lerp(0.62, 0.0, t)
        z = 0.15 * smoothstep(0.62, 0.36, r) - 0.07 * smoothstep(0.30, 0.0, r) - 0.02
        rings.append([Vector((math.cos(a) * r * (1 + 0.06 * math.sin(a * 3)), math.sin(a) * r, z + 0.01 * math.sin(a * 5 + r * 20))) for a in (2 * math.pi * j / 26 for j in range(26))])
    solid(g, rings, lambda i, j, p: mix(srgb('#c99a63'), DUST, clamp01(0.4 + fbm((p.x * 5, p.y * 5, 0), 1.0, 2) * 2)))
    for ring, (cnt, r, tip) in enumerate(((13, 0.335, 0.50), (8, 0.175, 0.85))):
        for k in range(cnt):
            a = 2 * math.pi * k / cnt + ring * 0.2
            out = Vector((math.cos(a), math.sin(a), 0))
            c = out * r + Z * (0.115 + 0.02 * ring)
            ax = (out * math.cos(tip) + Z * math.sin(tip)).normalized()
            g.tube([c + ax * (0.085 * math.cos(math.pi * (1 - i / 8))) for i in range(9)], lambda t, q: (0.036 * math.sin(math.pi * clamp01(t)) ** 0.62 + 0.0005,) * 2,
                   lambda t, q, p: mix(EGG_SHADE, EGG, clamp01(0.6 + fbm((p.x * 40, p.y * 40, p.z * 40), 1.0, 2) * 2)), 'prop', around=10, cap_start=False, cap_end=False)
    return g


OBSTACLES = [
    ('go_hoodoo', hoodoo), ('go_spire', spire), ('go_slab', slab), ('go_stack', stack), ('go_split', split), ('go_pitted', pitted), ('go_stump', stone_stump), ('go_ridge', ridge),
    ('jump_tree', dead_tree), ('jump_ledge', ledge), ('jump_bones', backbone), ('jump_stones', stone_row),
    ('slide_arch', rock_arch), ('slide_arch2', lambda: rock_arch(24)), ('slide_ribs', ribcage), ('slide_tree', leaning_tree), ('slide_tree2', lambda: leaning_tree(26)),
]
SCENERY = [('shrub_a', lambda: shrub(31)), ('shrub_b', lambda: shrub(35, 0.7, 0.8)), ('scree', scree), ('skeleton', skeleton), ('nest', nest)]

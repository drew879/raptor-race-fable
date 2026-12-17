"""Protoceratops andrewsi, the animal level 2 chases, built standing in a rest pose with a skeleton
(posed in code: src/hero/proto.ts).

What the fossils tell us and this model keeps:
- about 2 m long, low and heavy, on four legs; the front ones shorter
- a big head: a hooked beak, a narrow snout with a bump over the nose, wide cheeks that end in a
  blunt point each side, thick bone over the eyes, and no horns
- a short, thick frill with two large openings in the bone, covered by skin
- a tail that is tall from top to bottom along its middle
- broad feet with blunt claws
Its skin was scaly. Nobody knows its colors. These are a choice: dusty blue-green over cream, to
stand out on sand and red rock, with a warm frill that carries two dark spots where the openings
are. From behind, which is how the game sees it, the spots look back at you.
"""

import math
import random

from mathutils import Vector

from lib.geo import Geo, catmull, chain_bind, clamp01, detail, fbm, lerp, mix, scale, smoothstep, srgb
from hero import HORNY, IRIS, SCALES, X, Y, Z, curve, loft, spow, tube_rings

BACK = srgb('#5b8583')
BACK_DARK = srgb('#2f5453')
FLANK = srgb('#98b5a3')
FLANK_PALE = srgb('#c3d1b4')
BELLY = srgb('#f5ebca')
BELLY_SHADE = srgb('#c9b78d')
WARM = srgb("#d9813f")
WARM_DEEP = srgb('#8f4322')
WARM_PALE = srgb('#e3a765')
FRILL_EDGE = srgb('#f0dfb4')
SPOT = srgb('#162b30')
SPOT_RING = srgb('#58a39b')
BEAK = srgb('#4a4339')
BEAK_PALE = srgb('#9c8d70')
NAIL = srgb('#3a342c')
LID = srgb('#22302f')
MOUTH = srgb('#6a3a33')
EYE_COLOR = srgb('#d9912f')

# Spine from tail tip to inside the back of the skull: (y, z, half width, half height)
SPINE = [
    (-1.000, 0.235, 0.006, 0.010),
    (-0.860, 0.292, 0.019, 0.042),
    (-0.680, 0.362, 0.036, 0.080),
    (-0.490, 0.440, 0.061, 0.106),
    (-0.300, 0.512, 0.112, 0.133),
    (-0.090, 0.552, 0.176, 0.180),
    (0.130, 0.545, 0.208, 0.212),
    (0.330, 0.512, 0.196, 0.205),
    (0.490, 0.485, 0.156, 0.172),
    (0.610, 0.486, 0.120, 0.136),
    (0.720, 0.505, 0.098, 0.112),
]
NK = len(SPINE) - 1
JOINTS = [0.0, 1.4, 2.8, 4.1, 6.2, 8.5, 10.0]
BONES = ['tail3', 'tail2', 'tail1', 'hips', 'chest', 'neck']

# legs: hip or shoulder, segment lengths, and rest angles from straight down (positive = forward)
HIND = dict(at=(0.128, -0.085, 0.560), seg=(0.255, 0.240, 0.100, 0.085), rest=(22, -34, 12, 88), names=('thigh', 'shin', 'meta', 'toes'),
            thick=(0.112, 0.070, 0.045, 0.034, 0.043), toes=((-0.46, 0.052), (-0.15, 0.066), (0.16, 0.066), (0.46, 0.054)))
FORE = dict(at=(0.122, 0.430, 0.430), seg=(0.185, 0.185, 0.062, 0.060), rest=(-28, 14, 6, 88), names=('uarm', 'farm', 'hand', 'fing'),
            thick=(0.080, 0.052, 0.040, 0.031, 0.037), toes=((-0.70, 0.034), (-0.34, 0.046), (0.0, 0.050), (0.34, 0.046), (0.70, 0.034)))

# the head, in its own frame: x forward from the joint with the neck, z up
HEAD_AT = Vector((0.0, 0.715, 0.520))
HEAD_PITCH = math.radians(-20)
X0, X1 = -0.030, 0.404
H_TOP = curve([(-0.030, 0.066), (0.000, 0.088), (0.060, 0.104), (0.120, 0.108), (0.165, 0.101), (0.205, 0.082), (0.240, 0.068),
               (0.272, 0.071), (0.298, 0.069), (0.324, 0.052), (0.352, 0.028), (0.380, -0.004), (0.397, -0.030), (0.404, -0.046)])
H_MOUTH = curve([(0.090, -0.040), (0.150, -0.050), (0.210, -0.046), (0.270, -0.038), (0.330, -0.034), (0.370, -0.040), (0.404, -0.056)])
H_BOTTOM = curve([(-0.030, -0.045), (0.000, -0.076), (0.050, -0.100), (0.120, -0.108), (0.200, -0.103), (0.270, -0.092), (0.325, -0.078),
                  (0.362, -0.063), (0.380, -0.054)])
H_WIDTH = curve([(-0.030, 0.072), (0.000, 0.094), (0.050, 0.112), (0.100, 0.116), (0.150, 0.100), (0.200, 0.074), (0.250, 0.054),
                 (0.300, 0.041), (0.345, 0.029), (0.380, 0.016), (0.404, 0.004)])
JAW_END = 0.376
GAPE = 0.135
BEAK_FROM = 0.314
EYE = (0.168, 0.046, 0.0245)
FR = Vector((0, math.cos(HEAD_PITCH), math.sin(HEAD_PITCH)))
UP = Vector((0, -math.sin(HEAD_PITCH), math.cos(HEAD_PITCH)))


def at(x, side_x, z):
    return HEAD_AT + FR * x + UP * z + X * side_x


def grain(p, f=9.0):
    return fbm((p.x * f, p.y * f, p.z * f), 1.0, 3)


# ---------------------------------------------------------------- colors

def hide(k, s, p):
    """k: along the spine in key units. s: sin of the ring angle (1 = back, -1 = belly)."""
    n = grain(p)
    c = mix(FLANK, BACK, smoothstep(0.10, 0.80, s + n * 0.5))
    c = mix(c, FLANK_PALE, smoothstep(0.25, -0.25, s + n * 0.5) * 0.75)
    c = mix(c, mix(BELLY_SHADE, BELLY, clamp01(0.6 + n)), smoothstep(-0.20, -0.62, s + n * 0.35))
    # broken dark bands over the back, closer together down the tail
    f = lerp(1.15, 1.75, smoothstep(4.5, 2.0, k))
    v = math.sin(2 * math.pi * (k * f + s * 0.16)) * 0.5 + 0.5 + n * 0.8
    c = mix(c, BACK_DARK, smoothstep(0.62, 0.80, v) * smoothstep(-0.10, 0.45, s + n * 0.4) * 0.80)
    # cream over the rump, either side of the tail: the part of it the runner sees
    rump = math.exp(-((k - 4.30) / 0.85) ** 2) * smoothstep(0.78, 0.42, abs(s - 0.12))
    c = mix(c, BELLY, clamp01(rump * 0.95 + n * 0.2 * rump))
    # pale flecks along the flanks
    fleck = smoothstep(0.20, 0.30, fbm((p.x * 24, p.y * 24, p.z * 24), 1.0, 2)) * smoothstep(0.75, 0.2, abs(s - 0.1))
    return mix(c, FLANK_PALE, fleck * 0.55)


def limb_color(t, front, p):
    n = grain(p, 12.0)
    c = mix(FLANK, FLANK_PALE, clamp01(0.35 + n))
    c = mix(c, BACK, smoothstep(0.30, 0.0, t) * 0.45)
    v = math.sin(2 * math.pi * t * 3.2) * 0.5 + 0.5 + n * 0.8
    c = mix(c, BACK_DARK, smoothstep(0.70, 0.88, v) * 0.55 * front)
    return mix(c, BELLY_SHADE, (1 - front) * 0.45)


def face(x, z, sx, p):
    n = grain(p, 16.0)
    c = mix(WARM_PALE, WARM, clamp01(0.45 + n * 1.2 + smoothstep(0.0, 0.08, z) * 0.35))
    c = mix(c, WARM_DEEP, smoothstep(0.72, 0.98, sx + n * 0.3) * 0.55)
    c = mix(c, BELLY, smoothstep(-0.030, -0.075, z + n * 0.02))
    # a dark stripe through the eye, from the nose to the cheek
    ex, ez, _ = EYE
    line = ez - 0.004 - 0.30 * max(0.0, x - ex) - 0.55 * max(0.0, ex - 0.03 - x)
    half = 0.019 * smoothstep(0.285, 0.21, x) * smoothstep(0.02, 0.10, x)
    if half > 0.001:
        c = mix(c, BACK_DARK, smoothstep(half + 0.006, half - 0.003, abs(z - line) + n * 0.008) * 0.85)
    # blue-green coming forward over the crown to meet it
    return mix(c, BACK, smoothstep(0.060, 0.010, x + n * 0.03) * smoothstep(-0.06, 0.02, z) * 0.6)


# ---------------------------------------------------------------- the head

def open_part(x):
    return smoothstep(GAPE - 0.016, GAPE + 0.010, x)


def upper(x, ang):
    k = open_part(x)
    top = H_TOP(x)
    bot = lerp(H_BOTTOM(x), H_MOUTH(x) + 0.0005, k)
    w = H_WIDTH(x)
    zc = lerp(-0.030, bot + (top - bot) * 0.30, smoothstep(0.10, 0.26, x))
    cx, sx = math.cos(ang), math.sin(ang)
    px = w * spow(cx, 2.0 / 2.2)
    if sx >= 0:
        # narrower toward the top: a wedge, seen from in front
        pz = zc + (top - zc) * sx ** (2.0 / 2.15)
        px *= 1.0 - 0.30 * sx * sx
    else:
        pz = zc - (zc - bot) * lerp((-sx) ** (2.0 / 2.3), min(1.0, -sx * 2.4), k)
    side = 1.0 if cx >= 0 else -1.0
    a = math.atan2(sx, abs(cx))
    brow = math.exp(-((a - 0.98) / 0.26) ** 2) * math.exp(-((x - 0.160) / 0.040) ** 2)
    px += side * 0.016 * brow
    pz += 0.010 * brow
    hollow = math.exp(-((a - 0.35) / 0.40) ** 2) * math.exp(-((x - 0.238) / 0.034) ** 2)
    px -= side * 0.009 * hollow
    sock = math.exp(-((a - 0.60) / 0.36) ** 2) * math.exp(-((x - EYE[0]) / 0.024) ** 2)
    px -= side * 0.004 * sock
    cheek = math.exp(-((a + 0.22) / 0.42) ** 2) * math.exp(-((x - 0.082) / 0.042) ** 2)
    px += side * 0.020 * cheek
    return px, pz


def lower(x, ang):
    k = open_part(x)
    top = H_MOUTH(x) - 0.0010
    bot = H_BOTTOM(x) + lerp(0.014, 0.0, k)
    w = H_WIDTH(x) * lerp(0.70, 0.90, k)
    zc = top - (top - bot) * 0.36
    cx, sx = math.cos(ang), math.sin(ang)
    px = w * spow(cx, 2.0 / 2.3)
    pz = zc + (top - zc) * min(1.0, sx * 2.6) if sx >= 0 else zc - (zc - bot) * (-sx) ** (2.0 / 2.2)
    return px, pz


def pebbles(around, rows):
    return lambda i, j, p: detail(SCALES, 0.0, rows)


def head(geo, rnd):
    geo.bind = [('head', 1.0)]
    around = 34
    xs_s = [lerp(X0, BEAK_FROM, i / 30) for i in range(31)]
    xs_b = [lerp(BEAK_FROM, X1, (i / 17) ** 0.9) for i in range(18)]

    def lean(x, ang):
        # the horn of the beak runs further back along the top than along the lips
        return min(X1, x - 0.016 * math.exp(-((x - BEAK_FROM) / 0.026) ** 2) * (math.sin(ang) - 0.2))

    def rings(xs, fn, bend=True):
        return [[at(lean(x, a) if bend else x, *fn(lean(x, a) if bend else x, a)) for a in (2 * math.pi * j / around for j in range(around))] for x in xs]

    def skull_col(i, j, p):
        ang = 2 * math.pi * j / around
        x = lean(xs_s[min(i, len(xs_s) - 1)], ang)
        sx = math.sin(ang)
        if sx < -0.40 and x > GAPE + 0.01:
            return MOUTH
        return face(x, upper(x, ang)[1], sx, p)

    def beak_col(i, j, p):
        ang = 2 * math.pi * j / around
        x = lean(xs_b[min(i, len(xs_b) - 1)], ang)
        sx = math.sin(ang)
        if sx < -0.40:
            return MOUTH
        t = (x - BEAK_FROM) / (X1 - BEAK_FROM)
        return mix(BEAK_PALE, BEAK, clamp01(0.10 + 0.85 * t + 0.3 * smoothstep(0.0, 0.9, sx)))

    loft(geo, rings(xs_s, upper), skull_col, 'skin', detail_fn=pebbles(around, 118.0), cap_start=at(X0 - 0.004, 0, 0.01))
    loft(geo, rings(xs_b, upper), beak_col, 'skin', detail_fn=lambda i, j, p: detail(HORNY, 0.0, i / 8), cap_end=at(X1 + 0.001, 0, -0.046))

    for side in (-1, 1):
        # nostril
        nx, ang = 0.283, math.pi / 2 - side * 1.08
        p0 = at(nx, *upper(nx, ang))
        nrm = (X * side * 0.86 + UP * 0.48).normalized()
        along = (FR - nrm * FR.dot(nrm)).normalized()
        across = nrm.cross(along).normalized()
        loop = [p0 + nrm * 0.001 + along * (0.015 * math.cos(b)) + across * (0.0095 * math.sin(b)) for b in (2 * math.pi * i / 12 for i in range(13))]
        geo.tube(loop, lambda t, a: (0.0034, 0.0034), lambda t, a, q: WARM_DEEP, 'skin', around=6, up_hint=nrm, cap_start=False, cap_end=False,
                 detail_fn=lambda t, a, q: detail(SCALES, 0.0, 110.0))
        geo.blade(p0 + nrm * 0.0018 - along * 0.014, along, nrm, 0.028, lambda u: 0.0085 * math.sin(math.pi * clamp01(u)) + 0.0002,
                  lambda u, sd: scale(BACK_DARK, 0.25), 'skin', segs=6, sway=(0.0, 0.0))
        # the point of the cheek
        base = at(0.078, side * 0.112, -0.050)
        tip = base + (X * side * 0.78 - UP * 0.52 - FR * 0.34).normalized() * 0.072
        geo.tube([catmull([base - X * side * 0.050 + UP * 0.020, base - X * side * 0.012 + UP * 0.006, base.lerp(tip, 0.45), tip], i / 9) for i in range(10)],
                 lambda t, a: (0.052 * (1 - t) ** 0.85 + 0.0035, 0.044 * (1 - t) ** 0.85 + 0.0035),
                 lambda t, a, q: mix(WARM, BEAK_PALE, smoothstep(0.62, 1.0, t)), 'skin', around=14, up_hint=Z,
                 detail_fn=lambda t, a, q: detail(SCALES, 0.0, 110.0))

    # the lower jaw
    geo.bind = [('jaw', 1.0)]
    xs_j = [lerp(GAPE - 0.085, JAW_END, i / 26) for i in range(27)]

    def jaw_col(i, j, p):
        x = xs_j[min(i, len(xs_j) - 1)]
        ang = 2 * math.pi * j / around
        if math.sin(ang) > 0.38:
            return MOUTH
        c = face(x, lower(x, ang)[1] + 0.012, 0.0, p)
        return mix(c, mix(BEAK_PALE, BEAK, 0.45), smoothstep(0.302, 0.316, x))

    loft(geo, rings(xs_j, lower, False), jaw_col, 'skin',
         detail_fn=lambda i, j, p: detail(HORNY, 0.0, i * 0.1) if xs_j[min(i, 26)] > 0.312 else detail(SCALES, 0.0, 118.0),
         cap_start=at(xs_j[0], 0, -0.06), cap_end=at(JAW_END + 0.001, 0, H_MOUTH(JAW_END) - 0.006))

    # eyes
    geo.bind = [('head', 1.0)]
    ex, ez, er = EYE
    for side in (-1, 1):
        a0 = 0.62
        w = abs(upper(ex, a0 if side > 0 else math.pi - a0)[0])
        axis = (X * side * 0.90 + FR * 0.20 + UP * 0.30).normalized()
        center = at(ex, side * (w + 0.006), ez) - axis * (er * 0.58)
        fwd = (FR - axis * FR.dot(axis)).normalized()
        up = axis.cross(fwd) * side
        if up.dot(UP) < 0:
            up = -up
        reach, lat, lon = math.radians(64), 7, 20
        pts = [[center + (axis * math.cos(reach * i / lat) + (fwd * math.cos(2 * math.pi * j / lon) + up * math.sin(2 * math.pi * j / lon)) * math.sin(reach * i / lat)) * er
                for j in range(lon)] for i in range(lat + 1)]

        def edet(i, j, p, lat=lat, lon=lon, reach=reach):
            r = math.sin(reach * i / lat) / math.sin(reach)
            b = 2 * math.pi * j / lon
            return detail(IRIS, r * math.cos(b), 0.5 + 0.5 * r * math.sin(b))

        geo.add_grid(pts, lambda i, j, p: EYE_COLOR, 'eye', close_u=True, flip=(side > 0), detail_fn=edet)
        rim = er * math.sin(reach)
        loop = []
        for j in range(25):
            b = 2 * math.pi * j / 24
            loop.append(center + axis * (er * math.cos(reach)) + (fwd * math.cos(b) * 1.12 + up * math.sin(b) * 0.94) * rim)
        geo.tube(loop, lambda t, a: (0.0052, 0.0052), lambda t, a, q: LID, 'skin', around=7, up_hint=axis, cap_start=False, cap_end=False,
                 detail_fn=lambda t, a, q: detail(SCALES, 0.0, 110.0))
        # the thick bone over the eye
        brow = [center + axis * (er * 0.55) + (fwd * math.cos(b) * 1.34 + up * math.sin(b) * 1.16) * rim - axis * 0.004 for b in (2.85, 2.25, 1.6, 0.95, 0.35)]
        geo.tube([catmull(brow, i / 11) for i in range(12)], lambda t, a: ((0.0088 * math.sin(math.pi * lerp(0.08, 0.92, t)) + 0.0008),) * 2,
                 lambda t, a, q: mix(WARM, WARM_DEEP, 0.18), 'skin', around=9, up_hint=axis, detail_fn=lambda t, a, q: detail(SCALES, 0.0, 110.0))


# ---------------------------------------------------------------- the frill

FRILL_REACH = math.radians(112)


def frill_point(u, v):
    """u: -1 (left) to 1 (right) round the frill. v: 0 at the skull, 1 at the edge."""
    a = u * FRILL_REACH
    ca, sa = math.cos(a), math.sin(a)
    root = Vector((sa * 0.080, 0.062 + 0.030 * (1 - ca), 0.022 + 0.052 * ca))
    edge_wave = 1.0 + 0.022 * math.cos(a * 11.0)
    rim = Vector((sa * 0.262 * edge_wave, -0.150 * (0.55 + 0.45 * ca), 0.062 + (0.238 if ca > 0 else 0.120) * ca * edge_wave))
    # the sides draw in and run down to the cheeks
    rim = root.lerp(rim, 1.0 - 0.66 * smoothstep(0.62, 1.0, abs(u)))
    rim.z -= 0.050 * smoothstep(0.70, 1.0, abs(u))
    p = root.lerp(rim, v)
    # it leaves the skull going back, then sweeps up: a shallow dish, open to the front
    dish = math.sin(math.pi * v)
    p.y -= 0.030 * dish
    p.z -= 0.016 * dish * max(0.0, ca)
    # the bar down the middle stands a little proud, and the skin over the openings sinks between
    p.y += 0.012 * math.exp(-(u / 0.10) ** 2) * dish
    for side in (-1, 1):
        p.y -= 0.013 * math.exp(-(((u - side * 0.40) / 0.17) ** 2 + ((v - 0.58) / 0.24) ** 2))
    return at(p.y, p.x, p.z)


def frill_color(u, v, p, back):
    n = grain(p, 13.0)
    c = mix(WARM_PALE, WARM, clamp01(0.40 + n * 1.3 + 0.35 * (1 - v)))
    # streaks running out from the skull
    ray = math.sin(u * 21.0 + n * 2.5) * 0.5 + 0.5
    c = mix(c, WARM_DEEP, smoothstep(0.66, 0.92, ray) * smoothstep(0.15, 0.5, v) * 0.55)
    if back:
        c = mix(c, BACK, smoothstep(0.42, 0.10, v) * 0.85)
    # the two spots, each with a blue-green ring
    for side in (-1, 1):
        r = math.hypot((u - side * 0.40) / 0.150, (v - 0.58) / 0.215) + n * 0.10
        c = mix(c, FRILL_EDGE, smoothstep(1.38, 1.24, r) * 0.92)
        c = mix(c, SPOT_RING, smoothstep(1.10, 1.00, r))
        c = mix(c, SPOT, smoothstep(0.74, 0.64, r))
    c = mix(c, WARM_DEEP, smoothstep(0.845, 0.870, v) * smoothstep(0.915, 0.895, v) * 0.8)
    c = mix(c, FRILL_EDGE, smoothstep(0.885, 0.910, v + n * 0.015))
    return c


def frill(geo):
    geo.bind = [('head', 1.0)]
    nu, nv = 124, 30
    us = [-1 + 2 * i / (nu - 1) for i in range(nu)]
    rows, meta = [], []

    def nrm(u, v):
        e = 0.01
        a = frill_point(min(1, u + e), v) - frill_point(max(-1, u - e), v)
        b = frill_point(u, min(1, v + e)) - frill_point(u, max(0, v - e))
        n = a.cross(b).normalized()
        return n if n.dot(FR) > 0 else -n

    def half(u, v):
        return lerp(0.022, 0.0115, v) * smoothstep(1.0, 0.90, abs(u)) + 0.0012

    for i in range(nv):
        v = i / (nv - 1)
        rows.append([frill_point(u, v) + nrm(u, v) * half(u, v) for u in us])
        meta.append((v, False))
    for a in (0.35, 0.65):    # the rounded edge
        row = []
        for u in us:
            n_, h = nrm(u, 1.0), half(u, 1.0)
            out = (frill_point(u, 1.0) - frill_point(u, 0.94)).normalized()
            row.append(frill_point(u, 1.0) + n_ * (h * math.cos(math.pi * a)) + out * (h * 1.1 * math.sin(math.pi * a)))
        rows.append(row)
        meta.append((1.0, a > 0.5))
    for i in range(nv - 1, -1, -1):
        v = i / (nv - 1)
        rows.append([frill_point(u, v) - nrm(u, v) * half(u, v) for u in us])
        meta.append((v, True))
    geo.add_grid(rows, lambda i, j, p: frill_color(us[j], meta[i][0], p, meta[i][1]), 'skin_lit', flip=False,
                 detail_fn=lambda i, j, p: detail(SCALES, 0.0, 105.0))


# ---------------------------------------------------------------- limbs

def joints(spec, side):
    out = [Vector((side * spec['at'][0], spec['at'][1], spec['at'][2]))]
    for length, deg in zip(spec['seg'], spec['rest']):
        a = math.radians(deg)
        out.append(out[-1] + Vector((0, math.sin(a), -math.cos(a))) * length)
    return out


def limb(geo, spec, side):
    sfx = 'L' if side < 0 else 'R'
    J = joints(spec, side)
    names = [n + sfx for n in spec['names']]
    geo.bind = chain_bind(J, names, 0.20)
    t0, t1, t2, t3, t4 = spec['thick']
    up_in = J[0] + Vector((-side * 0.085, 0.0, 0.105))
    hind = spec is HIND
    path = [(up_in, t0 * 0.35), (J[0] + Vector((-side * 0.034, 0, 0.040)), t0 * 0.90), (J[0].lerp(J[1], 0.25) + Vector((-side * 0.012, 0, 0)), t0 * (1.08 if hind else 1.02)), (J[0].lerp(J[1], 0.6), lerp(t0, t1, 0.45)),
            (J[1], t1 * 0.94), (J[1].lerp(J[2], 0.28) - Y * (0.010 if hind else -0.006), lerp(t1, t2, 0.35) * 1.05), (J[1].lerp(J[2], 0.68), t2 * 0.94), (J[2], t2 * 1.02),
            (J[2].lerp(J[3], 0.5), t3), (J[3] + Vector((0, 0, 0.004)), t4)]
    pts, rad = [p for p, _ in path], [r for _, r in path]
    n = 34
    fine = [catmull(pts, i / (n - 1)) for i in range(n)]
    around = 16

    def size(t, ang):
        r = catmull(rad, t)
        flat = lerp(0.46, 0.96, smoothstep(0.02, 0.58, t))     # the top is a flat slab of muscle against the body
        return r * flat, r * lerp(1.36, 1.04, smoothstep(0.10, 0.52, t))

    keys_y = [s_[0] for s_ in SPINE]

    def body_there(p):
        """The hide's color on the body beside this point, so the leg grows out of it without an edge."""
        k = next((i + (p.y - keys_y[i]) / (keys_y[i + 1] - keys_y[i]) for i in range(NK) if keys_y[i] <= p.y < keys_y[i + 1]), 5.0)
        a, b = SPINE[int(k)], SPINE[min(NK, int(k) + 1)]
        f = k - int(k)
        return hide(k, clamp01((p.z - lerp(a[1], b[1], f)) / lerp(a[3], b[3], f) * 0.5 + 0.5) * 2 - 1, p)

    def col(t, ang, p):
        outer = clamp01(0.55 + 0.6 * side * math.cos(ang))
        return mix(body_there(p), limb_color(t, outer, p), smoothstep(0.16, 0.50, t))

    geo.tube(fine, size, col, 'skin', around=around, up_hint=Y, detail_fn=lambda t, ang, p: detail(SCALES, 0.0, 78.0))

    # a broad foot: a pad, and blunt toes
    geo.bind = [(names[3], 1.0)]
    foot = J[3]
    pad = foot + Vector((0, 0.010, -0.002))
    geo.tube([pad + Vector((0, -0.045, 0.004)), pad, pad + Vector((0, 0.045, -0.004))], lambda t, ang: (t4 * 1.12 * math.sin(math.pi * lerp(0.22, 0.78, t)), 0.019),
             lambda t, ang, p: limb_color(0.9, 0.4, p), 'skin', around=12, up_hint=Z, detail_fn=lambda t, ang, p: detail(SCALES, 0.0, 110.0))
    for yaw, ln in spec['toes']:
        dr = Vector((math.sin(yaw * side), math.cos(yaw), 0)).normalized()
        a = foot + dr * 0.018 + X * (math.sin(yaw * side) * 0.014)
        b = a + dr * ln * 0.75 - Z * 0.004
        geo.tube([a, a.lerp(b, 0.5) + Z * 0.004, b], lambda t, ang: (0.0165, 0.0150 - 0.003 * t), lambda t, ang, p: limb_color(0.95, 0.6, p), 'skin', around=9, up_hint=Z,
                 detail_fn=lambda t, ang, p: detail(SCALES, 0.0, 110.0))
        c = b + dr * 0.030 - Z * 0.007
        geo.tube([b - dr * 0.006, b.lerp(c, 0.5) + Z * 0.002, c], lambda t, ang: (0.0138 * (1 - t) ** 0.55 + 0.002, 0.0110 * (1 - t) ** 0.55 + 0.0015),
                 lambda t, ang, p: mix(scale(NAIL, 1.8), NAIL, t), 'skin', around=9, up_hint=Z, detail_fn=lambda t, ang, p: detail(HORNY, 0.0, t))
    geo.bind = None


def build(seed=21):
    rnd = random.Random(seed)
    geo = Geo()
    centers = [Vector((0, s[0], s[1])) for s in SPINE]

    def K(k):
        return catmull(centers, k / NK)

    def radii(k):
        return max(catmull([s[2] for s in SPINE], k / NK), 0.004), max(catmull([s[3] for s in SPINE], k / NK), 0.005)

    spine_bind = chain_bind([K(k) for k in JOINTS], BONES, 0.24)
    geo.bind = spine_bind
    count, around = 110, 36
    ks = [NK * i / (count - 1) for i in range(count)]
    path = [K(k) for k in ks]

    def size(t, ang):
        k = t * NK
        rx, ry = radii(k)
        s, c = math.sin(ang), math.cos(ang)
        torso = smoothstep(3.6, 5.0, k) * smoothstep(9.2, 8.0, k)
        tail = smoothstep(4.0, 3.0, k)
        # a ridge along the back, a round belly, and a tail that narrows to a blade on top
        rx2 = rx * (1.0 - 0.16 * torso * max(0.0, s) ** 2 - 0.45 * tail * max(0.0, s) ** 1.5)
        ry2 = ry * (1.0 + 0.05 * torso * smoothstep(0.90, 1.0, s) - 0.06 * torso * max(0.0, -s))
        # ribs, only just
        rx2 *= 1.0 + 0.008 * math.sin(k * 21.0) * torso * smoothstep(0.9, 0.2, abs(s))
        return rx2, ry2

    rings = tube_rings(path, size, around, Z)
    loft(geo, rings, lambda i, j, p: hide(ks[i], math.sin(2 * math.pi * j / around), p), 'skin',
         detail_fn=lambda i, j, p: detail(SCALES, 0.0, 68.0), cap_start=path[0] - Y * 0.004)

    # larger scales, set in loose rows along the back and flanks
    for row, s0 in enumerate((0.92, 0.66, 0.36, 0.04)):
        m = (30, 24, 20, 14)[row]
        for i in range(m):
            k = lerp(1.6 if row < 2 else 3.8, 8.9, (i + 0.5 + rnd.uniform(-0.25, 0.25)) / m)
            for side in ((-1, 1) if row else (rnd.choice((-1, 1)),)):
                s = s0 + rnd.uniform(-0.07, 0.07)
                t = k / NK
                i0 = min(count - 2, int(t * (count - 1)))
                ang = math.asin(max(-1, min(1, s)))
                if side < 0:
                    ang = math.pi - ang
                j0 = int(round(ang / (2 * math.pi) * around)) % around
                p = rings[i0][j0]
                nd = (p - path[i0])
                nd = (nd - (path[i0 + 1] - path[i0]).normalized() * nd.dot((path[i0 + 1] - path[i0]).normalized())).normalized()
                r = lerp(0.0075, 0.0165, smoothstep(1.5, 5.0, k)) * rnd.uniform(0.75, 1.15)
                c = mix(hide(ks[i0], s, p), FLANK_PALE if row else BACK_DARK, 0.16)
                geo.tube([p - nd * r * 0.5, p + nd * r * 0.05, p + nd * r * 0.17], lambda q, a, r=r: (r * (1.0, 0.82, 0.30)[int(round(q * 2))],) * 2,
                         lambda q, a, pp, c=c: scale(c, 0.92 + 0.14 * q), 'skin', around=7, up_hint=Y, cap_start=False,
                         detail_fn=lambda q, a, pp: detail(HORNY, 0.0, q))
    geo.bind = None

    for side in (-1, 1):
        limb(geo, HIND, side)
        limb(geo, FORE, side)
    head(geo, rnd)
    frill(geo)
    geo.bind = None

    bones = {
        'hips': (None, K(JOINTS[3]), K(JOINTS[4])),
        'chest': ('hips', K(JOINTS[4]), K(JOINTS[5])),
        'neck': ('chest', K(JOINTS[5]), HEAD_AT),
        'head': ('neck', HEAD_AT, at(0.2, 0, 0)),
        'jaw': ('head', at(0.085, 0, -0.040), at(0.34, 0, -0.06)),
        'tail1': ('hips', K(JOINTS[3]), K(JOINTS[2])),
        'tail2': ('tail1', K(JOINTS[2]), K(JOINTS[1])),
        'tail3': ('tail2', K(JOINTS[1]), K(JOINTS[0])),
    }
    for side, sfx in ((-1, 'L'), (1, 'R')):
        for spec, parent in ((HIND, 'hips'), (FORE, 'chest')):
            J = joints(spec, side)
            prev = parent
            for i, nm in enumerate(spec['names']):
                bones[nm + sfx] = (prev, J[i], J[i + 1])
                prev = nm + sfx

    min_z = min(v.z for v in geo.verts)
    for v in geo.verts:
        v.z -= min_z
    drop = Vector((0, 0, min_z))
    print(f'  protoceratops: ground at {min_z:.4f}; foot joints {[round((joints(s, 1)[3].z - min_z), 4) for s in (HIND, FORE)]}')
    return geo, {n: (par, Vector(a) - drop, Vector(b) - drop) for n, (par, a, b) in bones.items()}

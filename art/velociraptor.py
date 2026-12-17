"""Velociraptor mongoliensis, level 2's runner, built standing in a rest pose with a skeleton.
The game poses the skeleton in code, as it does level 1's runner (src/hero/rig.ts): the bones that
do the same job have the same names.

What the fossils tell us and this model keeps:
- about 2 m long and half a meter tall at the hip, most of the length in the tail
- a long, low skull (23 to 25 cm), its snout dished on top and turned up at the tip
- quill knobs on the forearm, so it had wing feathers; it could not fly
- three long clawed fingers
- a tail stiffened along most of its length by thin rods of bone
- two toes on the ground, and the second toe held up with its big curved claw

Nobody knows its colors. These are Drew's, from his app icon and home painting: cream with rust
bands, a dark mask through an amber eye, a bare scaled snout, and a crest that stands up.
"""

import math
import random

from mathutils import Vector

from lib.geo import (Geo, catmull, chain_bind, clamp01, detail, fbm, frames_along, lerp, mix, rot,
                     scale, smoothstep, srgb)
from hero import (CONTOUR, HORNY, IRIS, SCALES, SCUTES, X, Y, Z, banded_feather, claw, curve,
                  front_of, loft, plume_skin, rows_along, spow, tube_rings, tuft)

CREAM = srgb('#efdcb6')
CREAM_PALE = srgb('#f8ecd0')
CREAM_SHADE = srgb('#cfae7e')
RUST = srgb('#a9481b')
RUST_DEEP = srgb('#70290f')
RUST_BRIGHT = srgb('#cf6a24')
GOLD = srgb('#e8922c')
MASK = srgb('#2c1a13')
SNOUT = srgb('#b3805d')
SNOUT_PALE = srgb('#dcb691')
SNOUT_DARK = srgb('#87573d')
LEG = srgb('#a98667')
LEG_PALE = srgb('#d3b48f')
CLAW = srgb('#221a19')
MOUTH = srgb('#5a2420')
TOOTH = srgb('#efe6d2')
AMBER_EYE = srgb('#e8951c')
QUILL_DARK = srgb('#3a1f15')

# ---------------------------------------------------------------- proportions, in meters

# Spine from tail tip to just inside the back of the head: (y, z, half width, half height)
SPINE = [
    (-1.120, 0.655, 0.005, 0.005),
    (-0.860, 0.612, 0.012, 0.013),
    (-0.600, 0.570, 0.021, 0.023),
    (-0.360, 0.537, 0.035, 0.039),
    (-0.150, 0.514, 0.058, 0.064),
    (0.030, 0.500, 0.081, 0.093),
    (0.190, 0.498, 0.086, 0.104),
    (0.325, 0.518, 0.076, 0.094),
    (0.420, 0.560, 0.060, 0.075),
    (0.480, 0.622, 0.050, 0.060),
    (0.518, 0.684, 0.044, 0.052),
    (0.558, 0.732, 0.041, 0.047),
    (0.606, 0.752, 0.031, 0.037),
]
SPINE_JOINTS = [0.0, 1.3, 2.6, 3.8, 4.8, 6.1, 7.7, 9.2, 11.0, 12.0]
SPINE_BONES = ['tail4', 'tail3', 'tail2', 'tail1', 'hips', 'chest', 'neck1', 'neck2', 'head']
NK = len(SPINE) - 1

FEMUR, TIBIA, META, TOE = 0.200, 0.240, 0.115, 0.088
REST_LEG = (math.radians(30), math.radians(-38), math.radians(16), math.radians(88))
HIP = (0.062, -0.005, 0.490)
SHOULDER = (0.060, 0.345, 0.500)
# upper arm, forearm, hand: (length, direction for the right side)
ARM = ((0.112, (0.40, -0.74, -0.54)), (0.102, (0.56, 0.80, -0.22)), (0.120, (0.62, -0.34, -0.60)))

# the head, in its own frame: x forward from the back of the skull, z up
HEAD_AT = Vector((0.0, 0.574, 0.750))
HEAD_PITCH = math.radians(-9)
HEAD_SCALE = 1.07
H_TOP = curve([(-0.012, 0.020), (0.0, 0.037), (0.020, 0.050), (0.045, 0.0545), (0.068, 0.0525), (0.088, 0.0445),
               (0.108, 0.0365), (0.132, 0.0305), (0.160, 0.0282), (0.188, 0.0288), (0.206, 0.0288), (0.219, 0.0258),
               (0.229, 0.0190), (0.234, 0.0120), (0.236, 0.0050)])
H_BOTTOM = curve([(-0.012, -0.010), (0.0, -0.022), (0.020, -0.032), (0.050, -0.0345), (0.085, -0.0325), (0.120, -0.0285),
                  (0.155, -0.0220), (0.190, -0.0135), (0.215, -0.0080), (0.229, -0.0040), (0.234, -0.0012)])
H_MOUTH = curve([(0.050, -0.0085), (0.072, -0.0125), (0.100, -0.0152), (0.130, -0.0125), (0.165, -0.0060), (0.200, 0.0002), (0.236, 0.0032)])
H_WIDTH = curve([(-0.012, 0.016), (0.0, 0.028), (0.022, 0.0375), (0.050, 0.0385), (0.072, 0.0335), (0.092, 0.0262),
                 (0.115, 0.0210), (0.145, 0.0178), (0.180, 0.0160), (0.205, 0.0156), (0.219, 0.0138), (0.229, 0.0102),
                 (0.236, 0.0040)])
X0, X1 = -0.012, 0.236
JAW_END = 0.233
GAPE = 0.070               # the corner of the mouth
BARE_FROM = 0.094          # where feathers give way to scales along the snout
EYE = (0.0715, 0.0235, 0.0150)   # x, z, radius of the eyeball


def skull_at(x, side_x, z):
    c, s = math.cos(HEAD_PITCH), math.sin(HEAD_PITCH)
    return HEAD_AT + Vector((side_x, c * x - s * z, s * x + c * z)) * HEAD_SCALE


F = Vector((0, math.cos(HEAD_PITCH), math.sin(HEAD_PITCH)))
U = Vector((0, -math.sin(HEAD_PITCH), math.cos(HEAD_PITCH)))


def open_part(x):
    """0 on the cheeks, 1 where the jaws part."""
    return smoothstep(GAPE - 0.012, GAPE + 0.006, x)


def upper(x, ang):
    """The skull and upper jaw: (sideways, up) at x for a ring angle (0 right, 90 degrees top)."""
    k = open_part(x)
    top = H_TOP(x)
    bot = lerp(H_BOTTOM(x), H_MOUTH(x) + 0.0002, k)
    w = H_WIDTH(x)
    snout = smoothstep(0.085, 0.125, x)
    zc = lerp(0.004, bot + (top - bot) * 0.34, smoothstep(0.045, 0.11, x))
    cx, sx = math.cos(ang), math.sin(ang)
    px = w * spow(cx, 2.0 / lerp(2.35, 2.75, snout))
    if sx >= 0:
        pz = zc + (top - zc) * sx ** (2.0 / lerp(2.3, 2.1, snout))
    else:
        pz = zc - (zc - bot) * lerp((-sx) ** (2.0 / 2.3), min(1.0, -sx * 2.6), k)
    # the brow: a ridge over the eye, running forward down the snout
    side = 1.0 if cx >= 0 else -1.0
    a = math.atan2(sx, abs(cx))
    brow = math.exp(-((a - 0.86) / 0.24) ** 2) * math.exp(-((x - 0.080) / 0.021) ** 2)
    px += side * 0.0052 * brow
    pz += 0.0030 * brow
    # the long hollow in front of the eye
    hollow = math.exp(-((a - 0.30) / 0.36) ** 2) * math.exp(-((x - 0.122) / 0.020) ** 2)
    px -= side * 0.0030 * hollow
    # the socket the eye sits in, and the muscle bulging behind it
    sock = math.exp(-((a - 0.42) / 0.40) ** 2) * math.exp(-((x - EYE[0]) / 0.013) ** 2)
    px -= side * 0.0028 * sock
    jowl = math.exp(-((a + 0.35) / 0.5) ** 2) * math.exp(-((x - 0.035) / 0.022) ** 2)
    px += side * 0.0030 * jowl
    return px, pz


def lower(x, ang):
    """The lower jaw. Behind the corner of the mouth it hides inside the cheeks."""
    k = open_part(x)
    top = H_MOUTH(x) - 0.0005
    bot = H_BOTTOM(x) + lerp(0.006, 0.0, k)
    w = H_WIDTH(x) * lerp(0.74, 0.93, k)
    zc = top - (top - bot) * 0.36
    cx, sx = math.cos(ang), math.sin(ang)
    px = w * spow(cx, 2.0 / 2.4)
    pz = zc + (top - zc) * min(1.0, sx * 2.8) if sx >= 0 else zc - (zc - bot) * (-sx) ** (2.0 / 2.2)
    return px, pz


def surface(x, ang):
    return skull_at(x, *upper(x, ang))


def normal(x, ang):
    a = surface(x, ang + 0.05) - surface(x, ang - 0.05)
    b = surface(min(x + 0.002, X1), ang) - surface(max(x - 0.002, X0), ang)
    n = a.cross(b)
    out = X * math.cos(ang) + U * math.sin(ang)
    if n.length < 1e-12:
        return out.normalized()
    n.normalize()
    return n if n.dot(out) >= 0 else -n


# ---------------------------------------------------------------- colors

def grain(p, f=14.0):
    return fbm((p.x * f, p.y * f, p.z * f), 1.0, 2)


def stripes(phase, n, share=0.42, soft=0.10):
    """Bands of rust: phase in turns, n a little noise to break their edges. share: how much is rust."""
    v = math.sin(2 * math.pi * phase) * 0.5 + 0.5 + n * 0.55
    return smoothstep(1.0 - share - soft, 1.0 - share + soft, v)


def rust(n):
    return mix(RUST_DEEP, mix(RUST, RUST_BRIGHT, clamp01(0.4 + n * 2.0)), clamp01(0.72 + n * 1.6))


def body_color(k, s, p):
    """k: along the spine in key units. s: sin of the ring angle (1 = back, -1 = belly)."""
    n = grain(p)
    base = mix(CREAM_SHADE, CREAM, clamp01(0.72 + n * 1.4))
    base = mix(base, CREAM_PALE, smoothstep(0.0, -0.7, s) * 0.8)
    on_tail = smoothstep(4.6, 3.6, k)
    on_neck = smoothstep(7.6, 8.8, k)
    # across the body and tail the bands go round, leaning back as they come down the sides;
    # up the neck they turn and run along it
    round_ = k * lerp(1.75, 2.55, on_tail) + s * 0.34
    along = s * 1.55 + k * 0.36
    band = lerp(stripes(round_, n, lerp(0.40, 0.46, on_tail)), stripes(along, n, 0.46, 0.07), on_neck)
    reach = smoothstep(lerp(-0.30, -0.95, on_tail), lerp(0.20, -0.5, on_tail), s + n * 0.4)
    c = mix(base, rust(n), band * reach)
    # a darker line down the back, so the animal has a top edge against pale sand
    spine_line = smoothstep(0.86, 0.98, s + n * 0.12) * (1.0 - 0.45 * on_neck)
    return mix(c, RUST_DEEP, spine_line * 0.62)


def leg_color(v, p=None):
    n = grain(p) if p is not None else 0.0
    return mix(CREAM_SHADE, CREAM_PALE, clamp01(0.45 + v * 0.5 + n))


def head_color(x, z, p):
    """The feathered part of the head: rust stripes sweeping back over cream, and the dark mask."""
    n = grain(p, 34.0)
    c = mix(CREAM_SHADE, CREAM, clamp01(0.75 + n * 1.3))
    c = mix(c, CREAM_PALE, smoothstep(0.0, -0.020, z) * 0.7)
    # Stripes as on the icon: a cream brow over the eye, then rust, cream and rust again up to the
    # crown, all running back and dropping toward the neck, and two thinner ones behind the cheek.
    drop = 0.026 * smoothstep(0.060, -0.012, x)
    h = z + drop + n * 0.0045
    ahead = smoothstep(0.112, 0.088, x)
    c = mix(c, CREAM_PALE, smoothstep(0.029, 0.032, h) * smoothstep(0.0405, 0.0375, h) * 0.9)
    for lo, hi, amount in ((0.0395, 0.0470, 1.0), (0.0535, 0.0640, 1.0), (0.0690, 0.0760, 0.95)):
        c = mix(c, rust(n), smoothstep(lo - 0.0012, lo + 0.0012, h) * smoothstep(hi + 0.0012, hi - 0.0012, h) * amount * ahead)
    behind = smoothstep(0.050, 0.030, x)
    for lo, hi in ((-0.006, 0.0005), (0.0085, 0.0135)):
        g = z + 0.30 * (0.05 - x) + n * 0.005
        c = mix(c, rust(n), smoothstep(lo - 0.0012, lo + 0.0012, g) * smoothstep(hi + 0.0012, hi - 0.0012, g) * behind * 0.9)
    # the mask: from ahead of the eye, back past it, thinning to a point
    ex, ez, _ = EYE
    line = ez - 0.002 + 0.10 * (ex - x) * smoothstep(ex, ex - 0.05, x) - 0.34 * max(0.0, x - ex)
    half = lerp(0.0100, 0.0030, smoothstep(ex, ex - 0.062, x)) * smoothstep(0.112, 0.092, x)
    mask = smoothstep(half + 0.0028, half - 0.0012, abs(z - line) + n * 0.003)
    return mix(c, MASK, clamp01(mask) * 0.94)


def snout_color(x, z, p, sx):
    """Bare, scaled skin: tan, paler along the lips, darker along the ridge, in soft blotches."""
    n = grain(p, 40.0)
    c = mix(SNOUT, SNOUT_PALE, clamp01(0.35 + n * 1.5 + smoothstep(0.015, -0.012, z) * 0.5))
    c = mix(c, SNOUT_DARK, smoothstep(0.75, 1.0, sx + n * 0.3) * 0.5)
    ex, ez, _ = EYE
    line = ez - 0.002 - 0.34 * max(0.0, x - ex)
    half = 0.0085 * smoothstep(0.128, 0.094, x)
    mask = smoothstep(half + 0.003, half - 0.001, abs(z - line) + n * 0.003) * step_(half > 0.0004)
    return mix(c, MASK, clamp01(mask) * 0.82)


def step_(b):
    return 1.0 if b else 0.0


# ---------------------------------------------------------------- parts

def pebbled(around, rows):
    """Detail coordinates for pebbly scales all round (see the skin role in paint.ts)."""
    return lambda i, j, p: detail(SCALES, 0.0, rows)


def scaly(geo, pts, r0, r1, plates, around=9, up_hint=Y, knuckles=(), cap_start=True, cap_end=True, tint=1.0):
    def rad(t, ang):
        r = lerp(r0, r1, t)
        for k in knuckles:
            r *= 1.0 + 0.24 * math.exp(-((t - k) / 0.08) ** 2)
        return r, r * 1.06

    def col(t, ang, p):
        return scale(mix(LEG, LEG_PALE, (1.0 - front_of(ang)) * 0.85 + grain(p, 50.0) * 0.5), tint)

    geo.tube(pts, rad, col, 'skin', around=around, up_hint=up_hint, cap_start=cap_start, cap_end=cap_end,
             detail_fn=lambda t, ang, p: detail(SCUTES, front_of(ang), t * plates))


def hooked(geo, base, forward, up, length, radius, bend, around=8, n=9, start=0.0):
    """A strongly curved claw: an arc that starts along `forward` and turns by `bend` radians toward -up."""
    f, u = Vector(forward).normalized(), Vector(up).normalized()
    u = (u - f * u.dot(f)).normalized()
    p, pts = Vector(base), []
    for i in range(n):
        t = i / (n - 1)
        pts.append(Vector(p))
        a = start - bend * t
        p = p + (f * math.cos(a) + u * math.sin(a)) * (length / (n - 1))

    def rad(t, ang):
        r = radius * (1.0 - t) ** 0.72 + 0.0004
        return r * 0.66, r * (1.0 + 0.35 * math.exp(-((t - 0.12) / 0.16) ** 2))

    geo.tube(pts, rad, lambda t, ang, p_: mix(scale(CLAW, 2.6), CLAW, smoothstep(0.0, 0.5, t)), 'skin', around=around,
             up_hint=u, detail_fn=lambda t, ang, p_: detail(HORNY, 0.0, t))


def leg_joints(side, angles=REST_LEG):
    def d(a, out=0.0):
        return Vector((side * out, math.sin(a), -math.cos(a))).normalized()
    hip = Vector((side * HIP[0], HIP[1], HIP[2]))
    knee = hip + d(angles[0], 0.12) * FEMUR
    ankle = knee + d(angles[1], 0.05) * TIBIA
    foot = ankle + d(angles[2]) * META
    return hip, knee, ankle, foot, foot + d(angles[3]) * TOE


def leg(geo, rnd, side):
    sfx = 'L' if side < 0 else 'R'
    hip, knee, ankle, foot, toe_tip = leg_joints(side)
    geo.bind = chain_bind([hip, knee, ankle, foot, toe_tip], ['thigh' + sfx, 'shin' + sfx, 'meta' + sfx, 'toes' + sfx], 0.15)

    # one feathered skin from inside the body over the knee to low on the shin: a runner's drumstick
    mid = knee.lerp(ankle, 0.66)
    top = hip + Vector((-side * 0.016, -0.020, 0.040))
    st = [(top, 0.014), (top.lerp(hip, 0.4), 0.044), (hip, 0.062)]
    for t, r in ((0.2, 0.071), (0.4, 0.070), (0.6, 0.063), (0.8, 0.054), (1.0, 0.0465)):
        st.append((hip.lerp(knee, t), r))
    for t, r in ((0.14, 0.046), (0.30, 0.043), (0.48, 0.035), (0.66, 0.027), (0.84, 0.020), (1.0, 0.0155)):
        st.append((knee.lerp(mid, t), r))
    pts = [p for p, _ in st]
    radii = [r for _, r in st]
    around = 14

    def rad(t, ang):
        r = catmull(radii, t)
        # flatter side to side, and the calf bulges behind
        return r * lerp(0.56, 0.74, smoothstep(0.05, 0.35, t)), r * (1.12 + 0.10 * max(0.0, -math.sin(ang)) * smoothstep(0.45, 0.65, t) * smoothstep(0.95, 0.75, t))

    def thigh_col(i, p):
        n = grain(p)
        c = leg_color(0.45, p)
        t = i / (len(pts) - 1)
        band = stripes(t * 4.6 + 0.10 + p.y * 1.6, n, 0.40) * smoothstep(0.92, 0.55, t)
        outer = smoothstep(-0.02, 0.03, side * (p.x - lerp(hip.x, ankle.x, t)))
        return mix(c, rust(n), band * 0.88 * outer)

    rings = tube_rings(pts, rad, around, Y)
    plume_skin(geo, rings, lambda i, j, p: thigh_col(i, p), rows_along(len(pts), lambda i: 1.0, toward_start=False), 0.016,
               cap_start=pts[0], cap_end=pts[-1])
    fr = frames_along(pts, Y)
    for i in range(3, len(pts)):
        t = i / (len(pts) - 1)
        tan, right, up = fr[i]
        for j in range(10):
            ang = 2 * math.pi * (j + 0.5 * (i % 2)) / 10
            back = max(0.0, -math.sin(ang))
            if rnd.random() > 0.20 + 0.45 * back:
                continue
            rx, ry = rad(t, ang)
            nd = (right * math.cos(ang) * ry + up * math.sin(ang) * rx).normalized()
            p = pts[i] + right * (math.cos(ang) * rx) + up * (math.sin(ang) * ry)
            tuft(geo, rnd, p - nd * 0.001, tan, nd, 0.040 * (1.1 - 0.35 * t) * (1.0 + 0.35 * back), 0.0115, scale(thigh_col(i, p), 0.94),
                 lift=0.16 + 0.12 * back, tip_gain=1.1)

    # the bare shin, the long foot bone, and the foot
    shank = [mid, mid.lerp(ankle, 0.35), mid.lerp(ankle, 0.7), mid.lerp(ankle, 0.92), ankle.lerp(foot, 0.04) - Y * 0.003,
             ankle.lerp(foot, 0.14), ankle.lerp(foot, 0.38), ankle.lerp(foot, 0.66), ankle.lerp(foot, 0.90), foot]
    thick = [0.0150, 0.0132, 0.0126, 0.0142, 0.0158, 0.0138, 0.0122, 0.0120, 0.0134, 0.0128]
    fine = [catmull(shank, i / 21) for i in range(22)]
    geo.tube(fine, lambda t, ang: (catmull(thick, t) * 0.92, catmull(thick, t) * 1.06),
             lambda t, ang, p: mix(LEG, LEG_PALE, (1.0 - front_of(ang)) * 0.85 + grain(p, 50.0) * 0.5), 'skin', around=13, up_hint=Y,
             detail_fn=lambda t, ang, p: detail(SCUTES, front_of(ang), t * 17))

    toe_a = REST_LEG[3]

    def d(a):
        return Vector((0, math.sin(a), -math.cos(a)))

    fwd, inner = d(toe_a), Vector((-side, 0, 0))
    geo.bind = [('toes' + sfx, 1.0)]
    # the third and fourth toes carry it
    for yaw, length in ((-0.05 * side, TOE), (0.42 * side, TOE * 0.88)):
        dr = (fwd + X * math.sin(yaw)).normalized()
        p0 = foot + X * (side * (0.004 if abs(yaw) > 0.2 else -0.005))
        p1 = p0 + dr * (length * 0.36) + Z * 0.004
        p2 = p1 + dr * (length * 0.34) - Z * 0.001
        p3 = p2 + (dr * 0.95 - Z * 0.12).normalized() * (length * 0.30)
        scaly(geo, [p0, p1, p2, p3], 0.0118, 0.0086, 11, around=9, up_hint=Z, knuckles=(0.36, 0.70, 1.0))
        # the pads under the joints
        for q in (p1, p2, p3):
            geo.tube([q - dr * 0.011 - Z * 0.006, q - Z * 0.009, q + dr * 0.011 - Z * 0.006],
                     lambda t, ang: ((0.0085 * math.sin(math.pi * lerp(0.15, 0.85, t))),) * 2,
                     lambda t, ang, p: scale(LEG, 0.8), 'skin', around=7, up_hint=Z,
                     detail_fn=lambda t, ang, p: detail(SCUTES, 0.8, t * 3))
        hooked(geo, p3 + dr * 0.002, dr, Z, 0.030, 0.0066, 0.95, around=7, start=0.28)

    # the second toe, held up and back, and its claw: on a bone of its own, so it can swing down
    root = foot + inner * 0.011 + Z * 0.010
    lifted = (fwd * 0.52 + Z * 0.84 + inner * 0.16).normalized()
    k1 = root + lifted * 0.034
    k2 = k1 + (fwd * 0.80 + Z * 0.58 + inner * 0.08).normalized() * 0.022
    geo.bind = [('sickle' + sfx, 1.0)]
    scaly(geo, [root, root.lerp(k1, 0.5), k1, k2], 0.0112, 0.0100, 7, around=9, up_hint=Z, knuckles=(0.6, 1.0))
    hooked(geo, k2 - fwd * 0.003, fwd, Z, 0.082, 0.0125, 2.35, around=9, n=12, start=1.15)
    # a small first toe behind, off the ground
    geo.bind = [('meta' + sfx, 1.0)]
    h0 = foot + Z * 0.026 + inner * 0.006
    h1 = h0 + (inner * 0.45 - fwd * 0.75 - Z * 0.42).normalized() * 0.024
    scaly(geo, [h0, h0.lerp(h1, 0.5), h1], 0.0070, 0.0052, 3, around=7, up_hint=Z)
    hooked(geo, h1, (h1 - h0), Z, 0.016, 0.0042, 0.9, around=6)
    geo.bind = None
    return root, k2


def arm_joints(side):
    p = Vector((side * SHOULDER[0], SHOULDER[1], SHOULDER[2]))
    out = [p]
    for length, dr in ARM:
        p = p + Vector((side * dr[0], dr[1], dr[2])).normalized() * length
        out.append(p)
    return out


def let_light(geo, start):
    """The sun shines through the faces made since `start` (see feather_lit in paint.ts)."""
    for i in range(start, len(geo.mats)):
        geo.mats[i] = 'feather_lit'


WING = [CREAM_SHADE, CREAM, CREAM_PALE, RUST, CREAM, CREAM_PALE, RUST, RUST, CREAM_PALE, RUST_DEEP, QUILL_DARK, QUILL_DARK]
TAIL = [CREAM_SHADE, CREAM, RUST, CREAM_PALE, CREAM_PALE, RUST, RUST_DEEP, QUILL_DARK]


def arm(geo, rnd, side):
    sfx = 'L' if side < 0 else 'R'
    shoulder, elbow, wrist, tip = arm_joints(side)
    geo.bind = chain_bind([shoulder, elbow, wrist, tip], ['arm' + sfx, 'hand' + sfx, 'fan' + sfx], 0.2)
    inside = shoulder + Vector((-side * 0.046, 0.030, 0.022))
    for a, b, r0, r1 in ((inside, elbow, 0.037, 0.020), (elbow, wrist, 0.021, 0.0125)):
        n = 14 if a is inside else 7
        pts = [a.lerp(b, i / (n - 1)) for i in range(n)]
        round_off = (lambda t: 0.10 + 0.90 * smoothstep(0.0, 0.62, t)) if a is inside else (lambda t: 1.0)
        rings = tube_rings(pts, lambda t, ang, r0=r0, r1=r1, ro=round_off: (lerp(r0, r1, t) * ro(t) * 0.86, lerp(r0, r1, t) * ro(t) * 1.12), 14, Z)

        def col(i, j, p):
            g = grain(p, 22.0)
            c = mix(leg_color(0.4, p), rust(g), stripes(i * 0.33 + 0.2, g, 0.36) * 0.8)
            return mix(mix(CREAM_SHADE, CREAM, 0.7), c, smoothstep(0.1, 0.5, i / (len(rings) - 1)))

        plume_skin(geo, rings, col, rows_along(n, lambda i: 1.0, toward_start=False), 0.014, cap_start=pts[0], cap_end=pts[-1])

    arm_axis = (wrist - elbow).normalized()
    hand_axis = (tip - wrist).normalized()
    # the plane the wing lies in: facing up and outward, feathers trailing behind
    plane = (Z * 0.80 + X * (side * 0.60)).normalized()
    trail_f = (-Y * 0.94 - Z * 0.34 + X * (side * 0.10)).normalized()

    def lay(base, dr, length, width, bands, droop, bone, lift=0.0):
        geo.bind = [(bone, 1.0)]
        nrm = (plane - dr * plane.dot(dr)).normalized()
        mark = len(geo.mats)
        banded_feather(geo, base + nrm * lift, dr, nrm, length, width, bands, rnd, droop=droop, fold=0.07)
        let_light(geo, mark)

    # secondaries along the forearm
    ns = 11
    for i in range(ns):
        f = i / (ns - 1)            # 0 at the elbow, 1 at the wrist
        base = elbow.lerp(wrist, lerp(0.02, 0.98, f))
        dr = (trail_f + arm_axis * lerp(-0.12, 0.10, f) + X * (side * lerp(0.0, 0.22, f))).normalized()
        lay(base, dr, lerp(0.150, 0.196, f), 0.0175, WING, 0.34, 'hand' + sfx, 0.0016 * (ns - i))
    # primaries along the hand, longest in the middle, opening toward the fingers
    np_ = 9
    for i in range(np_):
        f = i / (np_ - 1)
        base = wrist.lerp(tip, lerp(0.0, 0.66, f))
        dr = (trail_f * lerp(1.0, 0.55, f) + hand_axis * lerp(0.10, 0.85, f) + X * (side * lerp(0.24, 0.34, f))).normalized()
        length = lerp(0.200, 0.235, math.sin(math.pi * clamp01(f * 0.8 + 0.15))) * lerp(1.0, 0.74, f ** 3)
        lay(base, dr, length, 0.0165, WING, 0.30, 'fan' + sfx, 0.0016 * (np_ - i))
    # two rows of coverts over their roots
    for row, (cnt, ln, wd, up_) in enumerate(((20, 0.085, 0.0150, 0.013), (22, 0.055, 0.0130, 0.019))):
        for i in range(cnt):
            f = (i + 0.5) / cnt
            on_hand = f > 0.55
            base = wrist.lerp(tip, (f - 0.55) / 0.45 * 0.62) if on_hand else elbow.lerp(wrist, f / 0.55)
            dr = (trail_f + (hand_axis if on_hand else arm_axis) * lerp(-0.1, 0.55, f) + X * (side * 0.2 * f)).normalized()
            nrm = (plane - dr * plane.dot(dr)).normalized()
            geo.bind = [(('fan' if on_hand else 'hand') + sfx, 1.0)]
            g = rnd.uniform(-0.2, 0.2)
            c = rust(g) if (i + row) % 3 == 0 else mix(CREAM_SHADE, CREAM, 0.8 + g)
            tuft(geo, rnd, base + nrm * up_, dr, nrm, ln * rnd.uniform(0.9, 1.1), wd, c, lift=0.05, droop=0.4, jitter=0.05)
    # and feathers over the shoulder, joining the wing to the body
    for i in range(34):
        f = lerp(0.34, 1.0, rnd.random())
        geo.bind = [('arm' + sfx, 1.0)]
        p = inside.lerp(elbow, f) + plane * lerp(0.024, 0.017, f) + X * (side * rnd.uniform(0.0, 0.020)) + Z * rnd.uniform(-0.012, 0.010)
        g = rnd.uniform(-0.25, 0.25)
        tuft(geo, rnd, p, (trail_f + (elbow - shoulder).normalized() * 0.6).normalized(), plane, rnd.uniform(0.05, 0.07), 0.0135,
             rust(g) if rnd.random() < 0.4 else mix(CREAM_SHADE, CREAM, 0.75 + g), lift=0.10)

    # three long clawed fingers, reaching out from under the feathers
    geo.bind = [('fan' + sfx, 1.0)]
    lead = (hand_axis.cross(plane) * -side).normalized()
    if lead.y < 0:
        lead = -lead
    palm = wrist.lerp(tip, 0.40)
    scaly(geo, [wrist, wrist.lerp(palm, 0.5), palm], 0.0115, 0.0105, 4, around=8, up_hint=Z)
    for off, spread, length in ((0.0065, 0.62, 0.036), (0.0, 0.14, 0.072), (-0.0065, -0.22, 0.058)):
        base = wrist.lerp(palm, 0.35 if spread > 0.5 else 0.95) + lead * off
        dr = (hand_axis + lead * spread - plane * 0.10).normalized()
        a = base + dr * (length * 0.52)
        b = a + (dr * 0.92 - plane * 0.34).normalized() * (length * 0.48)
        scaly(geo, [base, a, b], 0.0072, 0.0056, 7, around=7, up_hint=Z, knuckles=(0.5, 1.0))
        hooked(geo, b, (dr * 0.85 - plane * 0.4), plane, 0.030, 0.0060, 1.35, around=7, start=0.35)
    geo.bind = None


def head(geo, rnd):
    geo.bind = [('head', 1.0)]
    around = 32
    xs_f = [lerp(X0, BARE_FROM, i / 23) for i in range(24)]
    xs_s = [lerp(BARE_FROM, X1, (i / 25) ** 0.92) for i in range(26)]

    def ring_x(x, ang):
        # the feathers reach further down the top of the snout than along the lips
        lean = 0.020 * math.exp(-((x - BARE_FROM) / 0.024) ** 2)
        return min(X1, x + lean * (math.sin(ang) - 0.30))

    def rings(xs, fn, bend=True):
        out = []
        for x in xs:
            row = []
            for j in range(around):
                ang = 2 * math.pi * j / around
                xa = ring_x(x, ang) if bend else x
                row.append(skull_at(xa, *fn(xa, ang)))
            out.append(row)
        return out

    def skull_col(i, j, p):
        ang = 2 * math.pi * j / around
        x = ring_x(xs_f[min(i, len(xs_f) - 1)], ang)
        pz = upper(x, ang)[1]
        c = head_color(x, pz, p)
        # the last rows fade to the color of the skin they end on
        return mix(c, snout_color(x, pz, p, math.sin(ang)), smoothstep(0.72, 1.0, i / (len(xs_f) - 1)) * 0.75)

    def snout_col(i, j, p):
        ang = 2 * math.pi * j / around
        x = ring_x(xs_s[min(i, len(xs_s) - 1)], ang)
        sx = math.sin(ang)
        if sx < -0.36 and x > GAPE + 0.004:
            return MOUTH
        return snout_color(x, upper(x, ang)[1], p, sx)

    plume_skin(geo, rings(xs_f, upper), skull_col, rows_along(len(xs_f), lambda i: 0.5), 0.0078, cap_start=skull_at(X0 - 0.002, 0, 0.004))
    loft(geo, rings(xs_s, upper), snout_col, 'skin', detail_fn=pebbled(around, 205.0), cap_end=skull_at(X1 + 0.0006, 0, 0.004))

    # nostrils: a dark oval with a raised rim near the tip
    for side in (-1, 1):
        nx, ang = 0.213, math.pi / 2 - side * 0.98
        p, nrm = surface(nx, ang), normal(nx, ang)
        along = (F - nrm * F.dot(nrm)).normalized()
        across = nrm.cross(along).normalized()
        loop = [p + nrm * 0.0002 + along * (0.0072 * math.cos(b)) + across * (0.0040 * math.sin(b))
                for b in (2 * math.pi * i / 12 for i in range(13))]
        geo.tube(loop, lambda t, a: (0.0013, 0.0013), lambda t, a, q: SNOUT_DARK, 'skin', around=5, up_hint=nrm, cap_start=False, cap_end=False,
                 detail_fn=lambda t, a, q: detail(SCUTES, 0.9, t * 8))
        geo.blade(p + nrm * 0.0004 - along * 0.0068, along, nrm, 0.0136, lambda u: 0.0036 * math.sin(math.pi * clamp01(u)) + 0.0001,
                  lambda u, sd: scale(MASK, 0.4), 'skin', segs=6, sway=(0.0, 0.0))

    # teeth: hidden behind the lips until the mouth opens
    for side in (-1, 1):
        for i in range(11):
            x = lerp(0.224, 0.098, i / 10)
            base = skull_at(x, side * H_WIDTH(x) * 0.76, H_MOUTH(x) + 0.0040)
            dv = (-U * 0.96 - F * 0.26).normalized()
            ln = 0.0084 * (0.8 + 0.4 * math.sin(i * 2.3)) * lerp(0.8, 1.0, math.sin(math.pi * i / 10))
            geo.tube([base, base + dv * ln * 0.55, base + dv * ln - F * 0.0012], lambda t, a: (0.0013 * (1 - t) ** 0.8 + 0.0001, 0.0021 * (1 - t) ** 0.8 + 0.0001),
                     lambda t, a, p: TOOTH, 'skin', around=5, up_hint=F, detail_fn=lambda t, a, p: detail(HORNY, 0.0, t))
    for side in (-1, 1):
        geo.bind = [('jaw', 1.0)]
        for i in range(10):
            x = lerp(0.218, 0.100, i / 9)
            base = skull_at(x, side * H_WIDTH(x) * 0.66, H_MOUTH(x) - 0.0035)
            geo.tube([base, base + U * 0.0065 - F * 0.0012], lambda t, a: (0.0011 * (1 - t) + 0.0001, 0.0017 * (1 - t) + 0.0001),
                     lambda t, a, p: TOOTH, 'skin', around=5, up_hint=F, detail_fn=lambda t, a, p: detail(HORNY, 0.0, t))

    # the lower jaw, on its own bone
    geo.bind = [('jaw', 1.0)]
    xs_r = [lerp(GAPE - 0.026, GAPE + 0.022, i / 8) for i in range(9)]
    xs_h = [lerp(GAPE + 0.022, JAW_END, i / 17) for i in range(18)]

    def jaw_col(xs, bare):
        def fn(i, j, p):
            x = xs[min(i, len(xs) - 1)]
            ang = 2 * math.pi * j / around
            if math.sin(ang) > 0.35:
                return MOUTH
            pz = lower(x, ang)[1]
            s_ = snout_color(x, pz, p, 0.0)
            return s_ if bare else mix(head_color(x, pz, p), s_, smoothstep(0.4, 1.0, i / (len(xs) - 1)) * 0.75)
        return fn

    plume_skin(geo, rings(xs_r, lower, False), jaw_col(xs_r, False), rows_along(len(xs_r), lambda i: 0.5), 0.0078,
               cap_start=skull_at(xs_r[0], 0, H_MOUTH(xs_r[0]) - 0.010))
    loft(geo, rings(xs_h, lower, False), jaw_col(xs_h, True), 'skin', detail_fn=pebbled(around, 205.0),
         cap_end=skull_at(JAW_END + 0.0008, 0, H_MOUTH(JAW_END) - 0.0018))
    # a tongue, for when the mouth is open
    geo.tube([skull_at(x, 0, H_MOUTH(x) - 0.0030) for x in (0.080, 0.120, 0.160, 0.195)], lambda t, a: (0.0095 * (1 - t * 0.55), 0.0030),
             lambda t, a, p: srgb('#9a4a44'), 'skin', around=8, up_hint=Z)

    # eyes: the shader draws the iris and the lids on a smooth cap, in a rim of dark skin
    geo.bind = [('head', 1.0)]
    ex, ez, er = EYE
    for side in (-1, 1):
        ang0 = 0.45
        w = abs(upper(ex, ang0 if side > 0 else math.pi - ang0)[0])
        axis = (X * side * 0.90 + F * 0.36 + U * 0.14).normalized()
        center = skull_at(ex, side * (w - 0.0005), ez) - axis * (er * 0.60)
        fwd = (F - axis * F.dot(axis)).normalized()
        up = axis.cross(fwd) * side
        if up.dot(U) < 0:
            up = -up
        reach, lat, lon = math.radians(64), 7, 20
        pts = []
        for i in range(lat + 1):
            a = reach * i / lat
            pts.append([center + (axis * math.cos(a) + (fwd * math.cos(2 * math.pi * j / lon) + up * math.sin(2 * math.pi * j / lon)) * math.sin(a)) * er
                        for j in range(lon)])

        def edet(i, j, p, lat=lat, lon=lon, reach=reach):
            r = math.sin(reach * i / lat) / math.sin(reach)
            b = 2 * math.pi * j / lon
            return detail(IRIS, r * math.cos(b), 0.5 + 0.5 * r * math.sin(b))

        geo.add_grid(pts, lambda i, j, p: AMBER_EYE, 'eye', close_u=True, flip=(side > 0), detail_fn=edet)
        rim = er * math.sin(reach)
        loop = []
        for j in range(25):
            b = 2 * math.pi * j / 24
            rr = rim * (1.0 + 0.14 * math.cos(b) ** 2)
            loop.append(center + axis * (er * math.cos(reach)) + (fwd * math.cos(b) + up * math.sin(b) * 0.88) * rr)
        geo.tube(loop, lambda t, a: (0.0026, 0.0026), lambda t, a, p: MASK, 'skin', around=7, up_hint=axis, cap_start=False, cap_end=False)
        # the brow: a hard scaled ridge that shades the eye from above and gives it its stare
        brow = []
        for t in (0.0, 0.25, 0.5, 0.75, 1.0):
            b = lerp(2.75, 0.42, t)
            brow.append(center + axis * (er * 0.60) + (fwd * math.cos(b) * 1.36 + up * math.sin(b) * 1.04) * rim + up * lerp(0.0020, -0.0010, t))
        geo.tube([catmull(brow, i / 11) for i in range(12)], lambda t, a: ((0.0046 * math.sin(math.pi * lerp(0.10, 0.90, t)) + 0.0006),) * 2,
                 lambda t, a, p: mix(SNOUT_PALE, SNOUT, 0.35 + 0.65 * max(0.0, -math.sin(a))), 'skin', around=8, up_hint=axis,
                 detail_fn=lambda t, a, p: detail(SCALES, 0.0, 205.0))

    # ---- the crest: feathers that stand up along the crown and down the back of the neck
    rows = 20
    for i in range(rows):
        x = lerp(0.080, -0.006, i / (rows - 1))
        grow = smoothstep(0.086, 0.020, x)
        per = 11
        for j in range(per):
            off = lerp(-1.0, 1.0, (j + 0.5 * (i % 2)) / (per - 0.5)) + rnd.uniform(-0.05, 0.05)
            ang = math.pi / 2 + off * lerp(0.55, 1.05, grow)
            px, pz = upper(x, ang)
            p = skull_at(x, px, pz)
            nrm = normal(x, ang)
            back = (-F - nrm * (-F).dot(nrm)).normalized()
            mid = 1.0 - min(1.0, abs(off)) ** 1.5
            c = head_color(x, pz, p)
            g = grain(p, 34.0)
            c = mix(c, mix(CREAM_SHADE, CREAM, 0.5) if int((off + 1.0) * 4.2) % 3 == 1 else mix(RUST, RUST_DEEP, clamp01(0.3 + g * 2)), smoothstep(0.0, 0.25, grow) * 0.95)
            crest_feather(geo, rnd, p - nrm * 0.0015, back, nrm, lerp(0.013, 0.078, grow * (0.30 + 0.70 * mid)), lerp(0.0030, 0.0070, grow), c,
                          lift=lerp(0.10, 0.56, grow * mid))
    geo.bind = None


def crest_feather(geo, rnd, p, back, nrm, length, width, base_col, lift):
    """A loose, pointed feather with a bright tip that catches the light."""
    d = (back + nrm * lift + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.07).normalized()
    tip = mix(base_col, GOLD, 0.60)
    outer = geo.bind
    if callable(outer):
        geo.bind = outer(Vector(p))
    geo.blade(p, d, nrm, length * rnd.uniform(0.85, 1.15), lambda u: width * (0.5 + 0.5 * smoothstep(0, 0.35, u)) * (1 - smoothstep(0.45, 1.0, u) * 0.94),
              lambda u, sd: mix(base_col, tip, smoothstep(0.55, 1.0, u)), 'feather_lit', segs=4, droop=0.25, fold=-0.08, sway=(0.0, 0.4),
              phase=rnd.random(), shade_normal=(nrm * 0.55 + d * 0.15 + F * 0.12), kind=CONTOUR)
    geo.bind = outer


def build(seed=11):
    """Returns (geo, bones). bones: name -> (parent, head, tail), parents listed first."""
    rnd = random.Random(seed)
    geo = Geo()
    centers = [Vector((0, s[0], s[1])) for s in SPINE]

    def K(k):
        return catmull(centers, k / NK)

    def radii(k):
        return max(catmull([s[2] for s in SPINE], k / NK), 0.003), max(catmull([s[3] for s in SPINE], k / NK), 0.003)

    joints = [K(k) for k in SPINE_JOINTS[:-1]] + [skull_at(0.08, 0, 0)]
    spine_bind = chain_bind(joints, SPINE_BONES, 0.22)
    geo.bind = spine_bind

    count = 150
    ks = [NK * i / (count - 1) for i in range(count)]
    path = [K(k) for k in ks]
    around = 32

    def rad(t, ang):
        k = t * NK
        rx, ry = radii(k)
        torso = smoothstep(4.0, 5.2, k) * smoothstep(8.2, 7.2, k)
        s = math.sin(ang)
        # a deep, narrow chest; a flatter back
        return rx * (1.0 - 0.10 * torso * max(0.0, -s)), ry * (1.0 - 0.10 * torso * max(0.0, s))

    rings = tube_rings(path, rad, around, Z)
    plume_skin(geo, rings, lambda i, j, p: body_color(ks[i], math.sin(2 * math.pi * j / around), p),
               rows_along(count, lambda i: 1 / 3 if ks[i] < 8.2 else 0.5), 0.017, cap_start=path[0])
    frames = frames_along(path, Z)

    # real feathers over the drawn ones, where the outline wants to be broken: the back, the
    # belly line, the throat, and a ruff down the back of the neck
    for i in range(8, count, 2):
        k = ks[i]
        if k > NK - 0.7:
            break
        tan, right, up = frames[i]
        rx, ry = radii(k)
        neck = smoothstep(7.8, 9.4, k)
        tail = smoothstep(4.4, 3.2, k)
        per = int(lerp(lerp(22, 8, tail), 14, neck))
        for j in range(per):
            ang = 2 * math.pi * (j + 0.5 * (i % 2)) / per
            sn = math.sin(ang)
            if sn < -0.82 and 4.6 < k < 7.0:
                continue
            top_edge = smoothstep(0.50, 0.95, sn)
            low_edge = smoothstep(-0.55, -0.95, sn)
            # (none on the sides: one flat feather near the edge of the light reads as a dark fleck)
            chance = lerp(0.22, 0.90, neck) * top_edge + 0.40 * low_edge * (1 - tail) * (1 - smoothstep(0.0, 0.3, neck))
            if rnd.random() > chance:
                continue
            nd = (right * math.cos(ang) * ry + up * math.sin(ang) * rx).normalized()
            p = path[i] + right * (math.cos(ang) * rx) + up * (math.sin(ang) * ry)
            c = body_color(k, sn, p)
            if abs(sum(c) - sum(body_color(k - 0.22, sn, p))) > 0.22:
                continue
            if neck * top_edge > 0.35:
                crest_feather(geo, rnd, p - nd * 0.001, -tan, nd, lerp(0.034, 0.050, neck), 0.0085, c, lift=0.34 + 0.16 * neck)
            else:
                tuft(geo, rnd, p - nd * 0.001, -tan, nd, lerp(lerp(0.042, 0.030, tail), 0.026, neck) * rnd.uniform(0.85, 1.15),
                     lerp(0.0125, 0.0080, max(neck, tail)), scale(c, 0.96), lift=0.07, tip_gain=1.1)

    # ---- the tail's frond: feathers along both sides, longest toward the tip
    per_side = 27
    for side in (-1, 1):
        for i in range(per_side):
            f = i / (per_side - 1)                 # 0 near the body, 1 at the tip
            k = lerp(3.55, 0.04, f ** 0.92)
            base = K(k)
            ax = (K(max(0.0, k - 0.12)) - K(k + 0.12)).normalized()       # pointing back along the tail
            rgt = ax.cross(Z).normalized() * -1.0
            up = rgt.cross(ax).normalized()
            if up.z < 0:
                up = -up
            ang = lerp(0.62, 0.40, f) * (1.0 if f < 0.93 else 0.45)
            rx, _ = radii(k)
            dr = (ax * math.cos(ang) + X * (side * math.sin(ang)) + up * 0.03).normalized()
            nrm = (up + X * (side * 0.10)).normalized()
            geo.bind = spine_bind(base)
            length = lerp(0.060, 0.168, smoothstep(0.0, 0.75, f)) * (1.0 - 0.12 * smoothstep(0.9, 1.0, f))
            mark = len(geo.mats)
            banded_feather(geo, base + X * (side * rx * 0.6) + up * 0.002, dr, nrm, length, lerp(0.0105, 0.0150, f), TAIL, rnd, droop=0.14, fold=0.05)
            let_light(geo, mark)
    geo.bind = None

    sickles = {}
    for side in (-1, 1):
        sickles[side] = leg(geo, rnd, side)
        arm(geo, rnd, side)
    head(geo, rnd)

    J = SPINE_JOINTS
    bones = {
        'hips': (None, K(J[4]), K(J[5])),
        'chest': ('hips', K(J[5]), K(J[6])),
        'neck1': ('chest', K(J[6]), K(J[7])),
        'neck2': ('neck1', K(J[7]), K(J[8])),
        'head': ('neck2', K(J[8]), skull_at(0.10, 0, 0)),
        'jaw': ('head', skull_at(0.046, 0, -0.010), skull_at(0.20, 0, -0.008)),
        'tail1': ('hips', K(J[4]), K(J[3])),
        'tail2': ('tail1', K(J[3]), K(J[2])),
        'tail3': ('tail2', K(J[2]), K(J[1])),
        'tail4': ('tail3', K(J[1]), K(J[0])),
    }
    for side, sfx in ((-1, 'L'), (1, 'R')):
        hip, knee, ankle, foot, toe_tip = leg_joints(side)
        bones['thigh' + sfx] = ('hips', hip, knee)
        bones['shin' + sfx] = ('thigh' + sfx, knee, ankle)
        bones['meta' + sfx] = ('shin' + sfx, ankle, foot)
        bones['toes' + sfx] = ('meta' + sfx, foot, toe_tip)
        bones['sickle' + sfx] = ('toes' + sfx, sickles[side][0], sickles[side][1])
        shoulder, elbow, wrist, tip = arm_joints(side)
        bones['arm' + sfx] = ('chest', shoulder, elbow)
        bones['hand' + sfx] = ('arm' + sfx, elbow, wrist)
        bones['fan' + sfx] = ('hand' + sfx, wrist, tip)

    geo.mats = ['feather_warm' if m == 'feather' else m for m in geo.mats]     # no blue sheen on this one (paint.ts)
    min_z = min(v.z for v in geo.verts)
    for v in geo.verts:
        v.z -= min_z
    drop = Vector((0, 0, min_z))
    print(f'  velociraptor: ground at {min_z:.4f} (hip {HIP[2] - min_z:.3f} m)')
    bones = {n: (par, Vector(a) - drop, Vector(b) - drop) for n, (par, a, b) in bones.items()}
    return geo, bones

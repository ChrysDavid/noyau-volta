"""Lagune Ebrie : la finale, a la nuit tombante. Quai en gradins eclaires a gauche, lagune et tours du Plateau en face, pont a haubans a droite."""
import arena_vonkoro as V
from props import *

SKY = 'ebrie'
SUN = direction(150, 40)
SUN_COL = C('#9DB8F0') * 1.5
AMB = 1.55
FILL = (direction(172, 18), C('#8E8CC8') * 1.1)
WATER_TINT = (0.03, 0.06, 0.09)

NEAR = path([(-6.0, 16), (-5.6, 9), (-5.0, 4.2), (-4.3, -1), (-3.4, -5), (-1.4, -14), (0.8, -24), (3.0, -34), (1.0, -39), (-10, -42), (-30, -46), (-70, -54), (-150, -76)], 90)
FAR = path([(190, -112), (110, -124), (50, -132), (0, -134), (-60, -130), (-170, -116)], 50)
A, D = np.array((-3.5, -4.8), F), np.array((0.2122, -0.9772), F)
N, TURN = np.array((0.9772, 0.2122), F), 77.75
PLAZA = 0.62
AMBER, COOL = C('#FFB765'), C('#CFE6FF')


def along(s, off=0.0):
    """Point du quai a l'abscisse s, avance de off vers l'eau."""
    p = A + D * s + N * off
    return float(p[0]), float(p[1])


def height(x, z):
    x, z = np.asarray(x, F), np.asarray(z, F)
    a = polyline_side(x, z, NEAR)
    b = polyline_side(x, z, FAR[::-1])
    y0 = np.zeros_like(x)
    big = fbm(x * 0.05, y0, z * 0.05, 3, 9)
    land = np.where(a > 3.9, PLAZA - 0.02, -1.35)
    d = np.sqrt((np.maximum(np.abs(x) - 7.5, 0)) ** 2 + (np.maximum(np.abs(z) - 1.6, 0)) ** 2)
    land = np.where((d < 3.0) | (z > -5.6), np.minimum(land, -1.35), land)
    left = np.where(a > 0, land, WATER + 0.45 * np.maximum(a, -5) * 0.5 - 0.4)
    far = np.where(b > -1, WATER - 0.1 + 1.3 * step(-1, 3, b) + step(8, 60, b) * (1.0 + 1.5 * big), WATER - 1.4)
    return np.maximum(left, far)


def ground_color(x, y, z):
    n = fbm(x * 0.25, 0 * x, z * 0.25, 4, 5)
    u, w = (x - A[0]) * D[0] + (z - A[1]) * D[1], (x - A[0]) * N[0] + (z - A[1]) * N[1]
    chk = ((np.floor(u / 1.6) + np.floor(w / 1.6)) % 2)[:, None]
    g = mix(C('#7E7C86'), C('#9A9494'), np.clip(0.5 + n, 0, 1)) * (0.93 + 0.12 * chk)
    far = polyline_side(x, z, FAR[::-1])
    return mix(g, np.broadcast_to(C('#3C4A3A'), g.shape), step(0, 5, far) * 0.9)


# ───────────── Ville ─────────────
GLASS = [C('#46536E'), C('#3A4560'), C('#565F74'), C('#6A6C7C'), C('#7C7680')]
LIT = [C('#FFC078'), C('#FFDDA6'), C('#FFCE8A'), C('#DDEBFF')]


def windows(r, o, u, n, w, y0, y1, floor, dens):
    """Bandeaux vitres d'une facade : une ligne sombre par etage, des bureaux allumes au hasard."""
    o, u, n = (np.asarray(a, F) for a in (o, u, n))
    dark, lit = [], []
    tone = LIT[r.integers(0, 3)]
    for y in np.arange(y0, y1 - floor * 0.6, floor):
        p = o + n * 0.05 + np.array((0, y, 0), F)
        dark.append(face(p + u * 0.25, u * (w - 0.5), (0, floor * 0.52, 0), c=C('#1B2436')))
        x = 0.3
        late = r.random() < 0.10
        while x < w - 0.7:
            L = min(r.choice([0.55, 0.9, 1.5, 2.3]), w - 0.35 - x)
            if r.random() < (0.9 if late else dens):
                c = (LIT[3] if r.random() < 0.18 else tone) * r.uniform(0.30, 0.85)
                lit.append(face(p + n * 0.04 + u * x, u * L, (0, floor * 0.52, 0), c=c, e=1.0))
            x += L + 0.14
    return [merge(dark), merge(lit)] if lit else [merge(dark)]


def tower(r, w, d, h, x, z, c, floor=1.15, dens=0.34, crown=None):
    """Tour de bureaux : volume, etages, couronne."""
    g = [box(w, h, d, div=5, c=c)]
    g += windows(r, (-w / 2, 0, d / 2), (1, 0, 0), (0, 0, 1), w, 1.6, h - 0.5, floor, dens)
    if x > 6:
        g += windows(r, (-w / 2, 0, -d / 2), (0, 0, 1), (-1, 0, 0), d, 1.6, h - 0.5, floor, dens * 0.8)
    elif x < -6:
        g += windows(r, (w / 2, 0, d / 2), (0, 0, -1), (1, 0, 0), d, 1.6, h - 0.5, floor, dens * 0.8)
    for sx in np.linspace(-w / 2, w / 2, max(int(w / 2.2), 2) + 1):
        g.append(box(0.20, h, 0.24, c=c * 1.25).at(sx, 0, d / 2 + 0.05))
    if crown == 'cap':
        g.append(box(w * 1.06, 0.5, d * 1.06, c=c * 1.3).at(0, h, 0))
        g.append(box(w * 0.5, 1.6, d * 0.5, c=c).at(0, h + 0.5, 0))
    elif crown == 'mast':
        g += [box(w * 0.55, 1.2, d * 0.55, c=c).at(0, h, 0), tube(np.array([(0, h + 1, 0), (0, h + 6.5, 0)], F), np.array([0.16, 0.05]), 4, c=C('#8A8F9C')), gem(0.22, c=C('#FF5A48') * 1.2, e=1.0).at(0, h + 6.6, 0)]
    elif crown == 'line':
        g.append(face((-w / 2 + 0.2, h - 0.42, d / 2 + 0.2), (w - 0.4, 0, 0), (0, 0.26, 0), c=COOL * 0.9, e=1.0))
    return [q.at(x, 0, z) for q in g]


def rotunda(r, R, h, x, z, c):
    """Tour ronde a nervures, couronne evasee."""
    n = 20
    g = [lathe([(R, 0), (R, h * 0.33), (R, h * 0.66), (R, h), (R * 1.12, h + 0.7), (R * 1.12, h + 1.5), (R * 0.9, h + 1.5)], n, c=c, s=60)]
    lit, dark = [], []
    t = np.linspace(-1.25, 1.25, 13)
    for y in np.arange(1.8, h - 0.4, 1.15):
        for a, b in zip(t, t[1:]):
            p = [np.array((np.sin(k) * (R + 0.06), 0, np.cos(k) * (R + 0.06)), F) for k in (a, b)]
            on = r.random() < 0.33
            q = face(p[0] + (0, y, 0) + (p[1] - p[0]) * 0.08, (p[1] - p[0]) * 0.84, (0, 0.62, 0), c=(LIT[r.integers(0, 4)] * r.uniform(0.3, 0.85)) if on else C('#1B2436'), e=1.0 if on else 0.0)
            (lit if on else dark).append(q)
    g += [merge(lit), merge(dark), lathe([(R * 1.135, h + 0.95), (R * 1.135, h + 1.15)], n, c=AMBER * 0.9, e=1.0, s=60)]
    return [q.at(x, 0, z) for q in g]


def terraces(r, w, d, h, x, z, c, n=7):
    """Immeuble en gradins : chaque niveau recule sur ses jardins."""
    g = []
    k = h / n
    for i in range(n):
        q = 1 - i / (n + 1.2)
        W, Dp = w * q, d * q
        g.append(box(W, k * 0.98, Dp, div=1, c=c).at(0, i * k, 0))
        g.append(box(W + 0.5, 0.22, Dp + 0.5, c=c * 1.35).at(0, (i + 1) * k - 0.22, 0))
        g += [v.at(0, i * k, 0) for v in windows(r, (-W / 2, 0, Dp / 2), (1, 0, 0), (0, 0, 1), W, 0.55, k - 0.1, k * 0.42, 0.42)]
        sd = -1 if x > 0 else 1
        g += [v.at(0, i * k, 0) for v in windows(r, (sd * W / 2, 0, -sd * Dp / 2 if sd < 0 else Dp / 2), (0, 0, 1 if sd < 0 else -1), (sd, 0, 0), Dp, 0.55, k - 0.1, k * 0.42, 0.34)]
    for sx in (-0.17, 0.17):
        g.append(box(w * 0.07, h * 1.12, w * 0.07, c=c * 1.15).at(sx * w, 0, 0))
    g.append(face((-w * 0.10, h * 1.0, w * 0.045), (w * 0.20, 0, 0), (0, 0.3, 0), c=AMBER, e=1.0))
    return [q.at(x, 0, z) for q in g]


def spire(r, R, h, x, z, c):
    """Tour elancee a six pans, aretes soulignees de lumiere."""
    a = np.linspace(0, 2 * np.pi, 6, endpoint=False) + 0.26
    ys = np.linspace(0, 1, 7)
    rad = R * (1 - 0.42 * ys ** 1.6) * (1 + 0.05 * np.sin(ys * 9))
    P = np.stack([np.stack([np.cos(a) * q, np.full(6, y * h), np.sin(a) * q], 1) for q, y in zip(rad, ys)])
    top = np.array((R * 0.22, h * 1.13, 0), F)
    g = [sheet(P, close_v=True, c=c, s=25)]
    tip = np.broadcast_to(top, (6, 3))
    g.append(sheet(np.stack([P[-1], tip]), close_v=True, c=c * 1.2, s=25))
    for j in range(6):
        e = np.vstack([P[:, j], top[None]])
        if e[0, 2] > -0.5 * R:
            g.append(tube(e * np.array((1.012, 1, 1.012), F), 0.11, 3, cap=False, c=COOL * 0.8, e=1.0))
    for y in np.arange(2, h * 0.94, 1.15):
        q = np.interp(y / h, ys, rad)
        for j in range(6):
            p0, p1 = np.array((np.cos(a[j]) * q, y, np.sin(a[j]) * q), F), np.array((np.cos(a[(j + 1) % 6]) * q, y, np.sin(a[(j + 1) % 6]) * q), F)
            m = (p0 + p1) / 2
            if m[2] < 0.1 * R:
                continue
            nn = np.array((m[0], 0, m[2]), F) / np.hypot(m[0], m[2])
            t = 0.08
            while t < 0.84:
                L = r.choice([0.12, 0.2, 0.3])
                if r.random() < 0.40:
                    g.append(face(p1 + nn * 0.07 + (p0 - p1) * t, (p0 - p1) * min(L, 0.92 - t), (0, 0.6, 0), c=LIT[r.integers(0, 4)] * r.uniform(0.3, 0.8), e=1.0))
                t += L + 0.03
    return [q.at(x, 0, z) for q in g]


def cable_bridge():
    """Pont a haubans : mat incline, nappes de cables, tablier eclaire. Origine au pied du mat."""
    g, H, lean = [], 27.0, -5.5
    m = np.linspace(0, 1, 8)
    for z in (-2.6, 2.6):
        P = np.column_stack([lean * m, -1.2 + (H + 1.2) * m, z * (1 - 0.82 * m)])
        g.append(tube(P, 0.95 - 0.52 * m, 5, c=C('#C6C9D6'), s=40))
        g.append(tube(P[1:] + (0, 0, 0.75 * np.sign(z)) * (1 - 0.5 * m[1:, None]), 0.09, 3, cap=False, c=COOL * 0.9, e=1.0))
    g.append(box(132, 0.85, 6.0, div=1, c=C('#8C90A2')).at(24, 3.1, 0))
    g.append(box(132, 0.16, 0.12, c=AMBER * 0.9, e=1.0).at(24, 3.42, 3.05))
    for i in range(11):
        k = i / 10
        for z in (-2.7, 2.7):
            top = np.array((lean * (0.62 + 0.36 * k), -1.2 + (H + 1.2) * (0.62 + 0.36 * k), z * 0.42), F)
            for sd, reach in ((1, 11 + 37 * k), (-1, 7 + 19 * k)):
                g.append(tube(np.stack([top, np.array((sd * reach, 3.9, z), F)]), 0.055, 3, cap=False, c=C('#AEB6CC')))
    for x in np.arange(-38, 90, 7.5):
        g.append(tube(np.array([(x, 3.9, 2.8), (x, 6.6, 2.8)], F), 0.06, 3, cap=False, c=C('#5E6474')))
        g.append(gem(0.17, c=LIT[1], e=1.0).at(x, 6.7, 2.8))
    for x in (-34, -18, 50, 68, 84):
        g.append(box(1.6, 4.2, 5.0, c=C('#767B8E')).at(x, -1.1, 0))
    return merge(g)


# ───────────── Quai ─────────────
def quay():
    """Gradins eclaires, dans l'axe du quai : +x vers le fond, +z vers l'eau."""
    g, lamps = [], []
    L = 34.0
    lv = [(0.00, PLAZA), (0.95, 0.22), (1.90, -0.18), (2.85, -0.58)]
    for i, (off, y) in enumerate(lv):
        w = 0.95 if i < 3 else 1.15
        z0 = -3.4 + off
        g.append(face((0, y, z0 + w), (L, 0, 0), (0, 0, -w), 34, 2).paint(lambda x, y_, z: mix(C('#8B8890'), C('#B3ADAA'), np.clip(0.5 + 0.9 * noise(x * 0.9, 0 * x, z * 0.9 + i, 5), 0, 1))))
        g.append(face((0, y - 0.60, z0 + w), (L, 0, 0), (0, 0.60, 0), 34, 1, c=C('#9A969C')))
        g.append(face((0, y - 0.60, z0), (0, 0, w), (0, 0.60, 0), 1, 1, c=C('#9A969C')))
        g.append(box(L - 0.3, 0.055, 0.05, c=AMBER, e=1.0).at(L / 2, y - 0.10, z0 + w + 0.01))
        for x in np.arange(1.2, L, 2.2):
            lamps.append(((x, y - 0.16, z0 + w + 0.22), AMBER * 0.75, 2.6))
    # Bornes d'amarrage au ras de l'eau
    for x in np.arange(1.5, L, 4.2):
        g.append(lathe([(0.13, 0), (0.15, 0.05), (0.11, 0.34), (0.17, 0.42), (0.16, 0.48), (0.0, 0.50)], 8, c=C('#22292E')).at(x, -0.58, 0.32))
    return g, lamps


def pavilion():
    """Pavillon ouvert sur le quai : dalle blanche, comptoir, lumiere chaude."""
    g, lamps = [], []
    g.append(box(8.6, 0.20, 4.6, 0.05, c=C('#E4DFDA')).at(0, 3.05, 0))
    g.append(face((-4.1, 3.04, -2.1), (8.2, 0, 0), (0, 0, 4.2), 10, 5, c=C('#B79A7C')))
    g.append(face((-3.6, 0, -1.9), (7.2, 0, 0), (0, 3.05, 0), 9, 4, c=C('#7E6A5C')))
    for x in (-3.9, -1.3, 1.3, 3.9):
        for z in (-1.8, 1.9):
            g.append(tube(np.array([(x, 0, z), (x, 3.06, z)], F), 0.05, 6, c=C('#2A3036')))
    g.append(box(4.6, 1.05, 0.65, div=2, c=C('#5E4636')).at(-0.4, 0, -0.5))
    g.append(box(4.8, 0.07, 0.80, c=C('#E8DCC8')).at(-0.4, 1.05, -0.5))
    r = np.random.default_rng(4)
    for y in (1.55, 2.05):
        g.append(box(5.4, 0.05, 0.28, c=C('#4A382C')).at(-0.3, y, -1.72))
        # Bocaux de jus maison : bissap, gingembre, tamarin, bouye
        for x in np.linspace(-2.8, 2.2, 13):
            c = [C('#8E1F3C'), C('#E0B23E'), C('#7A4626'), C('#EDE3CB')][r.integers(0, 4)]
            g.append(lathe([(0.095, 0), (0.10, 0.20), (0.07, 0.25)], 6, c=c, s=60).at(x + r.uniform(-0.05, 0.05), y + 0.05, -1.70))
            g.append(lathe([(0.075, 0.25), (0.075, 0.30), (0.0, 0.305)], 6, c=C('#C9C4BA')).at(x, y + 0.05, -1.70))
    for x in (-2.6, -0.4, 1.8):
        g.append(tube(np.array([(x, 3.05, -0.3), (x, 2.42, -0.3)], F), 0.012, 3, cap=False, c=C('#1E2226')))
        g.append(lathe([(0.20, 2.22), (0.13, 2.38), (0.03, 2.44)], 8, c=C('#22282C'), s=40))
        g.append(gem(0.10, c=C('#FFD9A0') * 1.2, e=1.0).at(x, 2.24, -0.3))
        lamps.append(((x, 2.12, -0.1), C('#FFC088') * 3.0, 6.5))
    for x in (-2.0, -0.7, 0.6):
        g.append(lathe([(0.17, 0), (0.03, 0.05), (0.03, 0.70), (0.19, 0.74), (0.19, 0.80)], 8, c=C('#30373C')).at(x, 0, 0.35))
    return g, lamps


def planter(w, seed):
    r = np.random.default_rng(seed)
    g = [box(w, 0.55, 1.0, 0.04, c=C('#6F6D76'))]
    lf = []
    for i in range(int(w * 9)):
        L = r.uniform(0.45, 0.95)
        b = blade(L, L * 0.13, r.uniform(0.5, 1.2), 3, 0.2, c=mix(C('#3F6B34'), C('#8FAF52'), r.random()))
        b.rot('z', r.uniform(48, 82)).rot('y', r.uniform(0, 360))
        lf.append(b.at(r.uniform(-w / 2 + 0.15, w / 2 - 0.15), 0.5, r.uniform(-0.35, 0.35)))
    return g, lf


def lamp_pole(h):
    """Mat d'eclairage contemporain : crosse fine, lame de lumiere."""
    P = path([(0, 0, 0), (0, h * 0.72, 0), (0.18, h * 0.93, 0), (0.75, h, 0), (1.35, h * 1.0, 0)], 11)
    return [tube(P, np.linspace(0.075, 0.035, 11), 6, c=C('#2A3036')), box(0.62, 0.05, 0.16, c=C('#FFD9A6') * 1.1, e=1.0).at(1.15, h - 0.10)]


def hyacinth(r, x, z, k=1.0):
    """Jacinthe d'eau : rosette de feuilles rondes, parfois un epi mauve."""
    out = []
    for i in range(9):
        a = i * 2.39996 + r.uniform(-0.2, 0.2)
        up = np.deg2rad(78 - i * 7 + r.uniform(-6, 6))
        stem, R = r.uniform(0.11, 0.18) * k, r.uniform(0.055, 0.085) * k
        d = np.array((np.cos(a) * np.cos(up), np.sin(up), np.sin(a) * np.cos(up)), F)
        s = np.array((-np.sin(a), 0, np.cos(a)), F)
        n = np.cross(s, d)
        c = mix(C('#3C7436'), C('#A9CC66'), r.random())
        m = d * (stem + R * 0.95)
        v = [d * 0.0 - s * 0.012 * k, d * 0.0 + s * 0.012 * k, d * stem * 0.9, m - n * 0.012 * k]
        t = np.linspace(-np.pi * 0.86, np.pi * 0.86, 7)
        v += [m + d * np.cos(j) * R * 1.12 + s * np.sin(j) * R + n * 0.022 * k * np.cos(2 * j) for j in t]
        f = [(0, 2, 1)] + [(3, 4 + j, 5 + j) for j in range(6)] + [(3, 10, 2), (3, 2, 4)]
        g = Geo(np.array(v, F), f, c=c, s=180, thin=True)
        g.c = g.c * np.array([0.5, 0.5, 0.6, 0.85] + [1.1] * 7, F)[:, None]
        out.append(g)
    if r.random() < 0.28:
        for j in range(6):
            out.append(gem((0.040 - 0.004 * j) * k, c=C('#CDA8F2') * 1.25, thin=True).at(r.uniform(-0.03, 0.03), (0.17 + 0.040 * j) * k, r.uniform(-0.03, 0.03)))
    return [g.at(x, WATER, z) for g in out]


def water_bus():
    """Bateau-bus : coque claire, longue rangee de vitres allumees. Proue vers +x."""
    n = 13
    t = np.linspace(-1, 1, n)
    B = 1.25 * np.clip(1 - np.clip(t, 0, 1) ** 3.2, 0, 1) ** 0.6 + 0.02
    P = np.stack([np.stack([t * 5.4, np.full(n, y), sd * B * k], 1) for sd, y, k in ((-1, 0.78, 1.0), (-1, 0.0, 0.82), (1, 0.0, 0.82), (1, 0.78, 1.0))], 1)
    h = sheet(P, s=40, c=C('#E9E4DA'))
    deck = sheet(np.stack([P[:, 3], P[:, 0]], 1), c=C('#8C8F98'), s=30)
    g = [h, deck, box(0.04, 0.78, 2.4, c=C('#D9D4CA')).at(-5.38, 0, 0), box(7.2, 1.15, 2.0, c=C('#F0ECE4')).at(-1.1, 0.76), box(7.8, 0.12, 2.3, c=C('#E9E4DA')).at(-1.1, 1.92), box(1.5, 0.75, 1.5, c=C('#F0ECE4')).at(1.2, 2.02)]
    for sd in (-1, 1):
        for i in range(9):
            x = -4.45 + i * 0.76
            o, u = ((x, 1.12, 1.01), (0.62, 0, 0)) if sd > 0 else ((x + 0.62, 1.12, -1.01), (-0.62, 0, 0))
            g.append(face(o, u, (0, 0.55, 0), c=C('#FFD28E') * (0.75 + 0.2 * (i % 3 == 0)), e=1.0))
        g.append(face((-4.7, 0.83, 1.013) if sd > 0 else (2.5, 0.83, -1.013), (sd * 7.2, 0, 0), (0, 0.16, 0), c=C('#E0703A')))
        g.append(face((-4.7, 1.74, 1.013) if sd > 0 else (2.5, 1.74, -1.013), (sd * 7.2, 0, 0), (0, 0.10, 0), c=C('#2F9C96')))
    g += [gem(0.09, c=C('#5FE0A0'), e=1.0).at(1.2, 2.95), gem(0.09, c=C('#FFF0CC') * 1.3, e=1.0).at(5.0, 1.0)]
    return g


def build():
    xs = axis(-160, 200, 0.8, 8.0, -14, 8)
    zs = axis(-230, 9, 0.8, 7.0, -38, 7)
    ground = terrain(height, ground_color, xs, zs, floor=WATER - 0.25)
    H = lambda x, z: float(height(np.array([x], F), np.array([z], F))[0])
    st, lf, lamps = [], [], []
    r = np.random.default_rng(31)

    # ── Quai ──
    Rq = rotation('y', TURN)
    g, ls = quay()
    st += [q.rot('y', TURN).at(A[0], 0, A[1]) for q in g]
    lamps += [(tuple(Rq @ np.asarray(p, F) + np.array((A[0], 0, A[1]), F)), c, q) for p, c, q in ls]
    # Mur du quai face a la plateforme : parement, couronnement, filet de lumiere
    st.append(face((-64, -1.5, -5.0), (60.3, 0, 0), (0, 1.5 + PLAZA, 0), 46, 2).paint(worn(C('#8F8C93'), 4, -0.9)))
    st.append(face((-64, PLAZA, -5.0), (60.3, 0, 0), (0, 0, -1.6), 46, 1, c=C('#A9A4A3')))
    st.append(box(60.3, 0.16, 0.36, c=C('#BEB8B2')).at(-33.85, PLAZA, -5.06))
    st.append(box(60.0, 0.05, 0.05, c=AMBER, e=1.0).at(-33.85, PLAZA - 0.12, -4.96))
    lamps += [((x, PLAZA - 0.2, -4.7), AMBER * 0.7, 2.6) for x in np.arange(-19, -4, 2.2)]
    # Appontement au premier plan, a gauche
    st.append(box(7.4, 0.55, 3.4, 0.05, 1, c=C('#8B8890')).at(-9.4, -1.16, 5.6))
    st.append(box(0.05, 0.05, 3.3, c=AMBER, e=1.0).at(-5.67, -0.72, 5.6))
    st.append(box(7.2, 0.05, 0.05, c=AMBER, e=1.0).at(-9.4, -0.72, 3.88))
    lamps += [((-5.4, -0.78, z), AMBER * 0.7, 2.4) for z in (4.4, 5.6, 6.8)]
    st.append(lathe([(0.17, 0), (0.19, 0.06), (0.13, 0.40), (0.22, 0.50), (0.20, 0.58), (0.0, 0.60)], 9, c=C('#22292E')).at(-6.4, -0.61, 4.5))
    # Pavillon
    px, pz = -15.6, -14.6
    g, ls = pavilion()
    st += [q.rot('y', 26).at(px, PLAZA, pz) for q in g]
    Rp = rotation('y', 26)
    lamps += [(tuple(Rp @ np.asarray(p, F) + np.array((px, PLAZA, pz), F)), c, q) for p, c, q in ls]
    # Mats d'eclairage, palmiers droits et bacs plantes dans l'axe
    for s in np.arange(3.5, 33, 6.6):
        x, z = along(s, -4.4)
        st += [q.rot('y', TURN - 90).at(x, PLAZA, z) for q in lamp_pole(4.4)]
        lamps.append(((x + 1.0, PLAZA + 4.1, z + 0.2), C('#FFC98A') * 4.5, 8.0))
    for i, s in enumerate((6.8, 13.4, 20.0, 26.6, 33.0)):
        x, z = along(s, -5.6)
        a, b = coconut(7.4 + 0.5 * np.sin(i * 2.1), (0.25, 0.1), 40 + i, 15 - i, 8 - i // 2, 0.36, nuts=False)
        st += [q.at(x, PLAZA, z) for q in a]
        lf += [q.at(x, PLAZA, z) for q in b]
        lamps.append(((x + 0.7, PLAZA + 0.3, z + 0.7), C('#FFC98A') * 2.2, 7.0))
        p, l = planter(3.0, i)
        x, z = along(s - 3.3, -5.9)
        st += [q.rot('y', TURN).at(x, PLAZA, z) for q in p]
        lf += [q.rot('y', TURN).at(x, PLAZA, z) for q in l]
    for x, z, h, sp, s in [(-21, -17, 6.4, 3.4, 3), (-27, -29, 7.2, 4.0, 8), (-14, -33, 6.6, 3.6, 12), (-36, -40, 8, 4.4, 15)]:
        a, b = V.tree(h, sp, s, leaves=x > -30, level=2, lobes=9)
        st.append(a.at(x, PLAZA, z))
        lf += [q.tint((0.72, 0.86, 0.8)).at(x, PLAZA, z) for q in b]

    # ── Plateau ──
    city = []
    y = -0.4
    # (genre, x, z, largeur, profondeur, hauteur)
    front = [('t', -66, -158, 9, 8, 13, 'cap'), ('t', -52, -152, 7, 7, 17, 'line'), ('t', -41, -160, 8, 7, 23, 'mast'), ('t', -31, -150, 9, 7, 11, 'cap'),
             ('t', -9.5, -166, 6.5, 6.5, 27, 'line'), ('t', -1.5, -160, 6.0, 6.5, 22, 'cap'), ('t', 27, -152, 10, 7, 12, 'line'), ('t', 37.5, -164, 7, 7, 25, 'mast'), ('t', 48, -154, 9, 8, 15, 'cap'), ('t', 60, -158, 8, 8, 19, 'line')]
    for k, x, z, w, d, h, cr in front:
        city += tower(r, w, d, h, x, z, GLASS[r.integers(0, 5)], dens=r.uniform(0.26, 0.44), crown=cr)
    city += terraces(r, 19, 13, 19, -20.5, -156, C('#77747E'))
    city += rotunda(r, 4.3, 24, 9.0, -156, C('#6E7284'))
    city += spire(r, 5.0, 30, 19.0, -172, C('#4B5876'))
    for i in range(26):
        x = -96 + i * 7.6 + r.uniform(-2, 2)
        h = r.uniform(5, 13) + 5 * np.exp(-((x - 5) / 30) ** 2)
        w = r.uniform(5, 9)
        city.append(box(w, h, 6, div=2, c=GLASS[r.integers(0, 5)] * 0.85).at(x, 0, -196 + r.uniform(-8, 6)))
        for q in range(int(w * h / 9)):
            city.append(face((x - w / 2 + r.uniform(0.3, w - 1.4), r.uniform(1.5, h - 0.8), -186.5), (r.uniform(0.6, 1.1), 0, 0), (0, 0.55, 0), c=LIT[r.integers(0, 4)] * r.uniform(0.3, 0.75), e=1.0))
    for i in range(20):
        x = -80 + i * 8.4 + r.uniform(-2, 2)
        h, w = r.uniform(2.6, 5.4), r.uniform(5, 9)
        city.append(box(w, h, 6, c=GLASS[r.integers(2, 5)]).at(x, 0, -143 + r.uniform(-2, 2)))
        for q in range(int(w * 0.9)):
            city.append(face((x - w / 2 + 0.3 + q, r.choice([0.9, 2.2]) if h > 3.4 else 0.9, -139.4), (0.62, 0, 0), (0, 0.62, 0), c=LIT[r.integers(0, 4)] * r.uniform(0.35, 0.8), e=1.0))
    st += [q.at(0, y, 0) for q in city]
    tones = (C('#1E2C26'), C('#30422F'), C('#4C5A3C'))
    gh = lambda x, z: np.maximum(height(x, z), WATER)
    lf.append(canopy(path(FAR[4:46], 120) + (0.0, -1.6), gh, 2.9, 1.5, 1.7, 3, tones, 0.95))
    fx = FAR[np.argsort(FAR[:, 0])]
    for x in np.arange(-88, 120, 4.6):
        z = float(np.interp(x, fx[:, 0], fx[:, 1])) + 0.6
        st.append(tube(np.array([(x, -1, z), (x, 1.9, z)], F), 0.05, 3, cap=False, c=C('#3A4048')))
        st.append(gem(0.19, c=LIT[0] * 1.1, e=1.0).at(x, 2.0, z))
    st.append(cable_bridge().rot('y', -14).at(66, WATER, -104))

    # ── Competition ──
    for x, z, h, a in [(12.4, -9.5, 5.4, 20), (-9.6, -6.4, 4.8, 190)]:
        st.append(pylon(h, '#FFE7B8').rot('y', a).at(x, max(H(x, z), WATER - 0.2), z))
    moving = {}
    for i, (x, z) in enumerate([(9.2, -8.4), (13.8, -17.5), (6.4, -20.0), (17.5, -28.0), (3.4, 4.4)]):
        moving[f'bouee{i}'] = dict(geo=[buoy('#FFC98A').at(x, WATER, z)], at=(x, WATER, z), extras=dict(move='bob'))
        lamps.append(((x, WATER + 0.35, z), AMBER * 0.5, 1.6))
    moving['bus'] = dict(geo=[q.at(24, WATER - 0.12, -46) for q in water_bus()], at=(24, WATER - 0.12, -46), extras=dict(move='tour', rx=19, rz=5.5, pace=1.1, start=2.3))
    # Jacinthes d'eau
    for cx, cz, n, sx, sz in [(-3.4, 5.0, 34, 1.5, 0.9), (-1.2, 6.3, 12, 1.0, 0.5), (5.9, 6.0, 18, 1.4, 0.7), (0.9, -7.6, 12, 1.0, 0.6), (3.6, -13.5, 14, 1.4, 0.8), (13.6, -6.2, 10, 1.2, 0.6)]:
        for _ in range(n):
            lf += hyacinth(r, cx + r.normal() * sx * 0.55, cz + r.normal() * sz * 0.55, r.uniform(0.9, 1.35))
    hull = box(17.5, 0.95, 4.9).at(0, WATER, 0)
    return dict(ground=ground, solid=st, leaf=lf, shadow=[hull], H=height, lamps=lamps, moving=moving)


def tuft_color(P, r):
    return np.tile(C('#5F7F3C'), (len(P), 1))

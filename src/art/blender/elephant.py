"""Champion Terre : colosse inspire de l'elephant, peau poudree de laterite, armure moulee sur le corps."""
import numpy as np
from sdf import F, Grid, Pts, blob, cells, chain, cone, ellipsoid, fbm, hex2d, polygon2d, shell, smax, smin, smooth, sphere, srgb, union
from rig import along, blend, split, step

TRUNK = [(1.60, 0, 2.02), (1.88, 0, 1.76), (2.05, 0, 1.42), (2.12, 0, 1.06), (2.17, 0, 0.74), (2.29, 0, 0.46), (2.52, 0, 0.34)]
TRUNK_R = [0.350, 0.282, 0.232, 0.194, 0.163, 0.136, 0.112]
TUSK = [(1.46, 0.30, 1.84), (1.74, 0.43, 1.58), (2.08, 0.54, 1.46), (2.42, 0.57, 1.54), (2.68, 0.52, 1.80)]
TUSK_R = [0.125, 0.118, 0.100, 0.072, 0.022]
EYE = (1.470, 0.400, 2.300)
EYE_R = 0.088

EAR_O = (0.86, 0.47, 2.38)
EAR_ANGLE = 58  # ouverture dans la pose de reference, depuis l'arriere
EAR = [(-0.02, -0.40), (-0.06, 0.12), (0.12, 0.50), (0.46, 0.70), (0.88, 0.72), (1.22, 0.50), (1.36, 0.12),
       (1.30, -0.28), (1.10, -0.56), (0.92, -0.72), (0.80, -1.02), (0.60, -1.22), (0.44, -1.10), (0.30, -0.80), (0.12, -0.58)]
EAR_LEN = 1.36
NECK_N = (0.93, 0.0, 0.37)
NECK = ((0.35, 0, 1.96), (0.98, 0, 2.18))
FORE = [(0.34, 0.44, 1.46), (0.42, 0.50, 0.82), (0.40, 0.52, 0.26)]
HIND = [(-0.86, 0.40, 1.24), (-0.74, 0.48, 0.76), (-0.92, 0.50, 0.26)]
TAIL = [(-1.38, 0, 1.70), (-1.60, 0, 1.36), (-1.66, 0, 0.98), (-1.63, 0, 0.72)]

COUNTS = dict(skin=11000, armor=3400, horn=700)
TEAM = 'terre'


def mirror(n, q, p):
    return [(n + 'L', q, p), (n + 'R', q, (p[0], -p[1], p[2]))]


BONES = [('root', None, (0, 0, 0)), ('body', 'root', (-0.20, 0, 1.50)), ('hips', 'body', (-0.80, 0, 1.45)), ('chest', 'body', (0.20, 0, 1.70)),
         ('neck', 'chest', (0.55, 0, 2.02)), ('head', 'neck', (0.95, 0, 2.18)),
         ('tail1', 'hips', TAIL[0]), ('tail2', 'tail1', TAIL[1]), ('tail3', 'tail2', TAIL[2])]
for i in range(6):
    BONES.append((f'trunk{i + 1}', f'trunk{i}' if i else 'head', TRUNK[i]))
for side, sg in (('L', 1), ('R', -1)):
    a = np.deg2rad(EAR_ANGLE)
    mid = (EAR_O[0] - 0.62 * np.cos(a), sg * (EAR_O[1] + 0.62 * np.sin(a)), EAR_O[2])
    BONES += [('ear1' + side, 'head', (EAR_O[0], sg * EAR_O[1], EAR_O[2])), ('ear2' + side, 'ear1' + side, mid)]
    for tag, L, par in (('F', FORE, 'chest'), ('H', HIND, 'hips')):
        q = [(x, sg * y, z) for x, y, z in L]
        BONES += [(tag + '1' + side, par, q[0]), (tag + '2' + side, tag + '1' + side, q[1]), (tag + '3' + side, tag + '2' + side, q[2])]
BONES = [(n, q, tuple(float(c) for c in p)) for n, q, p in BONES]


def weights(a):
    g = Pts(a)
    q = parts(g, False)
    X, Y, Z = g.p()
    m = g.p(True)
    side = {'L': (Y > 0).astype(F), 'R': (Y <= 0).astype(F)}
    hp, ch = step(-0.30, -0.95, X), step(-0.25, 0.35, X)
    out = [(q['torso'], {'hips': hp, 'chest': ch, 'body': np.clip(1 - hp - ch, 0, 1)})]
    t = along(g.p(), NECK)[1]
    k = split(t * 3, 3, 0.5)
    out.append((q['neck'], {'chest': k[:, 0], 'neck': k[:, 1], 'head': k[:, 2]}))
    out.append((q['skull'], {'head': np.ones_like(X)}))
    k = split(along(g.p(), TRUNK)[1], 6, 0.5)
    out.append((q['trunk'], {f'trunk{i + 1}': k[:, i] for i in range(6)}))
    k = split(along(g.p(), TAIL)[1], 3, 0.4)
    out.append((q['tail'], {f'tail{i + 1}': k[:, i] for i in range(3)}))
    u = ear_uv(m)[0]
    k2 = step(0.30, 0.95, u)
    for s, f in side.items():
        far = (F(1) - f) * F(9)
        out.append((q['ear'] + far, {'ear1' + s: 1 - k2, 'ear2' + s: k2}))
        for tag, L, d in (('F', FORE, q['fore']), ('H', HIND, q['hind'])):
            k = split(along(m, L + [(L[2][0] + 0.04, L[2][1], 0.0)])[1], 3, 0.32)
            out.append((d + far, {f'{tag}{i + 1}{s}': k[:, i] for i in range(3)}))
    return blend(out)


# ───────────── Couleur ─────────────
def vein_segments():
    """Nervures ramifiees de l'oreille : elles s'allument de la racine vers le bord pendant la charge."""
    rng = np.random.default_rng(11)
    segs = []

    def grow(p, a, w, depth, n):
        for i in range(n):
            a += rng.normal(0, 0.11)
            q = p + 0.105 * np.array([np.cos(a), np.sin(a)])
            segs.append((*p, *q, w, w * 0.94))
            p, w = q, w * 0.94
            if depth < 2 and i > 0 and rng.random() < 0.42:
                grow(p, a + rng.choice([-1, 1]) * rng.uniform(0.45, 0.85), w * 0.72, depth + 1, max(n - i - 1, 2))

    for deg, n in ((66, 8), (38, 12), (10, 14), (-18, 13), (-46, 12), (-74, 11)):
        grow(np.array([0.05, -0.06]), np.deg2rad(deg), 0.024, 0, n)
    return np.array(segs)


def veins(u, v):
    best = np.full(u.shape, 9.0, F)
    for ax, ay, bx, by, w0, w1 in vein_segments():
        ex, ey = bx - ax, by - ay
        t = np.clip(((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey), 0, 1)
        best = np.minimum(best, np.sqrt((u - ax - t * ex) ** 2 + (v - ay - t * ey) ** 2) - (w0 + (w1 - w0) * t))
    return best


def glow(a, part):
    """(masque, ordre d'allumage 0..1)"""
    g = Pts(a)
    X, Y, Z = g.p()
    m = g.p(True)
    k, o = np.zeros_like(X), np.ones_like(X)

    def put(d, w, order):
        n = 1 - step(-w, w, d)
        k[:], o[:] = np.maximum(k, n), np.where(n > 0.02, order, o)

    if part == 'armor':
        put(np.maximum(hex2d(g.S, (Z - 2.50) * 0.70, 0.098), 1.16 - X), 0.008, 0.02)
        n = np.array(NECK_N, F) / np.linalg.norm(NECK_N)
        put(np.maximum(np.abs((X - 0.60) * n[0] + (Z - 2.02) * n[2]) - 0.030, 1.25 - Z), 0.006, 0.22)
        put(np.maximum(np.abs(hex2d(X - 0.10, Z - 1.70, 0.195)) - 0.020, 0.45 - g.S), 0.006, 0.30)
    elif part == 'skin':
        q = parts(g, False)
        u, v, w = ear_uv(m)
        on = (q['ear'] < 0.03) & (u > 0.03)
        d = np.full(X.shape, 9.0, F)
        d[on] = np.maximum(veins(u[on], v[on]), polygon2d(EAR)(u[on], v[on]) + 0.085)
        put(d, 0.007, np.clip(0.30 + 0.70 * np.sqrt(u ** 2 + (v * 0.8) ** 2) / 1.25, 0, 1))
    return k, o


def paint(a, n, part, cav):
    """Couleur lineaire, rugosite, metal pour des points (N, 3). cav : creux/aretes dans [-1, 1]."""
    g = Pts(a)
    X, Y, Z = g.p()
    m = g.p(True)
    mix = lambda A, B, t: A + (B - A) * np.clip(t, 0, 1)[:, None]
    N1, N2 = fbm(X * 2.2, Y * 2.2, Z * 2.2, 4, 31), fbm(X * 9, Y * 9, Z * 9, 3, 47)
    if part == 'armor':
        c = np.tile(srgb('#3A2B26'), (len(X), 1))
        c = mix(c, srgb('#5B3F31'), 0.5 + N1)
        edge = np.clip(cav * 3.2 - 0.25, 0, 1)
        c = mix(c, srgb('#D28A4E'), edge * (0.75 + 0.5 * N2))
        c = mix(c, srgb('#C8663A'), np.clip(-cav * 2.0, 0, 1) * 0.6)
        return c, np.clip(0.46 + 0.16 * N2 - 0.12 * edge, 0.2, 1), np.clip(0.92 - np.clip(-cav * 2.5, 0, 0.8), 0, 1)
    if part == 'horn':
        t = along(m, TUSK)[1] / 4
        c = mix(np.tile(srgb('#B98F62'), (len(X), 1)), srgb('#F3E9D6'), t * 3.2 + 0.25 * N2)
        ring = 1 - step(0.028, 0.040, np.abs(t - 0.335))
        ring = np.maximum(ring, step(0.875, 0.89, t))
        c = mix(c, srgb('#B06A3A'), ring)
        return c, mix(np.full((len(X), 1), 0.42), np.array([0.34]), ring)[:, 0], ring * 0.95
    q = parts(g, False)
    f1, gap, idv = cells(X * 5.2, Y * 5.2, Z * 5.2, 5)
    plates = np.clip(step(0.9, 2.3, Z) * step(-0.25, 0.55, n[:, 2] + 0.5 * N1), 0, 1) * (q['ear'] > 0.05)
    dust = np.clip(0.62 + 0.42 * n[:, 2] + 0.55 * N1 + 0.35 * step(0.9, 0.1, Z), 0, 1)
    c = mix(np.tile(srgb('#6E5147'), (len(X), 1)), srgb('#C25F33'), dust)
    c = mix(c, srgb('#E59A5F'), step(0.55, 1.15, dust + 0.45 * N2 + 0.25 * n[:, 2]) * 0.65)
    c = c * (1 + 0.16 * plates * (idv - 0.5) * 2)[:, None]
    c = mix(c, srgb('#6A2F1C'), plates * (1 - step(0.02, 0.085, gap)) * 0.80)
    u, v, w = ear_uv(m)
    r = np.clip(u / EAR_LEN, 0, 1)
    ear = (q['ear'] < 0.03) & (u > 0.02)
    front = np.clip(w - ear_mid(u, v), -0.02, 0.02) / 0.04 + 0.5
    c = mix(c, srgb('#A8492E'), ear * (0.35 + 0.35 * r) * front)
    c = mix(c, srgb('#E8A873'), ear * step(0.86, 1.0, r + 0.1 * N2) * 0.5)
    c = mix(c, srgb('#B98A6E'), (q['trunk'] < 0.02) * step(-0.2, -0.8, n[:, 2] - 0.4 * n[:, 0]) * 0.5)
    ds = np.sqrt((X - EYE[0]) ** 2 + (g.S - EYE[1]) ** 2 + (Z - EYE[2]) ** 2)
    c = mix(c, srgb('#2B1712'), 1 - step(0.095, 0.185, ds))
    for cx, cy, R in ((0.46, 0.52, 0.43), (-0.87, 0.50, 0.385)):
        for deg in (-40, 0, 40):
            t = np.deg2rad(deg)
            nail = blob(m, (cx + (R - 0.03) * np.cos(t), cy + (R - 0.07) * np.sin(t), 0.112), (0.078, 0.092, 0.092), 2.4)
            c = mix(c, srgb('#E7D3B4'), 1 - step(-0.004, 0.012, nail))
    c = mix(c, srgb('#3A1C14'), np.clip(-cav * 2.6, 0, 0.75))
    c = mix(c, srgb('#F0B683'), np.clip(cav * 2.0 - 0.12, 0, 0.35))
    return c, np.clip(0.86 + 0.10 * N2, 0.6, 1), np.zeros_like(X)


def horn(g):
    return tusks(g)[0]


def ear_uv(p):
    a = np.deg2rad(EAR_ANGLE)
    x, y, z = p[0] - F(EAR_O[0]), p[1] - F(EAR_O[1]), p[2] - F(EAR_O[2])
    return -x * F(np.cos(a)) + y * F(np.sin(a)), z, x * F(np.sin(a)) + y * F(np.cos(a))


def ear_mid(u, v):
    r = np.clip(u / F(EAR_LEN), 0, 1.2)
    return (F(0.20) * r * r - F(0.12) * r + F(0.038) * np.sin(v * F(5.2) + F(0.6)) * r * r
            + F(0.06) * np.clip(-v - F(0.35), 0, 1) * r)


def parts(g, detail=True):
    """Champs separes : l'armure s'appuie dessus."""
    m, p = g.p(True), g.p(False)
    X, Y, Z = p
    torso = union([
        blob(p, (0.18, 0, 1.70), (0.78, 0.80, 0.86), 2.5),
        blob(p, (-0.38, 0, 1.52), (0.82, 0.80, 0.76), 2.5),
        blob(p, (-0.86, 0, 1.46), (0.60, 0.68, 0.70), 2.5),
        blob(p, (0.12, 0, 2.28), (0.60, 0.46, 0.36), 2.3),
    ], 0.38)
    fore = chain(m, FORE, [0.44, 0.315, 0.335], 0.12)
    hind = chain(m, HIND, [0.45, 0.305, 0.300], 0.12)
    ff = blob(m, (0.46, 0.52, 0.12), (0.430, 0.400, 0.25), 2.6)
    hf = blob(m, (-0.87, 0.50, 0.12), (0.385, 0.365, 0.23), 2.6)
    fore, hind = smin(fore, ff, 0.10), smin(hind, hf, 0.10)
    legs = np.minimum(fore, hind)
    neck = cone(p, *NECK, 0.68, 0.56)
    trunk_body = smin(smin(torso, legs, 0.18), neck, 0.30)

    head = union([
        blob(p, (1.08, 0, 2.28), (0.58, 0.56, 0.56), 2.5),
        blob(m, (1.12, 0.22, 2.60), (0.38, 0.30, 0.30), 2.4),
        blob(p, (1.46, 0, 2.10), (0.36, 0.36, 0.48), 2.4),
        blob(m, (1.14, 0.36, 1.98), (0.40, 0.25, 0.34), 2.4),
        ellipsoid(m, (1.44, 0.30, 1.86), (0.22, 0.18, 0.21)),
    ], 0.15)
    # Arcade marquee : le regard doit se lire de loin
    head = smin(head, blob(m, (1.40, 0.36, 2.435), (0.23, 0.15, 0.075), 2.4, 'y', 24), 0.06)
    head = smin(head, cone(p, (1.12, 0, 1.76), (1.58, 0, 1.55), 0.27, 0.13), 0.12)
    head = smax(head, -sphere(m, (EYE[0] + 0.03, EYE[1] + 0.04, EYE[2]), 0.110), 0.05)
    lid = sphere(m, EYE, EYE_R + 0.026)
    cut = blob(m, (EYE[0] + 0.070, EYE[1] + 0.085, EYE[2] - 0.022), (0.10, 0.10, 0.072), 2.2, 'y', 16)
    head = smin(head, smax(lid, -cut, 0.012), 0.022)

    trunk, s = chain(p, *smooth(TRUNK, TRUNK_R, 3), 0.03, True)
    if detail:
        fade = np.clip(s / F(0.45), 0, 1)
        trunk = trunk + F(0.015) * fade * (F(1) - np.abs(np.sin(s * F(np.pi / 0.098)))) ** 3
    trunk = smin(trunk, np.minimum(sphere(p, (2.64, 0, 0.415), 0.062), sphere(p, (2.62, 0, 0.262), 0.054)), 0.05)
    trunk = smax(trunk, -sphere(p, (2.73, 0, 0.335), 0.065), 0.03)
    skull = head
    head = smin(head, trunk, 0.14)

    u, v, w = ear_uv(m)
    e2 = polygon2d(EAR)(u, v)
    r = np.clip(u / F(EAR_LEN), 0, 1)
    rim = np.exp(-((e2 + F(0.055)) / F(0.035)) ** 2)  # ourlet epais : garde la silhouette nette de loin
    sheet = np.abs(w - ear_mid(u, v)) - (F(0.075) - F(0.045) * r + F(0.018) * rim * r)
    ear = smax(e2 + F(0.03), sheet, 0.05) * F(0.85)

    tail = chain(p, *smooth(TAIL, [0.095, 0.058, 0.042, 0.032], 3), 0.02)
    tuft = ellipsoid(p, (-1.62, 0, 0.62), (0.07, 0.06, 0.16))
    tail = smin(tail, tuft, 0.05)
    return dict(body=trunk_body, legs=legs, head=head, ear=ear, tail=tail, s=s, torso=torso, neck=neck, fore=fore, hind=hind, skull=skull, trunk=trunk)


def skin(g, detail=True):
    m, p = g.p(True), g.p(False)
    X, Y, Z = p
    q = parts(g, detail)
    d = smin(q['body'], q['head'], 0.15)
    d = smin(smin(d, q['ear'], 0.08), q['tail'], 0.10)
    for cx, cy, R in ((0.46, 0.52, 0.43), (-0.87, 0.50, 0.385)):
        for a in (-40, 0, 40):
            t = np.deg2rad(a)
            nail = blob(m, (cx + (R - 0.035) * np.cos(t), cy + (R - 0.075) * np.sin(t), 0.115), (0.075, 0.105, 0.105), 2.4)
            d = smin(d, nail, 0.016)
    if detail:
        big = fbm(X * 3.1, Y * 3.1, Z * 3.1, 3, 3)
        crk = np.abs(fbm(X * 6.5, Y * 6.5, Z * 8.5, 3, 9))
        d = d + F(0.011) * big + F(0.020) * np.clip(F(0.17) - crk, 0, 1)
        knee = np.exp(-((Z - F(0.66)) / F(0.26)) ** 2) * (X < 1.0)
        d = d + F(0.009) * knee * (F(1) - np.abs(np.sin(Z * F(np.pi / 0.085)))) ** 2
    return smax(d, F(0.005) - Z, 0.03)


def armor(g):
    """Metal : bandeau frontal en hexagone, plaques de trompe, collier, epaulieres, bracelets, dorsales."""
    m, p = g.p(True), g.p(False)
    X, Y, Z = p
    S = np.abs(Y)
    q = parts(g, False)
    head, body = q['head'], q['body']
    out = []
    # Bandeau frontal : hexagone allonge vu de face (y, hauteur le long du front)
    f = hex2d(S * F(1.0), (Z - F(2.50)) * F(0.70), 0.235)
    f = np.maximum(f, F(1.16) - X)
    plate = shell(head, 0.060, f, 0.02)
    plate = smax(plate, -np.maximum(hex2d(S, (Z - F(2.50)) * F(0.70), 0.105), -(head - F(0.030))), 0.012)
    out.append(plate)
    # Trois ecailles sur le haut de la trompe
    for z0, w0 in ((2.04, 0.235), (1.84, 0.205), (1.655, 0.175)):
        t = np.maximum(S - F(w0) + F(0.55) * np.maximum(F(z0) - Z, 0), np.abs(Z - F(z0)) - F(0.082))
        out.append(shell(head, 0.046, np.maximum(t, F(1.55) - X), 0.018))
    # Collier incline
    n = np.array(NECK_N, F)
    n = n / np.linalg.norm(n)
    c = (0.60, 0, 2.02)
    pl = (X - F(c[0])) * n[0] + (Z - F(c[2])) * n[2]
    collar = shell(smin(body, blob(p, (0.62, 0, 2.02), (0.30, 0.72, 0.74), 2.3), 0.12), 0.050, np.abs(pl) - F(0.105), 0.022)
    collar = smax(collar, -np.maximum(np.abs(pl) - F(0.032), -(collar + F(0.028))), 0.008)
    out.append(collar)
    # Epaulieres hexagonales
    ep = np.maximum(hex2d(X - F(0.10), Z - F(1.70), 0.30), F(0.45) - S)
    sh = shell(body, 0.062, ep, 0.024)
    ring = np.abs(hex2d(X - F(0.10), Z - F(1.70), 0.195)) - F(0.022)
    sh = smax(sh, -np.maximum(ring, -(body - F(0.036))), 0.008)
    out.append(sh)
    # Bracelets
    legs = q['legs']
    for z0, h0, front in ((0.47, 0.085, True), (0.46, 0.080, False)):
        side = (F(-0.2) - X) if front else (X + F(0.2))
        br = np.maximum(np.abs(Z - F(z0)) - F(h0), side)
        b = shell(legs, 0.045, br, 0.02)
        out.append(b)
    # Dorsales : hexagones de pierre le long du dos
    for x0, r0 in ((0.02, 0.205), (-0.42, 0.185), (-0.80, 0.150)):
        out.append(shell(body, 0.085, np.maximum(hex2d(Y, X - F(x0), r0), F(1.2) - Z), 0.03))
    d = out[0]
    for o in out[1:]:
        d = np.minimum(d, o)
    return d


def tusks(g):
    m = g.p(True)
    d, s = chain(m, *smooth(TUSK, TUSK_R, 5), 0.015, True)
    return d, s


def grid(h):
    return Grid((-1.84, -1.90, -0.04), (2.90, 1.90, 3.18), h)

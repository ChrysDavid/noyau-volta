"""Champion Eau : colosse inspire de l'hippopotame, peau mouillee, armure aux lignes de courant.

La gueule est modelisee entrouverte (JAW_DEG) : l'os de machoire la ferme ou l'ouvre en grand pendant la charge.
"""
import numpy as np
from sdf import F, Grid, Pts, blob, cells, chain, cone, ellipsoid, fbm, rot, shell, smax, smin, smooth, sphere, srgb, union
from rig import along, blend, split, step

JAW = (1.02, 0.0, 1.46)
JAW_DEG = 24
EYE = (1.395, 0.470, 2.250)
EYE_R = 0.092
NECK = ((0.42, 0, 1.46), (1.00, 0, 1.66))
FORE = [(0.38, 0.54, 1.00), (0.44, 0.58, 0.55), (0.42, 0.58, 0.24)]
HIND = [(-0.92, 0.50, 1.00), (-0.86, 0.56, 0.55), (-0.96, 0.57, 0.24)]
TAIL = [(-1.58, 0, 1.45), (-1.74, 0, 1.18), (-1.78, 0, 0.92)]
EAR_O = (0.92, 0.44, 2.22)

COUNTS = dict(skin=11500, armor=3200, horn=900)
TEAM = 'eau'
BONES = [('root', None, (0, 0, 0)), ('body', 'root', (-0.25, 0, 1.25)), ('hips', 'body', (-0.92, 0, 1.20)), ('chest', 'body', (0.22, 0, 1.35)),
         ('neck', 'chest', (0.55, 0, 1.50)), ('head', 'neck', (0.98, 0, 1.66)), ('jaw', 'head', JAW),
         ('tail1', 'hips', TAIL[0]), ('tail2', 'tail1', TAIL[1])]
for side, sg in (('L', 1), ('R', -1)):
    BONES.append(('ear1' + side, 'head', (EAR_O[0], sg * EAR_O[1], EAR_O[2])))
    for tag, L, par in (('F', FORE, 'chest'), ('H', HIND, 'hips')):
        q = [(x, sg * y, z) for x, y, z in L]
        BONES += [(tag + '1' + side, par, q[0]), (tag + '2' + side, tag + '1' + side, q[1]), (tag + '3' + side, tag + '2' + side, q[2])]


def jaw_p(p):
    return rot(p, JAW, 'y', JAW_DEG)


def parts(g, detail=True):
    m, p = g.p(True), g.p(False)
    torso = union([
        blob(p, (-0.48, 0, 1.24), (1.02, 0.96, 0.86), 2.5),
        blob(p, (0.26, 0, 1.34), (0.74, 0.92, 0.88), 2.5),
        blob(p, (-1.06, 0, 1.20), (0.58, 0.82, 0.76), 2.5),
        blob(p, (0.04, 0, 1.96), (0.78, 0.50, 0.30), 2.3),
        blob(p, (-0.32, 0, 0.82), (0.88, 0.74, 0.42), 2.5),
    ], 0.36)
    fore = chain(m, FORE, [0.45, 0.335, 0.335], 0.10)
    hind = chain(m, HIND, [0.47, 0.325, 0.315], 0.10)
    ff = blob(m, (0.48, 0.59, 0.12), (0.430, 0.400, 0.24), 2.6)
    hf = blob(m, (-0.90, 0.57, 0.12), (0.400, 0.375, 0.23), 2.6)
    fore, hind = smin(fore, ff, 0.10), smin(hind, hf, 0.10)
    legs = np.minimum(fore, hind)
    neck = cone(p, *NECK, 0.80, 0.64)
    body = smin(smin(torso, legs, 0.16), neck, 0.30)

    upper = union([
        blob(p, (1.16, 0, 1.84), (0.56, 0.56, 0.44), 2.5),
        blob(p, (1.62, 0, 1.76), (0.52, 0.47, 0.33), 2.5),
        blob(p, (2.12, 0, 1.74), (0.47, 0.67, 0.36), 2.8),
        blob(m, (2.24, 0.42, 1.60), (0.32, 0.27, 0.26), 2.4),
        blob(m, (2.33, 0.28, 2.05), (0.21, 0.19, 0.15), 2.2),
    ], 0.14)
    upper = smin(upper, sphere(m, (1.27, 0.40, 2.19), 0.185), 0.10)
    # Narines et palais
    upper = smax(upper, -ellipsoid(m, (2.47, 0.29, 2.13), (0.085, 0.060, 0.085)), 0.04)
    upper = smax(upper, -blob(p, (1.95, 0, 1.44), (0.60, 0.46, 0.13), 2.4), 0.06)
    # Orbites
    upper = smax(upper, -sphere(m, (EYE[0] + 0.03, EYE[1] + 0.03, EYE[2]), 0.112), 0.045)
    lid = sphere(m, EYE, EYE_R + 0.026)
    cut = blob(m, (EYE[0] + 0.070, EYE[1] + 0.080, EYE[2] - 0.014), (0.10, 0.105, 0.070), 2.2, 'y', 8)
    upper = smin(upper, smax(lid, -cut, 0.012), 0.022)
    # Petites oreilles en cornet
    ear = ellipsoid(m, (0.90, 0.47, 2.36), (0.085, 0.125, 0.180), 'x', -28)
    ear = smax(ear, -ellipsoid(m, (0.965, 0.485, 2.39), (0.075, 0.080, 0.135), 'x', -28), 0.02)
    upper = smin(upper, ear, 0.05)

    j, jm = jaw_p(p), jaw_p(m)
    lower = union([
        blob(j, (0.52, 0, -0.24), (0.76, 0.50, 0.22), 2.5),
        blob(j, (1.08, 0, -0.22), (0.42, 0.62, 0.24), 2.8),
        blob(jm, (0.10, 0.40, -0.16), (0.40, 0.26, 0.32), 2.4),
    ], 0.14)
    lower = smax(lower, -blob(j, (0.95, 0, 0.02), (0.44, 0.44, 0.15), 2.4), 0.06)
    lower = smin(lower, blob(j, (0.72, 0, -0.10), (0.48, 0.25, 0.085), 2.4), 0.05)
    head = smin(upper, lower, 0.10)

    tail = chain(p, *smooth(TAIL, [0.10, 0.070, 0.040], 3), 0.03)
    return dict(body=body, legs=legs, upper=upper, lower=lower, head=head, tail=tail, torso=torso, neck=neck, fore=fore, hind=hind, ear=ear)


def skin(g, detail=True):
    m, p = g.p(True), g.p(False)
    X, Y, Z = p
    q = parts(g, detail)
    d = smin(smin(q['body'], q['head'], 0.16), q['tail'], 0.10)
    for cx, cy, R in ((0.48, 0.59, 0.43), (-0.90, 0.57, 0.40)):
        for a in (-54, -18, 18, 54):
            t = np.deg2rad(a)
            d = smin(d, blob(m, (cx + (R - 0.04) * np.cos(t), cy + (R - 0.085) * np.sin(t), 0.105), (0.085, 0.082, 0.095), 2.3), 0.016)
    if detail:
        d = d + F(0.010) * fbm(X * 2.6, Y * 2.6, Z * 2.6, 3, 5)
        # Plis epais du cou et du museau
        fold = np.exp(-((X - F(0.78)) / F(0.30)) ** 2)
        d = d + F(0.016) * fold * (F(1) - np.abs(np.sin((X + F(0.25) * Z) * F(np.pi / 0.15)))) ** 3
        pores = np.clip(F(0.12) - np.abs(fbm(X * 8, Y * 8, Z * 8, 2, 21)), 0, 1)
        d = d + F(0.012) * pores
    return smax(d, F(0.005) - Z, 0.03)


def armor(g):
    """Metal : chanfrein, crete-canal dorsale, trois ouies de courant, bracelets, mentonniere."""
    m, p = g.p(True), g.p(False)
    X, Y, Z = p
    S = np.abs(Y)
    q = parts(g, False)
    body, upper, lower = q['body'], q['upper'], q['lower']
    out = []
    # Chanfrein en goutte : large entre les yeux, resserre, puis evase vers les narines
    t = np.clip((X - F(1.18)) / F(1.02), 0, 1)
    half = F(0.255) - F(0.125) * np.sin(t * F(np.pi)) + F(0.02) * t
    f = np.maximum(S - half, np.abs(X - F(1.66)) - F(0.50))
    f = np.maximum(f, F(1.80) - Z)
    plate = shell(upper, 0.055, f, 0.03)
    slot = np.maximum(S - F(0.050) - F(0.035) * np.sin(t * F(np.pi * 3)) ** 2, np.abs(X - F(1.66)) - F(0.40))
    out.append(smax(plate, -np.maximum(slot, -(upper - F(0.026))), 0.010))
    # Canal dorsal
    c = np.maximum(S - F(0.190), np.abs(X + F(0.36)) - F(0.86))
    c = smax(S - F(0.190), np.sqrt((X + F(0.36)) ** 2 + F(4) * Y ** 2) - F(0.90), 0.05)
    c = np.maximum(c, F(1.45) - Z)
    ridge = shell(body, 0.070, c, 0.03)
    chan = np.maximum(S - F(0.070), np.abs(X + F(0.36)) - F(0.72))
    out.append(smax(ridge, -np.maximum(chan, -(body - F(0.020))), 0.012))
    # Trois ouies en croissant sur l'epaule
    for i, r0 in enumerate((0.42, 0.62, 0.82)):
        cx, cz = 0.86, 1.18
        rr = np.sqrt((X - F(cx)) ** 2 + (Z - F(cz)) ** 2)
        ang = np.arctan2(Z - F(cz), -(X - F(cx)))
        w = F(0.066) * np.clip(1 - (ang / F(0.95 - 0.10 * i)) ** 2, 0, 1) ** F(0.5)
        mask = np.maximum(np.abs(rr - F(r0)) - w, F(0.50) - S)
        gill = shell(body, 0.055, mask + F(0.012), 0.022)
        out.append(smax(gill, -np.maximum(np.abs(rr - F(r0)) - F(0.014), -(body - F(0.032))), 0.008))
    # Mentonniere
    j = jaw_p(p)
    chin = np.maximum(F(1.16) - j[0], np.abs(j[2] + F(0.21)) - F(0.085))
    out.append(shell(lower, 0.045, chin, 0.02))
    legs = q['legs']
    for z0, h0, front in ((0.45, 0.080, True), (0.45, 0.075, False)):
        side = (F(-0.2) - X) if front else (X + F(0.2))
        wave = F(0.028) * np.sin(np.arctan2(Y, X - F(0.42 if front else -0.94)) * F(6))
        out.append(shell(legs, 0.045, np.maximum(np.abs(Z - F(z0) + wave) - F(h0), side), 0.02))
    d = out[0]
    for o in out[1:]:
        d = np.minimum(d, o)
    return d


def teeth(g):
    m = g.p(True)
    j = jaw_p(m)
    low = chain(j, *smooth([(1.20, 0.43, -0.14), (1.23, 0.485, 0.06), (1.20, 0.52, 0.27)], [0.088, 0.078, 0.028], 4), 0.015)
    inc = chain(j, *smooth([(1.32, 0.13, -0.12), (1.42, 0.135, 0.00), (1.46, 0.14, 0.13)], [0.062, 0.056, 0.026], 4), 0.015)
    up = np.minimum(cone(m, (2.33, 0.40, 1.50), (2.35, 0.42, 1.31), 0.070, 0.034), cone(m, (2.45, 0.15, 1.52), (2.47, 0.155, 1.36), 0.055, 0.030))
    return np.minimum(np.minimum(low, inc), up)


def grid(h):
    return Grid((-1.94, -1.12, -0.04), (2.72, 1.12, 2.66), h)


def horn(g):
    return teeth(g)


def weights(a):
    g = Pts(a)
    q = parts(g, False)
    X, Y, Z = g.p()
    m = g.p(True)
    j = jaw_p(g.p())
    side = {'L': (Y > 0).astype(F), 'R': (Y <= 0).astype(F)}
    hp, ch = step(-0.30, -1.00, X), step(-0.25, 0.35, X)
    out = [(q['torso'], {'hips': hp, 'chest': ch, 'body': np.clip(1 - hp - ch, 0, 1)})]
    k = split(along(g.p(), NECK)[1] * 3, 3, 0.5)
    out.append((q['neck'], {'chest': k[:, 0], 'neck': k[:, 1], 'head': k[:, 2]}))
    # Joue : la peau s'etire entre tete et machoire pres de la charniere
    hinge = step(-0.10, 0.45, j[0])
    out.append((q['upper'], {'head': np.ones_like(X)}))
    out.append((q['lower'], {'jaw': F(0.35) + F(0.65) * hinge, 'head': F(0.65) * (1 - hinge)}))
    k = split(along(g.p(), TAIL)[1], 2, 0.4)
    out.append((q['tail'], {f'tail{i + 1}': k[:, i] for i in range(2)}))
    for s, f in side.items():
        far = (F(1) - f) * F(9)
        out.append((q['ear'] + far, {'ear1' + s: np.ones_like(X)}))
        for tag, L, d in (('F', FORE, q['fore']), ('H', HIND, q['hind'])):
            k = split(along(m, L + [(L[2][0] + 0.04, L[2][1], 0.0)])[1], 3, 0.32)
            out.append((d + far, {f'{tag}{i + 1}{s}': k[:, i] for i in range(3)}))
    return blend(out)


def horn_weights(a):
    """Les dents du bas suivent la machoire, celles du haut la tete."""
    j = jaw_p(Pts(a).p())
    low = (Pts(a).Z < F(1.30) + F(0.0) * j[0]).astype(F)
    low = np.where(a[:, 0] > 2.28, np.where(a[:, 2] > 1.30, 0, 1), 1).astype(F)
    return {'jaw': low, 'head': 1 - low}


# ───────────── Couleur ─────────────
def glow(a, part):
    g = Pts(a)
    X, Y, Z = g.p()
    S = g.S
    k, o = np.zeros_like(X), np.ones_like(X)

    def put(d, w, order):
        n = 1 - step(-w, w, d)
        k[:], o[:] = np.maximum(k, n), np.where(n > 0.02, order, o)

    if part == 'armor':
        # Canal dorsal : le courant monte de la croupe vers la tete
        put(np.maximum(np.maximum(S - 0.066, np.abs(X + 0.36) - 0.715), 1.45 - Z), 0.006, np.clip((X + 1.10) / 1.50 * 0.55, 0, 0.55))
        for i, r0 in enumerate((0.82, 0.62, 0.42)):
            rr = np.sqrt((X - 0.86) ** 2 + (Z - 1.18) ** 2)
            put(np.maximum(np.abs(rr - r0) - 0.013, 0.50 - S), 0.005, 0.60 + 0.07 * i)
        t = np.clip((X - 1.18) / 1.02, 0, 1)
        put(np.maximum(np.maximum(S - 0.046 - 0.035 * np.sin(t * np.pi * 3) ** 2, np.abs(X - 1.66) - 0.395), 1.80 - Z), 0.006, 0.80 + 0.15 * t)
    elif part == 'skin':
        # Fond de gorge : lueur qui grandit avec la charge
        d = np.sqrt(((X - 1.30) / 0.55) ** 2 + (Y / 0.40) ** 2 + ((Z - 1.33) / 0.30) ** 2)
        inside = mouth(a)
        k[:] = np.clip(1.25 - d, 0, 1) * inside
        o[:] = np.where(k > 0.02, np.clip(0.35 + 0.65 * d, 0, 1), o)
    return k, o


def mouth(a):
    """1 a l'interieur de la gueule."""
    g = Pts(a)
    p, m = g.p(), g.p(True)
    j = jaw_p(p)
    up = blob(p, (1.90, 0, 1.44), (0.66, 0.50, 0.17), 2.4)
    lo = blob(j, (0.92, 0, 0.02), (0.50, 0.485, 0.19), 2.4)
    gap = np.maximum(np.maximum(p[2] - 1.56, -(j[2] + 0.17)), np.maximum(np.abs(p[1]) - 0.42, 1.02 - p[0]))
    return 1 - step(-0.01, 0.03, np.minimum(np.minimum(up, lo), gap))


def paint(a, n, part, cav):
    g = Pts(a)
    X, Y, Z = g.p()
    m = g.p(True)
    mix = lambda A, B, t: A + (B - A) * np.clip(t, 0, 1)[:, None]
    N1, N2 = fbm(X * 2.0, Y * 2.0, Z * 2.0, 4, 61), fbm(X * 9, Y * 9, Z * 9, 3, 77)
    if part == 'armor':
        c = np.tile(srgb('#1E3338'), (len(X), 1))
        c = mix(c, srgb('#2F5257'), 0.5 + N1)
        edge = np.clip(cav * 3.2 - 0.25, 0, 1)
        c = mix(c, srgb('#A9D6CF'), edge * (0.70 + 0.5 * N2))
        c = mix(c, srgb('#0D1A1D'), np.clip(-cav * 2.0, 0, 1) * 0.7)
        return c, np.clip(0.36 + 0.16 * N2 - 0.10 * edge, 0.16, 1), np.clip(0.95 - np.clip(-cav * 2.0, 0, 0.6), 0, 1)
    if part == 'horn':
        j = jaw_p(m)
        t = np.where(Z < 1.32, np.clip((j[2] + 0.14) / 0.40, 0, 1), np.clip((1.52 - Z) / 0.20, 0, 1))
        c = mix(np.tile(srgb('#A8875E'), (len(X), 1)), srgb('#F5EDDA'), t * 1.7 + 0.2 * N2)
        return c, np.full_like(X, 0.32), np.zeros_like(X)
    q = parts(g, False)
    top = np.clip(0.55 + 0.55 * n[:, 2] + 0.35 * N1 + 0.35 * (Z - 1.2), 0, 1)
    c = mix(np.tile(srgb('#6F6E86'), (len(X), 1)), srgb('#35566B'), top)
    c = mix(c, srgb('#5F8FA0'), np.clip(0.55 * N2 + 0.5 * n[:, 2] - 0.18, 0, 0.45))
    # Dessous rose, comme une peau qui a chaud
    pink = np.clip(0.62 - 0.9 * n[:, 2] - 0.55 * (Z - 0.75) + 0.4 * N1, 0, 1) * step(1.6, 0.9, Z)
    c = mix(c, srgb('#B98385'), pink * 0.85)
    muz = blob(m, (2.26, 0.30, 1.55), (0.42, 0.44, 0.34), 2.3)
    c = mix(c, srgb('#C08C8A'), (1 - step(-0.10, 0.22, muz + 0.10 * N1)) * 0.60)
    j = jaw_p(m)
    c = mix(c, srgb('#C48F8B'), step(0.55, 1.10, j[0]) * (q['lower'] < q['upper']) * 0.70)
    speck = cells(X * 11, Y * 11, Z * 11, 8)
    c = mix(c, srgb('#26404F'), (speck[0] < 0.20 + 0.10 * speck[2]) * (speck[2] > 0.45) * step(0.2, 0.8, top) * 0.55)
    ds = np.sqrt((X - EYE[0]) ** 2 + (g.S - EYE[1]) ** 2 + (Z - EYE[2]) ** 2)
    c = mix(c, srgb('#C9948C'), (1 - step(0.13, 0.24, ds)) * 0.55)
    c = mix(c, srgb('#141C24'), 1 - step(0.095, 0.150, ds))
    c = mix(c, srgb('#D7A39B'), (ellipsoid(m, (0.965, 0.485, 2.39), (0.085, 0.092, 0.145), 'x', -28) < 0.004) * 0.85)
    c = mix(c, srgb('#1A2129'), ellipsoid(m, (2.47, 0.29, 2.13), (0.095, 0.070, 0.095)) < 0.0)
    for cx, cy, R in ((0.48, 0.59, 0.43), (-0.90, 0.57, 0.40)):
        for deg in (-54, -18, 18, 54):
            t = np.deg2rad(deg)
            nail = blob(m, (cx + (R - 0.035) * np.cos(t), cy + (R - 0.080) * np.sin(t), 0.100), (0.086, 0.072, 0.084), 2.3)
            c = mix(c, srgb('#D9C6B8'), 1 - step(-0.004, 0.012, nail))
    wet = np.clip(0.30 + 0.16 * N2 + 0.22 * (1 - top), 0.18, 0.7)
    c = mix(c, srgb('#101A22'), np.clip(-cav * 2.4, 0, 0.70))
    c = mix(c, srgb('#8FB9C2'), np.clip(cav * 1.8 - 0.14, 0, 0.28))
    mo = mouth(a)
    deep = np.clip(1.35 - np.sqrt(((X - 1.25) / 0.55) ** 2 + (Y / 0.5) ** 2 + ((Z - 1.33) / 0.42) ** 2), 0, 1)
    flesh = mix(np.tile(srgb('#E08A7B'), (len(X), 1)), srgb('#5A1A28'), deep * 1.2 - 0.3 * N2)
    c = c + (flesh - c) * mo[:, None]
    return c, wet, np.zeros_like(X)

"""L'arbitre : figure fictive inspiree de la hyene. Dos incline, cou massif, lumiere neutre : aucun camp."""
import numpy as np
from sdf import F, Grid, Pts, blob, cells, chain, cone, ellipsoid, fbm, shell, smax, smin, smooth, sphere, srgb, union
from rig import along, blend, split, step

EYE = (0.955, 0.132, 1.790)
EYE_R = 0.050
NECK = ((0.24, 0, 1.26), (0.68, 0, 1.64))
FORE = [(0.26, 0.17, 1.02), (0.31, 0.185, 0.62), (0.29, 0.185, 0.32), (0.31, 0.185, 0.09)]
HIND = [(-0.58, 0.165, 0.84), (-0.50, 0.195, 0.54), (-0.69, 0.195, 0.32), (-0.62, 0.195, 0.08)]
TAIL = [(-0.80, 0, 0.98), (-0.98, 0, 0.82), (-1.05, 0, 0.60), (-1.04, 0, 0.40)]
EAR_O = (0.68, 0.17, 1.92)

COUNTS = dict(skin=7600, armor=1500)
TEAM = 'neutre'
BONES = [('root', None, (0, 0, 0)), ('body', 'root', (-0.15, 0, 1.02)), ('hips', 'body', (-0.52, 0, 0.92)), ('chest', 'body', (0.18, 0, 1.14)),
         ('neck', 'chest', (0.34, 0, 1.36)), ('head', 'neck', (0.68, 0, 1.68)), ('tail1', 'hips', TAIL[0]), ('tail2', 'tail1', TAIL[1])]
for side, sg in (('L', 1), ('R', -1)):
    BONES.append(('ear1' + side, 'head', (EAR_O[0], sg * EAR_O[1], EAR_O[2])))
    for tag, L, par in (('F', FORE, 'chest'), ('H', HIND, 'hips')):
        q = [(x, sg * y, z) for x, y, z in (L[0], L[1], L[2])]
        BONES += [(tag + '1' + side, par, q[0]), (tag + '2' + side, tag + '1' + side, q[1]), (tag + '3' + side, tag + '2' + side, q[2])]


def parts(g):
    m, p = g.p(True), g.p(False)
    X, Y, Z = p
    body = union([
        blob(p, (0.20, 0, 1.12), (0.36, 0.265, 0.38), 2.4),
        cone(p, (0.15, 0, 1.12), (-0.50, 0, 0.90), 0.300, 0.250),
        blob(p, (-0.58, 0, 0.88), (0.28, 0.235, 0.27), 2.4),
    ], 0.16)
    fore = chain(m, *smooth(FORE, [0.165, 0.096, 0.072, 0.076], 3), 0.03)
    paw = blob(m, (0.375, 0.185, 0.060), (0.140, 0.100, 0.070), 2.4)
    hind = chain(m, *smooth(HIND, [0.200, 0.118, 0.066, 0.070], 3), 0.03)
    paw2 = blob(m, (-0.555, 0.195, 0.055), (0.130, 0.092, 0.064), 2.4)
    fore, hind = smin(fore, paw, 0.05), smin(hind, paw2, 0.05)
    legs = np.minimum(fore, hind)
    torso = body
    body = smin(body, legs, 0.08)
    neck = cone(p, *NECK, 0.300, 0.205)
    body = smin(body, neck, 0.14)
    head = union([
        blob(p, (0.80, 0, 1.76), (0.245, 0.230, 0.205), 2.5),
        cone(p, (0.94, 0, 1.70), (1.19, 0, 1.645), 0.158, 0.122),
        blob(m, (0.82, 0.15, 1.67), (0.18, 0.12, 0.15), 2.4),
        cone(p, (0.86, 0, 1.585), (1.15, 0, 1.545), 0.120, 0.085),
    ], 0.07)
    head = smin(head, blob(p, (1.285, 0, 1.700), (0.062, 0.075, 0.050), 2.3), 0.02)
    # Bouche : un simple trait, legerement remonte
    mouth = np.maximum(np.abs(Z - F(1.590) - F(0.10) * np.maximum(F(1.02) - X, 0)) - F(0.010), F(0.90) - X)
    head = smax(head, -np.maximum(mouth, -(head + F(0.030))), 0.012)
    head = smin(head, blob(m, (0.930, 0.118, 1.868), (0.115, 0.078, 0.038), 2.3, 'y', 16), 0.03)
    head = smax(head, -sphere(m, (EYE[0] + 0.02, EYE[1] + 0.02, EYE[2]), 0.060), 0.02)
    ear = ellipsoid(m, (0.68, 0.235, 2.015), (0.060, 0.140, 0.165), 'x', -30)
    ear = smax(ear, -ellipsoid(m, (0.735, 0.240, 2.025), (0.060, 0.104, 0.128), 'x', -30), 0.015)
    head = smin(head, ear, 0.05)
    tail = chain(p, *smooth(TAIL, [0.060, 0.070, 0.100, 0.020], 4), 0.02)
    sp = [(0.90, 0, 1.97), (0.66, 0, 1.98), (0.42, 0, 1.76), (0.14, 0, 1.52), (-0.18, 0, 1.33), (-0.48, 0, 1.17)]
    crest, s = chain(p, *smooth(sp, [0.030, 0.105, 0.135, 0.125, 0.085, 0.020], 4), 0.02, True)
    crest = np.maximum(crest - F(0.060) * np.abs(np.sin(s * F(np.pi / 0.17) + X * F(2))), np.abs(Y) - F(0.060))
    return dict(body=body, legs=legs, head=head, tail=tail, crest=crest, torso=torso, neck=neck, fore=fore, hind=hind, ear=ear)


def skin(g, detail=True):
    X, Y, Z = g.p(False)
    q = parts(g)
    d = smin(smin(q['body'], q['head'], 0.08), q['tail'], 0.05)
    d = smin(d, q['crest'], 0.030)
    if detail:
        d = d + F(0.005) * fbm(X * 9, Y * 9, Z * 5, 3, 4)
    return smax(d, F(0.004) - Z, 0.02)


def armor(g):
    """Un harnais de poitrine et des bracelets : la tenue de l'arbitre, sans couleur de camp."""
    X, Y, Z = g.p(False)
    q = parts(g)
    n = np.array((0.80, 0, 0.60), F)
    pl = (X - F(0.36)) * n[0] + (Z - F(1.30)) * n[2]
    yoke = shell(q['body'], 0.040, np.abs(pl) - F(0.075), 0.02)
    yoke = smax(yoke, -np.maximum(np.abs(pl) - F(0.020), -(q['body'] - F(0.020))), 0.006)
    cuff = shell(q['legs'], 0.026, np.abs(Z - F(0.26)) - F(0.050), 0.012)
    return np.minimum(yoke, cuff)


def grid(h):
    return Grid((-1.24, -0.52, -0.03), (1.44, 0.52, 2.32), h)


def weights(a):
    g = Pts(a)
    q = parts(g)
    X, Y, Z = g.p()
    m = g.p(True)
    side = {'L': (Y > 0).astype(F), 'R': (Y <= 0).astype(F)}
    hp, ch = step(-0.12, -0.58, X), step(-0.15, 0.22, X)
    out = [(q['torso'], {'hips': hp, 'chest': ch, 'body': np.clip(1 - hp - ch, 0, 1)})]
    k = split(along(g.p(), NECK)[1] * 3, 3, 0.5)
    out.append((q['neck'], {'chest': k[:, 0], 'neck': k[:, 1], 'head': k[:, 2]}))
    out.append((q['head'], {'head': np.ones_like(X)}))
    k = split(along(g.p(), TAIL)[1] * 2 / 3, 2, 0.4)
    out.append((q['tail'], {f'tail{i + 1}': k[:, i] for i in range(2)}))
    for s, f in side.items():
        far = (F(1) - f) * F(9)
        out.append((q['ear'] + far, {'ear1' + s: np.ones_like(X)}))
        for tag, L, d in (('F', FORE, q['fore']), ('H', HIND, q['hind'])):
            k = split(along(m, L)[1], 3, 0.32)
            out.append((d + far, {f'{tag}{i + 1}{s}': k[:, i] for i in range(3)}))
    return blend(out, 0.035)


def glow(a, part):
    g = Pts(a)
    X, Y, Z = g.p()
    k = np.zeros_like(X)
    if part == 'armor':
        n = np.array((0.80, 0, 0.60), F)
        k = (1 - step(0.012, 0.022, np.abs((X - 0.36) * n[0] + (Z - 1.30) * n[2]))) * (Z > 0.7)
    return k, np.zeros_like(X)


def paint(a, n, part, cav):
    g = Pts(a)
    X, Y, Z = g.p()
    m = g.p(True)
    mix = lambda A, B, t: A + (B - A) * np.clip(t, 0, 1)[:, None]
    N1, N2 = fbm(X * 3, Y * 3, Z * 3, 4, 81), fbm(X * 14, Y * 14, Z * 14, 3, 97)
    if part == 'armor':
        c = mix(np.tile(srgb('#2A2C2C'), (len(X), 1)), srgb('#4A4B48'), 0.5 + N1)
        edge = np.clip(cav * 3.0 - 0.2, 0, 1)
        c = mix(c, srgb('#E6D9B8'), edge * 0.8)
        return c, np.clip(0.40 + 0.15 * N2, 0.2, 1), np.full_like(X, 0.9)
    q = parts(g)
    c = mix(np.tile(srgb('#A9834F'), (len(X), 1)), srgb('#CDAA74'), 0.5 + 0.6 * n[:, 2] + 0.6 * N1)
    c = mix(c, srgb('#E3CFA6'), np.clip(-n[:, 2] * 0.9 + 0.1, 0, 0.8) * step(1.5, 0.9, Z))
    # Taches irregulieres sur les flancs, la croupe et le haut des pattes
    f1, gap, idv = cells(X * 7.0 + N1 * 0.6, Y * 7.0, Z * 7.0 + N1 * 0.5, 14)
    on = step(0.34, 0.50, Z) * step(1.62, 1.36, Z) * (q['head'] > 0.04) * step(0.75, 0.2, n[:, 2])
    c = mix(c, srgb('#4A2F20'), (1 - step(0.24, 0.33, f1 + 0.10 * idv)) * on * 0.88)
    c = mix(c, srgb('#3A2720'), step(0.36, 0.06, Z + 0.08 * N1) * 0.85)
    c = mix(c, srgb('#33221C'), step(0.98, 1.16, X + 0.06 * N1) * (Z > 1.4) * 0.92)
    c = mix(c, srgb('#120D0C'), (X > 1.235) * (Z > 1.655))
    c = mix(c, srgb('#4B3226'), (q['crest'] < 0.012) * 0.88)
    c = mix(c, srgb('#3B2820'), step(0.72, 0.46, Z) * (q['tail'] < 0.02) * 0.9)
    c = mix(c, srgb('#33221C'), (q['ear'] < 0.012) * 0.55)
    c = mix(c, srgb('#DDB79A'), (ellipsoid(m, (0.735, 0.240, 2.025), (0.066, 0.106, 0.130), 'x', -30) < 0.004) * 0.9)
    ds = np.sqrt((X - EYE[0]) ** 2 + (g.S - EYE[1]) ** 2 + (Z - EYE[2]) ** 2)
    c = mix(c, srgb('#1B1210'), 1 - step(0.055, 0.105, ds))
    c = mix(c, srgb('#1B1210'), np.clip(-cav * 2.4, 0, 0.75))
    c = mix(c, srgb('#F0DDB4'), np.clip(cav * 1.8 - 0.12, 0, 0.30))
    return c, np.clip(0.84 + 0.1 * N2, 0.5, 1), np.zeros_like(X)

"""Vonkoro : berge de la Volta Noire en fin de saison seche. Savane doree a gauche, fleuve a droite."""
from env import *

SKY = 'vonkoro'
SUN = direction(-142, 47)
SUN_COL = C('#FFE2B4') * 5.0
AMB = 0.92
WATER_TINT = (0.10, 0.16, 0.13)

NEAR = path([(-3.4, 16), (-3.2, 9), (-2.0, 3), (0.2, -3), (3.2, -9), (6.6, -16), (7.6, -23), (3.4, -32), (-7, -41), (-21, -52), (-44, -66), (-90, -84)], 60)
FAR = path([(120, -30), (74, -36), (44, -41), (24, -47), (8, -55), (-6, -66), (-20, -82), (-34, -110)], 50)


def height(x, z):
    x, z = np.asarray(x, F), np.asarray(z, F)
    a = polyline_side(x, z, NEAR)
    b = -polyline_side(x, z, FAR[::-1]) * -1
    y0 = np.zeros_like(x)
    n = fbm(x * 0.16, y0, z * 0.16, 4, 2)
    big = fbm(x * 0.035, y0, z * 0.035, 3, 9)
    land = 0.62 * step(-0.6, 3.4, a) + 0.30 * n * step(0.5, 5, a) + step(6, 34, a) * (1.1 + 2.4 * big) + step(24, 70, a) * 3.0
    left = np.where(a > -0.6, WATER - 0.05 + land, WATER + 0.55 * np.maximum(a, -4) * 0.5)
    # Assise de la plateforme
    d = np.sqrt((np.maximum(np.abs(x) - 7.5, 0)) ** 2 + (np.maximum(np.abs(z) - 1.6, 0)) ** 2)
    left = np.where(a > -0.6, left * step(0.4, 4.5, d) + np.minimum(left, -0.62) * (1 - step(0.4, 4.5, d)), left)
    far = np.where(b > -1, WATER - 0.1 + 1.5 * step(-1, 6, b) + step(6, 40, b) * (3.5 + 3 * big), WATER - 1.4)
    return np.maximum(left, far)


GOLD, STRAW, OLIVE, LAT, LAT2, WET = C('#C9A758'), C('#E2CB8C'), C('#7F8A3E'), C('#B9623A'), C('#D58D58'), C('#5F3A26')


def ground_color(x, y, z):
    a = np.maximum(polyline_side(x, z, NEAR), 0)
    n = fbm(x * 0.22, 0 * x, z * 0.22, 4, 5)
    m = fbm(x * 0.9, 0 * x, z * 0.9, 3, 21)
    g = mix(GOLD, STRAW, np.clip(0.5 + n * 1.4, 0, 1))
    g = mix(g, np.broadcast_to(OLIVE, g.shape), step(0.05, 0.55, fbm(x * 0.08, 0 * x, z * 0.08, 3, 31) + 0.25 * m)[:] * 0.65)
    lat = mix(LAT, LAT2, np.clip(0.5 + m, 0, 1))
    trail = np.exp(-((a - 2.2 - 1.6 * n) / 1.5) ** 2) * step(-60, 2, z)
    g = mix(g, lat, np.clip(trail * 1.2 + step(0.18, 0.5, m + n * 0.5) * 0.35, 0, 1))
    g = mix(g, np.broadcast_to(WET, g.shape), step(WATER + 0.34, WATER + 0.02, y))
    far = -polyline_side(x, z, FAR[::-1]) * -1
    return mix(g, np.broadcast_to(C('#7C8A46'), g.shape), step(0, 5, far) * 0.75)


def termite(h, seed):
    """Termitiere cathedrale : contreforts et tourelles."""
    r = np.random.default_rng(seed)
    out = []
    for i in range(6 if h > 1.6 else 3):
        a = i * 2.4 + r.uniform(0, 0.8)
        k = 1.0 if i == 0 else r.uniform(0.42, 0.78)
        d = 0 if i == 0 else h * r.uniform(0.13, 0.24)
        hh = h * k
        t = np.linspace(0, 1, 9)
        rad = hh * (0.30 * (1 - t) ** 0.85 + 0.055) * (1 + 0.16 * np.sin(t * 17 + i))
        rad[-1] *= 0.35
        g = lathe(np.column_stack([rad, t * hh]), 9, s=60)
        lean = r.uniform(-0.10, 0.10, 2)
        g.v[:, 0] += d * np.cos(a) + g.v[:, 1] * lean[0]
        g.v[:, 2] += d * np.sin(a) + g.v[:, 1] * lean[1]
        q = noise(*(g.v * 3.1 + seed).T, seed + i)
        g.v[:, [0, 2]] *= (1 + 0.14 * q)[:, None]
        g.paint(lambda x, y, z: mix(C('#8C4526'), C('#D08B57'), np.clip(0.35 + q * 0.6 + y / h * 0.3, 0, 1)))
        out.append(g)
    return merge(out)


BARK, BARK2 = C('#4A3526'), C('#8A6B4C')
LEAF = [C('#4E6B24'), C('#6F8630'), C('#93A03F')]


def tree(h, spread, seed, leaves=True, level=2, lobes=11):
    """Karite : tronc court, branches ouvertes, couronne en masses."""
    r = np.random.default_rng(seed)
    out, crown = [], []
    fork = h * r.uniform(0.28, 0.36)
    sway = r.uniform(-0.3, 0.3, 2)
    base = np.array([(0, -0.4, 0), (sway[0] * 0.3, fork * 0.5, sway[1] * 0.3), (sway[0], fork, sway[1])], F)
    out.append(tube(path(base, 5), np.linspace(h * 0.060, h * 0.040, 5), 7, s=70).paint(lambda x, y, z: mix(BARK, BARK2, np.clip(0.4 + noise(x * 6, y * 2, z * 6, 1) * 0.6, 0, 1))))
    for i in range(lobes):
        a = i * 2.39996 + r.uniform(-0.2, 0.2)
        q = np.sqrt((i + 0.4) / lobes)
        p = np.array((np.cos(a) * q * spread, h * (0.88 - 0.30 * q ** 2) + r.uniform(-0.05, 0.05) * h, np.sin(a) * q * spread * 0.9), F)
        rad = spread * (0.50 - 0.13 * q) * r.uniform(0.88, 1.12)
        if i % 2 == 0 and level > 1:
            m = (base[-1] + p) / 2 + np.array((0, -0.06 * h, 0), F)
            out.append(tube(path([base[-1], m, p], 4), np.linspace(h * 0.026, h * 0.008, 4), 4, c=BARK, cap=False, s=70))
        g = clump((rad, rad * 0.62, rad), seed * 13 + i, level, 0.20, s=180)
        k = r.uniform(0, 1)
        g.paint(lambda x, y, z: mix(mix(LEAF[0], LEAF[1], k), LEAF[2], np.clip(0.42 * y / rad + 0.30 + 0.5 * noise(x * 3, y * 3, z * 3, i), 0, 1)))
        g.w = np.full(len(g.v), 0.10 + 0.10 * q, F)
        crown.append(g.at(*p))
        if leaves:
            v, _ = ico(1)
            v = np.concatenate([v, ico(2)[0]])
            for d in v[r.permutation(len(v))[:46]]:
                if d[1] < -0.45:
                    continue
                L = rad * r.uniform(0.20, 0.32)
                b = blade(L, L * 0.26, 0.5, 2, 0.2, c=mix(mix(LEAF[0], LEAF[1], k), LEAF[2], np.clip(0.30 + 0.42 * d[1] + r.uniform(-0.12, 0.12), 0, 1)))
                b.w = b.w * 0.25 + 0.15
                b.rot('x', r.uniform(-50, 50)).rot('z', np.rad2deg(np.arcsin(np.clip(d[1], -1, 1))) + r.uniform(-15, 25)).rot('y', -np.rad2deg(np.arctan2(d[2], d[0])) + r.uniform(-20, 20))
                crown.append(b.at(*(p + d * (rad * 0.93, rad * 0.58, rad * 0.93))))
    return merge(out), crown


def ronier(h, seed, fans=38):
    """Palmier ronier : fut droit renfle, boule de palmes en eventail."""
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, 8)
    lean = r.uniform(-0.035, 0.035, 2) * h
    pts = np.column_stack([lean[0] * t ** 2, h * t - 0.3, lean[1] * t ** 2])
    trunk = tube(pts, 0.020 * h * (1 - 0.35 * t + 0.30 * np.exp(-((t - 0.62) / 0.16) ** 2)), 7, s=70)
    trunk.paint(lambda x, y, z: mix(C('#5C5146'), C('#A29382'), np.clip(0.5 + 0.4 * np.sin(y * 4), 0, 1)))
    out = []
    for i in range(fans):
        y = 1 - (i + 0.5) / fans * 1.55
        a = i * 2.39996
        q = np.sqrt(max(1 - y * y, 0))
        d = np.array((np.cos(a) * q, y, np.sin(a) * q), F)
        R = h * r.uniform(0.095, 0.115)
        n = 9
        ang = np.linspace(-1.15, 1.15, n)
        v = [(0, 0, 0)] + [(np.cos(b) * R * (1 if j % 2 == 0 else 0.72), -0.16 * R * (b * b), np.sin(b) * R * (1 if j % 2 == 0 else 0.72)) for j, b in enumerate(ang)]
        f = [(0, j + 2, j + 1) for j in range(n - 1)]
        g = Geo(np.array(v, F) + (R * 0.5, 0, 0), f, s=60, thin=True, c=mix(C('#54692C'), C('#9AA24C'), np.clip(0.5 + 0.5 * y + r.uniform(-0.2, 0.2), 0, 1)))
        g.w = np.array([0.25] + [0.5] * n, F)
        g.rot('z', np.rad2deg(np.arcsin(np.clip(y, -1, 1))) - 14).rot('y', -np.rad2deg(a))
        out.append(g.at(*(pts[-1] + (0, 0.1, 0))))
    return trunk, out


def pylon(h, seed):
    """Mat de la competition : roseau de metal, nervure lumineuse."""
    t = np.linspace(0, 1, 12)
    P = np.column_stack([0.13 * h * t ** 2.4, h * t, 0 * t])
    m = tube(P, 0.085 * (1 - 0.72 * t) + 0.012, 6, c=C('#23282A'), s=60)
    l = tube(P[4:] + (0.0, 0, 0.075) * (1 - 0.6 * t[4:, None]), 0.022, 4, c=C('#FFF0CC') * 1.6, e=1.0, s=60)
    foot = lathe([(0.34, -0.3), (0.34, 0.05), (0.22, 0.14), (0.10, 0.18)], 8, c=C('#30363A'), s=30)
    return merge([m, l, foot])


def buoy():
    a = lathe([(0.05, -0.16), (0.40, -0.10), (0.46, 0.02), (0.40, 0.11), (0.20, 0.15)], 14, c=C('#262C2E'), s=35)
    b = lathe([(0.455, 0.035), (0.475, 0.055), (0.45, 0.075)], 14, c=C('#FFF0CC') * 1.7, e=1.0, s=60)
    c = lathe([(0.20, 0.15), (0.13, 0.30), (0.0, 0.34)], 10, c=C('#E9E2D2'), s=50)
    return merge([a, b, c])


def build():
    r = np.random.default_rng(11)
    xs = axis(-150, 150, 0.55, 6.0, -15, 12)
    zs = axis(-170, 9, 0.55, 5.0, -24, 7)
    ground = terrain(height, ground_color, xs, zs, hole=lambda x, z: (np.abs(x) < 6.6) & (np.abs(z) < 0.9))
    H = lambda x, z: float(height(np.array([x], F), np.array([z], F))[0])
    st, lf = [], []
    # Termitieres
    for x, z, h, s in [(-9.4, -13.5, 2.9, 1), (-7.9, -14.6, 1.5, 2), (-17.6, -15.5, 3.5, 3), (-3.6, -20.5, 2.3, 4), (-13.0, -27.0, 3.2, 5), (-25, -31, 3.4, 6), (0.6, -28.5, 1.6, 8)]:
        st.append(termite(h, s).rot('y', s * 47).at(x, H(x, z) - 0.12, z))
    # Blocs de granite au bord de l'eau
    for i, (x, z, k) in enumerate([(3.4, -8.2, 0.75), (4.5, -9.6, 1.15), (3.1, -10.4, 0.55), (8.3, -17.6, 1.25), (9.7, -19.2, 0.75), (7.1, -16.2, 0.6), (9.4, -24.4, 1.5), (-0.3, -5.4, 0.42), (0.8, -5.9, 0.6), (13.6, -27.5, 0.9),
                                     (15.2, -28.8, 1.6), (-4.4, 5.6, 0.35), (-3.6, 6.4, 0.5), (-12.5, -9.5, 0.7), (-11.6, -10.3, 0.45), (28, -44, 2.4), (31, -45, 1.6), (17, -50, 1.8)]):
        g = rock((k, k * 0.8, k * 0.85), i + 3, 2 if k < 1 else 3, 0.42, 0.72, s=48)
        q = noise(*(g.v * 3.5).T, i)
        g.paint(lambda x, y, z: mix(C('#6E645F'), C('#B9AAA0'), np.clip(0.45 + 0.5 * q + 0.35 * y / k, 0, 1)))
        st.append(g.rot('y', i * 71).at(x, max(H(x, z), WATER - 0.1) + k * 0.18, z))
    # Arbres
    for x, z, h, sp, s, lv in [(-18.5, -20, 7.4, 3.9, 3, 2), (-30, -34, 8.0, 4.2, 5, 2), (-9.5, -38, 7.0, 3.6, 8, 2), (-46, -46, 9, 5, 9, 1), (-24, -58, 8.5, 4.4, 12, 1), (-60, -62, 9, 5, 15, 1), (-38, -72, 9, 5, 16, 1), (-14, -52, 7, 3.6, 18, 1)]:
        a, b = tree(h, sp, s, leaves=lv > 1, level=lv, lobes=11 if lv > 1 else 8)
        y = H(x, z)
        st.append(a.at(x, y, z))
        lf += [g.at(x, y, z) for g in b]
    # Roniers
    for x, z, h, s in [(-13.4, -33, 13.5, 1), (-15.6, -36, 11.5, 2), (-4.6, -45, 13, 3), (-26, -44, 15, 4), (12.5, -58, 15, 5), (15.5, -61, 13, 6), (33, -52, 15, 7), (47, -50, 13, 8), (-33, -66, 15, 9)]:
        a, b = ronier(h, s)
        y = H(x, z)
        st.append(a.rot('y', s * 60).at(x, y, z))
        lf += [g.rot('y', s * 60).at(x, y, z) for g in b]
    # Foret-galerie de l'autre rive
    tones = (C('#33502A'), C('#55702E'), C('#93A047'))
    bank = path(FAR[6:46], 120)
    gh = lambda x, z: np.maximum(height(x, z), WATER)
    lf.append(canopy(bank + (0, -2.6), gh, 6.4, 2.4, 2.5, 3, tones, 0.80))
    lf.append(canopy(bank + (1.5, -7.5), gh, 9.6, 3.0, 3.1, 8, tones, 1.05))
    # Bosquets lointains de la savane
    for i, (x, z, k, h) in enumerate([(-52, -78, 13, 5.5), (-84, -92, 16, 6.5), (-28, -88, 10, 5), (-112, -70, 15, 7)]):
        lf.append(canopy(path([(x - k, z + 2), (x, z + 3), (x + k, z)], 20), gh, h, 2.6, 2.7, 20 + i, tones, 1.2))
    # Domes granitiques et lignes de relief
    for i, (x, z, a, b) in enumerate([(-86, -300, 40, 25), (-38, -330, 30, 17), (-150, -290, 52, 22), (70, -330, 36, 20), (118, -310, 44, 28), (-6, -360, 26, 12), (178, -290, 40, 20), (-210, -270, 46, 24)]):
        g = rock((a, b, a * 0.6), i + 40, 4, 0.16, 1.0, s=180)
        q = noise(*(g.v * 0.06).T, i)
        g.paint(lambda x, y, z: mix(C('#6B7B45'), C('#A58F80'), np.clip(step(0.25, 0.7, y / b) + q * 0.7, 0, 1)))
        st.append(g.at(x, -2, z))
    ridge = sheet(np.stack([np.stack([np.linspace(-330, 330, 90), y, z], -1) for y, z in (
        (np.full(90, -3.0), np.full(90, -255.0)), (3 + 3.4 * fbm(np.linspace(0, 13, 90), np.zeros(90), np.zeros(90), 4, 3), np.full(90, -275.0)))])[::-1], c=C('#6F7F4E'), s=180)
    st.append(ridge)
    # Mobilier de la competition
    for x, z, h, a in [(-10.6, -7.2, 5.4, 200), (12.4, -9.5, 5.4, 20), (-1.8, -12.5, 4.2, 180)]:
        st.append(pylon(h, 1).rot('y', a).at(x, max(H(x, z), WATER - 0.2), z))
    hull = box(17.5, 0.95, 4.9).at(0, WATER, 0)
    keep = lambda x, z: (height(x, z) > WATER + 0.10) * (0.25 + 0.75 * step(-0.15, 0.35, fbm(x * 0.28, 0 * x, z * 0.28, 3, 5))) * (1 - np.exp(-((polyline_side(x, z, NEAR) - 2.4) / 1.2) ** 2) * 0.8) * ((np.abs(x) > 8.6) | (np.abs(z) > 3.0))
    a = scatter(1500, (-24, 9, -26, 6.5), keep, 0.0, 5)
    b = scatter(900, (-60, 10, -62, -26), keep, 0.0, 6)
    front = lambda x, z: (height(x, z) > WATER + 0.04) * (0.35 + 0.65 * step(-0.2, 0.2, fbm(x * 0.7, 0 * x, z * 0.7, 2, 15)))
    c = scatter(230, (-9.5, -1.6, 2.95, 5.6), front, 0.0, 9)
    return dict(ground=ground, solid=st, leaf=lf, shadow=[hull], tufts=(np.vstack([a, c]), b), H=height)


def tuft_color(P, r):
    k = np.clip(0.5 + fbm(P[:, 0] * 0.3, 0 * P[:, 0], P[:, 2] * 0.3, 3, 8) * 1.3 + r.uniform(-0.25, 0.25, len(P)), 0, 1)
    return mix(mix(C('#A98B3C'), C('#E6D08E'), k), np.broadcast_to(C('#8E9A48'), (len(P), 3)), (r.random(len(P)) < 0.25) * 0.7)

"""Grand-Bassam : front de lagune au soleil couchant. Plage et maisons a arcades a gauche, lagune et soleil a droite."""
from props import *

SKY = 'bassam'
SUN = direction(64, 21)
SUN_COL = C('#FFB070') * 6.4
AMB = 1.0
FILL = (direction(200, 32), C('#B7A3E0') * 1.5)
WATER_TINT = (0.16, 0.13, 0.12)

NEAR = path([(-5.2, 16), (-4.9, 9), (-4.0, 4), (-3.2, -2), (-2.6, -7), (-1.6, -13), (0.6, -20), (4.2, -28), (9.0, -37), (13.5, -45), (18.5, -53), (17.0, -60), (4, -68), (-24, -80), (-60, -92), (-110, -110)], 80)
FAR = path([(150, -70), (100, -84), (66, -96), (44, -108), (26, -126), (10, -150)], 50)
# Ligne des facades : de A vers le fond, tournee vers la lagune et la camera
A, D, N, TURN = np.array((-19.4, -12.6), F), np.array((0.6, -0.8), F), np.array((0.8, 0.6), F), 53.13
QUAY = 0.42


def row(s, off=0.0):
    """Point du front bati a l'abscisse s, avance de off vers l'eau."""
    p = A + D * s + N * off
    return float(p[0]), float(p[1])


def height(x, z):
    x, z = np.asarray(x, F), np.asarray(z, F)
    a = polyline_side(x, z, NEAR)
    b = polyline_side(x, z, FAR[::-1])
    y0 = np.zeros_like(x)
    n = fbm(x * 0.20, y0, z * 0.20, 4, 2)
    big = fbm(x * 0.05, y0, z * 0.05, 3, 9)
    land = 0.80 * step(-0.6, 6.5, a) + 0.16 * n * step(1.0, 6, a) + step(10, 60, a) * (0.5 + 0.9 * big)
    left = np.where(a > -0.6, WATER - 0.05 + land, WATER + 0.45 * np.maximum(a, -5) * 0.5)
    d = np.sqrt((np.maximum(np.abs(x) - 7.5, 0)) ** 2 + (np.maximum(np.abs(z) - 1.6, 0)) ** 2)
    left = np.where(a > -0.6, left * step(0.4, 4.5, d) + np.minimum(left, -0.62) * (1 - step(0.4, 4.5, d)), left)
    far = np.where(b > -1, WATER - 0.1 + 1.1 * step(-1, 5, b) + step(8, 50, b) * (1.2 + 1.5 * big), WATER - 1.4)
    return np.maximum(left, far)


SAND, SAND2, WET, SHELL, SOIL = C('#D9B27E'), C('#F2D9A8'), C('#8A6446'), C('#FBEFD6'), C('#A97B52')


def ground_color(x, y, z):
    a = np.maximum(polyline_side(x, z, NEAR), 0)
    n = fbm(x * 0.25, 0 * x, z * 0.25, 4, 5)
    m = fbm(x * 1.1, 0 * x, z * 1.1, 3, 21)
    g = mix(SAND, SAND2, np.clip(0.5 + n * 1.3 + m * 0.4, 0, 1))
    # Laisse de mer : une ligne de coquillages, puis le sable mouille
    line = np.exp(-((a - 2.6 - 1.2 * n) / 0.35) ** 2)
    g = mix(g, np.broadcast_to(SHELL, g.shape), line * np.clip(m * 2.2, 0, 1) * 0.8)
    g = mix(g, np.broadcast_to(SOIL, g.shape), step(9, 20, a) * 0.55)
    g = mix(g, np.broadcast_to(C('#7F8A46'), g.shape), step(0.05, 0.4, fbm(x * 0.12, 0 * x, z * 0.12, 3, 31)) * step(5, 12, a) * 0.6)
    g = mix(g, np.broadcast_to(WET, g.shape), step(WATER + 0.36, WATER + 0.04, y + n * 0.08))
    far = polyline_side(x, z, FAR[::-1])
    return mix(g, np.broadcast_to(C('#7A7440'), g.shape), step(0, 5, far) * 0.8)


def shelter(seed):
    """Abri de plage : quatre perches, toit de palmes sechees."""
    r = np.random.default_rng(seed)
    g = [tube(np.array([(x, -0.4, z), (x * 0.94, 2.25, z * 0.94)], F), 0.055, 5, c=C('#7A5C40')) for x in (-1.25, 1.25) for z in (-1.05, 1.05)]
    n = 26
    for rr, y0, y1 in [(2.15, 1.85, 2.72), (1.45, 2.42, 3.22), (0.80, 2.98, 3.62)]:
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        lo = np.stack([np.cos(a) * rr * (1 + r.uniform(-0.06, 0.06, n)), y0 + r.uniform(-0.10, 0.06, n), np.sin(a) * rr * 0.86], 1)
        hi = np.stack([np.cos(a) * rr * 0.30, np.full(n, y1), np.sin(a) * rr * 0.26], 1)
        q = sheet(np.stack([lo, hi], 1)[::-1].astype(F), close_u=True, s=25)
        q.c = (mix(C('#8F6B3C'), C('#D9B878'), np.repeat(r.random(n), 2)) * np.tile([0.85, 1.1], n)[:, None]).astype(F)
        g.append(q)
    return merge(g)


def bridge():
    """Pont bas a arches surbaissees, avec ses reverberes."""
    g, lamps = [], []
    span, n, seg = 8.6, 11, 7
    a = np.linspace(-1, 1, seg + 1)
    for i in range(n):
        x0 = i * span
        x = x0 + a * (span / 2 - 0.45)
        y = 0.55 + 1.30 * np.sqrt(np.clip(1 - (a * 0.96) ** 2, 0, 1))
        for z, sd in ((1.5, 1), (-1.5, -1)):
            P = np.stack([np.column_stack([x, y, np.full(seg + 1, z)]), np.column_stack([x, np.full(seg + 1, 2.45), np.full(seg + 1, z)])], 1)
            g.append(sheet(P[::sd], c=C('#CDB59A'), s=30))
        g.append(sheet(np.stack([np.column_stack([x, y, np.full(seg + 1, -1.5)]), np.column_stack([x, y, np.full(seg + 1, 1.5)])], 1), c=C('#9C8169'), s=60))
        g.append(box(0.95, 3.7, 3.3, div=2, c=C('#BFA388')).at(x0 + span / 2, -1.25))
        g.append(box(0.5, 0.35, 3.5, c=C('#E5D3B8')).at(x0 + span / 2, 2.45))
        if i % 2 == 0:
            q, h = lantern(2.4)
            g.append(q.at(x0 + span / 2, 2.7, 1.5))
            lamps.append(((x0 + span / 2, 2.6 + h, 1.7), C('#FFC27A') * 3.0, 6.0))
    L = n * span
    g.append(box(L, 0.24, 3.4, c=C('#DCC6A6')).at(L / 2 - span / 2, 2.42))
    for z in (-1.6, 1.6):
        g.append(box(L, 0.10, 0.12, c=C('#EFE1C8')).at(L / 2 - span / 2, 3.28, z))
        for x in np.arange(-span / 2, L - span / 2, 0.72):
            g.append(face((x - 0.05, 2.66, z), (0.10, 0, 0), (0, 0.62, 0), c=C('#EFE1C8')))
    return merge(g), lamps


def lighthouse():
    """Petit phare de la passe."""
    W, O = C('#F4EAD8'), C('#C8603A')
    t = lathe([(1.75, -0.5), (1.55, 0.4), (1.35, 3.4), (1.22, 5.6), (1.10, 7.6), (1.04, 8.6)], 12, s=60)
    t.paint(lambda x, y, z: np.where(((y > 3.0) & (y < 6.0))[:, None], O, W) * (0.94 + 0.12 * noise(x * 2, y * 2, z * 2, 4))[:, None])
    g = [t, lathe([(1.04, 8.6), (1.62, 8.85), (1.62, 9.02)], 12, c=W * 0.9, s=30), lathe([(1.62, 9.02), (0.0, 9.03)], 12, c=W * 0.7, s=30), lathe([(1.58, 9.0), (1.58, 9.75)], 12, c=O, s=60, thin=True),
         lathe([(0.72, 9.0), (0.72, 10.5)], 10, c=C('#FFE0A0') * 1.9, e=1.0, s=60), lathe([(1.0, 10.5), (0.62, 11.15), (0.0, 11.5)], 10, c=O, s=30)]
    for i in range(5):
        a = i * 1.257 + 0.4
        g.append(box(0.07, 1.5, 0.07, c=C('#2E3436')).at(np.cos(a) * 0.76, 9.0, np.sin(a) * 0.76))
    g.append(face((-0.45, 0.4, 1.56), (0.9, 0, 0), (0, 1.9, -0.08), c=C('#3E5C66')))
    return merge(g)


def jetty(L):
    """Ponton de bois sur pilotis, le long de +x."""
    r = np.random.default_rng(4)
    g = []
    for x in np.arange(0, L, 0.30):
        g.append(box(0.27, 0.06, 1.5 + r.uniform(-0.08, 0.08), c=mix(C('#7E5C42'), C('#B48E68'), r.random())).rot('y', r.uniform(-1.5, 1.5)).at(x, 0.30 + r.uniform(-0.012, 0.012)))
    for x in np.arange(0.2, L, 2.2):
        for z in (-0.68, 0.68):
            g.append(tube(np.array([(x, -1.4, z), (x + r.uniform(-0.05, 0.05), 0.72 + r.uniform(-0.1, 0.12), z)], F), 0.075, 6, c=C('#5E4534')))
    return merge(g)


HOUSES = [
    # abscisse du centre, travees, enduit, volets, proportions
    (4.6, 5, '#E9CF9C', '#2F6F78', dict(roof_h=2.1)),
    (14.6, 4, '#DB9F86', '#4C6E58', dict(g=3.0, f=2.5, roof_h=1.8, tiles=(C('#7C4A38'), C('#B4775A')))),
    (24.8, 6, '#EFE4CC', '#8A4432', dict(g=3.35, f=2.9, roof_h=2.3)),
    (35.4, 4, '#D9B56E', '#355F7A', dict(g=3.0, f=2.6, roof_h=1.9)),
    (44.2, 4, '#C9D0BE', '#3F6B5C', dict(g=3.1, f=2.6, roof_h=2.0, tiles=(C('#7C4A38'), C('#B4775A')))),
]


def build():
    xs = axis(-150, 170, 0.60, 7.0, -14, 10)
    zs = axis(-190, 9, 0.60, 6.0, -22, 7)
    ground = terrain(height, ground_color, xs, zs, hole=lambda x, z: (np.abs(x) < 6.6) & (np.abs(z) < 0.9))
    H = lambda x, z: float(height(np.array([x], F), np.array([z], F))[0])
    st, lf, lamps = [], [], []
    R = rotation('y', TURN)

    # ── Front bati ──
    for i, (s, bays, wall, shut, kw) in enumerate(HOUSES):
        gs, ls = house(bays, i + 3, wall, shut, lit=0.42, **kw)
        x, z = row(s)
        st += [g.rot('y', TURN).at(x, QUAY, z) for g in gs]
        lamps += [(tuple(R @ np.asarray(p, F) + np.array((x, QUAY, z), F)), c, r) for p, c, r in ls]
    # Promenade : dallage, bordure, marches vers le sable
    L, W = 56.0, 3.7
    slab = [face((-4, QUAY, W), (L, 0, 0), (0, 0, -W - 7.0), 40, 5).paint(lambda x, y, z: mix(C('#B08F70'), C('#D9BC98'), np.clip(0.5 + 0.9 * noise(x * 1.3, 0 * x, z * 1.3, 5), 0, 1))),
            face((-4, QUAY - 1.5, W), (L, 0, 0), (0, 1.5, 0), 40, 2).paint(worn(C('#C2A078'), 8, QUAY - 1.0)), face((-4, QUAY - 1.5, -7.0), (0, 0, W + 7.0), (0, 1.5, 0), 4, 2, c=C('#B8966F')),
            box(L, 0.16, 0.34, c=C('#EAD9B8')).at(L / 2 - 4, QUAY, W - 0.12)]
    for s in (9.6, 29.8):
        for k in range(4):
            slab.append(box(3.0, 0.22, 0.42, c=C('#D8BE98')).at(s, QUAY - 0.22 * (k + 1), W + 0.2 + 0.40 * k))
    x0, z0 = row(0)
    st += [g.rot('y', TURN).at(x0, 0, z0) for g in slab]
    # Reverberes et guirlandes
    tops = []
    for s in np.arange(-1.5, 50, 8.4):
        g, h = lantern(3.5)
        x, z = row(s, 3.35)
        st.append(g.at(x, QUAY, z))
        lamps.append(((x, QUAY + h, z), C('#FFC27A') * 5.5, 8.5))
        tops.append((x, QUAY + h + 0.25, z))
    for a, b in zip(tops, tops[1:]):
        st.append(garland(a, b, 0.75, 9))

    # ── Plage ──
    for x, z, a, L, c in [(-8.4, -8.6, 36, 6.4, ('#8A5A3C', '#3FA3A8', '#F6EBD0')), (-5.6, -13.6, 62, 5.6, ('#F0E2C4', '#E0703A', '#F6EBD0')), (-12.6, -5.4, 15, 5.2, ('#8A5A3C', '#F0BE4E', '#2E6C7A'))]:
        st.append(pirogue(L, *c, seed=int(L * 10)).rot('x', 7).rot('y', a).at(x, H(x, z) + 0.02, z))
    st.append(shelter(2).rot('y', 24).at(-13.2, H(-13.2, -9.8), -9.8))
    jx, jz = 0.4, -20.6
    st.append(jetty(9.6).rot('y', 14).at(jx, WATER + 0.02, jz))
    # Pieux d'amarrage
    for x, z, h in [(9.6, -6.6, 1.3), (12.6, -11.4, 1.5), (6.2, -15.4, 1.1), (15.4, -18.6, 1.6)]:
        st.append(tube(np.array([(x, WATER - 1, z), (x + 0.08, WATER + h, z - 0.05)], F), 0.09, 7, c=C('#5E4534')))
        st.append(lathe([(0.095, WATER + h - 0.28), (0.105, WATER + h - 0.02), (0.0, WATER + h + 0.04)], 7, c=C('#F1E3C2')).at(x + 0.07, 0, z - 0.04))

    # ── Cocotiers ──
    for x, z, h, lean, s, fr, pr in [
        (-13.4, -3.4, 7.4, (3.2, 0.5), 1, 20, 11), (-22.6, -20.5, 12.4, (2.2, -0.8), 2, 16, 8), (-9.6, -17.4, 8.3, (2.9, -0.8), 3, 17, 9), (-4.4, -25.6, 7.2, (0.9, 0.6), 4, 15, 8),
        (1.4, -33.2, 9.4, (2.7, -0.6), 5, 15, 7), (5.6, -40.4, 7.6, (1.4, 0.8), 6, 14, 6), (11.8, -48.6, 10.0, (3.0, 0.2), 7, 13, 6), (-31, -27, 13.2, (1.4, 0.4), 9, 13, 6),
        (-20, -39, 13.0, (2.4, 0.0), 10, 12, 5), (-9, -52, 13.4, (2.8, 0.0), 11, 12, 5)]:
        a, b = coconut(h, lean, s, fr, pr, nuts=s < 5)
        y = H(x, z)
        st += [g.at(x, y, z) for g in a]
        lf += [g.at(x, y, z) for g in b]
    # Liserons de plage : tiges rampantes, feuilles rondes, fleurs mauves
    r = np.random.default_rng(5)
    for x, z, n in [(-6.7, 3.7, 30), (-5.9, 5.4, 26), (-7.4, 5.2, 20), (-10.6, -9.6, 22), (-7.4, -18.6, 18), (-14.8, -4.4, 18)]:
        for k in range(n):
            a, q = r.uniform(0, 2 * np.pi), r.uniform(0.1, 1.0) ** 0.6 * 1.15
            px, pz = x + np.cos(a) * q, z + np.sin(a) * q * 0.75
            R0 = r.uniform(0.075, 0.13)
            fl = r.random() < 0.16
            t = np.linspace(0, 2 * np.pi, 6, endpoint=False)
            v = np.vstack([[0, 0.03, 0], np.column_stack([np.cos(t) * R0, 0.055 + 0.03 * np.cos(2 * t), np.sin(t) * R0 * 0.86])])
            f = [(0, 1 + (j + 1) % 6, 1 + j) for j in range(6)]
            c = C('#C98BC4') if fl else mix(C('#4C7A34'), C('#9DB85A'), r.random())
            g = Geo(v, f, c=c, s=180, thin=True)
            g.rot('x', r.uniform(-22, 22)).rot('z', r.uniform(-22, 22)).rot('y', r.uniform(0, 360))
            lf.append(g.at(px, H(px, pz) + r.uniform(0.02, 0.10), pz))
    # Noix tombees sur le sable
    for x, z, k in [(-5.3, 4.2, 0.15), (-5.7, 4.5, 0.13), (-11.4, -2.9, 0.15), (-9.2, -11.4, 0.14)]:
        v, f = ico(2)
        q = noise(*(v * 4).T, 3)
        st.append(Geo(v * (k, k * 0.86, k), f, c=mix(C('#6B4A30'), C('#A67C52'), np.clip(0.5 + q, 0, 1)), s=180).at(x, H(x, z) + k * 0.6, z))
    # Cocoteraies du fond et de la passe
    r = np.random.default_rng(21)
    for x, z in [(16.4, -55.4), (18.4, -57.2), (8, -62), (3, -65), (-4, -66), (-14, -70), (-22, -74), (-30, -76), (-41, -80), (-52, -84), (-64, -88)]:
        lf.append(far_palm(r.uniform(9, 13), r.uniform(1.0, 3.4), abs(int(x * 7)) % 97, 9).at(x, H(x, z), z))
    fx = FAR[np.argsort(FAR[:, 0])]
    for i in range(34):
        x = 24 + i * 3.4 + r.uniform(-1.4, 1.4)
        k = np.interp(x, fx[:, 0], fx[:, 1]) - r.uniform(2, 9)
        lf.append(far_palm(r.uniform(9, 15), r.uniform(-1.5, 3.0), i + 100, 8).at(x, max(H(x, k), WATER), k))
    tones = (C('#3E4A28'), C('#6A6C34'), C('#A8904A'))
    gh = lambda x, z: np.maximum(height(x, z), WATER)
    lf.append(canopy(path(FAR[2:44], 90) + (0.0, -5.0), gh, 4.6, 2.4, 2.6, 3, tones, 1.35))
    lf.append(canopy(path([(-120, -108), (-70, -98), (-34, -88), (-8, -78), (4, -74)], 40), gh, 6.4, 2.8, 2.8, 5, tones, 1.35))

    # ── Passe : pont, phare ──
    g, ls = bridge()
    at = np.array((25.5, WATER + 0.2, -64.0), F)
    Rb = rotation('y', -9)
    st.append(g.rot('y', -9).at(*at))
    lamps += [(tuple(Rb @ np.asarray(p, F) + at), c, q) for p, c, q in ls]
    st.append(lighthouse().at(14.6, H(14.6, -51.6) - 0.1, -51.6))
    for i, (x, z, k) in enumerate([(17.6, -54.4, 1.0), (18.6, -52.6, 0.7), (16.2, -50.0, 0.8), (-3.9, 5.8, 0.34), (-4.6, 6.6, 0.24), (-3.0, -4.9, 0.4), (-2.2, -5.7, 0.28), (3.6, -26.4, 0.7), (4.6, -27.2, 0.5)]):
        q = rock((k, k * 0.8, k * 0.85), i + 3, 2, 0.42, 0.72, s=48)
        n = noise(*(q.v * 3.5).T, i)
        q.paint(lambda x, y, z: mix(C('#6B5A52'), C('#C0A58E'), np.clip(0.45 + 0.5 * n + 0.35 * y / k, 0, 1)))
        st.append(q.rot('y', i * 71).at(x, max(H(x, z), WATER - 0.1) + k * 0.18, z))

    # ── Competition ──
    for x, z, h, a in [(-10.9, -4.4, 5.2, 200), (12.4, -9.5, 5.4, 20), (-0.6, -10.6, 4.2, 180)]:
        st.append(pylon(h).rot('y', a).at(x, max(H(x, z), WATER - 0.2), z))

    moving = {}
    for i, (x, z, a, L, c) in enumerate([(10.8, -8.0, 158, 6.0, ('#8A5A3C', '#D9543A', '#F6EBD0')), (7.4, -16.6, 20, 5.4, ('#F0E2C4', '#3FA3A8', '#F0BE4E')), (16.8, -19.4, 172, 6.6, ('#8A5A3C', '#F0BE4E', '#F6EBD0')), (9.4, -25.4, -30, 5.0, ('#8A5A3C', '#F6EBD0', '#D9543A'))]):
        moving[f'pirogue{i}'] = dict(geo=[pirogue(L, *c, seed=i + 60).rot('y', a).at(x, WATER - 0.14, z)], at=(x, WATER - 0.14, z), extras=dict(move='bob'))
    sail = pirogue(7.0, '#4A3024', '#F1E3C2', '#C9503A', seed=80, load=False)
    mast = tube(np.array([(0.6, 0.3, 0), (0.75, 5.0, 0)], F), 0.05, 5, c=C('#7A5C40'))
    u = np.linspace(0, 1, 7)
    cloth = np.stack([np.stack([-2.9 + 3.6 * u, np.full(7, 0.95), 0.10 * np.sin(np.pi * u)], 1), np.stack([-1.9 + 2.6 * u, np.full(7, 2.9), 0.55 * np.sin(np.pi * u)], 1), np.stack([-1.6 + 2.35 * u, 4.4 + 0.45 * u, 0.22 * np.sin(np.pi * u)], 1)], 1).astype(F)
    cl = sheet(cloth, s=180, thin=True, c=C('#F3E3C3'))
    cl2 = Geo(cl.v - np.array((0, 0, 0.02), F), cl.f[:, ::-1], c=C('#F3E3C3'), s=180, thin=True)
    moving['voile'] = dict(geo=[g.at(38, WATER - 0.12, -40) for g in (sail, mast, cl, cl2)], at=(38, WATER - 0.12, -40), extras=dict(move='tour', rx=17, rz=6, pace=0.55, start=2.2))

    hull = box(17.5, 0.95, 4.9).at(0, WATER, 0)
    keep = lambda x, z: (height(x, z) > WATER + 0.30) * step(5.5, 9, polyline_side(x, z, NEAR)) * step(-0.05, 0.35, fbm(x * 0.32, 0 * x, z * 0.32, 3, 5)) * ((np.abs(x) > 8.8) | (np.abs(z) > 3.2)) * (((x - A[0]) * N[0] + (z - A[1]) * N[1]) > 4.2)
    a = scatter(420, (-24, 8, -34, 4), keep, 0.0, 5)
    front = lambda x, z: (height(x, z) > WATER + 0.10) * step(-0.05, 0.25, fbm(x * 0.8, 0 * x, z * 0.8, 2, 15))
    c = scatter(64, (-8.4, -5.3, 3.0, 6.4), front, 0.0, 9)
    return dict(ground=ground, solid=st, leaf=lf, shadow=[hull], tufts=(np.vstack([a, c]),), H=height, lamps=lamps, moving=moving)


def tuft_color(P, r):
    k = np.clip(0.5 + fbm(P[:, 0] * 0.3, 0 * P[:, 0], P[:, 2] * 0.3, 3, 8) * 1.3 + r.uniform(-0.25, 0.25, len(P)), 0, 1)
    return mix(C('#6F7F3C'), C('#C8B866'), k)

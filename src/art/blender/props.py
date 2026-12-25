"""Architecture et accessoires partages par les arenes du bord de l'eau. Memes unites et memes axes que env.py."""
from env import *


def face(o, u, v, nu=1, nv=1, **k):
    """Rectangle subdivise : coin o, cotes u et v ; visible du cote u x v."""
    o, u, v = (np.asarray(a, F) for a in (o, u, v))
    i, j = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij')
    return sheet((o + i[..., None] * u + j[..., None] * v).astype(F), **{'s': 30, **k})


def gem(r, **k):
    """Petite ampoule a huit facettes."""
    v = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], F) * r
    f = [(0, 2, 4), (4, 2, 1), (1, 2, 5), (5, 2, 0), (4, 3, 0), (1, 3, 4), (5, 3, 1), (0, 3, 5)]
    return Geo(v, f, **{'s': 180, **k})


def worn(base, seed=0, low=0.0, k=0.16):
    """Enduit use : taches, pied sombre."""
    base = np.asarray(base, F)

    def f(x, y, z):
        n = fbm(x * 0.8 + seed, y * 0.8, z * 0.8, 3, seed)
        m = noise(x * 3.1, y * 2.2, z * 3.1, seed + 9)
        c = base * (1 + n * k * 2 + m * k * 0.5)[:, None]
        return mix(c, base * np.array((0.62, 0.52, 0.44), F), step(low + 0.85, low - 0.1, y + n * 0.5) * 0.7)
    return f


def arcade(bay, H, wide, spring, thick, seg=8):
    """Une travee : pilier, arc en plein cintre et sous-face. Face avant dans le plan z = 0."""
    r = wide / 2
    a = np.linspace(np.pi, 0, seg + 1)
    ax, ay = r * np.cos(a), spring + r * np.sin(a)
    q = bay / 2 - r
    out = [face((-bay / 2, 0, 0), (q, 0, 0), (0, H, 0), 1, 4), face((r, 0, 0), (q, 0, 0), (0, H, 0), 1, 4)]
    P = np.stack([np.column_stack([ax, ay, 0 * ax]), np.column_stack([ax, np.full(seg + 1, H), 0 * ax])], 1)
    out.append(sheet(P, s=30))
    X = np.concatenate([[-r, -r], ax, [r, r]])
    Y = np.concatenate([[0, spring * 0.5], ay, [spring * 0.5, 0]])
    out.append(sheet(np.stack([np.column_stack([X, Y, np.full(len(X), -thick)]), np.column_stack([X, Y, 0 * X])], 1), s=40))
    return merge(out)


def louvre(w, h, c, rows=6):
    """Volet persienne : cadre et lames alternees."""
    c = np.asarray(c, F)
    out = [box(w, h, 0.05, c=c * 0.85)]
    y = np.linspace(0.08, h - 0.08, rows + 1)
    for a, b in zip(y, y[1:]):
        out.append(face((-w / 2 + 0.06, a, 0.075), (w - 0.12, 0, 0), (0, (b - a) * 0.72, -0.045), c=c * 1.25))
    return merge(out)


def hip(w, d, h, rows=7, cols=10, seed=0, tones=(C('#8E3F28'), C('#C4704A'))):
    """Toit a quatre pans, rangs de tuiles en gradins."""
    run = min(w, d) / 2
    lx, lz = w / 2 - run * 0.98, d / 2 - run * 0.98
    out = []
    rg = np.random.default_rng(seed)
    base = np.array([(-w / 2, d / 2), (w / 2, d / 2), (w / 2, -d / 2), (-w / 2, -d / 2)], F)
    top = np.array([(-lx, lz), (lx, lz), (lx, -lz), (-lx, -lz)], F)
    for i in range(4):
        a, b, p, q = base[i], base[(i + 1) % 4], top[i], top[(i + 1) % 4]
        t, y = [], []
        for r in range(rows):
            t += [r / rows, (r + 1) / rows + 0.02]
            y += [r / rows * h + 0.05, (r + 1) / rows * h - 0.005]
        t, y = np.clip(np.asarray(t, F), 0, 1), np.asarray(y, F)
        u = np.linspace(0, 1, cols + 1)
        L = a[None] + (p - a)[None] * t[:, None]
        R = b[None] + (q - b)[None] * t[:, None]
        X = L[None] + (R - L)[None] * u[:, None, None]
        g = sheet(np.concatenate([X[..., :1], np.broadcast_to(y[None, :, None], (cols + 1, len(y), 1)), X[..., 1:]], -1), s=20)
        k = np.repeat(rg.random((cols + 1, rows)), 2, 1).ravel()
        g.c = mix(np.asarray(tones[0], F), np.asarray(tones[1], F), k * 0.8 + 0.1) * (0.86 + 0.2 * np.tile([0.0, 1.0], (cols + 1) * rows))[:, None]
        out.append(g)
    return merge(out)


def house(bays, seed, wall, shut, bay=1.8, g=3.25, f=2.75, depth=6.4, roof_h=2.0, trim='#F3E8D2', lit=0.4, tiles=None):
    """Maison de front d'eau : arcades au rez-de-chaussee, galerie a balustrade a l'etage, volets, toit de tuiles.
    Facade dans le plan z = 0, tournee vers +z ; sol a y = 0."""
    r = np.random.default_rng(seed)
    wall, shut, trim = C(wall), C(shut), C(trim)
    w = bays * bay
    zb = -1.8
    top = g + 0.2 + f
    wl, warm = worn(wall, seed), C('#FFAE58')
    st, lamps = [], []
    # Murs
    st.append(face((-w / 2, 0, zb), (w, 0, 0), (0, g, 0), bays * 2, 4).paint(wl))
    st.append(face((-w / 2, g + 0.2, zb), (w, 0, 0), (0, f, 0), bays * 2, 3).paint(worn(wall * 1.04, seed + 1, g)))
    st.append(face((w / 2, 0, 0), (0, 0, -depth), (0, g, 0), 6, 4).paint(wl))
    st.append(face((w / 2, g, zb), (0, 0, -depth - zb), (0, f + 0.2, 0), 5, 3).paint(worn(wall, seed + 2, g)))
    st.append(face((-w / 2, 0, -depth), (0, 0, depth), (0, g, 0), 6, 4).paint(wl))
    st.append(face((-w / 2, g, -depth), (0, 0, depth + zb), (0, f + 0.2, 0), 5, 3).paint(worn(wall, seed + 2, g)))
    st.append(face((w / 2, 0, -depth), (-w, 0, 0), (0, top, 0), 2, 2, c=wall * 0.8))
    # Plafonds des galeries
    st.append(face((-w / 2, g, zb), (w, 0, 0), (0, 0, -zb), bays, 2, c=trim * 0.75))
    st.append(face((-w / 2 - 0.5, top, -depth - 0.5), (w + 1, 0, 0), (0, 0, depth + 1.0), bays, 4, c=trim * 0.7))
    for i in range(bays):
        x = -w / 2 + bay * (i + 0.5)
        st.append(arcade(bay, g, bay - 0.52, g - 0.35 - (bay - 0.52) / 2, 0.34).at(x).paint(wl))
        # Portes et fenetres
        for y0, h in ((0, 2.35), (g + 0.2, 2.15)):
            on = r.random() < lit
            if on:
                q = face((x - 0.42, y0 + 0.02, zb + 0.03), (0.84, 0, 0), (0, h, 0), 1, 3, e=1.0)
                k = r.uniform(0.42, 0.62)
                q.c = (warm * (k * (1.15 - 0.55 * np.abs((q.v[:, 1] - y0) / h - 0.55)))[:, None]).astype(F)
                st.append(q)
                st += [face((x - 0.03, y0, zb + 0.05), (0.06, 0, 0), (0, h, 0), c=shut * 0.5), face((x - 0.42, y0 + h * 0.62, zb + 0.05), (0.84, 0, 0), (0, 0.06, 0), c=shut * 0.5)]
                lamps.append(((x, y0 + h * 0.62, zb + 0.55), C('#FFB66E') * 2.4, 4.2))
                for sd in (-1, 1):
                    st.append(louvre(0.42, h, shut, 6).rot('y', sd * -22).at(x + sd * 0.66, y0 + 0.02, zb + 0.10))
            else:
                for sd in (-1, 1):
                    st.append(louvre(0.44, h, shut * r.uniform(0.85, 1.1), 6).at(x + sd * 0.225, y0 + 0.02, zb + 0.04))
    # Bandeau, plancher, garde-corps, colonnes
    st.append(box(w + 0.36, 0.22, 0.32, c=trim).at(0, g, 0.05))
    st.append(face((-w / 2 - 0.1, g + 0.215, zb), (0, 0, -zb + 0.15), (w + 0.2, 0, 0), 2, bays, c=C('#8A6B52')))
    st.append(box(w, 0.09, 0.13, c=trim).at(0, g + 1.12, -0.06))
    st.append(box(w, 0.06, 0.09, c=trim).at(0, g + 0.33, -0.06))
    n = int(w / 0.26)
    for x in np.linspace(-w / 2 + 0.13, w / 2 - 0.13, n):
        st.append(face((x - 0.05, g + 0.38, -0.05), (0.10, 0, 0), (0, 0.76, 0), c=trim))
    for i in range(bays + 1):
        x = float(np.clip(-w / 2 + bay * i, -w / 2 + 0.10, w / 2 - 0.10))
        st.append(box(0.17, f, 0.17, div=2, c=trim).at(x, g + 0.2, -0.08))
        st.append(box(0.30, 0.13, 0.30, c=trim).at(x, top - 0.14, -0.08))
    for sd in (-1, 1):
        st.append(box(0.10, 0.09, -zb, c=trim).at(sd * (w / 2 - 0.05), g + 1.12, zb / 2))
    # Lambrequin de bois decoupe sous l'avant-toit
    m = int((w + 1) / 0.30)
    x = np.linspace(-w / 2 - 0.5, w / 2 + 0.5, m * 2 + 1)
    lo = np.where(np.arange(len(x)) % 2 == 0, 0.0, -0.20)
    st.append(sheet(np.stack([np.column_stack([x, top - 0.12 + lo, np.full(len(x), 0.52)]), np.column_stack([x, np.full(len(x), top + 0.06), np.full(len(x), 0.52)])], 1), c=trim * 0.95))
    st.append(hip(w + 1.1, depth + 1.1, roof_h, 6, bays * 2, seed, tiles or (C('#8E3F28'), C('#C4704A'))).at(0, top + 0.02, -depth / 2))
    return st, lamps


def pirogue(L, hull, band, ends, seed=0, load=True):
    """Pirogue de peche : bouts releves, bordage peint, bancs."""
    hull, band, ends = C(hull), C(band), C(ends)
    n = 19
    t = np.linspace(-1, 1, n)
    B = 0.085 * L * np.clip(1 - np.abs(t) ** 2.4, 0, 1) ** 0.75 + 0.02
    keel = 0.10 * L * np.abs(t) ** 4.2
    rim = 0.075 * L + 0.105 * L * np.abs(t) ** 3.4
    prof = np.array([(0.0, 0.0), (0.55, 0.06), (0.86, 0.34), (0.95, 0.62), (1.0, 1.0)], F)
    q = np.vstack([prof[::-1] * (-1, 1), prof[1:]])
    y = keel[:, None] + (rim - keel)[:, None] * q[None, :, 1]
    z = B[:, None] * q[None, :, 0]
    x = np.repeat((t * L / 2)[:, None], len(q), 1)
    P = np.stack([x, y, z], -1).astype(F)
    Q = (P * np.array((0.985, 1, 0.86), F) + np.array((0, 0.035, 0), F)).astype(F)
    out = sheet(P, s=50)
    inn = sheet(Q[:, ::-1], s=50, c=mix(hull, C('#8A6A4E'), 0.6) * 0.8)
    k = np.tile(np.abs(q[:, 1]), n)
    tt = np.repeat(np.abs(t), len(q))
    out.c = np.where((tt > 0.78)[:, None], ends, np.where((k > 0.5)[:, None], band, hull)).astype(F)
    g = [out, inn]
    for sd in (0, -1):
        a, b = P[:, sd], Q[:, sd]
        g.append(sheet(np.stack([b, a] if sd == 0 else [a, b], 1), s=50, c=ends * 0.9))
    for u in (-0.45, -0.1, 0.28, 0.56):
        i = int((u + 1) / 2 * (n - 1))
        g.append(box(0.16, 0.05, B[i] * 1.75, c=C('#A98660')).at(u * L / 2, rim[i] * 0.80))
    if load:
        g.append(tube(np.array([(-0.30 * L, rim[n // 2] * 1.05, 0.1), (0.34 * L, rim[n // 2] * 1.2, -0.12)], F), 0.03, 5, c=C('#C9A878')))
        g.append(clump((0.055 * L, 0.028 * L, 0.05 * L), seed, 1, 0.3, c=C('#3F6B73')).at(0.10 * L, rim[n // 2] * 0.62))
    return merge(g)


TRUNK, TRUNK2 = C('#6E5A47'), C('#B79C7C')
PALM = (C('#4F7A2C'), C('#8FA545'), C('#C9B658'))


def coconut(h, lean, seed, fronds=17, pairs=9, size=0.40, nuts=True, sides=6):
    """Cocotier : pied renfle, stipe annele qui se redresse, palmes arquees. lean = (dx, dz) du sommet."""
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, 11)
    lx, lz = lean
    pts = np.column_stack([lx * t ** 1.5, h * (t - 0.06 * np.sin(np.pi * t)) - 0.25, lz * t ** 1.5])
    rad = 0.020 * h * (0.72 + 0.75 * np.exp(-t * 14) + 0.28 * (1 - t))
    trunk = tube(pts, rad, sides, s=75)
    trunk.paint(lambda x, y, z: mix(TRUNK, TRUNK2, np.clip(0.55 + 0.45 * np.sin(y * 7.0) + 0.2 * noise(x * 5, y * 3, z * 5, seed), 0, 1)))
    head = pts[-1]
    d = pts[-1] - pts[-2]
    out = []
    for i in range(fronds):
        k = (i + 0.5) / fronds
        a = i * 137.508 + r.uniform(-9, 9)
        lift = 1.15 - 1.75 * k
        L = h * size * r.uniform(0.88, 1.08) * (0.86 + 0.22 * np.sin(np.pi * k))
        old = float(step(0.72, 1.0, k))
        c = mix(mix(PALM[0], PALM[1], r.uniform(0, 1) * 0.7), PALM[2], old * r.uniform(0.3, 0.9))
        g = frond(L, L * 0.30, pairs, 1.05 + 0.35 * k, lift, seed * 31 + i, 0.085 * (9 / pairs) * L / 3.2, 0.018 * L / 3, c=c, cb=mix(c, PALM[1], 0.5))
        g.rot('x', r.uniform(-16, 16)).rot('y', a)
        out.append(g.at(*(head + d * 0.15)))
    st = [trunk]
    if nuts:
        for i in range(5):
            a = i * 1.33 + seed
            v, f = ico(1)
            st.append(Geo(v * 0.115 * h / 9, f, c=mix(C('#7C8F3A'), C('#B98545'), r.random()), s=180).at(*(head + (np.cos(a) * 0.024 * h, -0.030 * h, np.sin(a) * 0.024 * h))))
    return st, out


def far_palm(h, lean, seed, n=9):
    """Cocotier lointain : silhouette seule."""
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, 4)
    pts = np.column_stack([lean * t ** 1.6, h * t - 0.2, 0 * t])
    g = [tube(pts, 0.020 * h * (1.2 - 0.5 * t), 3, cap=False, c=TRUNK * 0.8, thin=True)]
    for i in range(n):
        L = h * r.uniform(0.30, 0.40)
        b = blade(L, L * 0.12, r.uniform(1.0, 1.7), 3, 0.1, c=mix(PALM[0], PALM[1], r.random()) * 0.9)
        b.rot('z', 48 - 80 * i / n).rot('y', i * 137.5 + r.uniform(-15, 15))
        g.append(b.at(*pts[-1]))
    return merge(g)


def lantern(h, c=('#2A3233', '#FFD79A')):
    """Reverbere : mat fin, lanterne lumineuse. Renvoie le maillage et la hauteur de la lampe."""
    m = C(c[0])
    g = [lathe([(0.17, 0), (0.17, 0.10), (0.085, 0.22), (0.05, 0.5), (0.042, h - 0.42)], 7, c=m, s=50),
         lathe([(0.05, h - 0.42), (0.15, h - 0.36), (0.15, h - 0.33)], 7, c=m, s=30),
         lathe([(0.11, h - 0.33), (0.15, h - 0.05)], 7, c=C(c[1]) * 1.7, e=1.0, s=60),
         lathe([(0.20, h - 0.05), (0.13, h + 0.06), (0.0, h + 0.13)], 7, c=m, s=30)]
    return merge(g), h - 0.2


def garland(a, b, sag, bulbs, c='#FFD9A0', r=0.055, wire=8):
    """Guirlande d'ampoules entre deux points."""
    a, b = np.asarray(a, F), np.asarray(b, F)
    t = np.linspace(0, 1, wire + 1)
    P = a + (b - a) * t[:, None]
    P[:, 1] -= sag * 4 * t * (1 - t)
    g = [tube(P, 0.012, 3, cap=False, c=C('#2A2624'), thin=True)]
    for k in (np.arange(bulbs) + 0.5) / bulbs:
        p = a + (b - a) * k
        p[1] -= sag * 4 * k * (1 - k) + r * 1.3
        g.append(gem(r, c=C(c) * 1.8, e=1.0).at(*p))
    return merge(g)


def pylon(h, warm='#FFF0CC'):
    """Mat de la competition : roseau de metal, nervure lumineuse."""
    t = np.linspace(0, 1, 12)
    P = np.column_stack([0.13 * h * t ** 2.4, h * t, 0 * t])
    m = tube(P, 0.085 * (1 - 0.72 * t) + 0.012, 6, c=C('#23282A'), s=60)
    l = tube(P[4:] + (0.0, 0, 0.075) * (1 - 0.6 * t[4:, None]), 0.022, 4, c=C(warm) * 1.6, e=1.0, s=60)
    foot = lathe([(0.34, -0.3), (0.34, 0.05), (0.22, 0.14), (0.10, 0.18)], 8, c=C('#30363A'), s=30)
    return merge([m, l, foot])


def buoy(warm='#FFF0CC'):
    a = lathe([(0.05, -0.16), (0.40, -0.10), (0.46, 0.02), (0.40, 0.11), (0.20, 0.15)], 14, c=C('#262C2E'), s=35)
    b = lathe([(0.455, 0.035), (0.475, 0.055), (0.45, 0.075)], 14, c=C(warm) * 1.7, e=1.0, s=60)
    c = lathe([(0.20, 0.15), (0.13, 0.30), (0.0, 0.34)], 10, c=C('#E9E2D2'), s=50)
    return merge([a, b, c])

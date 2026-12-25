"""Atelier de decor : formes parametriques, eclairage cuit par lancer de rayons, export GLB.

Repere du jeu dans tout ce module : x a droite, y vers le haut, z vers la camera. Unites : metres.
La lumiere (soleil, ciel de l'arene, deux rebonds, lampes) est calculee une fois et rangee dans les couleurs de sommet.
"""
import json
import os
import numpy as np
import bpy
from mathutils.bvhtree import BVHTree
from glb import Glb, weld
from sdf import F, cells, fbm, noise, srgb

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'models')
RAW = os.path.join(HERE, '_raw')
WATER = -0.95
rng = np.random.default_rng(7)


def C(h):
    """'#rrggbb' -> lineaire."""
    return np.asarray(srgb(h), F).ravel()[:3]


def mix(a, b, t):
    t = np.asarray(t, F)
    if np.ndim(a) and t.ndim:
        t = t[..., None]
    return np.asarray(a, F) * (1 - t) + np.asarray(b, F) * t


def step(a, b, x):
    t = np.clip((np.asarray(x, F) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rotation(axis, deg):
    a = np.deg2rad(deg)
    c, s = np.cos(a), np.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis], F)


class Geo:
    """Maillage colore. w = prise au vent, e = lumiere propre, s = angle de lissage (0 = facettes), thin = feuille translucide."""

    def __init__(self, v, f, c=(1, 1, 1), w=0.0, e=0.0, s=40, thin=False):
        self.v = np.asarray(v, F).reshape(-1, 3)
        self.f = np.asarray(f, np.int64).reshape(-1, 3)
        n = len(self.v)
        self.c = np.array(np.broadcast_to(np.asarray(c, F), (n, 3)))
        self.w = np.array(np.broadcast_to(np.asarray(w, F), (n,)))
        self.e = np.array(np.broadcast_to(np.asarray(e, F), (n,)))
        self.s, self.thin = s, thin

    def copy(self):
        return Geo(self.v.copy(), self.f.copy(), self.c.copy(), self.w.copy(), self.e.copy(), self.s, self.thin)

    def at(self, x=0, y=0, z=0):
        self.v = self.v + np.array((x, y, z), F)
        return self

    def scale(self, x, y=None, z=None):
        self.v = self.v * np.array((x, x if y is None else y, x if z is None else z), F)
        return self

    def rot(self, axis, deg):
        self.v = self.v @ rotation(axis, deg).T
        return self

    def paint(self, fn):
        """fn(x, y, z) -> couleur (N, 3)."""
        self.c = np.asarray(fn(*self.v.T), F)
        return self

    def tint(self, k):
        self.c = self.c * np.asarray(k, F)
        return self


def merge(gs):
    gs = [g for g in gs if len(g.f)]
    o = np.cumsum([0] + [len(g.v) for g in gs])
    r = Geo(np.concatenate([g.v for g in gs]), np.concatenate([g.f + k for g, k in zip(gs, o)]), s=gs[0].s, thin=gs[0].thin)
    r.c, r.w, r.e = (np.concatenate([getattr(g, a) for g in gs]) for a in 'cwe')
    return r


# ───────────── Formes ─────────────
def quads(q):
    q = np.asarray(q, np.int64).reshape(-1, 4)
    return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


def sheet(P, close_u=False, close_v=False, **k):
    """Grille de points (nu, nv, 3) -> surface. Face visible : du cote de du x dv."""
    nu, nv = P.shape[:2]
    a = np.arange(nu * nv).reshape(nu, nv)
    if close_u:
        a = np.vstack([a, a[:1]])
    if close_v:
        a = np.hstack([a, a[:, :1]])
    q = np.stack([a[:-1, :-1], a[1:, :-1], a[1:, 1:], a[:-1, 1:]], -1)
    return Geo(P.reshape(-1, 3), quads(q), **k)


def lathe(prof, seg=12, **k):
    """Profil [(rayon, hauteur)] du bas vers le haut."""
    prof = np.asarray(prof, F)
    t = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    P = np.stack([prof[:, None, 0] * np.cos(t), np.repeat(prof[:, None, 1], seg, 1), prof[:, None, 0] * np.sin(t)], -1)
    return sheet(P, close_v=True, **k)


def tube(pts, radii, seg=6, cap=True, **k):
    """Tige le long d'une ligne brisee."""
    pts = np.asarray(pts, F)
    radii = np.broadcast_to(np.asarray(radii, F), (len(pts),))
    d = np.gradient(pts, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
    ref = np.array((0, 0, 1), F) if abs(d[0, 2]) < 0.9 else np.array((1, 0, 0), F)
    t = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    rings = []
    for p, q, r in zip(pts, d, radii):
        a = np.cross(ref, q)
        a /= np.linalg.norm(a) + 1e-9
        b = np.cross(q, a)
        ref = np.cross(a, q) * -1
        rings.append(p + r * (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b))
    P = np.stack(rings)
    g = sheet(P[:, ::-1], close_v=True, **k)
    if cap:
        n = len(g.v)
        g2 = Geo(np.vstack([g.v, pts[:1], pts[-1:]]), g.f, s=g.s, thin=g.thin)
        a = np.arange(seg)
        b = (a + 1) % seg
        last = (len(pts) - 1) * seg
        g2.f = np.concatenate([g.f, np.stack([np.full(seg, n), a, b], 1), np.stack([np.full(seg, n + 1), last + b, last + a], 1)])
        for at in 'cwe':
            o = getattr(g, at)
            setattr(g2, at, np.concatenate([o, o[:1], o[-1:]]))
        return g2
    return g


def box(x, y, z, bevel=0.0, div=1, **k):
    """Pave pose sur y = 0, centre en x et z. div : tranches verticales pour la lumiere."""
    hx, hz = x / 2, z / 2
    if bevel <= 0:
        ys = np.linspace(0, y, div + 1)
        ring = np.array([(-hx, -hz), (-hx, hz), (hx, hz), (hx, -hz)], F)
        P = np.stack([np.column_stack([ring[:, 0], np.full(4, h), ring[:, 1]]) for h in ys])
        g = sheet(P, close_v=True, **{'s': 30, **k})
        n = len(ys) - 1
        g.f = np.concatenate([g.f, quads([[n * 4 + i for i in range(4)], [3, 2, 1, 0]])])
        return g
    b = min(bevel, hx * 0.9, hz * 0.9, y * 0.45)
    ys = [0, *np.linspace(b, y - b, div + 1), y]
    ins = [b, *([0] * (div + 1)), b]
    P = []
    for h, i in zip(ys, ins):
        r = [(-hx + i, -hz + b), (-hx + i, hz - b), (-hx + b, hz - i), (hx - b, hz - i), (hx - i, hz - b), (hx - i, -hz + b), (hx - b, -hz + i), (-hx + b, -hz + i)]
        P.append([(p, h, q) for p, q in r])
    P = np.array(P, F)
    g = sheet(P, close_v=True, **{'s': 25, **k})
    n = (len(ys) - 1) * 8
    top = [[n, n + 1, n + 2, n + 7], [n + 7, n + 2, n + 3, n + 6], [n + 6, n + 3, n + 4, n + 5]]
    bot = [[7, 2, 1, 0], [6, 3, 2, 7], [5, 4, 3, 6]]
    g.f = np.concatenate([g.f, quads(top), quads(bot)])
    return g


def prism(poly, h, **k):
    """Polygone convexe (x, z) extrude vers le haut."""
    p = np.asarray(poly, F)
    if np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]) > 0:
        p = p[::-1]
    n = len(p)
    P = np.stack([np.column_stack([p[:, 0], np.full(n, y), p[:, 1]]) for y in (0, h)])
    g = sheet(P, close_v=True, **{'s': 30, **k})
    a = np.arange(1, n - 1)
    g.f = np.concatenate([g.f, np.stack([np.full(n - 2, n), n + a, n + a + 1], 1), np.stack([np.zeros(n - 2, np.int64), a + 1, a], 1)])
    return g


_ICO = {}


def ico(level=2):
    if level not in _ICO:
        import bmesh
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1.0)
        v = np.array([x.co[:] for x in bm.verts], F)
        f = np.array([[x.index for x in p.verts] for p in bm.faces], np.int64)
        bm.free()
        _ICO[level] = (v, f)
    return _ICO[level]


def canopy(line, ground, tall, depth, lump, seed, tones, cell=0.85, back=100, side=1):
    """Lisiere de foret d'un seul tenant : une paroi bombee de houppiers le long d'une ligne (x, z)."""
    line = np.asarray(line, F)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    n = max(int(s[-1] / cell), 4)
    u = np.linspace(0, s[-1], n)
    px, pz = np.interp(u, s, line[:, 0]), np.interp(u, s, line[:, 1])
    dx, dz = np.gradient(px), np.gradient(pz)
    k = np.hypot(dx, dz) + 1e-6
    nx, nz = side * dz / k, -side * dx / k  # vers la riviere
    H = tall * (0.82 + 0.34 * fbm(u * 0.055, 0 * u, 0 * u + seed, 3, seed))
    m = max(int((tall * 1.35) / cell), 6)
    a = np.deg2rad(np.linspace(-4, back, m))[None]
    gy = ground(px, pz)[:, None]
    out = np.cos(a)
    up = np.sin(a)
    P = np.stack([px[:, None] + nx[:, None] * out * depth, gy + up * H[:, None], pz[:, None] + nz[:, None] * out * depth], -1)
    N = np.stack([nx[:, None] * out, np.repeat(up, n, 0), nz[:, None] * out], -1)
    N /= np.linalg.norm(N, axis=-1, keepdims=True)
    q = P.reshape(-1, 3)
    f1, _, tone = cells(q[:, 0] / lump, q[:, 1] / lump * 1.15, q[:, 2] / lump, seed)
    g1, _, _ = cells(q[:, 0] / lump * 2.3 + 4, q[:, 1] / lump * 2.5, q[:, 2] / lump * 2.3, seed + 5)
    d = (0.62 - f1) * lump * 0.85 + (0.5 - g1) * lump * 0.30
    q = q + N.reshape(-1, 3) * d[:, None]
    g = sheet(q.reshape(P.shape), s=180)
    if (np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]]) * N.reshape(-1, 3)[g.f[:, 0]]).sum() < 0:
        g.f = g.f[:, ::-1]
    light = np.clip(0.30 + 0.75 * (0.62 - f1) + 0.45 * (0.5 - g1) + 0.25 * np.tile(up[0], n), 0, 1)
    g.c = mix(mix(np.asarray(tones[0], F), np.asarray(tones[1], F), np.clip(tone * 1.2 - 0.1, 0, 1)), np.asarray(tones[2], F), light ** 1.3)
    g.c *= (0.45 + 0.75 * np.clip(1.05 - f1, 0, 1))[:, None]
    return g


def rock(r, seed=0, level=3, rough=0.35, flat=0.75, s=50, **k):
    v, f = ico(level)
    d = fbm(*(v * 1.1 + seed * 3.7).T, 3, seed) * rough * 1.6
    f1, _, _ = cells(*(v * 1.3 + seed * 1.9).T, seed)
    v = v * (1 + d + (0.5 - f1) * rough * 0.9)[:, None]
    v[:, 1] *= flat
    return Geo(v * np.asarray(r, F), f, s=s, **k)


def clump(r, seed=0, level=2, rough=0.22, **k):
    """Masse de feuillage : sphere cabossee en touffes."""
    v, f = ico(level)
    d = noise(*(v * 2.6 + seed * 5.1).T, seed) * rough + noise(*(v * 5.3 + seed * 2.3).T, seed + 3) * rough * 0.6
    v = v * (1 + d)[:, None]
    return Geo(v * np.asarray(r, F), f, **{'s': 70, **k})


def blade(length, width, droop=0.6, seg=5, fold=0.25, tip=0.0, **k):
    """Lame de feuille : part de l'origine vers +x, retombe sous son poids. w suit la longueur."""
    t = np.linspace(0, 1, seg + 1)
    ang = -droop * t ** 1.3
    dx, dy = np.cos(ang), np.sin(ang)
    x = np.concatenate([[0], np.cumsum((dx[1:] + dx[:-1]) / 2)]) * length / seg
    y = np.concatenate([[0], np.cumsum((dy[1:] + dy[:-1]) / 2)]) * length / seg
    wd = width * np.sin(np.pi * np.clip(t * 0.86 + 0.10, 0, 1)) ** 0.8
    wd[-1] = width * tip
    up = fold * wd
    P = np.stack([np.column_stack([x, y + up, -wd]), np.column_stack([x, y, 0 * x]), np.column_stack([x, y + up, wd])], 1)
    g = sheet(P[:, ::-1], **{'s': 60, 'thin': True, **k})
    g.w = np.repeat(t ** 1.5, 3).astype(F)
    return g


def frond(length, width, pairs=13, droop=1.0, lift=0.5, seed=0, leaf=0.10, thick=0.022, c=(0.1, 0.25, 0.05), cb=None, **k):
    """Palme : nervure arquee et folioles pendantes, le long de +x."""
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, pairs + 1)
    ang = lift - (lift + droop) * t ** 1.25
    seg = length / pairs
    x = np.concatenate([[0], np.cumsum(np.cos(ang[:-1]))]) * seg
    y = np.concatenate([[0], np.cumsum(np.sin(ang[:-1]))]) * seg
    out = [tube(np.column_stack([x, y, 0 * x]), np.linspace(thick, thick * 0.3, pairs + 1), 3, cap=False, c=mix(np.asarray(c, F), (0.5, 0.45, 0.2), 0.5), thin=True)]
    out[0].w = np.repeat(t ** 1.4, 3).astype(F) * 0.8
    for i in range(1, pairs + 1):
        q = t[i]
        L = width * (np.sin(np.pi * min(q * 0.80 + 0.14, 1)) ** 0.7) * r.uniform(0.85, 1.1)
        for sd in (-1, 1):
            fall = 0.55 + 0.55 * q + r.uniform(-0.12, 0.12)
            fwd = 0.42 + 0.7 * q
            d = np.array((np.sin(fwd) * np.cos(fall), -np.sin(fall), sd * np.cos(fwd) * np.cos(fall)), F)
            d /= np.linalg.norm(d)
            u = np.array((np.cos(ang[i - 1]), np.sin(ang[i - 1]), 0), F)
            a = np.array((x[i], y[i], 0), F)
            m = a + d * L * 0.5 + np.array((0, 0.05 * L, 0), F)
            e = a + d * L + np.array((0, -0.12 * L, 0), F)
            hw = leaf * 0.5
            v = [a - u * hw * 0.6, a + u * hw * 0.6, m - u * hw, m + u * hw, e]
            fc = [[0, 1, 3], [0, 3, 2], [2, 3, 4]] if sd > 0 else [[0, 3, 1], [0, 2, 3], [2, 4, 3]]
            cc = mix(np.asarray(c, F), np.asarray(c if cb is None else cb, F), r.uniform(0, 1))
            g = Geo(v, fc, c=cc, s=60, thin=True)
            g.w = np.array([q, q, q + 0.12, q + 0.12, q + 0.28], F) ** 1.4
            out.append(g)
    return merge(out)


def path(pts, n=40):
    """Courbe lisse passant par les points donnes."""
    p = np.asarray(pts, F)
    k = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    t = np.linspace(0, len(p) - 1, n)
    i = np.minimum(t.astype(int), len(p) - 2)
    u = (t - i)[:, None]
    a, b, c, d = k[i], k[i + 1], k[i + 2], k[i + 3]
    return (0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - a - 3 * c + d) * u ** 3)).astype(F)


def scatter(n, area, keep, gap=0.0, seed=0):
    """Points (x, z) tires dans area = (x0, x1, z0, z1), filtres par keep(x, z) -> 0..1, espaces d'au moins gap."""
    r = np.random.default_rng(seed)
    out = []
    for _ in range(60):
        x, z = r.uniform(area[0], area[1], n * 2), r.uniform(area[2], area[3], n * 2)
        ok = r.random(n * 2) < keep(x, z)
        for p in np.column_stack([x[ok], z[ok]]):
            if gap <= 0 or not out or np.min(np.sum((np.asarray(out) - p) ** 2, 1)) > gap * gap:
                out.append(p)
                if len(out) >= n:
                    return np.asarray(out, F)
    return np.asarray(out, F).reshape(-1, 2)


# ───────────── Terrain ─────────────
def polyline_side(px, pz, line):
    """Distance signee au rivage : positive du cote gauche de la ligne (terre), en la parcourant vers le fond."""
    line = np.asarray(line, F)
    a, b = line[:-1], line[1:]
    p = np.stack([px.ravel(), pz.ravel()], -1).astype(F)
    best = np.full(len(p), 1e9, F)
    sgn = np.ones(len(p), F)
    for q, r in zip(a, b):
        d = r - q
        t = np.clip(((p - q) @ d) / (d @ d), 0, 1)
        w = p - (q + t[:, None] * d)
        m = np.sqrt((w ** 2).sum(1))
        side = np.sign(d[0] * w[:, 1] - d[1] * w[:, 0])
        near = m < best
        best = np.where(near, m, best)
        sgn = np.where(near, side, sgn)
    return (best * -sgn).reshape(px.shape)


def axis(lo, hi, fine, coarse, a, b):
    """Graduations serrees dans [a, b], de plus en plus larges au-dela."""
    out = list(np.arange(a, b + 1e-6, fine))
    x, st = out[-1], fine
    while x < hi:
        st = min(st * 1.16, coarse)
        x += st
        out.append(x)
    x, st = a, fine
    while x > lo:
        st = min(st * 1.16, coarse)
        x -= st
        out.insert(0, x)
    return np.asarray(out, F)


def terrain(height, color, xs, zs, floor=WATER - 0.35, hole=None):
    X, Z = np.meshgrid(xs, zs, indexing='ij')
    Y = height(X, Z)
    P = np.stack([X, Y, Z], -1)
    g = sheet(P[:, ::-1], s=180)
    y = g.v[:, 1]
    keep = (y[g.f] > floor).any(1)
    if hole is not None:
        ce = g.v[g.f].mean(1)
        keep &= ~hole(ce[:, 0], ce[:, 2])
    g.f = g.f[keep]
    used, inv = np.unique(g.f, return_inverse=True)
    g = Geo(g.v[used], inv.reshape(-1, 3), s=180)
    g.c = np.asarray(color(*g.v.T), F)
    return g


def shore_map(height, name, size=256):
    """Profondeur d'eau vue de dessus : x -60..60, z -90..30. Rouge = 0 au bord, 1 a 3 m."""
    x = np.linspace(-60, 60, size)
    z = np.linspace(-90, 30, size)
    X, Z = np.meshgrid(x, z, indexing='xy')
    d = np.clip((WATER - height(X, Z)) / 3.0 + 0.02, 0, 1)
    np.save(os.path.join(RAW, f'shore_{name}.npy'), (np.sqrt(d) * 255).astype(np.uint8))


# ───────────── Eclairage ─────────────
def corners(g):
    """Decoupe aux aretes vives. Renvoie position, normale, couleur, vent, lumiere propre, centre voisin, triangles."""
    me = bpy.data.meshes.new('t')
    me.from_pydata(g.v.tolist(), [], g.f.tolist())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    if g.s < 180:
        me.set_sharp_from_angle(angle=np.deg2rad(max(g.s, 0.01)))
    nor = np.empty(len(me.loops) * 3, F)
    me.corner_normals.foreach_get('vector', nor)
    nor = nor.reshape(-1, 3)
    vi = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', vi)
    bpy.data.meshes.remove(me)
    tri = vi.reshape(-1, 3)
    ctr = np.repeat(g.v[tri].mean(1), 3, 0)
    first, idx = weld((g.v[vi], 2e3), (nor, 90), (vi[:, None], 1))
    acc = np.zeros((len(first), 3))
    np.add.at(acc, idx, ctr)
    cnt = np.bincount(idx, minlength=len(first))[:, None]
    p = vi[first]
    return g.v[p], nor[first], g.c[p], g.w[p], g.e[p], (acc / cnt).astype(F), idx.reshape(-1, 3)


class Sky:
    def __init__(self, arena, gain=1.0):
        im = bpy.data.images.load(os.path.join(RAW, f'sky_{arena}_env.png'))
        w, h = im.size
        a = np.empty(w * h * im.channels, F)
        im.pixels.foreach_get(a)
        a = a.reshape(h, w, im.channels)[..., :3]
        if im.colorspace_settings.name.lower().startswith('srgb'):
            a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
        self.a, self.w, self.h, self.gain = a.astype(F), w, h, gain

    def __call__(self, d):
        az, el = np.arctan2(d[..., 0], -d[..., 2]), np.arcsin(np.clip(d[..., 1], -1, 1))
        u = ((az / (2 * np.pi) + 0.5) * self.w).astype(int) % self.w
        v = np.clip(((el / np.pi + 0.5) * self.h).astype(int), 0, self.h - 1)
        return self.a[v, u] * self.gain


def direction(az, el):
    a, e = np.deg2rad(az), np.deg2rad(el)
    return np.array((np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)), F)


def solve(geos, sky, sun_dir, sun_col, rays=36, lamps=(), soft=2.5, bounce=2, reach=70.0, water=(0.05, 0.09, 0.09), extra=(), fill=None):
    """Calcule la lumiere recue par chaque sommet. Renvoie une liste de dictionnaires, un par Geo."""
    parts = [corners(g) for g in geos]
    # Obstacles : tout le decor, plus des volumes invisibles (plateforme)
    gg = [*geos, *extra]
    vs = np.concatenate([g.v for g in gg])
    off = np.cumsum([0] + [len(g.v) for g in gg])
    fs = np.concatenate([g.f + o for g, o in zip(gg, off)])
    thin = np.concatenate([np.full(len(g.f), g.thin) for g in gg])
    falb = np.concatenate([g.c for g in gg])[fs].mean(1)
    bvh = BVHTree.FromPolygons(vs.tolist(), fs.tolist(), all_triangles=True)
    P = np.concatenate([p[0] for p in parts])
    N = np.concatenate([p[1] for p in parts])
    A = np.concatenate([p[2] for p in parts])
    M = np.concatenate([p[5] for p in parts])
    T = np.concatenate([np.full(len(p[0]), g.thin) for p, g in zip(parts, geos)])
    n = len(P)
    print(f'  lumiere : {n} sommets, {len(fs)} triangles', flush=True)
    r = np.random.default_rng(3)
    # Point d'echantillon decale vers le centre des faces : pas de noir aux jonctions
    sz = np.linalg.norm(M - P, axis=1, keepdims=True)
    sh = (M - P) * np.minimum(0.22, 0.35 / np.maximum(sz, 1e-3))
    # Surface bombee : on reste dans le plan tangent pour ne pas entrer dans le volume
    O = P + sh - N * np.minimum((sh * N).sum(1, keepdims=True), 0) + N * 0.012
    tan = np.cross(N, np.where(np.abs(N[:, :1]) > 0.8, [[0, 1, 0]], [[1, 0, 0]]).astype(F))
    tan /= np.linalg.norm(tan, axis=1, keepdims=True) + 1e-9
    bit = np.cross(N, tan)
    k = np.arange(rays)
    u1 = (k[None] + r.random((n, rays))) / rays
    ph = 2 * np.pi * (k[None] * 0.61803399 + r.random((n, 1)))
    rr, zz = np.sqrt(u1), np.sqrt(1 - u1)
    D = (rr * np.cos(ph))[..., None] * tan[:, None] + (rr * np.sin(ph))[..., None] * bit[:, None] + zz[..., None] * N[:, None]
    D = D.astype(F)
    hit = np.full((n, rays), -1, np.int64)
    leak = r.random((n, rays)) < 0.42
    cast = bvh.ray_cast
    thinl = thin.tolist()
    ol, dl, ll = O.tolist(), D.tolist(), leak.tolist()
    for i in range(n):
        o, row, lk = ol[i], dl[i], ll[i]
        h = hit[i]
        for j in range(rays):
            q = cast(o, row[j], reach)[2]
            if q is not None and not (thinl[q] and lk[j]):
                h[j] = q
    miss = hit < 0
    down = D[..., 1] < 0
    L = sky(D)
    L = np.where(down[..., None], np.asarray(water, F) + L * 0.25, L)
    amb = (L * miss[..., None]).sum(1) / rays
    if fill is not None:
        # Appoint doux venu du cote camera : garde lisibles les faces a contre-jour
        amb = amb + np.asarray(fill[1], F) / np.pi * ((np.where(T, np.abs(N @ fill[0]), np.maximum(N @ fill[0], 0)) * 0.85 + 0.15) * miss.mean(1))[:, None]
    # Soleil : quelques rayons pour adoucir le bord des ombres
    sd = np.asarray(sun_dir, F)
    ns = 6
    a = np.cross(sd, (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(sd, a)
    jit = np.deg2rad(soft) * np.sqrt((np.arange(ns) + 0.5) / ns)
    pa = np.arange(ns) * 2.399963
    dirs = [(sd + a * np.cos(q) * j + b * np.sin(q) * j) for q, j in zip(pa, jit)]
    dirs = [(d / np.linalg.norm(d)).tolist() for d in dirs]
    nl = N @ sd
    lit = np.where(T, np.maximum(nl, 0) * 0.75 + np.maximum(-nl, 0) * 0.55 + 0.12, np.maximum(nl, 0))
    vis = np.zeros(n, F)
    for i in np.nonzero(lit > 0)[0]:
        o = ol[i]
        s = 0.0
        for d in dirs:
            q = cast(o, d, 160.0)[2]
            s += 1.0 if q is None else (0.42 if thinl[q] else 0.0)
        vis[i] = s / ns
    E = amb + np.asarray(sun_col, F) / np.pi * (lit * vis)[:, None]
    for (lp, lc, lr) in lamps:
        d = np.asarray(lp, F) - O
        dist = np.linalg.norm(d, axis=1)
        near = np.nonzero(dist < lr)[0]
        for i in near:
            dn = d[i] / dist[i]
            c = float(N[i] @ dn)
            c = abs(c) * 0.6 + 0.2 if T[i] else max(c, 0)
            if c > 0 and (cast(ol[i], dn.tolist(), max(dist[i] - 0.25, 0.01))[2] is None):
                E[i] += np.asarray(lc, F) * c / (0.5 + dist[i] ** 2) * (1 - (dist[i] / lr) ** 2)
    # Rebonds : la lumiere quittant les faces touchees
    offc = np.cumsum([0] + [len(p[0]) for p in parts])
    ft = np.concatenate([p[6] + o for p, o in zip(parts, offc)])
    direct = E.copy()
    nf = len(ft)
    for _ in range(bounce):
        fe = E[ft].mean(1) * falb[:nf]
        fe = np.vstack([fe, np.full((len(fs) - nf + 1, 3), 0.03, F)])
        E = direct + (fe[np.where(miss, len(fs), hit)] * (~miss)[..., None]).sum(1) / rays
    out = []
    for p, q0, q1 in zip(parts, offc, offc[1:]):
        out.append(dict(pos=p[0], nor=p[1], alb=p[2], w=p[3], e=p[4], light=E[q0:q1], tri=p[6]))
    return out


def join(ds):
    o = np.cumsum([0] + [len(d['pos']) for d in ds])
    r = {k: np.concatenate([d[k] for d in ds]) for k in ('pos', 'nor', 'alb', 'w', 'e', 'light')}
    r['tri'] = np.concatenate([d['tri'] + q for d, q in zip(ds, o)])
    return r


def encode(rgb, a=None):
    """Couleur lineaire 0..2 -> racine carree sur 8 bits."""
    c = np.sqrt(np.clip(rgb, 0, 2) / 2)
    return np.column_stack([c, np.ones(len(c)) if a is None else np.clip(a, 0, 1)])


def blender_axes(p):
    return np.column_stack([p[:, 0], -p[:, 2], p[:, 1]])


def put(glb, name, d, extras=None):
    """Maillage eclaire : couleur = lumiere, alpha = lumiere propre, uv = (vent, phase)."""
    col = d['alb'] * d['light'] * (1 - np.clip(d['e'], 0, 1))[:, None] + d['alb'] * np.clip(d['e'], 0, 1)[:, None]
    ph = np.mod(d['pos'][:, 0] * 0.37 + d['pos'][:, 2] * 0.21, 1)
    uv = np.column_stack([np.clip(d['w'], 0, 1), 1 - ph])
    glb.static(name, blender_axes(d['pos']), blender_axes(d['nor']), d['tri'], uv=uv, col=encode(col, d['e']), extras=extras)
    print(f"  {name}: {len(d['pos'])} sommets, {len(d['tri'])} triangles", flush=True)


def tufts(glb, name, pos, size, light, extras=None):
    """Semis d'herbe : un point par touffe, dessine en instances par le jeu."""
    c = encode(light, size)
    n = np.tile(np.array([[0, 0, 1]], F), (len(pos), 1))
    glb.static(name, blender_axes(pos), n, np.arange(len(pos) // 3 * 3), col=c, extras=extras)
    print(f'  {name}: {len(pos)} touffes', flush=True)


def sample_light(ground, pts):
    """Lumiere du sommet de terrain le plus proche."""
    from mathutils.kdtree import KDTree
    kd = KDTree(len(ground['pos']))
    for i, p in enumerate(ground['pos'].tolist()):
        kd.insert((p[0], 0, p[2]), i)
    kd.balance()
    i = np.array([kd.find((p[0], 0, p[2]))[1] for p in pts.tolist()])
    return ground['light'][i]

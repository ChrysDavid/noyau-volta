"""Petit atelier de sculpture par champs de distance (numpy + openvdb), execute dans Blender.

Les volumes organiques (champions, rochers, frondaisons) sont decrits par des formes fondues entre elles,
puis convertis en maillage. Unites : metres, Z vers le haut, X vers l'avant du personnage.
"""
import numpy as np
import bpy
import openvdb

F = np.float32


class Grid:
    """Grille reguliere. X, Y, Z sont des axes ouverts : numpy diffuse les calculs."""

    def __init__(self, lo, hi, h):
        self.lo, self.h = np.array(lo, F), float(h)
        n = [int(np.ceil((b - a) / h)) + 1 for a, b in zip(lo, hi)]
        ax = [np.arange(k, dtype=F) * F(h) + F(a) for k, a in zip(n, lo)]
        self.X = ax[0][:, None, None]
        self.Y = ax[1][None, :, None]
        self.Z = ax[2][None, None, :]
        self.S = np.abs(self.Y)  # miroir gauche/droite
        self.shape = tuple(n)

    def p(self, mirror=False):
        return self.X, (self.S if mirror else self.Y), self.Z


class Pts:
    """Nuage de points (N, 3) : memes formes que Grid, evaluees en des points quelconques."""

    def __init__(self, a):
        a = np.asarray(a, F)
        self.X, self.Y, self.Z = a[:, 0], a[:, 1], a[:, 2]
        self.S = np.abs(self.Y)

    def p(self, mirror=False):
        return self.X, (self.S if mirror else self.Y), self.Z


# ───────────── Fusions ─────────────
def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(F(k) - np.abs(a - b), 0) / F(k)
    return np.minimum(a, b) - h * h * F(k * 0.25)


def smax(a, b, k):
    return -smin(-a, -b, k)


def union(parts, k):
    d = parts[0]
    for q in parts[1:]:
        d = smin(d, q, k)
    return d


# ───────────── Formes ─────────────
def rot(p, c, axis, deg):
    """Amene le point dans le repere tourne de `deg` autour de `axis`, centre c."""
    x, y, z = p[0] - F(c[0]), p[1] - F(c[1]), p[2] - F(c[2])
    a = np.deg2rad(deg)
    s, k = F(np.sin(a)), F(np.cos(a))
    if axis == 'x':
        return x, y * k + z * s, z * k - y * s
    if axis == 'y':
        return x * k - z * s, y, z * k + x * s
    return x * k + y * s, y * k - x * s, z


def ellipsoid(p, c, r, axis=None, deg=0):
    x, y, z = rot(p, c, axis, deg) if axis else (p[0] - F(c[0]), p[1] - F(c[1]), p[2] - F(c[2]))
    r = np.array(r if np.ndim(r) else (r, r, r), F)
    k0 = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
    k1 = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2)
    return k0 * (k0 - 1) / np.maximum(k1, F(1e-6))


def blob(p, c, r, n=2.6, axis=None, deg=0):
    """Super-ellipsoide : volume plus dessine qu'un ellipsoide, faces legerement tendues."""
    x, y, z = rot(p, c, axis, deg) if axis else (p[0] - F(c[0]), p[1] - F(c[1]), p[2] - F(c[2]))
    r = np.array(r if np.ndim(r) else (r, r, r), F)
    ax, ay, az = np.abs(x) / r[0], np.abs(y) / r[1], np.abs(z) / r[2]
    k = np.maximum((ax ** F(n) + ay ** F(n) + az ** F(n)) ** F(1 / n), F(1e-4))
    e = F(n - 1)
    g = np.sqrt(((ax / k) ** e / r[0]) ** 2 + ((ay / k) ** e / r[1]) ** 2 + ((az / k) ** e / r[2]) ** 2)
    return (k - 1) / np.maximum(g, F(1e-4))


def shell(body, t, mask, r=0.02):
    """Plaque d'armure : peau gonflee de `t`, decoupee par un masque 2D (negatif dedans)."""
    return smax(body - F(t), mask, r)


def hex2d(u, v, r):
    """Hexagone pointe en haut, rayon interieur r."""
    u, v = np.abs(u), np.abs(v)
    return np.maximum(u, u * F(0.5) + v * F(0.8660254)) - F(r)


def sphere(p, c, r):
    return np.sqrt((p[0] - F(c[0])) ** 2 + (p[1] - F(c[1])) ** 2 + (p[2] - F(c[2])) ** 2) - F(r)


def cone(p, a, b, r1, r2, want_t=False):
    """Capsule a deux rayons."""
    a, b = np.array(a, F), np.array(b, F)
    ba = b - a
    L2 = float(ba @ ba)
    x, y, z = p[0] - a[0], p[1] - a[1], p[2] - a[2]
    t = np.clip((x * ba[0] + y * ba[1] + z * ba[2]) / F(L2), 0, 1)
    d = np.sqrt((x - t * ba[0]) ** 2 + (y - t * ba[1]) ** 2 + (z - t * ba[2]) ** 2)
    out = d - (F(r1) + t * F(r2 - r1))
    return (out, t) if want_t else out


def chain(p, pts, radii, k=0.03, want_s=False):
    """Suite de capsules ; want_s renvoie aussi l'abscisse curviligne la plus proche (pour les plis)."""
    d = s = None
    acc = 0.0
    for i in range(len(pts) - 1):
        q, t = cone(p, pts[i], pts[i + 1], radii[i], radii[i + 1], True)
        L = float(np.linalg.norm(np.array(pts[i + 1]) - np.array(pts[i])))
        if d is None:
            d, s = q, acc + t * F(L)
        else:
            if want_s:
                s = np.where(q < d, acc + t * F(L), s)
            d = smin(d, q, k)
        acc += L
    return (d, s) if want_s else d


def smooth(pts, radii, n=4):
    """Catmull-Rom : transforme une ligne brisee en courbe avant `chain`."""
    P = np.column_stack([np.array(pts, float), radii])
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-2])
    out = np.array(out)
    return out[:, :3], np.maximum(out[:, 3], 0.012)


def box(p, c, half, r=0.0, axis=None, deg=0):
    x, y, z = rot(p, c, axis, deg) if axis else (p[0] - F(c[0]), p[1] - F(c[1]), p[2] - F(c[2]))
    qx, qy, qz = np.abs(x) - F(half[0] - r), np.abs(y) - F(half[1] - r), np.abs(z) - F(half[2] - r)
    o = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2)
    return o + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - F(r)


def polygon2d(pts, res=320, pad=0.35):
    """Distance signee a un contour lisse (Catmull-Rom), echantillonnable en (u, v)."""
    P = np.array(pts, float)
    n = len(P)
    out = []
    for i in range(n):
        a, b, c, d = P[i - 1], P[i], P[(i + 1) % n], P[(i + 2) % n]
        for t in np.linspace(0, 1, 10, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    Q = np.array(out)
    lo, hi = Q.min(0) - pad, Q.max(0) + pad
    u = np.linspace(lo[0], hi[0], res)[:, None]
    v = np.linspace(lo[1], hi[1], res)[None, :]
    best = np.full((res, res), 1e9)
    inside = np.zeros((res, res), bool)
    for i in range(len(Q)):
        a, b = Q[i - 1], Q[i]
        e = b - a
        t = np.clip(((u - a[0]) * e[0] + (v - a[1]) * e[1]) / (e @ e + 1e-12), 0, 1)
        best = np.minimum(best, (u - a[0] - t * e[0]) ** 2 + (v - a[1] - t * e[1]) ** 2)
        cross = ((a[1] > v) != (b[1] > v)) & (u < (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1] + 1e-12) + a[0])
        inside ^= cross
    sd = np.sqrt(best)
    sd[inside] *= -1
    sd = sd.astype(F)

    def sample(U, V):
        fu = np.clip((U - F(lo[0])) / F(hi[0] - lo[0]) * (res - 1), 0, res - 1.001)
        fv = np.clip((V - F(lo[1])) / F(hi[1] - lo[1]) * (res - 1), 0, res - 1.001)
        fu, fv = np.broadcast_arrays(fu, fv)
        i, j = fu.astype(np.int32), fv.astype(np.int32)
        a, b = fu - i, fv - j
        return ((sd[i, j] * (1 - a) + sd[i + 1, j] * a) * (1 - b) + (sd[i, j + 1] * (1 - a) + sd[i + 1, j + 1] * a) * b).astype(F)

    return sample


# ───────────── Bruit ─────────────
def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.uint32) * np.uint32(374761393) + iy.astype(np.uint32) * np.uint32(668265263)
         + iz.astype(np.uint32) * np.uint32(2147483647) + np.uint32(seed) * np.uint32(1274126177))
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1103515245)
    h ^= h >> np.uint32(16)
    return h.astype(F) / F(4294967295.0)


def noise(x, y, z, seed=0):
    """Bruit de valeurs 3D dans [-1, 1]."""
    x, y, z = np.broadcast_arrays(x, y, z)
    fx, fy, fz = np.floor(x), np.floor(y), np.floor(z)
    ix, iy, iz = fx.astype(np.int64), fy.astype(np.int64), fz.astype(np.int64)
    u, v, w = (x - fx).astype(F), (y - fy).astype(F), (z - fz).astype(F)
    u, v, w = u * u * (3 - 2 * u), v * v * (3 - 2 * v), w * w * (3 - 2 * w)
    r = 0
    with np.errstate(over='ignore'):
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    g = (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w)
                    r = r + g * _hash(ix + a, iy + b, iz + c, seed)
    return r * 2 - 1


def fbm(x, y, z, oct=4, seed=0, gain=0.5):
    s, a, t = 0, 1.0, 0
    for i in range(oct):
        s = s + F(a) * noise(x * F(2 ** i), y * F(2 ** i), z * F(2 ** i), seed + i * 17)
        t += a
        a *= gain
    return s / F(t)


def cells(x, y, z, seed=0):
    """Worley : (distance F1, F2 - F1, valeur aleatoire de la cellule)."""
    fx, fy, fz = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64), np.floor(z).astype(np.int64)
    f1 = np.full(x.shape, 9.0, F)
    f2 = f1.copy()
    idv = np.zeros(x.shape, F)
    with np.errstate(over='ignore'):
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                for c in (-1, 0, 1):
                    ix, iy, iz = fx + a, fy + b, fz + c
                    d = np.sqrt((ix + _hash(ix, iy, iz, seed) - x) ** 2 + (iy + _hash(ix, iy, iz, seed + 1) - y) ** 2
                                + (iz + _hash(ix, iy, iz, seed + 2) - z) ** 2).astype(F)
                    near = d < f1
                    f2 = np.where(near, f1, np.minimum(f2, d))
                    idv = np.where(near, _hash(ix, iy, iz, seed + 3), idv)
                    f1 = np.where(near, d, f1)
    return f1, f2 - f1, idv


# ───────────── Maillage ─────────────
def to_mesh(name, grid, d, keep_quads=True):
    """Champ -> objet Blender (surface d = 0)."""
    h = grid.h
    d = np.ascontiguousarray(np.broadcast_to(d, grid.shape), dtype=F)
    vdb = openvdb.FloatGrid(background=3 * h)
    vdb.copyFromArray(np.clip(d, -3 * h, 3 * h))
    pts, quads = vdb.convertToQuads(isovalue=0.0)
    pts = pts * h + grid.lo
    me = bpy.data.meshes.new(name)
    me.from_pydata(pts.tolist(), [], quads.tolist())
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    return ob


def verts(ob):
    a = np.empty(len(ob.data.vertices) * 3, F)
    ob.data.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def set_verts(ob, a):
    ob.data.vertices.foreach_set('co', a.astype(F).ravel())
    ob.data.update()


def normals(ob):
    a = np.empty(len(ob.data.vertices) * 3, F)
    ob.data.vertex_normals.foreach_get('vector', a)
    return a.reshape(-1, 3)


def set_color(ob, rgb, name='Col'):
    """Couleur lineaire par sommet."""
    me = ob.data
    at = me.color_attributes.get(name) or me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    c = np.ones((len(me.vertices), 4), F)
    c[:, :3] = rgb
    at.data.foreach_set('color', c.ravel())
    me.color_attributes.active_color = at
    return at


def srgb(hexa):
    """#RRGGBB -> lineaire."""
    h = hexa.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], F)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)

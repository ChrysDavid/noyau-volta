"""blender --background --factory-startup --python build_hull.py
Plateforme commune aux trois arenes : une longue coque de pirogue, pont en bois, listel de metal et ligne de lumiere.
Couleur = teinte x occlusion, alpha = lumiere propre, uv = (metal, rugosite)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env import *

WOOD, WOOD2, METAL, GLOW = C('#7A5438'), C('#3C2A20'), C('#8F8674'), C('#FFF1C9')
A, B, N = 9.7, 2.62, 3.4
LANE_X, LANE_Z = 4.42, 1.46
SEG = 132

t = np.linspace(0, 2 * np.pi, SEG, endpoint=False) + np.pi / SEG
# Repartition : plus de points dans les pointes
ct, stt = np.cos(t), np.sin(t)
px = A * np.sign(ct) * np.abs(ct) ** (2 / N)
pz = B * np.sign(stt) * np.abs(stt) ** (2 / N)
d = np.gradient(np.concatenate([[px[-1]], px, [px[0]]]))[1:-1], np.gradient(np.concatenate([[pz[-1]], pz, [pz[0]]]))[1:-1]
L = np.hypot(*d)
nx, nz = d[1] / L, -d[0] / L
if (nx * px + nz * pz).mean() < 0:
    nx, nz = -nx, -nz
rise = 0.62 * step(7.6, 9.9, np.abs(px)) ** 1.5


def ring(off, y, lift=1.0, squeeze=0.0):
    k = 1 - squeeze * step(6.5, 9.8, np.abs(px))
    return np.column_stack([px + nx * off, y + rise * lift, (pz + nz * off) * k])


def band(rows, c, metal, rough, e=0.0, s=30):
    P = np.stack([ring(*r) for r in rows])
    g = sheet(P, close_v=True, c=c, e=e, s=s)
    # Orientation : la normale doit fuir le centre (ou monter)
    n = np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]])
    ce = g.v[g.f].mean(1)
    out = ce * (1, 0, 1) * 0.15 + np.array((0, 1.0, 0)) * (1 if rows[0][1] >= rows[-1][1] - 0.2 and rows[-1][0] <= rows[0][0] + 9 else 1)
    if (n * out).sum() < 0:
        g.f = g.f[:, ::-1]
    g.mat = (metal, rough)
    return g


parts = []
# Pont : de la fosse de la piste jusqu'au listel
inner = []
for a, b in zip(ct, stt):
    k = min(LANE_X / max(abs(a), 1e-4), LANE_Z / max(abs(b), 1e-4))
    inner.append((a * k, 0.0, b * k))
inner = np.array(inner, F)
outer = ring(-0.36, 0.0, 0.55)
rows = [inner * (1 - q) + outer * q for q in (0, 0.3, 0.65, 1)]
deck = sheet(np.stack(rows), close_v=True, c=WOOD, s=60)
if np.cross(deck.v[deck.f[0, 1]] - deck.v[deck.f[0, 0]], deck.v[deck.f[0, 2]] - deck.v[deck.f[0, 0]])[1] < 0:
    deck.f = deck.f[:, ::-1]
deck.mat = (0.0, 0.62)
parts.append(deck)
# Fosse sous la piste
pit = np.stack([inner, inner * (1, 1, 1) - (0, 0.9, 0)])
p = sheet(pit, close_v=True, c=WOOD2, s=30)
n0 = np.cross(p.v[p.f[0, 1]] - p.v[p.f[0, 0]], p.v[p.f[0, 2]] - p.v[p.f[0, 0]])
if n0 @ p.v[p.f[0]].mean(0) > 0:
    p.f = p.f[:, ::-1]
p.mat = (0.0, 0.8)
parts.append(p)
bottom = Geo([(-LANE_X, -0.9, -LANE_Z), (-LANE_X, -0.9, LANE_Z), (LANE_X, -0.9, LANE_Z), (LANE_X, -0.9, -LANE_Z)], [[0, 1, 2], [0, 2, 3]], c=WOOD2, s=30)
bottom.mat = (0.0, 0.9)
parts.append(bottom)
S = 1.0
parts += [
    band([(-0.36, 0.0, 0.55), (-0.355, -0.035, 0.55), (-0.325, -0.035, 0.6)], METAL * 0.4, 0.8, 0.5),
    band([(-0.325, -0.030, 0.6), (-0.295, -0.030, 0.62)], GLOW, 0, 0.5, e=1.0),
    band([(-0.295, -0.035, 0.62), (-0.27, 0.0, 0.65), (-0.235, 0.105, 0.72), (-0.20, 0.125, 0.75)], WOOD * 0.8, 0.0, 0.5, s=40),
    band([(-0.20, 0.125, 0.75), (-0.06, 0.135, 0.9), (-0.01, 0.115, 1.0), (0.012, 0.075, 1.0), (0.012, 0.0, 1.0), (-0.01, -0.03, 1.0)], METAL, 0.85, 0.36, s=35),
    band([(-0.01, -0.03, 1.0), (-0.045, -0.04, 1.0), (-0.045, -0.052, 1.0)], WOOD2, 0.0, 0.6),
    band([(-0.040, -0.052, 1.0), (-0.040, -0.088, 1.0)], GLOW, 0, 0.5, e=1.0),
    band([(-0.045, -0.088, 1.0), (-0.045, -0.10, 1.0), (0.0, -0.115, 1.0), (0.012, -0.14, 1.0), (0.0, -0.17, 1.0)], WOOD2 * 1.3, 0.0, 0.5),
    band([(0.0, -0.17, 1.0), (-0.055, -0.36, 0.92, 0.05), (-0.062, -0.375, 0.92, 0.05)], WOOD * 0.72, 0.0, 0.55),
    band([(-0.062, -0.375, 0.92, 0.05), (-0.040, -0.377, 0.92, 0.05), (-0.115, -0.60, 0.8, 0.12), (-0.13, -0.615, 0.8, 0.12)], WOOD * 0.62, 0.0, 0.55),
    band([(-0.13, -0.615, 0.8, 0.12), (-0.105, -0.617, 0.8, 0.12), (-0.24, -0.90, 0.6, 0.22), (-0.62, -1.20, 0.35, 0.4)], WOOD * 0.5, 0.0, 0.5),
]


class White:
    def __call__(self, d):
        return np.ones((*d.shape[:-1], 3), F)


res = solve(parts, White(), (0, 1, 0), (0, 0, 0), 48, bounce=1, water=(0.45, 0.45, 0.45), reach=3.0)
g = Glb()
for q, d in zip(parts, res):
    d['w'] = np.full(len(d['pos']), q.mat[0], F)
    d['r'] = np.full(len(d['pos']), q.mat[1], F)
rr = np.concatenate([d['r'] for d in res])
d = join(res)
ao = d['light']
col = d['alb'] * np.where(d['e'][:, None] > 0.5, 1, ao)
uv = np.column_stack([d['w'], 1 - rr])
g.static('hull', blender_axes(d['pos']), blender_axes(d['nor']), d['tri'], uv=uv, col=np.column_stack([np.sqrt(np.clip(col, 0, 1)), d['e']]))
g.save(os.path.join(OUT, 'hull.glb'))
print('coque', len(d['pos']), 'sommets', len(d['tri']), 'triangles', os.path.getsize(os.path.join(OUT, 'hull.glb')) // 1024, 'Ko')

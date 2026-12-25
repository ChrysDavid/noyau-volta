"""blender --background --python build_champion.py -- <elephant|hippo|hyena> [qualite 0..1] [taille texture]

Volume detaille -> maillage leger deplie -> cuisson Cycles -> peinture par texel -> GLB + textures.
"""
import importlib
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import numpy as np
from glb import Glb, weld
from rig import pack
from sdf import F, normals, to_mesh, verts

name = sys.argv[sys.argv.index('--') + 1]
extra = sys.argv[sys.argv.index('--') + 2:]
FINE = float(extra[0]) if extra else 1.0
SIZE = int(extra[1]) if len(extra) > 1 else 1024
OUT = os.path.join(HERE, '..', 'models')
RAW = os.path.join(HERE, '_raw')
os.makedirs(OUT, exist_ok=True)
os.makedirs(RAW, exist_ok=True)
M = importlib.import_module(name)
t0 = time.time()
log = lambda *a: print(f'[{name} {time.time() - t0:6.1f}s]', *a, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 1
sc.world = bpy.data.worlds.new('w')

parts = [('skin', M.skin, 0.014 / FINE), ('armor', M.armor, 0.0125 / FINE)]
if hasattr(M, 'horn'):
    parts.append(('horn', M.horn, 0.012 / FINE))
if name == 'hyena':
    parts = [('skin', M.skin, 0.0095 / FINE), ('armor', M.armor, 0.0075 / FINE)]


def select(active, *others):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (*others, active):
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


# ───────────── Volumes detailles et versions legeres ─────────────
high, low = {}, {}
for part, fn, h in parts:
    g = M.grid(h)
    ob = to_mesh('hi_' + part, g, fn(g))
    n = len(ob.data.vertices)
    lo = ob.copy()
    lo.data = ob.data.copy()
    lo.name = 'lo_' + part
    sc.collection.objects.link(lo)
    select(lo)
    # Lissage leger puis reduction symetrique
    md = lo.modifiers.new('s', 'SMOOTH')
    md.iterations = 3
    md.factor = 0.4
    bpy.ops.object.modifier_apply(modifier='s')
    md = lo.modifiers.new('d', 'DECIMATE')
    md.ratio = M.COUNTS[part] / (len(lo.data.polygons) * 2)
    md.use_collapse_triangulate = True
    md.use_symmetry = True
    md.symmetry_axis = 'Y'
    bpy.ops.object.modifier_apply(modifier='d')
    lo.data.polygons.foreach_set('use_smooth', np.ones(len(lo.data.polygons), bool))
    high[part], low[part] = ob, lo
    log(part, 'detail', n, 'sommets -> leger', len(lo.data.polygons), 'triangles')

# ───────────── Depliage commun ─────────────
objs = [low[p] for p, _, _ in parts]
select(objs[0], *objs[1:])
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=np.deg2rad(62), island_margin=0.0025, area_weight=0.2, scale_to_bounds=False)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.0035, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')
log('depliage')

# ───────────── Cuisson ─────────────
mat_hi = bpy.data.materials.new('hi')
mat_hi.use_nodes = True
nt = mat_hi.node_tree
nt.nodes.clear()
geo = nt.nodes.new('ShaderNodeNewGeometry')
em = nt.nodes.new('ShaderNodeEmission')
outn = nt.nodes.new('ShaderNodeOutputMaterial')
nt.links.new(em.outputs[0], outn.inputs[0])
for ob in high.values():
    ob.data.materials.clear()
    ob.data.materials.append(mat_hi)

images = {}


def image(key, fl=True):
    if key not in images:
        im = bpy.data.images.new(key, SIZE, SIZE, alpha=True, float_buffer=fl)
        im.colorspace_settings.name = 'Non-Color'
        im.generated_color = (0, 0, 0, 0)
        images[key] = im
    return images[key]


mats = {}
for part, ob in low.items():
    mt = bpy.data.materials.new('lo_' + part)
    mt.use_nodes = True
    node = mt.node_tree.nodes.new('ShaderNodeTexImage')
    mt.node_tree.nodes.active = node
    ob.data.materials.clear()
    ob.data.materials.append(mt)
    mats[part] = node


def bake(kind, key, samples=1, **k):
    sc.cycles.samples = samples
    for part, _, _ in parts:
        mats[part].image = image(key)
        select(low[part], high[part])
        for o in low.values():
            o.hide_render = o is not low[part]
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.035, max_ray_distance=0.09,
                            margin=6, use_clear=False, **k)
    a = np.empty(SIZE * SIZE * 4, F)
    images[key].pixels.foreach_get(a)
    log('cuisson', key)
    return a.reshape(SIZE, SIZE, 4)


for l in list(em.inputs[0].links):
    nt.links.remove(l)
nt.links.new(geo.outputs['Position'], em.inputs[0])
pos = bake('EMIT', 'pos')
nrm = bake('NORMAL', 'normal', normal_space='TANGENT')
onr = bake('NORMAL', 'onormal', normal_space='OBJECT')
for l in list(em.inputs[0].links):
    nt.links.remove(l)
nt.links.new(geo.outputs['Pointiness'], em.inputs[0])
pnt = bake('EMIT', 'point')
sc.world.light_settings.distance = 0.9
ao = bake('AO', 'ao', samples=48)
# Identite de la partie : aplat par piece
for l in list(em.inputs[0].links):
    nt.links.remove(l)
sc.cycles.samples = 1
ids = np.zeros((SIZE, SIZE), np.int8) - 1
for i, (part, _, _) in enumerate(parts):
    im = bpy.data.images.new('id' + part, SIZE, SIZE, alpha=True, float_buffer=True)
    im.generated_color = (0, 0, 0, 0)
    mats[part].image = im
    em.inputs[0].default_value = (1, 1, 1, 1)
    for o in low.values():
        o.hide_render = o is not low[part]
    select(low[part], high[part])
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=0.035, max_ray_distance=0.09, margin=6, use_clear=True)
    a = np.empty(SIZE * SIZE * 4, F)
    im.pixels.foreach_get(a)
    ids[a.reshape(SIZE, SIZE, 4)[..., 0] > 0.5] = i
log('identites')

# ───────────── Peinture par texel ─────────────
col = np.zeros((SIZE, SIZE, 3), F)
orm = np.zeros((SIZE, SIZE, 3), F)
glo = np.zeros((SIZE, SIZE, 3), F)
orm[...] = (1, 0.8, 0)
lum = np.clip((pnt[..., 0] - 0.5) * 6, -1, 1)
for i, (part, _, _) in enumerate(parts):
    k = ids == i
    if not k.any():
        continue
    P, N = pos[k][:, :3], onr[k][:, :3] * 2 - 1
    c, r, m = M.paint(P, N, part, lum[k])
    gk, go = M.glow(P, part)
    col[k] = np.clip(c, 0, 1)
    orm[k] = np.column_stack([ao[k][:, 0], r, m])
    glo[k] = np.column_stack([gk, go, np.zeros(len(gk))])
log('peinture')
to_srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-6) ** (1 / 2.4) - 0.055)
# Occlusion legerement teintee dans la couleur, le reste reste dans le canal dedie
col = col * (0.55 + 0.45 * orm[..., :1])


def dump(tag, a):
    np.save(os.path.join(RAW, f'{name}_{tag}.npy'), (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)[::-1])


dump('color', to_srgb(col))
dump('orm', orm)
dump('glow', glo)
dump('normal', nrm[..., :3])

# ───────────── Export ─────────────
P, N, T, U, J, W, I = [], [], [], [], [], [], []
names = [b[0] for b in M.BONES]
base = 0
for part, _, _ in parts:
    me = low[part].data
    me.calc_tangents(uvmap=me.uv_layers[0].name)
    nl = len(me.loops)
    get = lambda src, attr, n, d: (lambda a: (src.foreach_get(attr, a), a.reshape(-1, n))[1])(np.empty(nl * n, d))
    vi = np.empty(nl, np.int32)
    me.loops.foreach_get('vertex_index', vi)
    v = verts(low[part])
    ln, lt = get(me.loops, 'normal', 3, F), get(me.loops, 'tangent', 3, F)
    sgn = np.empty(nl, F)
    me.loops.foreach_get('bitangent_sign', sgn)
    uv = get(me.uv_layers[0].data, 'uv', 2, F)
    # Triangles ecrases dans l'axe de symetrie : normale nulle, on prend celle du coin voisin valide le plus proche
    bad = np.linalg.norm(ln, axis=1) < 0.5
    if bad.any():
        ok = np.nonzero(~bad)[0]
        for i in np.nonzero(bad)[0]:
            ln[i] = ln[ok[np.argmin(((v[vi[ok]] - v[vi[i]]) ** 2).sum(1))]]
    acc = M.horn_weights(v) if part == 'horn' and hasattr(M, 'horn_weights') else ({'head': np.ones(len(v), F)} if part == 'horn' else M.weights(v))
    j, w = pack(acc, names, len(v))
    first, inv = weld((v[vi], 1e4), (ln, 90), (uv, 16000), (sgn[:, None], 1))
    # Tangente moyenne, remise d'equerre ; perpendiculaire quelconque la ou le depliage est degenere
    ta = np.zeros((len(first), 3), np.float64)
    np.add.at(ta, inv, lt)
    nn = ln[first]
    ta -= nn * (ta * nn).sum(1, keepdims=True)
    size = np.linalg.norm(ta, axis=1)
    alt = np.cross(nn, np.where(np.abs(nn[:, :1]) > 0.8, [[0, 1, 0]], [[1, 0, 0]]))
    ta = np.where(size[:, None] > 0.05, ta, alt)
    ta /= np.linalg.norm(ta, axis=1, keepdims=True)
    P.append(v[vi][first]); N.append(nn); T.append(np.column_stack([ta, np.where(sgn[first] < 0, -1, 1)])); U.append(uv[first])
    J.append(j[vi][first]); W.append(w[vi][first]); I.append(inv + base)
    base += len(first)
g = Glb()
m, _ = g.mesh('body', np.vstack(P), np.vstack(N), np.concatenate(I), uv=np.vstack(U), tan=np.vstack(T), joints=np.vstack(J), weights=np.vstack(W), quantize=False)
sk = g.skin(M.BONES)
g.node(name, m, skin=sk, root=True, extras={'eye': [M.EYE[0], M.EYE[2], M.EYE[1]], 'eyeR': M.EYE_R})
path = os.path.join(OUT, name + '.glb')
g.save(path)
log('GLB', os.path.getsize(path) // 1024, 'Ko', base, 'sommets', sum(map(len, I)) // 3, 'triangles')

"""blender --background --python build_core.py : noyau + coeur lumineux -> models/core.glb (couleur : relief, usure, piece)."""
import os
import sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import numpy as np
import core as C
from glb import Glb, weld
from sdf import F, normals, to_mesh, verts

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.world = bpy.data.worlds.new('w')
g = C.grid(0.0090)
out = Glb()
objs = []
for name, d, count, tag in zip(('blades', 'ring', 'caps'), C.fields(g), (5200, 2200, 900), (0.0, 0.5, 1.0)):
    ob = to_mesh(name, g, d)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    m = ob.modifiers.new('s', 'SMOOTH'); m.iterations = 2; m.factor = 0.35
    bpy.ops.object.modifier_apply(modifier='s')
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = count / (len(ob.data.polygons) * 2); m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='d')
    ob.data.polygons.foreach_set('use_smooth', np.ones(len(ob.data.polygons), bool))
    objs.append((ob, tag))
# Occlusion par sommet
for ob, _ in objs:
    ob.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    mt = bpy.data.materials.new('m'); mt.use_nodes = True
    ob.data.materials.append(mt)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    sc.cycles.samples = 64
    sc.world.light_settings.distance = 0.25
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
P, N, K, I, base = [], [], [], [], 0
for ob, tag in objs:
    me = ob.data
    v, n = verts(ob), normals(ob)
    ao = np.empty(len(v) * 4, F); me.color_attributes['ao'].data.foreach_get('color', ao); ao = ao.reshape(-1, 4)[:, 0]
    # Courbure : moyenne des ecarts aux voisins le long de la normale
    e = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
    cur, cnt = np.zeros(len(v)), np.zeros(len(v))
    dv = v[e[:, 1]] - v[e[:, 0]]; L = np.linalg.norm(dv, axis=1) + 1e-6
    np.add.at(cur, e[:, 0], -(dv * n[e[:, 0]]).sum(1) / L); np.add.at(cur, e[:, 1], (dv * n[e[:, 1]]).sum(1) / L)
    np.add.at(cnt, e[:, 0], 1); np.add.at(cnt, e[:, 1], 1)
    wear = np.clip(cur / np.maximum(cnt, 1) * 2.2 - 0.12, 0, 1)
    t = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', t)
    P.append(v); N.append(n); K.append(np.column_stack([ao, wear, np.full(len(v), tag), np.ones(len(v))])); I.append(t + base)
    base += len(v)
P, N, K, I = np.vstack(P), np.vstack(N), np.vstack(K), np.concatenate(I)
out.static('shell', P, N, I, col=K)
path = os.path.join(HERE, '..', 'models', 'core.glb')
out.save(path)
print('[core]', len(P), 'sommets', len(I) // 3, 'triangles', os.path.getsize(path) // 1024, 'Ko')
if '--apercu' in sys.argv:
    import preview
    from sdf import set_color
    for ob, _ in objs:
        ob.data.color_attributes.remove(ob.data.color_attributes['ao'])
        set_color(ob, np.tile(np.array((0.03, 0.03, 0.035), F), (len(ob.data.vertices), 1)))
    q = C.pod(g.p(), 0.66, 0.385)[0]
    s = to_mesh('light', g, q); set_color(s, np.tile(np.array((1, .9, .6), F), (len(s.data.vertices), 1)))
    preview.sheet(sys.argv[-1], [(-90, 12), (-60, 16), (0, 5)], target=(0, 0, 0), size=1.8, res=420)

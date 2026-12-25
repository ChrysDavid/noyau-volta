"""Planche de controle rapide (Workbench) : plusieurs angles dans une seule image."""
import math
import os
import bpy
import numpy as np


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if bpy.context.scene.world is None:
        bpy.context.scene.world = bpy.data.worlds.new('w')


def sheet(path, views, target=(0, 0, 1.2), size=4.6, res=420, cols=3, color='VERTEX', light='STUDIO'):
    """views : liste de (azimut, elevation) en degres. Assemble les vues dans `path` (png)."""
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = light
    sh.color_type = color
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.show_shadows = True
    sc.display.shadow_shift = 0.1
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.film_transparent = False
    sc.world.color = (0.32, 0.36, 0.38)
    cam = bpy.data.cameras.new('c')
    cam.type = 'ORTHO'
    cam.ortho_scale = size
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    tiles = []
    for i, (az, el) in enumerate(views):
        a, e = math.radians(az), math.radians(el)
        d = (math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))
        co.location = [target[k] + d[k] * 12 for k in range(3)]
        import mathutils
        co.rotation_euler = mathutils.Vector([-d[0], -d[1], -d[2]]).to_track_quat('-Z', 'Y').to_euler()
        f = path + f'.{i}.png'
        sc.render.filepath = f
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(f)
        a = np.empty(res * res * 4, np.float32)
        im.pixels.foreach_get(a)
        tiles.append(a.reshape(res, res, 4))
        bpy.data.images.remove(im)
        os.remove(f)
    rows = math.ceil(len(tiles) / cols)
    out = np.ones((rows * res, cols * res, 4), np.float32)
    for i, t in enumerate(tiles):
        r, c = rows - 1 - i // cols, i % cols
        out[r * res:(r + 1) * res, c * res:(c + 1) * res] = t
    im = bpy.data.images.new('sheet', cols * res, rows * res)
    im.pixels.foreach_set(out.ravel())
    im.filepath_raw = path
    im.file_format = 'PNG'
    im.save()
    sc.collection.objects.unlink(co)

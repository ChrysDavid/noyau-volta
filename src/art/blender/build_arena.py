"""blender --background --factory-startup --python build_arena.py -- <vonkoro|bassam|ebrie> [rayons]"""
import importlib
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import env
from env import *

args = sys.argv[sys.argv.index('--') + 1:]
name, rays = args[0], int(args[1]) if len(args) > 1 else 36
A = importlib.import_module('arena_' + name)
t0 = time.time()
b = A.build()
print(f'[{name}] formes {time.time() - t0:.1f}s', flush=True)
geos = [b['ground'], *b['solid'], *b['leaf']]
moving = b.get('moving', {})
res = solve([*geos, *[g for gs in moving.values() for g in gs['geo']]], Sky(A.SKY, A.AMB), A.SUN, A.SUN_COL, rays, b.get('lamps', ()), water=A.WATER_TINT, extra=b.get('shadow', ()), fill=getattr(A, 'FILL', None))
print(f'[{name}] lumiere {time.time() - t0:.1f}s', flush=True)
g = Glb()
ns, nl = len(b['solid']), len(b['leaf'])
put(g, 'ground', res[0])
put(g, 'solid', join(res[1:1 + ns]))
if nl:
    put(g, 'leaf', join(res[1 + ns:1 + ns + nl]))
i = 1 + ns + nl
for key, m in moving.items():
    n = len(m['geo'])
    d = join(res[i:i + n])
    d['pos'] = d['pos'] - np.asarray(m['at'], F)
    put(g, key, d, extras={'at': list(map(float, m['at'])), **m.get('extras', {})})
    i += n
for k, pts in enumerate(b.get('tufts', ())):
    if not len(pts):
        continue
    P = np.column_stack([pts[:, 0], b['H'](pts[:, 0], pts[:, 1]), pts[:, 1]])
    r = np.random.default_rng(k)
    li = sample_light(res[0], P)
    al = A.tuft_color(P, r)
    tufts(g, f'tufts{k}', P, r.uniform(0.35, 1.0, len(P)), al * li)
shore_map(b['H'], name)
if 'sockets' in b:
    g.j['scenes'][0]['extras'] = b['sockets']
g.save(os.path.join(OUT, f'arena_{name}.glb'))
print(f'[{name}] FINI {time.time() - t0:.1f}s, {os.path.getsize(os.path.join(OUT, f"arena_{name}.glb")) / 1024:.0f} Ko', flush=True)

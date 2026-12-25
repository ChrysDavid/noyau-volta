"""Compresse les cuissons brutes (_raw/*.npy) en images pour le jeu. Python systeme + Pillow."""
import glob
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'models')
only = sys.argv[1:] or None
for f in sorted(glob.glob(os.path.join(HERE, '_raw', '*.npy'))):
    n = os.path.basename(f)[:-4]
    if only and not any(n.startswith(o) for o in only):
        continue
    a = np.load(f)
    im = Image.fromarray(a)
    if n.endswith('_normal'):
        out = os.path.join(OUT, n + '.jpg')
        im.convert('RGB').save(out, quality=90, subsampling=0, optimize=True)
    else:
        out = os.path.join(OUT, n + '.webp')
        q = {'glow': 88, 'orm': 84, 'color': 88}.get(n.split('_')[-1], 86)
        im.save(out, quality=q, method=6)
    print(os.path.basename(out), im.size, os.path.getsize(out) // 1024, 'Ko')

# Ciels : panorama net et sphere d'ambiance
for f in sorted(glob.glob(os.path.join(HERE, '_raw', 'sky_*.png'))):
    n = os.path.basename(f)[:-4]
    if only and not any(n.startswith(o) for o in only):
        continue
    out = os.path.join(OUT, n + '.webp')
    Image.open(f).convert('RGB').save(out, quality=86 if n.endswith('front') else 90, method=6)
    print(os.path.basename(out), os.path.getsize(out) // 1024, 'Ko')

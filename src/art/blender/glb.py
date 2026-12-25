"""Ecriture directe d'un GLB compact (attributs quantifies, KHR_mesh_quantization).

Repere de sortie : Y vers le haut (x, z, -y), comme three.js. Aucun materiau : le jeu fournit les siens.
"""
import json
import struct
import numpy as np

COMP = {np.dtype('int8'): 5120, np.dtype('uint8'): 5121, np.dtype('int16'): 5122, np.dtype('uint16'): 5123,
        np.dtype('uint32'): 5125, np.dtype('float32'): 5126}
KIND = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}


def yup(v):
    v = np.asarray(v, np.float32)
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def q8(v):
    v = np.clip(np.round(v * 127), -127, 127).astype(np.int8)
    return np.column_stack([v, np.zeros(len(v), np.int8)]) if v.shape[1] == 3 else v


class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.j = {'asset': {'version': '2.0', 'generator': 'noyau-volta'}, 'scene': 0, 'scenes': [{'nodes': []}],
                  'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [],
                  'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization']}

    def _acc(self, a, normalized=False, target=None, minmax=False):
        a = np.ascontiguousarray(a)
        while len(self.bin) % 4:
            self.bin.append(0)
        view = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': a.nbytes}
        if target:
            view['target'] = target
        n = a.shape[1] if a.ndim > 1 else 1
        if target == 34962:
            view['byteStride'] = a.strides[0]
        self.bin += a.tobytes()
        self.j['bufferViews'].append(view)
        acc = {'bufferView': len(self.j['bufferViews']) - 1, 'componentType': COMP[a.dtype], 'count': len(a), 'type': KIND[n]}
        if normalized:
            acc['normalized'] = True
        if minmax:
            acc['min'], acc['max'] = a.min(0).tolist(), a.max(0).tolist()
        self.j['accessors'].append(acc)
        return len(self.j['accessors']) - 1

    def mesh(self, name, pos, nor, idx, uv=None, col=None, tan=None, joints=None, weights=None, quantize=True):
        """pos/nor/tan en repere Blender. Renvoie (indice du maillage, transformation de dequantification)."""
        p = yup(pos)
        attrs, tr = {}, None
        if quantize:
            lo, hi = p.min(0), p.max(0)
            c, s = (lo + hi) / 2, float(max((hi - lo).max() / 2, 1e-6))
            q = np.zeros((len(p), 4), np.int16)
            q[:, :3] = np.round((p - c) / s * 32767)
            view = self._acc(q, True, 34962)
            a = self.j['accessors'][view]
            a['type'] = 'VEC3'
            a['min'], a['max'] = q[:, :3].min(0).tolist(), q[:, :3].max(0).tolist()
            attrs['POSITION'] = view
            tr = (c.tolist(), [s] * 3)
        else:
            attrs['POSITION'] = self._acc(p, False, 34962, True)
        n = self._acc(q8(yup(nor)), True, 34962)
        self.j['accessors'][n]['type'] = 'VEC3'
        attrs['NORMAL'] = n
        if tan is not None:
            t = np.column_stack([yup(tan[:, :3]), tan[:, 3]])
            attrs['TANGENT'] = self._acc(q8(t), True, 34962)
        if uv is not None:
            u = np.column_stack([uv[:, 0], 1 - uv[:, 1]])
            attrs['TEXCOORD_0'] = self._acc(np.round(np.clip(u, 0, 1) * 65535).astype(np.uint16), True, 34962)
        if col is not None:
            attrs['COLOR_0'] = self._acc(np.round(np.clip(col, 0, 1) * 255).astype(np.uint8), True, 34962)
        if joints is not None:
            attrs['JOINTS_0'] = self._acc(joints.astype(np.uint8), False, 34962)
            attrs['WEIGHTS_0'] = self._acc(weights.astype(np.uint8), True, 34962)
        it = np.uint16 if len(p) < 65536 else np.uint32
        prim = {'attributes': attrs, 'indices': self._acc(np.asarray(idx).ravel().astype(it), False, 34963)}
        self.j['meshes'].append({'name': name, 'primitives': [prim]})
        return len(self.j['meshes']) - 1, tr

    def node(self, name, mesh=None, t=None, s=None, r=None, children=None, skin=None, root=False, extras=None):
        n = {'name': name}
        for k, v in (('mesh', mesh), ('translation', t), ('scale', s), ('rotation', r), ('children', children), ('skin', skin), ('extras', extras)):
            if v is not None:
                n[k] = v
        self.j['nodes'].append(n)
        i = len(self.j['nodes']) - 1
        if root:
            self.j['scenes'][0]['nodes'].append(i)
        return i

    def static(self, name, *a, extras=None, **k):
        m, tr = self.mesh(name, *a, **k)
        return self.node(name, m, *(tr or (None, None)), root=True, extras=extras)

    def skin(self, bones):
        """bones : liste (nom, parent, position Blender). Rotations de repos nulles : l'animation est ecrite en axes du modele."""
        self.j.setdefault('skins', [])
        pos = {n: yup(p) for n, _, p in bones}
        ids = {n: self.node(n, t=(pos[n] - (pos[q] if q else 0)).tolist()) for n, q, _ in bones}
        for n, q, _ in bones:
            if q:
                self.j['nodes'][ids[q]].setdefault('children', []).append(ids[n])
            else:
                self.j['scenes'][0]['nodes'].append(ids[n])
        ibm = np.tile(np.eye(4, dtype=np.float32), (len(bones), 1, 1))
        for i, (n, _, _) in enumerate(bones):
            ibm[i, 3, :3] = -pos[n]
        self.j['skins'].append({'joints': [ids[n] for n, _, _ in bones], 'inverseBindMatrices': self._acc(ibm.reshape(-1, 16))})
        return len(self.j['skins']) - 1

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)))
            f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin))


def weld(*cols):
    """Regroupe les coins de faces identiques. Renvoie (indices uniques, indices de triangles)."""
    key = np.column_stack([np.round(np.asarray(c, np.float64) * m).astype(np.int64) for c, m in cols])
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return first, inv.reshape(-1)

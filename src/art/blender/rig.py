"""Poids d'os calcules depuis les formes : chaque partie du corps repond a sa propre chaine."""
import numpy as np
from sdf import F


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def along(p, pts):
    """Distance et abscisse curviligne normalisee par segment (0..n-1) sur une ligne brisee."""
    best = tb = None
    for i in range(len(pts) - 1):
        a, b = np.array(pts[i], F), np.array(pts[i + 1], F)
        ba = b - a
        q = np.stack(p, 1) - a
        t = np.clip(q @ ba / (ba @ ba), 0, 1)
        d = np.linalg.norm(q - t[:, None] * ba, axis=1)
        if best is None:
            best, tb = d, t
        else:
            k = d < best
            best, tb = np.where(k, d, best), np.where(k, i + t, tb)
    return best, tb


def split(t, n, soft=0.35):
    """Repartit l'abscisse t entre n os consecutifs avec un fondu autour de chaque articulation."""
    out = np.zeros((len(t), n), F)
    prev = np.ones(len(t), F)
    for i in range(n):
        nxt = step(i + 1 - soft, i + 1 + soft, t) if i < n - 1 else np.zeros(len(t), F)
        out[:, i] = np.clip(prev - nxt, 0, 1)
        prev = nxt
    return out


def blend(parts, tau=0.055):
    """parts : liste de (distance signee, {os: poids}). Fondu doux par proximite."""
    dmin = np.min([d for d, _ in parts], 0)
    acc = {}
    for d, w in parts:
        g = np.exp(-(d - dmin) / tau)
        for b, v in w.items():
            acc[b] = acc.get(b, 0) + g * v
    return acc


def pack(acc, names, n):
    W = np.zeros((n, len(names)), F)
    for b, v in acc.items():
        W[:, names.index(b)] = v
    W /= W.sum(1, keepdims=True)
    top = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, top, 1)
    w /= w.sum(1, keepdims=True)
    q = np.round(w * 255).astype(np.int32)
    q[:, 0] += 255 - q.sum(1)  # somme exacte
    return top.astype(np.uint8), q.astype(np.uint8)

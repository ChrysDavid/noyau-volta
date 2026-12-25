"""Texture de rides raccordable : somme d'ondes au spectre directionnel, synthetisee par FFT. Python systeme."""
import os
import numpy as np
from PIL import Image

N = 256
rng = np.random.default_rng(4)
k = np.fft.fftfreq(N, 1 / N)
kx, ky = np.meshgrid(k, k)
kk = np.hypot(kx, ky)
kk[0, 0] = 1
ang = np.arctan2(ky, kx)
P = np.exp(-(3.5 / kk) ** 2) / kk ** 3.1 * (0.25 + np.cos(ang - 0.5) ** 2) * np.exp(-(kk / 60) ** 2)
P[0, 0] = 0
h = np.fft.ifft2(np.sqrt(P) * np.exp(1j * rng.uniform(0, 2 * np.pi, (N, N)))).real
h /= np.abs(h).max()
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * N / 26
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 26
n = np.dstack([-gx, -gy, np.ones_like(h) * 1.6])
n /= np.linalg.norm(n, axis=2, keepdims=True)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'models', 'ripples.webp')
Image.fromarray(((n * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8)).save(out, quality=92, method=6)
print(os.path.getsize(out) // 1024, 'Ko', n[..., 0].std())

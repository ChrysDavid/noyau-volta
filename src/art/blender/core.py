"""Le noyau : une graine-turbine. Six pales helicoidales de metal noir autour d'un coeur de lumiere.

L'helice a un role : quand le noyau tourne sur son axe, les pales semblent avancer dans le sens de la poussee.
"""
import numpy as np
from sdf import F, Grid, smax

A, B, BLADES, TWIST = 0.78, 0.50, 6, 1.75


def pod(p, a=A, b=B, k=0.72):
    """Fuseau pointu : rayon b au centre, nul a |x| = a."""
    x = np.clip(np.abs(p[0]) / F(a), 0, 1)
    r = F(b) * (F(1) - x ** F(2.0)) ** F(k)
    rho = np.sqrt(p[1] ** 2 + p[2] ** 2)
    slope = F(1) / np.sqrt(F(1) + (F(b / a * 1.6) * x) ** 2)
    return np.maximum((rho - r) * slope, (np.abs(p[0]) - F(a)) * F(0.7)), rho, r


def fields(g):
    p = g.p()
    X, Y, Z = p
    d, rho, r = pod(p)
    ax = np.abs(X)
    t = np.clip(ax / F(A), 0, 1)
    seg = F(2 * np.pi / BLADES)
    psi = np.mod(np.arctan2(Z, Y) - F(TWIST) * X / F(A) * F(0.9), seg) - seg / 2
    w = F(0.088) * (F(1) - t ** 2) ** F(0.5) + F(0.012)
    arc = np.abs(rho * np.sin(np.clip(psi, -1.5, 1.5)))
    pitch = F(1) / np.sqrt(F(1) + (rho * F(TWIST * 0.9 / A)) ** 2)
    # Pale : bombee dehors, bord d'attaque plus haut que le bord de fuite
    lift = F(0.030) * np.clip(psi / seg * 2, -1, 1) * (F(1) - t)
    blade = smax(np.abs(d - lift) - F(0.030), (arc - w) * pitch, 0.026)
    blade = np.maximum(blade, ax - F(0.70))
    # Pointes lisses
    cap = smax(d - F(0.028), F(0.575) - ax, 0.03)
    cap = smax(cap, -np.maximum(np.abs(ax - F(0.632)) - F(0.010), -(d - F(0.004))), 0.008)
    # Anneau equatorial flottant : le curseur qui se lit contre les graduations de la piste
    q = np.maximum(np.abs(rho - F(0.640)) - F(0.021), np.abs(X) - F(0.034))
    ring = smax(np.abs(rho - F(0.640)) - F(0.021), np.abs(X) - F(0.034), 0.016)
    a4 = np.abs(np.mod(np.arctan2(Z, Y) + F(np.pi / 4), F(np.pi / 2)) - F(np.pi / 4)) * rho
    ring = np.minimum(ring, smax(smax(np.abs(rho - F(0.640)) - F(0.038), np.abs(X) - F(0.052), 0.016), a4 - F(0.080), 0.016))
    ring = smax(ring, -np.maximum(np.abs(X) - F(0.009), F(0.640) - rho), 0.006)
    return blade, ring, cap


def grid(h):
    return Grid((-0.84, -0.72, -0.72), (0.84, 0.72, 0.72), h)

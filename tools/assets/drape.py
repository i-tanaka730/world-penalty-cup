"""Garment drape: turns body-hugging tights into cloth that hangs from chest, seat and thighs."""
import numpy as np
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
NA = 96; TH = np.arange(NA) / NA * 2 * np.pi; DIR = np.stack([np.cos(TH), np.sin(TH)], 1)
def hull_radius(p, c):
    """radius of the convex outline of 2-D points p around c, per angle (support function -> polar)"""
    h = ((p - c) @ DIR.T).max(0); d = np.cos(TH[:, None] - TH[None]); return np.where(d > .05, h[None] / np.maximum(d, .05), 9).min(1)
def lookup(R, ys, y, th):
    fy = np.clip((y - ys[0]) / (ys[1] - ys[0]), 0, len(ys) - 1.001); i = fy.astype(int); fy -= i; ft = (th % (2 * np.pi)) / (2 * np.pi) * NA; j = ft.astype(int) % NA; k = (j + 1) % NA; ft -= np.floor(ft)
    return (R[i, j] * (1 - ft) + R[i, k] * ft) * (1 - fy) + (R[i + 1, j] * (1 - ft) + R[i + 1, k] * ft) * fy
def hang(P, sel, y0, y1, tilt, ease, step=.012):
    """rings of the outline between y0 (bottom) and y1 (top); cloth may move inward by at most `tilt` metres per metre going down"""
    ys = np.arange(y0, y1 + step, step); q = P[sel]; C = np.zeros((len(ys), 2)); R = np.zeros((len(ys), NA)); mid = None
    for i in range(len(ys))[::-1]:
        s = q[np.abs(q[:, 1] - ys[i]) < step * 1.6][:, [0, 2]]
        if len(s) < 5: C[i], R[i] = C[i + 1], R[i + 1]; continue
        if mid is None: mid = (s.max(0) + s.min(0)) / 2
        C[i] = mid; r = hull_radius(s, mid) + ease; R[i] = r if i == len(ys) - 1 else np.maximum(r, R[i + 1] - tilt * step)
    for _ in range(5): R = (np.roll(R, 1, 1) + 2 * R + np.roll(R, -1, 1)) / 4
    for _ in range(3): R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
    return ys, mid, R
def apply(P, on, w, ring, folds=None):
    ys, c, R = ring; d = P[:, [0, 2]] - c; r = np.hypot(*d.T) + 1e-9; th = np.arctan2(d[:, 1], d[:, 0]); t = lookup(R, ys, P[:, 1], th)
    if folds is not None: t = t + folds(th, P[:, 1])
    k = 1 + (np.maximum(t / r, 1) - 1) * w; Q = P.copy(); Q[on, 0] = (c[0] + d[:, 0] * k)[on]; Q[on, 2] = (c[1] + d[:, 1] * k)[on]; return Q

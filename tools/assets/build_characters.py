#!/usr/bin/env python3
"""Generates every player GLB + shared character textures from MakeHuman CC0 data.

  python3 build_characters.py --mpfb <anny/data/mpfb2> --mhdata <makehuman-data/public/data> --out ../../public/assets/characters

Sources (all CC0 1.0): base mesh / targets / rig from MakeHuman MPFB2 (redistributed in the PyPI package `anny`),
core skins, hair, eyebrows and shoes from MakeHuman (npm package `makehuman-data`). See docs/ASSETS.md.
"""
import argparse, collections, gzip, json, os, struct
import numpy as np
from PIL import Image, ImageFilter

ap = argparse.ArgumentParser()
ap.add_argument('--mpfb', required=True); ap.add_argument('--mhdata', required=True); ap.add_argument('--out', required=True)
A = ap.parse_args(); os.makedirs(A.out, exist_ok=True)
DM = 0.1  # decimetre -> metre

# ---------------------------------------------------------------- base mesh
V0, UV, quads = [], [], collections.defaultdict(list)
groups = collections.defaultdict(set); g = None
for l in open(f'{A.mpfb}/3dobjs/base.obj'):
    if l.startswith('v '): V0.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('vt '): UV.append([float(x) for x in l.split()[1:3]])
    elif l.startswith('g '): g = l.split()[1]
    elif l.startswith('f '):
        f = [tuple(int(x) - 1 for x in t.split('/')[:2]) for t in l.split()[1:]]
        quads[g].append(f); groups[g] |= {t[0] for t in f}
V0, UV = np.array(V0), np.array(UV)
rig = json.load(open(f'{A.mpfb}/rigs/standard/rig.game_engine.json')); rig = rig.get('bones', rig)
BONES = []
def add(b):
    BONES.append(b)
    for c in rig:
        if rig[c]['parent'] == b: add(c)
add('Root'); BI = {b: i for i, b in enumerate(BONES)}
wj = json.load(open(f'{A.mpfb}/rigs/standard/weights.game_engine.json'))['weights']
WT = np.zeros((len(V0), len(BONES)))
for b, lst in wj.items():
    for i, w in lst: WT[i, BI[b]] = w

_cache = {}
def target(name):
    if name not in _cache:
        d = np.zeros_like(V0)
        for l in gzip.open(f'{A.mpfb}/targets/{name}.target.gz', 'rt'):
            p = l.split()
            if len(p) == 4 and p[0].isdigit(): d[int(p[0])] = [float(x) for x in p[1:]]
        _cache[name] = d
    return _cache[name]

def lerp_keys(v, lo, mid, hi):
    return {mid: 1 - abs(v - .5) * 2, (hi if v > .5 else lo): abs(v - .5) * 2}

def morph(c):
    V = V0.copy()
    for r, w in c['race'].items(): V += w * target(f'macrodetails/{r}-male-young')
    for m, mw in lerp_keys(c['muscle'], 'minmuscle', 'averagemuscle', 'maxmuscle').items():
        for k, kw in lerp_keys(c['weight'], 'minweight', 'averageweight', 'maxweight').items():
            if mw * kw < 1e-3: continue
            V += mw * kw * target(f'macrodetails/universal-male-young-{m}-{k}')
            V += mw * kw * .7 * target(f'macrodetails/proportions/male-young-{m}-{k}-idealproportions')
            h = c['tall']
            V += mw * kw * abs(h) * target(f'macrodetails/height/male-young-{m}-{k}-{"max" if h > 0 else "min"}height')
    for t, w in c['face'].items():
        folder, n = t.split('/')
        for q in ([f'{folder}/{s}-{n}' for s in 'lr'] if folder in ('eyes', 'ears', 'cheek') else [t]): V += w * target(q)
    return V

def joint(V, spec):
    if spec['strategy'] == 'CUBE': return V[sorted(groups[spec['cube_name']])].mean(0)
    return V[spec['vertex_indices']].mean(0)

# ---------------------------------------------------------------- mesh helpers
def tris(name):
    out = []
    for f in quads[name]:
        for k in range(1, len(f) - 1): out.append((f[0], f[k], f[k + 1]))
    return out

def normals(P, F):
    n = np.zeros_like(P); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

def smooth(P, F, it, lock=None):
    E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)
    deg = np.zeros(len(P)); np.add.at(deg, E[:, 0], 1); np.add.at(deg, E[:, 1], 1); P = P.copy()
    for _ in range(it):
        s = np.zeros_like(P); np.add.at(s, E[:, 0], P[E[:, 1]]); np.add.at(s, E[:, 1], P[E[:, 0]])
        P = np.where(deg[:, None] > 0, .5 * P + .5 * s / np.maximum(deg, 1)[:, None], P)
    return P

class Mesh:
    """Indexed mesh with positions, normals, uvs and dense weights."""
    def __init__(s, P, N, U, W, F): s.P, s.N, s.U, s.W, s.F = P, N, U, W, F
    def compact(s):
        u, inv = np.unique(s.F, return_inverse=True)
        return Mesh(s.P[u], s.N[u], s.U[u], s.W[u], inv.reshape(-1, 3))
    def subdivide(s):
        E = np.sort(np.concatenate([s.F[:, [0, 1]], s.F[:, [1, 2]], s.F[:, [2, 0]]]), 1)
        u, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.reshape(3, -1) + len(s.P)
        m = lambda a: np.concatenate([a, (a[u[:, 0]] + a[u[:, 1]]) / 2])
        # PN-style offset gives rounder folds than linear midpoint
        P = m(s.P); a, b = u[:, 0], u[:, 1]; d = s.P[b] - s.P[a]
        P[len(s.P):] += .125 * (s.N[a] * (-(d * s.N[a]).sum(1))[:, None] * -1 + s.N[b] * ((d * s.N[b]).sum(1))[:, None] * -1) * -1 * -1
        a0, b0, c0 = s.F.T; ab, bc, ca = inv
        F = np.concatenate([np.stack(t, 1) for t in ((a0, ab, ca), (ab, b0, bc), (ca, bc, c0), (ab, bc, ca))])
        N = m(s.N); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
        return Mesh(P, N, m(s.U), m(s.W), F)
    def clip(s, f):
        """keep region f>0 (per-vertex scalar) with exact cut along the iso-line"""
        P, N, U, W, fv, F = [s.P], [s.N], [s.U], [s.W], f, []
        n = len(s.P); cut = {}; new = []
        def mid(i, j):
            k = (min(i, j), max(i, j))
            if k not in cut:
                t = fv[k[0]] / (fv[k[0]] - fv[k[1]]); cut[k] = n + len(new); new.append((k[0], k[1], t))
            return cut[k]
        for t in s.F:
            ins = fv[t] > 0; c = ins.sum()
            if c == 3: F.append(t)
            elif c == 1: i = int(np.argmax(ins)); a, b, d = t[i], t[(i+1)%3], t[(i+2)%3]; F.append((a, mid(a, b), mid(a, d)))
            elif c == 2:
                i = int(np.argmin(ins)); a, b, d = t[i], t[(i+1)%3], t[(i+2)%3]
                F += [(mid(a, b), b, d), (mid(a, b), d, mid(a, d))]
        if new:
            i, j, t = np.array([x[0] for x in new]), np.array([x[1] for x in new]), np.array([x[2] for x in new])[:, None]
            for L, src in ((P, s.P), (N, s.N), (U, s.U), (W, s.W)): L.append(src[i] * (1 - t) + src[j] * t)
        return Mesh(*(np.concatenate(x) for x in (P, N, U, W)), np.array(F, int))
    def hem(s, inward, drop=0.0):
        """turn boundary edges inward so sleeves/shorts have visible thickness"""
        e = collections.Counter(); d = {}
        for t in s.F:
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): e[(min(a, b), max(a, b))] += 1; d[(min(a, b), max(a, b))] = (a, b)
        B = [d[k] for k, c in e.items() if c == 1]
        if not B: return s
        ix = sorted({i for b in B for i in b}); mp = {i: len(s.P) + k for k, i in enumerate(ix)}
        F = list(map(tuple, s.F))
        for a, b in B: F += [(b, a, mp[a]), (b, mp[a], mp[b])]
        return Mesh(np.concatenate([s.P, s.P[ix] - s.N[ix] * inward]), np.concatenate([s.N, s.N[ix]]), np.concatenate([s.U, s.U[ix]]), np.concatenate([s.W, s.W[ix]]), np.array(F))

def join(ms):
    o = 0; F = []
    for m in ms: F.append(m.F + o); o += len(m.P)
    return Mesh(*(np.concatenate([getattr(m, k) for m in ms]) for k in 'PNUW'), np.concatenate(F))

def from_group(V, group, uv=True):
    T = tris(group); key = {}; src = []; F = []
    for t in T:
        r = []
        for c in t:
            k = c if uv else c[0]
            if k not in key: key[k] = len(src); src.append(c)
            r.append(key[k])
        F.append(r)
    vi = np.array([s[0] for s in src]); ui = np.array([s[1] for s in src])
    allF = np.array([[c[0] for c in t] for t in T]); N = normals(V, allF)
    m = Mesh(V[vi], N[vi], np.stack([UV[ui, 0], 1 - UV[ui, 1]], 1), WT[vi], np.array(F)); m.src = vi
    return m

def split_front_back(m, uvfun):
    side = m.N[m.F].mean(1)[:, 2] >= 0
    out = []
    for front in (True, False):
        F = m.F[side == front]
        if len(F): k = Mesh(m.P, m.N, uvfun(m.P, front), m.W, F).compact(); out.append(k)
    return join(out)

def proxy(V, path, k):
    j = json.load(open(f'{A.mhdata}/proxies/{path}.json')); r = np.array(j['ref_vIdxs']); w = np.array(j['weights']); o = np.array(j['offsets'])
    P = np.einsum('ij,ijk->ik', w, V[r]) + o * k; W = np.einsum('ij,ijk->ik', w, WT[r])
    fs = j['faces']; uv = np.array(j['uvs'][0]).reshape(-1, 2); i = 0; T = []
    while i < len(fs):
        t = fs[i]; n = 4 if t & 1 else 3; vi = fs[i+1:i+1+n]; i += 1 + n + (1 if t & 2 else 0); ui = fs[i:i+n]; i += n
        for k in range(1, n - 1): T.append(((vi[0], ui[0]), (vi[k], ui[k]), (vi[k+1], ui[k+1])))
    N = normals(P, np.array([[c[0] for c in t] for t in T])); key = {}; src = []; F = []
    for t in T:
        r = []
        for c in t:
            if c not in key: key[c] = len(src); src.append(c)
            r.append(key[c])
        F.append(r)
    vi, ui = np.array(src).T
    return Mesh(P[vi], N[vi], np.stack([uv[ui, 0], 1 - uv[ui, 1]], 1), W[vi], np.array(F))

import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import drape
def smoothstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------------------------------------------------------------- character assembly
ARM = {s: [BI[b] for b in BONES if b.endswith('_' + s) and b.split('_')[0] in ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')] for s in 'lr'}
HAND = {s: [i for i in ARM[s] if BONES[i].split('_')[0] not in ('upperarm', 'lowerarm')] for s in 'lr'}

def build(c):
    V = morph(c); body = sorted(groups['body'])
    lo, hi = V[body][:, 1].min(), V[body][:, 1].max(); k = c['height'] / (hi - lo)
    V = (V - [0, lo, 0]) * k + [0, .022, 0]            # 2.2 cm of sole + studs
    J = {b: joint(V, rig[b]['head']) for b in BONES}; J['Root'] = np.zeros(3)
    rel = c['height'] / 1.82                            # uv atlas is expressed in "1.82 m tall" metres
    skin, tight = from_group(V, 'body'), from_group(V, 'helper-tights', uv=False)

    def arm_s(m):
        s = np.full(len(m.P), -1.0)
        for sd in 'lr':
            a, b, h = (J[f'{x}_{sd}'] for x in ('upperarm', 'lowerarm', 'hand')); on = m.W[:, ARM[sd]].sum(1) > .5
            d1 = b - a; L1 = np.linalg.norm(d1); d2 = h - b; L2 = np.linalg.norm(d2)
            s1 = (m.P - a) @ d1 / L1; s2 = L1 + (m.P - b) @ d2 / L2
            s = np.where(on, np.where(m.W[:, [BI['lowerarm_'+sd]] + HAND[sd]].sum(1) > .5, s2, np.minimum(s1, L1)), s)
        return s
    L1 = np.linalg.norm(J['lowerarm_l'] - J['upperarm_l']); L2 = np.linalg.norm(J['hand_l'] - J['lowerarm_l'])
    gk = c['gk']; sleeve = L1 + L2 - .015 if gk else L1 * .78
    knee, crotch = J['calf_l'][1], V[[i for i in groups['helper-tights'] if abs(V[i, 0]) < .012]][:, 1].min()
    shirt_y, waist_y, short_y, sock_y = crotch + .045, J['pelvis'][1] + .07, knee + .105, knee - .05

    # cloth body: fill the muscle concavities, then push off the skin
    P, F, N, W = tight.P, tight.F, tight.N, tight.W; s_arm, y = arm_s(tight), tight.P[:, 1]
    sm = smooth(P, F, 34); fill = np.clip(((sm - P) * N).sum(1), 0, .045)[:, None]
    def cloth(offset, smooth_it=6):
        Q = P + N * (fill + offset[:, None]); Q = smooth(Q, F, smooth_it); d = ((Q - P) * N).sum(1)
        Q += N * np.maximum(.006 - d, 0)[:, None]; return Mesh(Q, normals(Q, F), tight.U, W, F)
    torso = s_arm < 0
    # shirt
    chest = J['spine_03'][1]
    off = .010 + .024 * (1 - smoothstep(J['pelvis'][1] - .02, chest, y)) * torso + np.where(~torso, .004 + (.020 if gk else .027) * smoothstep(0, L1 * .78, s_arm) * (1 - smoothstep(L1, L1 + L2, s_arm)), 0)
    rng = np.random.default_rng(c['seed'])
    wr = sum(np.sin(P @ rng.normal(0, 1, 3) / np.linalg.norm(1) * f + rng.uniform(0, 6)) for f in (18, 26, 34, 45)) * .0011
    sh = cloth(off + wr * (1 - .6 * smoothstep(chest, chest + .2, y)))
    pit = J['upperarm_l'][1] - .075; ring = drape.hang(sh.P, torso, shirt_y - .05, pit + .05, .10, .010); ph = rng.uniform(0, 6.28, 6)
    fold = lambda th, y: (1 - smoothstep(shirt_y + .02, chest + .04, y)) * (.0055 * np.sin(5 * th + ph[0] + 3 * np.sin(y * 9 + ph[1])) + .0045 * np.sin(9 * th + ph[2] + 9 * y) + .003 * np.sin(14 * th + ph[3] - 16 * y)) + .0035 * np.sin(y * 58 + 2 * np.sin(2 * th + ph[4])) * np.exp(-((y - waist_y - .03) / .07) ** 2)
    sh.P = drape.apply(sh.P, torso, 1 - smoothstep(pit - .05, pit + .05, sh.P[:, 1]), ring, fold); sh.P = np.where(torso[:, None], smooth(sh.P, F, 2), sh.P); sh.N = normals(sh.P, F)
    neck_y = J['neck_01'][1]
    neck_f = lambda m: neck_y + .012 + .025 * np.clip(-(m.P[:, 2] - J['neck_01'][2]) / .06, -1.3, 1) - m.P[:, 1] - .085 * np.clip(1 - np.abs(m.P[:, 0]) / .07, 0, 1) * (m.N[:, 2] > 0) * (m.P[:, 2] > J['neck_01'][2]) + np.where(np.abs(m.P[:, 0]) > .13, 1, 0)
    sh = sh.subdivide(); sa = arm_s(sh)
    sh = sh.clip(np.where(sa > 0, sleeve - sa, 1)); sh = sh.clip(sh.P[:, 1] - shirt_y - .012 * np.cos(sh.P[:, 0] * 9) + np.where(arm_s(sh) > 0, 9, 0)); sh = sh.clip(neck_f(sh))
    U = lambda row: (lambda P, fr: np.stack([((P[:, 0] if fr else -P[:, 0]) / rel + .65) / 2.6 + (0 if fr else .5), row(P[:, 1] / rel) / 1.95], 1))
    shirt = split_front_back(sh.compact(), U(lambda y: 1.55 - y)).hem(.008)
    # shorts
    leg_off = .008 + .034 * (1 - smoothstep(short_y, crotch + .05, y)) + .010 * smoothstep(crotch - .02, crotch + .1, y) * 0
    so = cloth(np.where(torso, leg_off * .5 + wr * 1.2, 0)); hipy = crotch + .02
    r0 = drape.hang(so.P, torso, hipy - .02, waist_y + .05, .06, .004); so.P = drape.apply(so.P, torso, smoothstep(hipy - .015, hipy + .05, so.P[:, 1]) * (1 - smoothstep(waist_y - .05, waist_y + .02, so.P[:, 1])), r0)
    for sd in (1, -1):
        leg = torso & (so.P[:, 0] * sd > .004) & (so.P[:, 1] < hipy + .03); rl = drape.hang(so.P, leg, short_y - .05, hipy + .02, -.10, .012)
        f2 = lambda th, y: .006 * (1 - smoothstep(short_y, hipy, y)) * np.sin(6 * th + ph[5] * sd + 7 * y) + .003 * np.sin(11 * th - 13 * y)
        so.P = drape.apply(so.P, leg, 1 - smoothstep(hipy - .05, hipy + .03, so.P[:, 1]), rl, f2)
    m0 = torso & (so.P[:, 1] < crotch + .01); so.P[m0, 0] = np.where(P[m0, 0] > 0, np.maximum(so.P[m0, 0], .003), np.minimum(so.P[m0, 0], -.003)); so.N = normals(so.P, F); so = so.subdivide(); a = arm_s(so)
    so = so.clip(np.where(a > 0, -1, np.minimum(waist_y - so.P[:, 1], so.P[:, 1] - short_y)))
    shorts = split_front_back(so.compact(), U(lambda y: .75 + 1.05 - y)).hem(.012)
    # socks (body-hugging with a rolled cuff)
    sk = cloth(.0035 + .004 * smoothstep(sock_y - .035, sock_y - .025, y), 1).subdivide(); a = arm_s(sk)
    sk = sk.clip(np.where(a > 0, -1, sock_y - sk.P[:, 1])); socks = split_front_back(sk.compact(), U(lambda y: 1.40 + .55 - y)).hem(.006)
    kit = join([shirt, shorts, socks])

    # skin: drop everything hidden under cloth so nothing can poke through
    a = arm_s(skin); y = skin.P[:, 1]; arm = a > 0
    headw = skin.W[:, [BI['head'], BI['neck_01']]].sum(1)
    armf = np.minimum(a - (sleeve - .05), (L1 + L2 + .012 - a) if gk else 9)
    legf = np.minimum(short_y + .07 - y, y - (sock_y - .05)); f = np.where(arm, armf, np.where((headw > .3) & (y > neck_y - .07), 1, np.maximum(legf, y - (neck_y - .055 - .10 * (np.abs(skin.P[:, 0]) < .066) * (skin.N[:, 2] > .2)))))
    f = np.clip(f, -.05, .05)
    out = {'skin': skin.clip(f).compact(), 'kit': kit}
    if gk:
        h = from_group(V, 'body', uv=False); b = arm_s(h); hw = h.W[:, HAND['l'] + HAND['r']].sum(1)
        Q = smooth(h.P, h.F, 2); wrist = L1 + L2 - .045
        pad = .0065 + .006 * smoothstep(L1 + L2, L1 + L2 + .06, b); Q = Q + h.N * pad[:, None]
        q = Mesh(Q, normals(Q, h.F), h.U, h.W, h.F).clip(np.clip(b - wrist, -.05, .05)).compact()
        hx = np.where(q.P[:, 0] > 0, 1, -1); palm = []
        for sd in 'lr':
            a0, i0, p0 = J['hand_'+sd], J['index_01_'+sd], J['pinky_01_'+sd]; n = np.cross(i0 - a0, p0 - a0); n /= np.linalg.norm(n); palm.append(n if sd == 'l' else -n)
        pn = np.where((hx > 0)[:, None], palm[0], palm[1]); facing = (q.N * pn).sum(1)
        q.U = np.stack([.5 + .5 * facing, np.clip((arm_s(q) - wrist) / .26, 0, 1)], 1); out['gloves'] = q.hem(.006)
    boots = proxy(V, 'clothes/shoes02/shoes02', k); boots.P[:, 1] = np.maximum(boots.P[:, 1], .004)
    hd = [m for m in [proxy(V, f'hair/{h}/{h}', k) for h in [c['hair'] or 'short01']]][0]; sk = out['skin']; top = sk.P[:, 1] > J['head'][1] - .03; dist = np.full(len(sk.P), 9.)
    ti = np.where(top)[0]; tm = Image.open(f"{A.mhdata}/proxies/hair/{c['hair'] or 'short01'}/textures/{(c['hair'] or 'short01').replace('afro01', 'afro')}_diffuse.png").convert('RGBA'); ta = np.asarray(tm)[..., 3]
    hu = hd.U % 1; ha = ta[np.clip((hu[:, 1] * ta.shape[0]).astype(int), 0, ta.shape[0] - 1), np.clip((hu[:, 0] * ta.shape[1]).astype(int), 0, ta.shape[1] - 1)]; hp = hd.P[ha > 170]
    for i in range(0, len(ti), 400): dist[ti[i:i + 400]] = np.sqrt(((sk.P[ti[i:i + 400], None] - hp[None]) ** 2).sum(2).min(1))
    sk.scalp = (1 - smoothstep(.007, .021, dist))
    out['boots'] = boots.clip(J['foot_l'][1] + .035 - boots.P[:, 1]).compact()
    if c['hair']: out['hair'] = proxy(V, f'hair/{c["hair"]}/{c["hair"]}', k)
    out['brows'] = proxy(V, f'eyebrows/{c["brow"]}/{c["brow"]}', k); out['lashes'] = proxy(V, 'eyelashes/eyelashes02/eyelashes02', k); out['eyes'] = proxy(V, 'eyes/Low-Poly/Low-Poly', k)
    for n in ('brows', 'lashes'): out[n].P += out[n].N * .0006
    return J, out

# ---------------------------------------------------------------- GLB writer
def write_glb(path, J, meshes, extras):
    buf = bytearray(); views, acc = [], []
    def add(a, ctype, typ, target=None, mm=False):
        while len(buf) % 4: buf.append(0)
        v = {'buffer': 0, 'byteOffset': len(buf), 'byteLength': a.nbytes}
        if target: v['target'] = target
        views.append(v); buf.extend(a.tobytes()); d = {'bufferView': len(views)-1, 'componentType': ctype, 'count': len(a) if a.ndim > 1 else a.size, 'type': typ}
        if mm: d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(d); return len(acc) - 1
    nodes = []
    for b in BONES:
        p = rig[b]['parent']; t = J[b] - (J[p] if p else 0); nodes.append({'name': b, 'translation': [round(float(x), 6) for x in t], 'children': [BI[c] for c in BONES if rig[c]['parent'] == b]})
    for n in nodes:
        if not n['children']: del n['children']
    ibm = np.tile(np.eye(4, dtype=np.float32), (len(BONES), 1, 1)); ibm[:, 3, :3] = -np.array([J[b] for b in BONES])
    ib = add(ibm.reshape(-1, 16), 5126, 'MAT4'); mats, ms = [], []; roots = [0]
    for name, m in meshes.items():
        top = np.argsort(-m.W, 1)[:, :4]; w = np.take_along_axis(m.W, top, 1); w /= w.sum(1, keepdims=True); w8 = np.round(w * 255).astype(int); w8[:, 0] += 255 - w8.sum(1)
        N = m.N / (np.linalg.norm(m.N, axis=1, keepdims=True) + 1e-9)
        at = {'POSITION': add(m.P.astype('f4'), 5126, 'VEC3', 34962, True), 'NORMAL': add(N.astype('f4'), 5126, 'VEC3', 34962), 'TEXCOORD_0': add(m.U.astype('f4'), 5126, 'VEC2', 34962),
              'JOINTS_0': add(top.astype('u1'), 5121, 'VEC4', 34962), 'WEIGHTS_0': add(w8.astype('u1'), 5121, 'VEC4', 34962)}
        acc[at['WEIGHTS_0']]['normalized'] = True
        if hasattr(m, 'scalp'): c8 = np.zeros((len(m.P), 4), 'u1'); c8[:, 0] = (m.scalp * 255).round(); c8[:, 3] = 255; at['COLOR_0'] = add(c8, 5121, 'VEC4', 34962); acc[at['COLOR_0']]['normalized'] = True
        ix = add(m.F.astype('u2').reshape(-1), 5123, 'SCALAR', 34963); mats.append({'name': name})
        ms.append({'name': name, 'primitives': [{'attributes': at, 'indices': ix, 'material': len(mats)-1}]}); nodes.append({'name': 'm_' + name, 'mesh': len(ms)-1, 'skin': 0}); roots.append(len(nodes)-1)
    js = {'asset': {'version': '2.0', 'generator': 'wpc build_characters', 'copyright': 'CC0 1.0 (derived from MakeHuman)'}, 'scene': 0, 'scenes': [{'nodes': roots, 'extras': extras}], 'nodes': nodes, 'meshes': ms, 'materials': mats,
          'skins': [{'joints': list(range(len(BONES))), 'inverseBindMatrices': ib, 'skeleton': 0}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); buf += b'\0' * (-len(buf) % 4)
    with open(path, 'wb') as f: f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(buf)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(buf), b'BIN\0') + buf)

FACE_POOL = ['nose/nose-hump', 'nose/nose-scale-vert', 'nose/nose-scale-depth', 'nose/nose-width2', 'nose/nose-point-width', 'chin/chin-width', 'chin/chin-height', 'chin/chin-prominent', 'chin/chin-bones',
             'mouth/mouth-scale-horiz', 'mouth/mouth-lowerlip-volume', 'mouth/mouth-upperlip-volume', 'head/head-scale-horiz', 'cheek/cheek-bones', 'cheek/cheek-volume', 'eyes/eye-scale', 'ears/ear-wing', 'forehead/forehead-scale-vert', 'neck/neck-scale-horiz']
SHAPES = ['head/head-oval', 'head/head-square', 'head/head-rectangular', 'head/head-triangular', 'head/head-diamond', None]
def C(id, race, muscle, weight, height, hair, brow, gk=False, seed=0):
    r = np.random.default_rng(seed); face = {}
    for t in r.choice(FACE_POOL, 9, replace=False): face[f"{t}-{'incr' if r.random() < .5 else 'decr'}"] = float(r.uniform(.2, .6))
    s = SHAPES[r.integers(len(SHAPES))]
    if s: face[s] = float(r.uniform(.3, .6))
    if gk or r.random() < .7: face['neck/neck-scale-horiz-incr'] = .3
    return dict(id=id, race=race, muscle=muscle, weight=weight, height=height, tall=float(np.clip((height - 1.80) * 4, -.5, .7)), hair=hair, brow=f'eyebrow{brow:03d}', gk=gk, seed=seed, face=face)
c, a, f = 'caucasian', 'asian', 'african'
CHARS = [
    C('k01', {a: 1}, .72, .48, 1.78, 'short02', 1, seed=11), C('k02', {f: .8, c: .2}, .80, .47, 1.83, 'short04', 6, seed=22),
    C('k03', {c: 1}, .85, .52, 1.88, 'short02', 3, seed=33), C('k04', {c: .7, f: .3}, .66, .46, 1.72, 'short04', 9, seed=44),
    C('k05', {f: 1}, .92, .53, 1.90, None, 10, seed=55), C('k06', {c: .6, a: .4}, .70, .44, 1.80, 'short02', 2, seed=66),
    C('k07', {a: .7, c: .3}, .76, .50, 1.75, 'short04', 4, seed=77), C('k08', {f: .6, c: .4}, .78, .48, 1.85, 'afro01', 6, seed=88),
    C('k09', {a: 1}, .84, .52, 1.83, 'short04', 3, seed=93), C('k10', {a: .85, c: .15}, .64, .45, 1.74, 'short02', 2, seed=137),
    C('g01', {a: 1}, .76, .50, 1.88, 'short04', 1, True, 101), C('g02', {c: 1}, .82, .54, 1.96, 'short02', 3, True, 102),
    C('g03', {f: .9, c: .1}, .84, .50, 1.92, None, 10, True, 103), C('g04', {c: .8, f: .2}, .72, .47, 1.86, 'short02', 9, True, 104),
    C('g05', {c: .9, a: .1}, .90, .56, 1.99, 'short04', 8, True, 105), C('g06', {f: .5, c: .5}, .78, .48, 1.90, 'afro01', 6, True, 106)]

def run(ch):
    J, ms = build(ch)
    write_glb(f'{A.out}/{ch["id"]}.raw.glb', J, ms, {'height': ch['height']})
    if ch['id'] == 'k01': json.dump({'parents': {b: rig[b]['parent'] for b in BONES}, 'joints': {b: J[b].tolist() for b in BONES}}, open(f'{A.out}/rest.json', 'w'))
    return ch['id'], {n: (len(m.P), len(m.F)) for n, m in ms.items()}
import multiprocessing as mp
with mp.get_context('fork').Pool(4) as pool:
    for r in pool.imap(run, CHARS): print(*r)

# ---------------------------------------------------------------- textures
def save(im, n, q=86): im.save(f'{A.out}/{n}.webp', quality=q, method=6)
rng = np.random.default_rng(1)
def gblur(a, r):
    x = np.arange(-int(3 * r) - 1, int(3 * r) + 2); k = np.exp(-x * x / (2 * r * r)); k /= k.sum(); n = len(x) // 2
    for ax in (0, 1): p = np.pad(a, [(n, n) if i == ax else (0, 0) for i in (0, 1)], 'edge'); a = np.apply_along_axis(lambda v: np.convolve(v, k, 'valid'), ax, p)
    return a
for n, p in {'light': 'young_caucasian_male/textures/young_lightskinned_male_diffuse', 'tan': 'middleage_caucasian_male/textures/middleage_lightskinned_male_diffuse', 'asian': 'young_asian_male/textures/young_lightskinned_male_diffuse3', 'dark': 'young_african_male/textures/young_darkskinned_male_diffuse'}.items():
    x = np.asarray(Image.open(f'{A.mhdata}/skins/{p}.png').convert('RGB').resize((1024, 1024), Image.BICUBIC)).astype(float)
    m = (x.sum(2) > 40).astype(float); lum = x @ [.3, .59, .11]
    low = gblur(lum * m, 26) / np.maximum(gblur(m, 26), .02); mean = (lum * m).sum() / m.sum(); hp0 = x - np.stack([gblur(x[..., i], 3) for i in range(3)], 2); x -= hp0 * .35; x *= (np.clip(mean / np.maximum(low, 8), .6, 1.7) ** .72)[..., None] ** m[..., None]   # take painted-in shading out, keep features
    hp = lum - gblur(lum * m, 5) / np.maximum(gblur(m, 5), .02); fine = gblur(rng.random((1024, 1024)) - .5, .9); fine /= fine.std(); mid = gblur(rng.random((1024, 1024)) - .5, 3.2); mid /= mid.std()
    x = x * (1 + .012 * fine + .008 * mid)[..., None]; x[..., 0] *= 1 + .010 * mid; save(Image.fromarray(np.clip(x, 0, 255).astype('u1')), f'skin_{n}')
    save(Image.fromarray(np.clip(127 + np.clip(hp * m, -12, 12) * 1.2 + 12 * fine + 6 * mid, 0, 255).astype('u1')).convert('RGB'), f'skin_{n}_d', 80)
def grey_alpha(p, n, mean, size):
    im = Image.open(p).convert('RGBA').resize((size, size), Image.LANCZOS); x = np.asarray(im).astype(float); l = x[..., :3] @ [.3, .59, .11]; m = x[..., 3] > 60
    l = np.clip(mean + (l - l[m].mean()) * 1.9, 8, 255); a = np.clip((x[..., 3] - 20) * 1.25, 0, 255)
    save(Image.fromarray(np.dstack([l, l, l, a]).astype('u1'), 'RGBA'), n, 88)
for h, t in (('short01', 'short01_diffuse'), ('short02', 'short02_diffuse'), ('short03', 'short03_diffuse'), ('short04', 'short04_diffuse'), ('afro01', 'afro_diffuse')): grey_alpha(f'{A.mhdata}/proxies/hair/{h}/textures/{t}.png', f'hair_{h}', 150, 512)
import glob
for b in sorted({ch['brow'] for ch in CHARS}): grey_alpha(glob.glob(f'{A.mhdata}/proxies/eyebrows/{b}/textures/*.png')[0], b, 120, 256)
grey_alpha(glob.glob(f'{A.mhdata}/proxies/eyelashes/eyelashes02/textures/*.png')[0], 'lashes', 40, 256)
save(Image.open(f'{A.mhdata}/proxies/eyes/Low-Poly/textures/brown_eye.png').convert('RGB').resize((256, 256), Image.LANCZOS), 'eye_brown', 90)
save(Image.open(f'{A.mhdata}/proxies/eyes/Low-Poly/textures/blue_eye.png').convert('RGB').resize((256, 256), Image.LANCZOS), 'eye_blue', 90)

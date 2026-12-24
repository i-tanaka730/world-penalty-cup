#!/usr/bin/env python3
"""Retargets CMU mocap (BVH) onto the game rig (all rest rotations = identity) and packs to anims.bin/.json

  python3 build_anims.py --cmu <cmu-mocap/data> --rest rest.json --out ../../public/assets/anims
"""
import argparse, json, os
import numpy as np
from bvh import Bvh
ap = argparse.ArgumentParser(); ap.add_argument('--cmu', required=True); ap.add_argument('--rest', required=True); ap.add_argument('--out', required=True); A = ap.parse_args()
rest = json.load(open(A.rest)); PJ = {k: np.array(v) for k, v in rest['joints'].items()}; par = rest['parents']
MAP = {'pelvis': 'Hips', 'spine_01': 'LowerBack', 'spine_02': 'Spine', 'spine_03': 'Spine1', 'neck_01': 'Neck1', 'head': 'Head'}
for s, S in (('l', 'Left'), ('r', 'Right')):
    MAP |= {f'clavicle_{s}': S+'Shoulder', f'upperarm_{s}': S+'Arm', f'lowerarm_{s}': S+'ForeArm', f'hand_{s}': S+'Hand', f'thigh_{s}': S+'UpLeg', f'calf_{s}': S+'Leg', f'foot_{s}': S+'Foot', f'ball_{s}': S+'ToeBase'}
BONES = list(MAP)
CH = {'upperarm': 'lowerarm', 'lowerarm': 'hand', 'hand': 'middle_01', 'thigh': 'calf', 'calf': 'foot', 'foot': 'ball'}
SCH = {'Arm': 'ForeArm', 'ForeArm': 'Hand', 'Hand': 'HandIndex1', 'UpLeg': 'Leg', 'Leg': 'Foot', 'Foot': 'ToeBase'}

def minrot(a, b):
    a, b = a/np.linalg.norm(a), b/np.linalg.norm(b); v = np.cross(a, b); c = a @ b
    K = np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]); return np.eye(3) + K + K @ K / (1 + c)
def quat(m):
    q = np.zeros(m.shape[:-2] + (4,)); t = np.stack([1+m[...,0,0]-m[...,1,1]-m[...,2,2], 1-m[...,0,0]+m[...,1,1]-m[...,2,2], 1-m[...,0,0]-m[...,1,1]+m[...,2,2], 1+m[...,0,0]+m[...,1,1]+m[...,2,2]], -1)
    k = t.argmax(-1)
    a, b, c = m[...,2,1]-m[...,1,2], m[...,0,2]-m[...,2,0], m[...,1,0]-m[...,0,1]; d, e, f = m[...,1,0]+m[...,0,1], m[...,0,2]+m[...,2,0], m[...,2,1]+m[...,1,2]
    opts = np.stack([np.stack([t[...,0], d, e, a], -1), np.stack([d, t[...,1], f, b], -1), np.stack([e, f, t[...,2], c], -1), np.stack([a, b, c, t[...,3]], -1)], -2)
    q = np.take_along_axis(opts, k[..., None, None], -2)[..., 0, :]; return q / np.linalg.norm(q, axis=-1, keepdims=True)
def yaw(a): c, s = np.cos(a), np.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])

def load(f):
    b = Bvh(f'{A.cmu}/{f}'); R, P = b.fk(); G = {}
    for t, s in MAP.items():
        D = R[:, b.ix[s]] @ R[0, b.ix[s]].T; k = t.rsplit('_', 1)[0]
        if t[-2:] in ('_l', '_r') and k in CH:
            side = 'Left' if t[-1] == 'l' else 'Right'; c = side + SCH[s[len(side):]]
            src = P[0, b.ix[c]] - P[0, b.ix[s]]; tgt = PJ[CH[k] + t[-2:]] - PJ[t]
            if k == 'foot': src[1] = tgt[1] / np.linalg.norm(tgt[[0,2]]) * np.linalg.norm(src[[0,2]])
            D = D @ minrot(tgt, src)
        G[t] = D[1:]
    leg = lambda p, h, k, f: np.linalg.norm(p[h]-p[k]) + np.linalg.norm(p[k]-p[f])
    scale = leg(PJ, 'thigh_l', 'calf_l', 'foot_l') / leg({n: P[0, b.ix[n]] for n in b.names}, 'LeftUpLeg', 'LeftLeg', 'LeftFoot')
    # hips -> pelvis: match mid-hip point
    mid = (P[1:, b.ix['LeftUpLeg']] + P[1:, b.ix['RightUpLeg']]) / 2 * scale
    m0 = (PJ['thigh_l'] + PJ['thigh_r']) / 2 - PJ['pelvis']; root = mid - np.einsum('fij,j->fi', G['pelvis'], m0)
    return G, root, 1 / b.dt

def fk(G, root):
    P = {'pelvis': root}
    for b in BONES[1:]: p = par[b]; P[b] = P[p] + np.einsum('fij,j->fi', G[p], PJ[b] - PJ[p])
    return P

def finish(name, G, root, fps, a, b, out_fps=40, loop=False, meta=None, ground=True):
    P = fk(G, root)
    if ground:
        rel = np.minimum(P['ball_l'][:, 1], P['ball_r'][:, 1])[a:b]; root = root - [0, np.percentile(rel, 8) - PJ['ball_l'][1], 0]
    idx = np.arange(a, b, fps / out_fps); i0 = np.clip(np.round(idx).astype(int), 0, len(root)-1); L = []
    for t in BONES: g = G[t][i0]; p = par[t]; L.append(quat(g if p == 'Root' else np.swapaxes(G[p][i0], -1, -2) @ g))
    Q = np.stack(L, 1); R = root[i0].copy()
    if loop:
        n = len(Q); k = 8; w = (np.arange(k) + 1) / (k + 1)              # crossfade tail into head
        v = (R[-1] - R[0]) * [1, 0, 1] / (n - 1); R = R - np.arange(n)[:, None] * v; meta = {**(meta or {}), 'speed': float(np.linalg.norm(v) * out_fps)}
        for j in range(k):
            a_, b_ = Q[n-k+j], Q[j]; b_ = b_ * np.sign((a_*b_).sum(-1, keepdims=True)); Q[n-k+j] = a_*(1-w[j]) + b_*w[j]; R[n-k+j] = R[n-k+j]*(1-w[j]) + R[j]*w[j]
        Q, R = Q[k:], R[k:]; Q /= np.linalg.norm(Q, axis=-1, keepdims=True); R[:, [0, 2]] -= R[:, [0, 2]].mean(0)
    for f in range(1, len(Q)): Q[f] *= np.where((Q[f]*Q[f-1]).sum(-1, keepdims=True) < 0, -1, 1)
    CL.append((name, Q, R, out_fps, loop, meta or {})); print(name, len(Q), meta)
CL = []

def rotate(G, root, a): Y = yaw(a); return {k: Y @ v for k, v in G.items()}, root @ Y.T
for name, f in (('kick_a', '011/11_01.bvh'), ('kick_b', '010/10_06.bvh'), ('kick_c', '010/10_05.bvh')):
    G, root, fps = load(f); P = fk(G, root); v = np.gradient(P['foot_r'], axis=0) * fps; sp = np.linalg.norm(v, axis=1); pk = int(sp.argmax())
    c = max(range(pk-14, pk+3), key=lambda i: sp[i] - 14 * max(0, P['ball_r'][i, 1] - P['ball_r'][pk-14:pk+3, 1].min()))
    d = v[c]; ang = -np.arctan2(d[0], d[2]); G, root = rotate(G, root, ang); P = fk(G, root)
    toe = (P['ball_r'][c] * .6 + P['foot_r'][c] * .4); root = root - [toe[0], 0, toe[2]]; P = fk(G, root)
    a = max(0, c - int(1.55 * fps)); b = min(len(root), c + int(1.25 * fps))
    print(name, 'contact', (c-a)/fps, 'v', sp[c].round(1), 'toe y', P['ball_r'][c, 1].round(2), 'start', root[a].round(2), 'plant', P['foot_l'][c].round(2), 'end', root[b-1].round(2))
    finish(name, G, root, fps, a, b, meta={'contact': (c - a) / fps})
def cyc(name, f, start=0):
    G, root, fps = load(f); d = root[-20] - root[20]; G, root = rotate(G, root, -np.arctan2(d[0], d[2])); P = fk(G, root)
    s = P['foot_l'][:, 2] - P['foot_r'][:, 2]; z = [i for i in range(start, len(s)-1) if s[i] <= 0 < s[i+1]]; print(name, z, len(s))
    L = z[1] - z[0]; finish(name, G, root, fps, max(0, z[0] - int(8*fps/40)), z[1], loop=True)
cyc('run', '016/16_45.bvh'); cyc('walk', '002/02_01.bvh')
G, root, fps = load('016/16_01.bvh'); P = fk(G, root); k = int(root[:, 1].argmax()); d = G['pelvis'][k] @ [0, 0, 1]; G, root = rotate(G, root, -np.arctan2(d[0], d[2])); root = root - root[k] * [1, 0, 1]
print('jump', k/fps, len(root)/fps, root[:, 1].max()); finish('jump', G, root, fps, max(0, k - int(.9*fps)), min(len(root), k + int(1.1*fps)), meta={'apex': min(k/fps, .9)})

os.makedirs(A.out, exist_ok=True); buf = bytearray(); js = {'bones': BONES, 'clips': {}}
for n, Q, R, fps, loop, meta in CL:
    js['clips'][n] = {'offset': len(buf), 'frames': len(Q), 'fps': fps, 'loop': loop, 'hip': float(PJ['pelvis'][1]), **meta}
    buf += np.concatenate([np.round(Q * 32767).reshape(len(Q), -1), np.round(R * 5000)], 1).astype('<i2').tobytes()
open(f'{A.out}/anims.bin', 'wb').write(buf); json.dump(js, open(f'{A.out}/anims.json', 'w')); print(len(buf))

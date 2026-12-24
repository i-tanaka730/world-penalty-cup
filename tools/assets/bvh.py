"""Minimal BVH reader (CMU mocap, cgspeed MotionBuilder-friendly release)."""
import numpy as np

def _rot(axis, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a); z, o = np.zeros_like(a), np.ones_like(a)
    m = {'X': [o,z,z, z,c,-s, z,s,c], 'Y': [c,z,s, z,o,z, -s,z,c], 'Z': [c,-s,z, s,c,z, z,z,o]}[axis]
    return np.stack(m, -1).reshape(a.shape + (3, 3))

class Bvh:
    def __init__(self, path):
        tok = open(path).read().split()
        self.names, self.parent, self.offset, self.chan = [], [], [], []
        i, stack, end, nch = 0, [], False, 0
        while tok[i] != 'MOTION':
            t = tok[i]
            if t in ('ROOT', 'JOINT'):
                self.names.append(tok[i+1]); self.parent.append(stack[-1] if stack else -1)
                self.offset.append([0,0,0]); self.chan.append((0, [])); cur = len(self.names)-1; i += 2
            elif t == 'End': end = True; i += 2
            elif t == '{': stack.append(-9 if end else cur); i += 1
            elif t == '}':
                if stack.pop() == -9: end = False
                i += 1
            elif t == 'OFFSET':
                if not end: self.offset[cur] = [float(x) for x in tok[i+1:i+4]]
                i += 4
            elif t == 'CHANNELS':
                n = int(tok[i+1]); self.chan[cur] = (nch, tok[i+2:i+2+n]); nch += n; i += 2+n
            else: i += 1
        n = int(tok[i+2]); self.dt = float(tok[i+5])
        self.data = np.array(tok[i+6:i+6+n*nch], dtype=float).reshape(n, nch)
        self.offset = np.array(self.offset)
        self.ix = {n: k for k, n in enumerate(self.names)}

    def fk(self):
        """-> global rotations [F,J,3,3], global positions [F,J,3] in metres."""
        F, J = len(self.data), len(self.names)
        R, P = np.zeros((F, J, 3, 3)), np.zeros((F, J, 3))
        for j in range(J):
            s, ch = self.chan[j]; L = np.tile(np.eye(3), (F, 1, 1)); T = np.tile(self.offset[j], (F, 1))
            for k, c in enumerate(ch):
                v = self.data[:, s+k]
                if c.endswith('position'): T = T.copy(); T[:, 'XYZ'.index(c[0])] = v
                else: L = L @ _rot(c[0], v)
            p = self.parent[j]
            if p < 0: R[:, j], P[:, j] = L, T
            else: R[:, j] = R[:, p] @ L; P[:, j] = P[:, p] + np.einsum('fij,fj->fi', R[:, p], T)
        return R, P * 0.056444  # cgspeed units (inch/0.45) -> m

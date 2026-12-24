"""Bakes garment creases for the kit atlas (2.6 x 1.95 m): RG = normal, B = cavity. usage: build_folds.py out.webp"""
import sys, numpy as np; from PIL import Image
W, H = 1536, 1152; S = W / 2.6; r = np.random.default_rng(12); Z = np.zeros((H, W), 'f4')
def stroke(p, q, bend, w, a, sharp=1.0):
    """one crease from p to q (metres in atlas), bowed by `bend`, half-width w, height a; asymmetric like real cloth"""
    p, q = np.array(p, float), np.array(q, float); d = q - p; L = np.hypot(*d); d /= L; n = np.array([-d[1], d[0]]); m = max(w * 5, abs(bend) + w * 4) + .01
    lo = np.floor((np.minimum(p, q) - m) * S).astype(int); hi = np.ceil((np.maximum(p, q) + m) * S).astype(int); lo = np.maximum(lo, 0); hi = np.minimum(hi, [W, H])
    if (hi <= lo).any(): return
    yy, xx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]] / S; u = ((xx - p[0]) * d[0] + (yy - p[1]) * d[1]) / L; v = (xx - p[0]) * n[0] + (yy - p[1]) * n[1] - bend * 4 * np.clip(u, 0, 1) * (1 - np.clip(u, 0, 1))
    e = np.clip(np.minimum(u, 1 - u) / .35 + .0, 0, 1); e = np.where((u > 0) & (u < 1), e * e * (3 - 2 * e), 0); ww = w * (.55 + .45 * e); x = v / ww
    Z[lo[1]:hi[1], lo[0]:hi[0]] += (a * e * (np.exp(-x * x) - .55 * np.exp(-((x - 1.7) / 1.1) ** 2) - .3 * np.exp(-((x + 1.9) / 1.3) ** 2))).astype('f4')
for back in (0, 1):
    cx = .65 + 1.3 * back; Y = lambda y: 1.55 - y  # shirt panel, body height -> atlas row
    for s in (-1, 1):
        for i in range(11):  # tension fans out of the armpit towards the belly
            a = r.uniform(.25, 1.35); L = r.uniform(.12, .34); x0, y0 = cx + s * r.uniform(.15, .2), 1.33 - r.uniform(0, .07); stroke((x0, Y(y0)), (x0 - s * L * np.cos(a), Y(y0 - L * np.sin(a))), r.uniform(-.02, .02), r.uniform(.005, .011), r.uniform(.4, 1))
        for i in range(16):  # sleeve: rings around the arm
            k = r.uniform(.05, 1); x0 = cx + s * (.2 + .33 * k); y0 = 1.43 - .3 * k; L = r.uniform(.05, .12); t = r.uniform(.6, 1.7); stroke((x0 - s * L * np.cos(t), Y(y0 + L * np.sin(t))), (x0 + s * L * np.cos(t) * .4, Y(y0 - L * np.sin(t))), s * r.uniform(-.015, .02), r.uniform(.004, .008), r.uniform(.35, .85))
        for i in range(9): x0 = cx + s * r.uniform(.03, .14); stroke((x0, Y(1.47)), (cx + s * r.uniform(.05, .17), Y(r.uniform(1.22, 1.36))), r.uniform(-.015, .015), r.uniform(.006, .011), r.uniform(.2, .5))
    for i in range(30):  # long drapes to the hem
        x0 = cx + r.uniform(-.2, .2); y0 = r.uniform(1.0, 1.25); stroke((x0, Y(y0)), (x0 + r.uniform(-.06, .06), Y(r.uniform(.84, .95))), r.uniform(-.02, .02), r.uniform(.006, .013), r.uniform(.35, .9))
    for i in range(34):  # buckling at the waist
        s = r.choice((-1, 1)); x0 = cx + s * r.uniform(.02, .2); y0 = r.normal(1.04, .055); L = r.uniform(.05, .17); t = r.normal(.25, .35); stroke((x0 - L / 2 * np.cos(t), Y(y0 + s * L / 2 * np.sin(t))), (x0 + L / 2 * np.cos(t), Y(y0 - s * L / 2 * np.sin(t))), r.uniform(-.018, .018), r.uniform(.004, .008), r.uniform(.35, 1))
    Y2 = lambda y: 1.8 - y  # shorts panel
    for s in (-1, 1):
        for i in range(15): a = r.uniform(.1, 1.3); L = r.uniform(.08, .24); x0, y0 = cx + s * r.uniform(.005, .03), r.uniform(.8, .9); stroke((x0, Y2(y0)), (x0 + s * L * np.cos(a), Y2(y0 - L * np.sin(a) * r.choice((1, 1, -.5)))), r.uniform(-.02, .02), r.uniform(.005, .01), r.uniform(.45, 1))
        for i in range(14): x0 = cx + s * r.uniform(.03, .24); stroke((x0, Y2(r.uniform(.72, .98))), (x0 + r.uniform(-.03, .03), Y2(r.uniform(.52, .62))), r.uniform(-.015, .015), r.uniform(.006, .012), r.uniform(.4, .9))
        for i in range(16): x0 = cx + s * r.uniform(.02, .16); y = r.choice((.13, .17, .42)) + r.uniform(-.03, .03); stroke((x0 - .04, 1.95 - y), (x0 + .04, 1.95 - y + r.uniform(-.012, .012)), r.uniform(-.008, .008), .0035, r.uniform(.25, .55))
def blur(a, k):
    for ax in (0, 1):
        for _ in range(3): a = sum(np.roll(a, i, ax) for i in range(-k, k + 1)) / (2 * k + 1)
    return a
Z = np.tanh(Z * .8); Z = blur(Z, 1); gy, gx = np.gradient(Z); k = 5.5; nx, ny = -gx * k, -gy * k; l = np.sqrt(nx * nx + ny * ny + 1)
cav = np.clip(.72 + .42 * (Z - blur(Z, 9)) + .1 * Z, 0, 1); Image.fromarray((np.dstack([nx / l * .5 + .5, ny / l * .5 + .5, cav]) * 255).clip(0, 255).astype('u1')).save(sys.argv[1], quality=88, method=6)

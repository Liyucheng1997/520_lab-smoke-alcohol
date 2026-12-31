"""肺泡囊：一段呼吸性细支气管分成三支肺泡管，管壁上挤满肺泡。用距离场求外壁与内腔，两层之间就是气血屏障。
输出 public/models/alveoli.bin：[头 JSON 长度 u32][JSON][顶点 i16×3 pos, i8×4 nrm+ao][索引 u32]"""
import json, os, struct
import numpy as np
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
rng = np.random.default_rng(11); HERE = os.path.dirname(os.path.abspath(__file__))
ducts = [([0, 4.6, 0], [0, 1.6, 0], .46), ([0, 1.6, 0], [0, -.4, .1], .62), ([0, -.2, .1], [-1.9, -2.0, .5], .62), ([0, -.2, .1], [1.7, -1.9, .9], .62), ([0, -.1, .1], [.1, -1.5, -2.0], .62)]
ducts = [(np.array(a, float), np.array(b, float), r) for a, b, r in ducts]


def dseg(p, a, b): ab = b - a; t = np.clip((p - a) @ ab / (ab @ ab), 0, 1); return np.linalg.norm(p - a - t[..., None] * ab, axis=-1)


# 围着管壁投飞镖排布肺泡：互不重叠（留出间隔），但都咬进管腔，形成开口
balls = []
for _ in range(60000):
    a, b, r = ducts[rng.integers(1, 5)]; t = rng.uniform(-.05, 1.12); d = rng.normal(size=3); ab = (b - a) / np.linalg.norm(b - a); d -= (d @ ab) * ab * (0 if t > 1 else 1); d /= np.linalg.norm(d); R = rng.uniform(.52, .70); c = a + (b - a) * min(t, 1.02) + d * (r + R * .60)
    if c[1] > 1.55 or min(dseg(c[None], x, y)[0] - q for x, y, q in ducts[1:]) < R * .42: continue
    if all(np.linalg.norm(c - q[:3]) > (R + q[3]) * .985 + .045 for q in balls): balls.append([*c, R])
balls = np.array(balls); print(len(balls), '个肺泡')
lo, hi, h = np.array([-3.9, -4.1, -4.1]), np.array([3.9, 4.7, 3.6]), .068; ax = [np.arange(l, u, h) for l, u in zip(lo, hi)]; g = np.stack(np.meshgrid(*ax, indexing='ij'), -1).astype('f4')
smin = lambda a, b, k: (lambda q: np.minimum(a, b) - q * q * k * .25)(np.maximum(k - np.abs(a - b), 0) / k)
D = np.full(g.shape[:3], 9., 'f4')
for a, b, r in ducts: D = smin(D, dseg(g, a, b) - r, .18)
B = np.full_like(D, 9.); out = np.full_like(D, 9.)
for x, y, z, r in balls: q = np.linalg.norm(g - np.array([x, y, z], 'f4'), axis=-1) - r; B = np.minimum(B, q); out = smin(out, q - .055, .10)
inner = smin(D, B, .12); outer = smin(D - .07, out, .16)
V, F, N, A = [], [], [], []; parts = {}; o = 0
tree = None
for name, f, s in (('outer', outer, 1), ('inner', inner, -1)):
    v, fc, n, _ = marching_cubes(f, 0, spacing=(h,) * 3); v += lo; n = n / (np.linalg.norm(n, axis=1)[:, None] + 1e-9)
    gr = np.stack(np.gradient(f, h), -1); idx = np.clip(((v - lo) / h).round().astype(int), 0, np.array(f.shape) - 1); n = gr[tuple(idx.T)]; n /= np.linalg.norm(n, axis=1)[:, None] + 1e-9; n *= s
    ao = np.ones(len(v))  # 沿法线走几步看距离场涨得够不够
    for k, st in enumerate((.12, .28, .55, .95)): p = np.clip(((v + n * st - lo) / h).round().astype(int), 0, np.array(f.shape) - 1); ao -= np.clip(st - s * f[tuple(p.T)], 0, None) / st * (.34, .28, .22, .16)[k]
    a_, b_, c_ = v[fc[:, 0]], v[fc[:, 1]], v[fc[:, 2]]; flip = (np.cross(b_ - a_, c_ - a_) * n[fc[:, 0]]).sum(1) < 0; fc = fc.copy(); fc[flip] = fc[flip][:, ::-1]
    parts[name] = [int(len(np.concatenate(F)) * 3) if F else 0, int(len(fc) * 3)]; V.append(v); N.append(n); A.append(np.clip(ao, 0, 1)); F.append(fc + o); o += len(v); print(name, len(fc) // 1000, 'k 面')
V, N, A, F = map(np.concatenate, (V, N, A, F)); q = np.round(V / 5 * 32767).astype('<i2'); nb = np.concatenate([np.round(N * 127), np.round(A[:, None] * 127)], 1).astype('i1')
j = json.dumps(dict(nv=len(V), nf=len(F), parts=parts, balls=balls.round(3).tolist())).encode(); j += b' ' * (-len(j) % 4)
with open(os.path.join(HERE, '../public/models/alveoli.bin'), 'wb') as fp: fp.write(struct.pack('<I', len(j))); fp.write(j); fp.write(np.concatenate([q, np.zeros((len(q), 1), '<i2')], 1).tobytes()); fp.write(nb.tobytes()); fp.write(F.astype('<u4').tobytes())
print(os.path.getsize(os.path.join(HERE, '../public/models/alveoli.bin')) / 1e6, 'MB')

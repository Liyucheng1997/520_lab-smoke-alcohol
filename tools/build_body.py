"""从 Z-Anatomy 重建结果里抽取本项目需要的结构，按「能一起画的」合并成组，并生长支气管树与肝内门静脉树。

输入：233_人体结构/assets_source/remodel/cache/s4_*.glb（未压缩中间件）
输出：tools/cache/body.glb（随后由 compress.mjs 压缩）、public/models/paths.bin、public/models/meta.json

顶点属性  _AUX u8×4 次级占比|环境遮蔽|厚度|细缝    _RUN u16 行程/2.5m    _SID u8 组内结构编号
"""
import json, os, struct, re
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get('ANATOMY', os.path.join(HERE, '../../233_人体结构/assets_source/remodel/cache'))
OUT = os.path.join(HERE, '../public/models')
rng = np.random.default_rng(7)
RUN = 2.5
CT = {5121: 'u1', 5123: 'u2', 5125: 'u4', 5126: 'f4'}; NC = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}


def load(layer):
    b = open(os.path.join(SRC, f's4_{layer}.glb'), 'rb').read()
    n, = struct.unpack_from('<I', b, 12); j = json.loads(b[20:20 + n]); base = 28 + n

    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; c = NC[a['type']]
        x = np.frombuffer(b, CT[a['componentType']], a['count'] * c, base + v.get('byteOffset', 0) + a.get('byteOffset', 0))
        return x.reshape(-1, c) if c > 1 else x
    out = {}
    for nd in j['nodes']:
        p = j['meshes'][nd['mesh']]['primitives'][0]; at = p['attributes']
        m = dict(name=re.sub(r'\.001$', '', nd['name']).strip(), v=acc(at['POSITION']), n=acc(at['NORMAL']), aux=acc(at['_AUX']),
                 run=acc(at['_RUN']) if '_RUN' in at else None, f=acc(p['indices']).reshape(-1, 3), mat=nd['extras'].get('a', ''), veil=nd['extras'].get('veil', 0))
        out.setdefault(m['name'], m) if m['name'] not in out else out.update({m['name'] + '#2': m})
    return out


vis, car, ner, ske, ski = (load(x) for x in ('visceral', 'cardiovascular', 'nervous', 'skeleton', 'skin'))
groups, meta = {}, {}


def group(name, items):  # items: [(mesh, sid)]
    V, N, A, R, S, F = [], [], [], [], [], []; o = 0
    for m, sid in items:
        k = len(m['v']); V.append(m['v']); N.append(m['n']); A.append(m['aux'])
        R.append(m['run'] if m['run'] is not None else np.zeros(k, 'f4')); S.append(np.full(k, sid, 'u1')); F.append(m['f'] + o); o += k
    groups[name] = dict(v=np.concatenate(V), n=np.concatenate(N), aux=np.concatenate(A), run=np.concatenate(R), sid=np.concatenate(S), f=np.concatenate(F))
    print(f'{name:10s} {len(items):4d} 个结构 {len(groups[name]["f"]) // 1000}k 面')


pick = lambda src, rx, no=None: [m for k, m in src.items() if re.search(rx, k, re.I) and not (no and re.search(no, k, re.I)) and not m['veil']]

group('skin', [(m, 0) for m in ski.values()])
group('skeleton', [(m, 0) for m in ske.values()])
lobes = pick(vis, r'lobe of (left|right) lung')
group('lungs', [(m, i) for i, m in enumerate(lobes)])
group('airway', [(m, 0) for m in pick(vis, r'trachea|bronch')] + [(m, 1) for m in pick(vis, r'oropharynx|laryngopharynx|epiglottis')] + [(m, 2) for m in pick(vis, r'^tongue')]
      + [(m, 3) for m in pick(ske, r'thyroid cartilage|cricoid|arytenoid')])

# —— 心脏与大血管
HV = r'atrium|ventricle$|papillary|leaflet'
group('heart', [(m, 0) for m in pick(car, r'^(left|right) ventricle')] + [(m, 1) for m in pick(car, r'atrium')]
      + [(m, 2) for m in pick(car, r'coronary artery|circumflex artery of heart|interventricular artery')] + [(m, 3) for m in pick(car, r'cardiac vein|coronary sinus|vein of left ventricle')])


def asid(k):
    if re.search(r'cerebr|cerebell|callos|striate|insular|tempor.*(branch|artery)|parietal|frontobasal|prefrontal|sulcus|basilar|pontine|spinal|communicating|occipital artery\.|angular gyrus|orbitofrontal|internal carotid', k, re.I): return 1
    if re.search(r'hepatic|gastric|splenic|mesenteric|colic|coeliac|pancreatic|gastroduod|ileo|sigmoid', k, re.I): return 2
    return 0


core = r'atrium|ventricle|papillary|leaflet|coronary|circumflex artery of heart|interventricular|cardiac vein'
leg = r'foot|tibial|fibular|plantar|genicular|popliteal|tarsal|metatars|dorsalis pedis|calcaneal|patellar|saphenous|penis|testic|femoral|gluteal|scrotal|arcuate|pudend|vesical|rectal'
A = [m for k, m in car.items() if m['mat'].startswith('Artery') and not re.search(core + '|' + leg, k, re.I)]
group('arteries', [(m, asid(m['name'])) for m in A])
Vn = [m for k, m in car.items() if m['mat'].startswith('Vein') and not re.search(core + '|' + leg, k, re.I)]
portal = r'portal vein|mesenteric vein|splenic vein|colic vein|gastric vein|ileocolic|jejunal|ileal|gastro-?omental'
group('veins', [(m, 1 if re.search(portal, m['name'], re.I) else 2 if re.search('hepatic vein', m['name'], re.I) else 0) for m in Vn])
group('pulmonary', [(m, 0 if 'artery' in m['mat'] else 1) for m in car.values() if m['mat'].startswith('Pulmonary') and not re.search('valve', m['name'], re.I)])

# —— 脑：0 大脑皮层 1 额叶 2 小脑 3 脑干 4 深部核团 5 白质
CX = {'Frontal lobe', 'Parietal lobe', 'Temporal lobe', 'Occipital lobe', 'Brain-Inner', 'Cerebellum', 'Brain', 'Nucleus', 'White matter'}


def bsid(m):
    k = m['name']
    if m['mat'] == 'Cerebellum': return 2
    if re.search(r'midbrain|pons|medulla|peduncle', k, re.I): return 3
    if re.search(r'frontal|straight gyrus|orbital|precentral|paracentral|frontopolar|olfactory sulc', k, re.I): return 1
    if m['mat'] == 'Nucleus': return 4
    if m['mat'] == 'White matter' or 'callosum' in k: return 5
    return 0


br = [m for m in ner.values() if m['mat'] in CX and m['v'][:, 1].mean() > 1.545 and not m['veil'] and not re.search('nerve|ganglion|tentorium|falx', m['name'], re.I)]
group('brain', [(m, bsid(m)) for m in br])

GI = [(r'^oesophagus', 0), (r'^stomach', 1), (r'^duodenum', 2), (r'^jejunum', 3), (r'colon|appendix|taenia|caecum|rectum', 4), (r'^pancreas', 5), (r'gallbladder|bile duct', 6)]
group('gut', [(m, s) for rx, s in GI for m in pick(vis, rx)])
group('liver', [(vis['Liver'], 0)])
group('kidneys', [(m, 0) for m in pick(vis, r'^kidney|suprarenal')])


# ---------- 体内取样：沿 z 方向射线奇偶判定 ----------
def inside_points(v, f, step):
    lo, hi = v.min(0), v.max(0); xs = np.arange(lo[0], hi[0], step); ys = np.arange(lo[1], hi[1], step); hits = {}
    T = v[f]; mn, mx = T.min(1), T.max(1); d = T
    for t, a, b in zip(T, mn, mx):
        i0, i1 = np.searchsorted(xs, a[0]), np.searchsorted(xs, b[0]); j0, j1 = np.searchsorted(ys, a[1]), np.searchsorted(ys, b[1])
        if i1 <= i0 or j1 <= j0: continue
        (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = t; den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(den) < 1e-18: continue
        for i in range(i0, i1):
            for j in range(j0, j1):
                w0 = ((y1 - y2) * (xs[i] - x2) + (x2 - x1) * (ys[j] - y2)) / den; w1 = ((y2 - y0) * (xs[i] - x2) + (x0 - x2) * (ys[j] - y2)) / den
                if w0 >= 0 and w1 >= 0 and w0 + w1 <= 1: hits.setdefault((i, j), []).append(w0 * z0 + w1 * z1 + (1 - w0 - w1) * z2)
    P = []
    for (i, j), z in hits.items():
        z = sorted(z); z = [q for k, q in enumerate(z) if k == 0 or q - z[k - 1] > 1e-6]
        for a, b in zip(z[::2], z[1::2]):
            for q in np.arange(a + step * .5, b, step): P.append((xs[i], ys[j], q))
    P = np.array(P); return P + rng.uniform(-.5, .5, P.shape) * step


def grow(root, d0, P, r0, run0, minpts, minlen, parent=-1):
    """Tawhai 式宿主填充：每次沿垂直于来路的主轴把点云一分为二，向各自质心推进四成。"""
    kd = cKDTree(P); out = []; stack = [(np.array(root), np.array(d0) / np.linalg.norm(d0), P, r0, run0, parent)]
    while stack:
        p, d, C, r, run, par = stack.pop()
        if len(C) < minpts: continue
        c = C.mean(0); q = C - c; q = q - np.outer(q @ d, d)
        ax = np.linalg.svd(q[:: max(1, len(q) // 400)], full_matrices=False)[2][0]; s = (C - c) @ ax
        for sub in (C[s < 0], C[s >= 0]):
            if len(sub) < minpts * .5: continue
            g = sub.mean(0) - p; L = np.linalg.norm(g)
            if L < 1e-5: continue
            g /= L; ca = np.clip(g @ d, -1, 1)
            if ca < .5:  # 分叉角不超过 60°
                t = g - ca * d; t /= np.linalg.norm(t) + 1e-9; g = .5 * d + .866 * t
            L = np.clip(L * .42, minlen, .035); e = p + g * L
            while kd.query(e)[0] > .0055 and L > 1e-4: L *= .6; e = p + g * L  # 不许长出器官之外
            if L < minlen * .4: continue
            rr = max(r * (.62 + .22 * (len(sub) / len(C))), .00022); out.append((p, e, d, g, r * .92, rr, run, run + L, par)); stack.append((e, g, sub, rr, run + L, len(out) - 1))
    return out


def tubes(br, sides=(7, 5, 3)):
    V, N, R, W, F = [], [], [], [], []; o = 0
    for p, e, d, g, r0, r1, u0, u1, _ in br:
        k = sides[0] if r0 > .0014 else sides[1] if r0 > .0006 else sides[2]; L = np.linalg.norm(e - p); seg = 3 if L > .006 else 2
        t = np.linspace(0, 1, seg + 1)[:, None]; m1 = p + d * L * .33; m2 = e - g * L * .33
        c = (1 - t) ** 3 * p + 3 * (1 - t) ** 2 * t * m1 + 3 * (1 - t) * t * t * m2 + t ** 3 * e; tg = np.gradient(c, axis=0); tg /= np.linalg.norm(tg, axis=1)[:, None] + 1e-12
        up = np.array([0, 0, 1.]) if abs(g[2]) < .9 else np.array([1., 0, 0]); x = np.cross(tg, up); x /= np.linalg.norm(x, axis=1)[:, None] + 1e-12; y = np.cross(tg, x)
        a = np.arange(k) / k * 2 * np.pi; n = x[:, None] * np.cos(a)[None, :, None] + y[:, None] * np.sin(a)[None, :, None]; r = (r0 + (r1 - r0) * t)[:, None]
        V.append((c[:, None] + n * r).reshape(-1, 3)); N.append(n.reshape(-1, 3)); R.append(np.repeat(u0 + (u1 - u0) * t[:, 0], k)); W.append(np.repeat((r0 + (r1 - r0) * t[:, 0]), k))
        i = np.arange(seg)[:, None] * k + np.arange(k)[None]; j = np.arange(seg)[:, None] * k + (np.arange(k)[None] + 1) % k
        F.append(np.stack([i, i + k, j, j, i + k, j + k], -1).reshape(-1, 3) + o); o += (seg + 1) * k
    V = np.concatenate(V); W = np.concatenate(W); aux = np.zeros((len(V), 4), 'u1'); aux[:, 1:] = 255; aux[:, 0] = np.clip(W / .006 * 255, 0, 255)
    return dict(v=V.astype('f4'), n=np.concatenate(N).astype('f4'), aux=aux, run=np.concatenate(R).astype('f4'), sid=np.zeros(len(V), 'u1'), f=np.concatenate(F).astype('u4'))


def geodesic(v, start, k=10, cap=.012):
    """在顶点近邻图上求到起点的路程。结构之间不焊接，近邻图天然跨过接缝。"""
    u, inv = np.unique(np.round(v / .0006).astype(int), axis=0, return_inverse=True); inv = inv.ravel(); c = np.zeros((len(u), 3)); w = np.bincount(inv)
    for a in range(3): c[:, a] = np.bincount(inv, v[:, a]) / w
    d, i = cKDTree(c).query(c, k=k + 1); r = np.repeat(np.arange(len(c)), k); D = d[:, 1:].ravel(); I = i[:, 1:].ravel(); ok = D < cap
    G = coo_matrix((D[ok], (r[ok], I[ok])), shape=(len(c),) * 2).tocsr(); s = cKDTree(c).query(start, k=12)[1]
    g = dijkstra(G, directed=False, indices=s, min_only=True); bad = ~np.isfinite(g)
    if bad.any(): q = cKDTree(c[~bad]).query(c[bad]); g[bad] = g[~bad][q[1]] + q[0]
    return g[inv]


# —— 气道行程：口裂 → 咽 → 气管 → 肺段
aw = groups['airway']; MOUTH = np.array([0, 1.537, .088]); TOP = np.array([0, 1.478, .004])
THROAT = [MOUTH, [0, 1.542, .066], [0, 1.534, .044], [0, 1.510, .028], [0, 1.492, .014], TOP]
bz = aw['sid'] == 0; g = geodesic(aw['v'][bz], TOP); L0 = sum(np.linalg.norm(np.subtract(a, b)) for a, b in zip(THROAT, THROAT[1:])); aw['run'] = aw['run'].copy(); aw['run'][bz] = g + L0
tk = np.array(THROAT, float); q = cKDTree(tk).query(aw['v'][~bz])[1]; cum = np.r_[0, np.cumsum(np.linalg.norm(np.diff(tk, axis=0), axis=1))]; aw['run'][~bz] = cum[q]
print('气道行程', aw['run'][bz].min(), aw['run'][bz].max())

seg = pick(vis, r'segmental bronchus|lingular|middle lobar'); cent = []
trunk = aw['v'][bz]; trun = aw['run'][bz]; tkd = cKDTree(trunk)
for m in seg:
    r = trun[tkd.query(m['v'])[1]]; tip = m['v'][r > np.quantile(r, .985)]; a = m['v'][r < np.quantile(r, .3)].mean(0); t = tip.mean(0)
    near = m['v'][np.linalg.norm(m['v'] - t, axis=1) < .004]; t = near.mean(0) if len(near) else t; cent.append((t, t - a, r.max(), m['v'][::7]))
tree, cloud = [], []
own = cKDTree(np.concatenate([c[3] for c in cent])); oid = np.repeat(np.arange(len(cent)), [len(c[3]) for c in cent]); side = np.array([np.sign(c[0][0]) for c in cent])
for lb in lobes:
    P = inside_points(lb['v'], lb['f'], .0031); vk = cKDTree(lb['v']); P = P[vk.query(P)[0] > .0022]
    ls = np.sign(lb['v'][:, 0].mean()); cand = np.array([vk.query(c[0])[0] for c in cent]); ok = [i for i in range(len(cent)) if side[i] == ls]
    # 每个取样点归属最近的肺段支气管（只在同侧里找）
    sk = [cKDTree(cent[i][3]) for i in ok]; own_ = np.array(ok)[np.argmin([k.query(P)[0] for k in sk], 0)]
    print('肺叶', lb['name'], len(P), '点')
    for i in np.unique(own_):
        t, d, r, _ = cent[i]; Q = P[own_ == i]; base = len(tree); b = grow(t, d, Q, .0019, r, 15, .0022)
        tree += [(*x[:8], x[8] + base if x[8] >= 0 else -1 - i) for x in b]
leaf = np.setdiff1d(np.arange(len(tree)), [b[8] for b in tree if b[8] >= 0]); groups['bronchi'] = tubes(tree); print('支气管树', len(tree), '支', len(leaf), '末梢', len(groups['bronchi']['f']) // 1000, 'k 面')

# 粒子路径：口 → 末梢，等弧长重采样到 64 点
vg = trunk; u, inv = np.unique(np.round(vg / .0025).astype(int), axis=0, return_inverse=True); inv = inv.ravel(); w = np.bincount(inv); cc = np.stack([np.bincount(inv, vg[:, a]) / w for a in range(3)], 1); cr = np.bincount(inv, trun) / w


def spine(target):  # 从肺段末端沿行程下降回到气管顶，用「同行程邻域的平均」当管腔中心
    r = trun[tkd.query(target)[1]]; pts = [target]; p = np.array(target)
    while r > L0 + .006:
        r -= .006; m = np.abs(cr - r) < .0045; c = cc[m]; dd = np.linalg.norm(c - p, axis=1); c = c[dd < max(.013, dd.min() + .006)]; n = c.mean(0); p = n; pts.append(p)
    return pts[::-1]


def smooth(x, k=3):
    for _ in range(k): x[1:-1] = (x[:-2] + 2 * x[1:-1] + x[2:]) / 4
    return x


def resample(p, n=64):
    p = np.array(p); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; t = np.linspace(0, s[-1], n); return np.stack([np.interp(t, s, p[:, a]) for a in range(3)], 1)


sp = [smooth(np.array(THROAT + spine(c[0]))) for c in cent]; lungP = []
for l in rng.permutation(leaf)[:1024]:
    chain = []; i = l
    while i >= 0: chain.append(tree[i][1]); i = tree[i][8]
    lungP.append(resample(list(sp[-1 - i]) + chain[::-1]))
lungP = np.array(lungP); print('气道路径', lungP.shape)

# —— 肝内门静脉树
lv = groups['liver']; pv = pick(car, r'^hepatic portal vein')[0]; r_ = pv['v']; hil = r_[np.argsort(r_[:, 1])[-60:]].mean(0); lo = r_[np.argsort(r_[:, 1])[:60]].mean(0)
whole = pick(vis, r'^liver$')[0]; P = np.concatenate([inside_points(m['v'], m['f'], .0042) for m in pick(vis, r'segment of liver')]); keep = cKDTree(lv['v']).query(P)[0]; print('肝内取样', len(P), '肝门', hil)
lt = grow(hil, hil - lo, P, .0044, 0., 13, .003); groups['portal'] = tubes(lt); lleaf = np.setdiff1d(np.arange(len(lt)), [b[8] for b in lt]); print('门静脉树', len(lt), '支')

# —— 食管 → 胃 → 十二指肠中心线
eso = vis['Oesophagus']['v']; ys = np.linspace(eso[:, 1].max() - .004, eso[:, 1].min() + .006, 22); ec = [eso[np.abs(eso[:, 1] - y) < .006].mean(0) for y in ys]
st = vis['Stomach']['v']; sr = geodesic(st, ec[-1]); sc = [st[(sr > a) & (sr <= a + sr.max() / 12)].mean(0) for a in np.linspace(0, sr.max() * 11 / 12, 12)]
du = vis['Duodenum']['v']; dr = geodesic(du, sc[-1]); dc = [du[(dr > a) & (dr <= a + dr.max() / 14)].mean(0) for a in np.linspace(0, dr.max() * 13 / 14, 14)]
food = resample(smooth(np.array(THROAT[:4] + ec + sc[1:] + dc)), 64)
meta['foodMarks'] = {k: float(np.argmin(np.linalg.norm(food - np.array(p), axis=1)) / 63) for k, p in dict(cardia=ec[-1], pylorus=sc[-1], end=dc[-1]).items()}
gut = groups['gut']; gut['run'] = np.interp(np.zeros(len(gut['v'])), [0], [0]); kd = cKDTree(food); m = gut['sid'] < 3; gut['run'][m] = kd.query(gut['v'][m])[1] / 63

# 门静脉行程：从肠系膜末梢流向肝门 → 1 减去归一化距离；普通静脉沿用原行程
ve = groups['veins']; m = ve['sid'] == 1
if m.any(): g = geodesic(ve['v'][m], hil); ve['run'] = ve['run'].copy(); ve['run'][m] = g; meta['portalMax'] = float(g.max())
liverP = []
pi = lleaf[rng.permutation(len(lleaf))[:256]]; smv = pick(car, r'superior mesenteric vein')[0]['v']; sg = geodesic(np.concatenate([smv, r_]), hil); allp = np.concatenate([smv, r_]); trunkv = [allp[np.abs(sg - a) < .006].mean(0) for a in np.linspace(min(.12, sg.max()), 0.002, 14)]
for l in pi:
    ch = []; i = l
    while i >= 0: ch.append(lt[i][1]); i = lt[i][8]
    liverP.append(resample(smooth(np.array(trunkv), 1).tolist() + [hil] + ch[::-1]))
liverP = np.array(liverP)

pts = np.concatenate([[x[1] for x in (tree[i] for i in leaf)]]); prun = np.array([tree[i][7] for i in leaf])
o = np.concatenate([lungP.reshape(-1, 3), liverP.reshape(-1, 3), food, pts]); lo_, hi_ = o.min(0), o.max(0); q16 = lambda x: np.round((x - lo_) / (hi_ - lo_) * 65535).astype('<u2')
with open(os.path.join(OUT, 'paths.bin'), 'wb') as fp: fp.write(q16(o).tobytes()); fp.write(np.round(prun / RUN * 65535).astype('<u2').tobytes())
box = lambda ms: (np.min([m['v'].min(0) for m in ms], 0).round(4).tolist(), np.max([m['v'].max(0) for m in ms], 0).round(4).tolist())
meta.update(lo=lo_.tolist(), hi=hi_.tolist(), lung=len(lungP), liver=len(liverP), acini=len(pts), n=64, run=RUN, throat=L0, treeMax=float(max(b[7] for b in tree)), portalTree=float(max(b[7] for b in lt)), hilum=hil.tolist(), brainRun=None,
            boxes={k: [g['v'].min(0).round(4).tolist(), g['v'].max(0).round(4).tolist()] for k, g in groups.items()},
            ventricles=box(pick(car, r'^(left|right) ventricle')), atria=box(pick(car, r'atrium')), midbrain=np.mean([m['v'].mean(0) for m in pick(ner, r'^midbrain')], 0).tolist())
a = groups['arteries']; bm = a['sid'] == 1; meta['cerebralRun'] = [float(x) for x in np.quantile(a['run'][bm], [.02, .5, .98])]; meta['arteryRunMax'] = float(a['run'].max()); meta['veinRunMax'] = float(groups['veins']['run'].max())
json.dump(meta, open(os.path.join(OUT, 'meta.json'), 'w'))


# ---------- 写 GLB ----------
bufs, views, accs, nodes, meshes, off = [], [], [], [], [], 0


def add(x, typ, ct, target, norm=False, mm=False):
    global off
    raw = np.ascontiguousarray(x).tobytes(); pad = -len(raw) % 4; views.append(dict(buffer=0, byteOffset=off, byteLength=len(raw), target=target)); bufs.append(raw + b'\0' * pad); off += len(raw) + pad
    d = dict(bufferView=len(views) - 1, componentType=ct, count=len(x), type=typ)
    if norm: d['normalized'] = True
    if mm: d['min'], d['max'] = x.min(0).tolist(), x.max(0).tolist()
    accs.append(d); return len(accs) - 1


for k, g in groups.items():
    # 行程和编号合进一个 vec2，全部以 f4 交给压缩步骤统一量化
    rs = np.stack([np.clip(g['run'] / RUN, 0, 1), g['sid'] / 255], 1).astype('f4')
    at = dict(POSITION=add(g['v'].astype('f4'), 'VEC3', 5126, 34962, mm=True), NORMAL=add(g['n'].astype('f4'), 'VEC3', 5126, 34962), _AUX=add(g['aux'], 'VEC4', 5121, 34962, norm=True), _RS=add(rs, 'VEC2', 5126, 34962))
    meshes.append(dict(name=k, primitives=[dict(attributes=at, indices=add(g['f'].astype('u4').ravel(), 'SCALAR', 5125, 34963), material=0)])); nodes.append(dict(name=k, mesh=len(meshes) - 1))
j = dict(asset=dict(version='2.0', copyright='Z-Anatomy / BodyParts3D, CC BY-SA 4.0'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=[dict(name='t')], accessors=accs, bufferViews=views, buffers=[dict(byteLength=off)])
s = json.dumps(j).encode(); s += b' ' * (-len(s) % 4)
with open(os.path.join(HERE, 'cache/body.glb'), 'wb') as fp:
    fp.write(struct.pack('<4sII', b'glTF', 2, 28 + len(s) + off)); fp.write(struct.pack('<I4s', len(s), b'JSON')); fp.write(s); fp.write(struct.pack('<I4s', off, b'BIN\0')); [fp.write(x) for x in bufs]
print('完成', os.path.getsize(os.path.join(HERE, 'cache/body.glb')) // 1000000, 'MB')

"""Build the coach (assets/coach.bin + textures) from MakeHuman CC0 data.

usage: CC0_ASSETS=<folder of the npm package ara3d-data/assets> python3 build_character.py <out dir>
Only the public-domain mesh, weight and texture files are read; no code from that package runs.
"""
import sys, json, gzip, struct
import numpy as np
from PIL import Image, ImageFilter
from packs import pack, A
HAIR = 'short02'
OUT = sys.argv[1].rstrip('/') + '/'

B, b = pack('base.pack'); T, t = pack('targets.pack')
V0 = b['positions'].reshape(-1, 3).astype(float); NV = len(V0)

def target(name):
    o, n, s = T['targets'][name]
    i = np.cumsum(t['idx'][o:o + n].astype(int))
    c = [np.cumsum((t[a + 'lo'][o:o + n].astype(np.uint16) | (t[a + 'hi'][o:o + n].astype(np.uint16) << 8)).astype(np.int16).astype(int)) for a in 'xyz']
    D = np.zeros((NV, 3)); D[i] = np.stack(c, 1) * s
    return D
MIX = [('macrodetails/caucasian-male-young', 1.0),
       ('macrodetails/universal-male-young-maxmuscle-averageweight', 0.55), ('macrodetails/universal-male-young-averagemuscle-averageweight', 0.45),
       ('macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions', 0.45),
       ('macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions', 0.35)]
V = V0.copy()
for k, w in MIX: V += target(k) * w
J = {k: V[v].mean(0) for k, v in B['joints'].items()}
MB = {x['name']: x for x in B['bones']}
H = lambda n: J[MB[n]['head']]; TT = lambda n: J[MB[n]['tail']]

# ---------------------------------------------------------------- skeleton
K = {}
def keep(n, p, h, tl): K[n] = (p, np.array(h), np.array(tl))
keep('hips', None, H('root'), TT('root')); prev = 'hips'
for s in ['spine05', 'spine04', 'spine03', 'spine02', 'spine01']: keep(s, prev, H(s), TT(s)); prev = s
keep('neck', 'spine01', H('neck01'), TT('neck03')); keep('head', 'neck', H('head'), TT('head'))
for sd in 'LR':
    keep('clavicle.' + sd, 'spine01', H('clavicle.' + sd), TT('shoulder01.' + sd))
    keep('upperarm.' + sd, 'clavicle.' + sd, H('upperarm01.' + sd), TT('upperarm02.' + sd))
    keep('forearm.' + sd, 'upperarm.' + sd, H('lowerarm01.' + sd), TT('lowerarm02.' + sd))
    keep('hand.' + sd, 'forearm.' + sd, H('wrist.' + sd), TT('metacarpal3.' + sd))
    for f in range(1, 6):
        par = 'hand.' + sd
        for k in range(1, 4): n = 'finger%d-%d.%s' % (f, k, sd); keep(n, par, H(n), TT(n)); par = n
    keep('thigh.' + sd, 'hips', H('upperleg01.' + sd), TT('upperleg02.' + sd))
    keep('shin.' + sd, 'thigh.' + sd, H('lowerleg01.' + sd), TT('lowerleg02.' + sd))
    th = np.mean([H('toe%d-1.%s' % (i, sd)) for i in range(1, 6)], 0)
    keep('foot.' + sd, 'shin.' + sd, H('foot.' + sd), th)
    keep('toes.' + sd, 'foot.' + sd, th, np.mean([TT('toe%d-2.%s' % (i, sd)) for i in range(1, 4)], 0))
names = list(K); idx = {n: i for i, n in enumerate(names)}
# render-only bones: twist halves (a = near the body) and joint halves (h: half way between parent and child)
REN = []
for sd in 'LR':
    for n in ('upperarm', 'thigh', 'forearm'): REN.append(('twist', n + 'A.' + sd, n + '.' + sd))
HALF = [('clavicle', 'upperarm'), ('upperarm', 'forearm'), ('forearm', 'hand'), ('hips', 'thigh'), ('thigh', 'shin'), ('shin', 'foot'), ('foot', 'toes')]
for sd in 'LR':
    for p, c in HALF: REN.append(('half', c + 'H.' + sd, c + '.' + sd))
rnames = names + [r[1] for r in REN]; ridx = {n: i for i, n in enumerate(rnames)}; NR = len(rnames)

def mapbone(n):
    sd = n[-1] if n[-2:] in ('.L', '.R') else ''; base = n[:-2] if sd else n
    q = lambda x: x + '.' + sd
    if base in ('upperarm01', 'upperleg01', 'lowerarm01'): return q({'upperarm01': 'upperarmA', 'upperleg01': 'thighA', 'lowerarm01': 'forearmA'}[base])
    m = {'root': 'hips', 'pelvis': 'hips', 'neck01': 'neck', 'neck02': 'neck', 'neck03': 'neck', 'breast': 'spine02'}
    if base in m: return m[base]
    m = {'shoulder01': 'clavicle', 'upperarm02': 'upperarm', 'lowerarm02': 'forearm', 'wrist': 'hand', 'upperleg02': 'thigh', 'lowerleg01': 'shin', 'lowerleg02': 'shin'}
    if base in m: return q(m[base])
    if base.startswith('metacarpal'): return q('hand')
    if base.startswith('toe'): return q('toes')
    if n in K: return n
    return mapbone(MB[n]['parent'])
bmap = np.array([ridx[mapbone(x['name'])] for x in B['bones']])
W = np.zeros((NV, NR))
rows = np.repeat(np.arange(NV), np.diff(b['wOff'].astype(int)))
np.add.at(W, (rows, bmap[b['wBone']]), b['wVal'])
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

def halves(W):
    """hand the 50/50 zone of every joint to a bone that turns half as far: joints keep their volume when they fold"""
    W = W.copy(); R = ridx
    for sd in 'LR':
        s = '.' + sd
        G = {'clavicle': ['clavicle' + s, 'spine01', 'spine02', 'spine03'], 'upperarm': ['upperarmA' + s, 'upperarm' + s], 'forearm': ['forearmA' + s, 'forearm' + s],
             'hand': ['hand' + s], 'hips': ['hips', 'spine05', 'spine04'], 'thigh': ['thighA' + s, 'thigh' + s], 'shin': ['shin' + s], 'foot': ['foot' + s], 'toes': ['toes' + s]}
        for p, c in HALF:
            pi = [R[x] for x in G[p]]; ci = [R[x] for x in G[c]]
            a = W[:, pi].sum(1); d = W[:, ci].sum(1); m = np.minimum(a, d)
            f = m / np.maximum(a, 1e-9); g = m / np.maximum(d, 1e-9)
            W[:, pi] *= (1 - f)[:, None]; W[:, ci] *= (1 - g)[:, None]; W[:, R[c + 'H' + s]] += 2 * m
    return W

# ---------------------------------------------------------------- meshes
def fit(file):
    m, o = pack(file); r = o['refs'].reshape(-1, 3); w = o['weights'].reshape(-1, 3).astype(float)
    sc = np.array([abs(V[p, k] - V[q, k]) / d for k, (p, q, d) in enumerate(m['scale'])])
    P = (V[r] * w[:, :, None]).sum(1) + o['offsets'].reshape(-1, 3) * sc
    WW = (W[r] * np.clip(w, 0, None)[:, :, None]).sum(1); WW /= np.maximum(WW.sum(1, keepdims=True), 1e-9)
    return dict(P=P, W=WW, F=o['faceVerts'].reshape(-1, 4).astype(int), FU=o['faceUVs'].reshape(-1, 4).astype(int), uv=o['uvs'].reshape(-1, 2), dele=o['deleteVerts'].astype(int), refs=r, w=w)
def normals(P, F):
    n = np.zeros_like(P); f = np.cross(P[F[:, 2]] - P[F[:, 0]], P[F[:, 3]] - P[F[:, 1]])
    for k in range(4): np.add.at(n, F[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]
def neigh(F, n):
    e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 3]], F[:, [3, 0]]]); e = np.vstack([e, e[:, ::-1]]); e = np.unique(e, axis=0)
    from scipy.sparse import coo_matrix
    M = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); d = np.maximum(np.asarray(M.sum(1)).ravel(), 1)
    return lambda X: (M @ X) / (d[:, None] if X.ndim > 1 else d)
def subset(m, keepF):
    m = dict(m); m['F'] = m['F'][keepF]; m['FU'] = m['FU'][keepF]; return m

BF = b['faceVerts'].reshape(-1, 4).astype(int); BU = b['faceUVs'].reshape(-1, 4).astype(int); BUV = b['uvs'].reshape(-1, 2)
body = dict(P=V, W=W, F=BF, FU=BU, uv=BUV)
floor0 = V[BF.ravel(), 1].min()
def along(P, bone):
    out = np.zeros(len(P))
    for sd, mask in (('L', P[:, 0] >= 0), ('R', P[:, 0] < 0)):
        h = K[bone + '.' + sd][1]; a = K[bone + '.' + sd][2] - h; out[mask] = ((P[mask] - h) @ a) / (a @ a)
    return out
grp = lambda W, *pre: W[:, [i for i, n in enumerate(rnames) if n.startswith(pre)]].sum(1)

suit = fit('proxies/outfit_male_casualsuit06.pack')
vmid = suit['uv'][suit['FU'], 1].mean(1); umid = suit['uv'][suit['FU'], 0].mean(1)
tee = subset(suit, vmid > 0.575); jeans = subset(suit, vmid <= 0.575)
print('tee faces', len(tee['F']), 'jeans', len(jeans['F']))
HEM = 0.66   # shorts end this far down the thigh
# shorts: the trouser mesh, smoothed (no denim creases) and flared towards the hem
nbj = neigh(jeans['F'], len(jeans['P'])); P = jeans['P'].copy()
tl = along(P, 'thigh'); legw = np.clip((tl - 0.02) / 0.3, 0, 1)
for _ in range(10): P = 0.5 * P + 0.5 * nbj(P)
Nj = normals(P, jeans['F']); jeans['P'] = P + Nj * (0.06 + 0.16 * legw * np.clip(tl / HEM, 0, 1.2))[:, None]
jeans['cut'] = tl
sv = np.unique(jeans['F']); jeans = subset(jeans, (tl[jeans['F']] < HEM + 0.12).any(1))
nbt = neigh(tee['F'], len(tee['P'])); P = tee['P'].copy()
for _ in range(2): P = 0.6 * P + 0.4 * nbt(P)
tee['P'] = P + normals(P, tee['F']) * 0.035
shoes = fit('proxies/shoes_shoes05.pack')
hair = fit('proxies/hair_%s.pack' % HAIR); brows = fit('proxies/eyebrows_eyebrow001.pack'); lashes = fit('proxies/eyelashes_eyelashes01.pack'); eyes = fit('proxies/eyes_high-poly.pack')
eu = eyes['uv'][eyes['FU']].mean(1); eyes = subset(eyes, ~((eu[:, 0] > 0.85) & (eu[:, 1] < 0.15)))  # the clear outer cornea is not needed
for m in (hair, brows, lashes, eyes):
    m['W'][:] = 0; m['W'][:, ridx['head']] = 1

# hide the skin that clothes cover (keep a margin inside hems and sleeves)
tlB = along(V, 'thigh'); hide = np.zeros(NV, bool)
covered = np.zeros(NV, bool); covered[suit['dele']] = True
legB = grp(W, 'thigh', 'shin', 'foot', 'toes'); 
hide |= covered & ((legB < 0.4) | (tlB < HEM - 0.2))
sd = np.zeros(NV, bool); sd[shoes['dele']] = True; hide |= sd
body['F0'] = BF
shrink = np.zeros(NV); shrink[(covered & ~hide) & (tlB < HEM + 0.02) & (legB > 0.4)] = 0.05
Nb = normals(V, BF); bodyP = V - Nb * shrink[:, None]
body['P'] = bodyP
vis = ~hide[BF].all(1)
# drop inner mouth, eye sockets' unseen parts are kept (cheap)
body = subset(body, vis)

# ---------------------------------------------------------------- morphs: blink, breath
blink = target('expression/units/caucasian/eye-left-closure') + target('expression/units/caucasian/eye-right-closure')
smile = target('expression/units/caucasian/mouth-corner-puller') * 0.22
body['P'] = body['P'] + smile
def morph_ref(m, D): return (D[m['refs']] * m['w'][:, :, None]).sum(1)
chest = grp(W, 'spine01', 'spine02', 'spine03'); belly = grp(W, 'spine04', 'spine03', 'spine05')
front = np.clip((Nb[:, 2] + 0.35) / 1.0, 0, 1)
breath = (Nb * [0.6, 0.0, 1.0]) * ((0.16 * chest + 0.22 * belly) * (0.25 + 0.75 * front))[:, None]
for _ in range(1): breath = breath

# ---------------------------------------------------------------- ambient occlusion on the bind pose (voxel rays)
from scipy import ndimage
parts = [('skin', body), ('shirt', tee), ('shorts', jeans), ('shoes', shoes), ('hair', hair), ('brows', brows), ('lashes', lashes), ('eyes', eyes)]
allP = np.vstack([m['P'][np.unique(m['F'])] for _, m in parts]); vs = 0.075; lo = allP.min(0) - 1; dims = np.ceil((allP.max(0) + 1 - lo) / vs).astype(int)
occ = np.zeros(dims, bool)
for n, m in parts:
    if n in ('lashes', 'brows', 'hair'): continue
    q = m['P'][m['F']]
    for u in np.linspace(0, 1, 8):
        for v in np.linspace(0, 1, 8):
            pt = (q[:, 0] * (1 - u) + q[:, 1] * u) * (1 - v) + (q[:, 3] * (1 - u) + q[:, 2] * u) * v
            ii = ((pt - lo) / vs).astype(int); occ[ii[:, 0], ii[:, 1], ii[:, 2]] = True
rng = np.random.default_rng(1); D = rng.normal(size=(64, 3)); D /= np.linalg.norm(D, axis=1, keepdims=True); steps = np.geomspace(0.2, 1.8, 12)
def ao(P, N):
    A_ = np.zeros(len(P)); Wt = np.zeros(len(P))
    for d in D:
        c = N @ d; ok = c > 0.08; hit = np.zeros(len(P))
        for s in steps:
            ii = ((P + N * 0.12 + d * s - lo) / vs).astype(int); inb = (ii >= 0).all(1) & (ii < dims).all(1); h = np.zeros(len(P), bool)
            h[inb] = occ[ii[inb, 0], ii[inb, 1], ii[inb, 2]]; hit = np.maximum(hit, h * (1 - (s / 1.8) ** 0.6 * 0.7))
        A_ += ok * c * hit; Wt += ok * c
    return 1 - A_ / np.maximum(Wt, 1e-6)

# ---------------------------------------------------------------- pack
sole = np.concatenate([shoes['P'][np.unique(shoes['F'])][:, 1]]).min()
S = lambda P: (P - [0, sole, 0]) * 0.1
chunks = []; meta = {'parts': []}; ofs = 0
def put(a):
    global ofs
    raw = a.tobytes(); raw += b'\0' * (-len(raw) % 4); o = ofs; chunks.append(raw); ofs += len(raw); return o
glo = S(allP).min(0) - 0.03; ghi = S(allP).max(0) + 0.03
meta['lo'] = glo.tolist(); meta['hi'] = ghi.tolist(); tot = 0
for n, m in parts:
    F, FU, P = m['F'], m['FU'], m['P']
    N = normals(P, F); WW = halves(m['W'])
    key = F.ravel().astype(np.int64) * 1000003 + FU.ravel(); uq, first, inv = np.unique(key, return_index=True, return_inverse=True)
    vi = F.ravel()[first]; ui = FU.ravel()[first]; q = inv.reshape(-1, 4)
    tri = np.vstack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(np.uint16)
    p = S(P[vi]); nn = N[vi]; uv = m['uv'][ui]
    o = np.argsort(-WW[vi], axis=1)[:, :4]; w = np.take_along_axis(WW[vi], o, 1); w /= w.sum(1, keepdims=True)
    wq = np.round(w * 255).astype(int); wq[:, 0] += 255 - wq.sum(1)
    occl = ao(P, N); nbh = neigh(F, len(P)); occl = 0.5 * occl + 0.5 * nbh(occl)
    d = {'name': n, 'n': len(vi), 't': len(tri),
         'pos': put(np.round((p - glo) / (ghi - glo) * 65535).astype(np.uint16)), 'nor': put(np.round(np.hstack([nn, np.zeros((len(nn), 1))]) * 127).astype(np.int8)),
         'uv': put(np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16)), 'idx': put(tri), 'si': put(o.astype(np.uint8)), 'sw': put(wq.astype(np.uint8)),
         'ao': put(np.round(np.clip(occl[vi], 0, 1) * 255).astype(np.uint8))}
    if n == 'shorts': d['cut'] = put(np.round(np.clip(m['cut'][vi], -1, 1.5) * 10000).astype(np.int16)); d['hem'] = HEM
    if n in ('skin', 'lashes'):
        M = blink if n == 'skin' else morph_ref(m, blink); mm = M[vi] * 0.1
        ids = np.where(np.linalg.norm(mm, axis=1) > 1e-5)[0]; d['blink'] = [len(ids), put(ids.astype(np.uint16)), put(np.round(mm[ids] * 1e5).astype(np.int16))]
    if n in ('skin', 'shirt', 'shorts'):
        M = breath if n == 'skin' else morph_ref(m, breath); mm = M[vi] * 0.1
        ids = np.where(np.linalg.norm(mm, axis=1) > 2e-4)[0]; d['breath'] = [len(ids), put(ids.astype(np.uint16)), put(np.round(mm[ids] * 1e5).astype(np.int16))]
    meta['parts'].append(d); tot += len(tri); print(n, len(vi), len(tri), 'ao', occl.min().round(2), occl.mean().round(2))
R3 = lambda x: np.round(S(x), 5).tolist()
meta['bones'] = [{'n': n, 'p': idx[K[n][0]] if K[n][0] else -1, 'h': R3(K[n][1]), 't': R3(K[n][2])} for n in names]
meta['render'] = [{'k': k, 'n': n, 'of': idx[o]} for k, n, o in REN]
meta['eyes'] = [R3(J['eye.%s____head' % s]) for s in 'LR']

# ---------------------------------------------------------------- body shell used by the motion solver (whole skin incl. clothes, coarse)
tris = sum(len(m['F']) for _, m in parts); hd = json.dumps(meta).encode(); hd += b' ' * (-(len(hd) + 8) % 4)
raw = b'DRB2' + struct.pack('<I', len(hd)) + hd + b''.join(chunks)
z = gzip.compress(raw, 9); open(OUT + 'coach.bin', 'wb').write(z)
print('triangles', tot, 'raw', len(raw), 'gz', len(z), 'height', S(allP)[:, 1].max(), 'bones', len(names), 'render', NR)

# ---------------------------------------------------------------- textures
TX = A + 'textures/'
def save(im, name, size, q=82): 
    im = im.resize((size, size), Image.LANCZOS); im.save(OUT + name, quality=q, method=6); 
    import os; print(name, os.path.getsize(OUT + name) // 1024, 'KB')
save(Image.open(TX + 'skin_young_caucasian_male.jpg').convert('RGB'), 'skin.webp', 1536, 84)
def grey(path): return np.asarray(Image.open(TX + path).convert('L')).astype(np.float32) / 255
hr = Image.open(TX + 'hair_%s.png' % HAIR).convert('RGBA'); save(hr, 'hair.webp', 1024, 80)
save(Image.open(TX + 'eyebrows_eyebrow001.png').convert('RGBA'), 'brows.webp', 256, 85)
save(Image.open(TX + 'eyelashes_eyelashes01.png').convert('RGBA'), 'lashes.webp', 256, 85)
ey = np.asarray(Image.open(TX + 'eyes_brown.png').convert('RGBA').convert('RGB').resize((256, 256), Image.LANCZOS)).astype(np.float32); red = np.clip((ey[..., 0] - ey[..., 2] - 25) / 40, 0, 1)[..., None]
ey = ey * (1 - red) + (ey.mean(2, keepdims=True) * np.array([1.35, 0.98, 0.68])) * red; Image.fromarray(np.clip(ey, 0, 255).astype(np.uint8)).save(OUT + 'eyes.webp', quality=88)
save(Image.open(TX + 'outfit_shoes05.jpg').convert('RGB'), 'shoes.webp', 768, 84)
save(Image.open(TX + 'outfit_male_casualsuit06_normal.jpg').convert('RGB'), 'cloth_n.webp', 1024, 82)

# ---- shoes: plain white trainers with a coloured sole (no maker's marks)
from scipy import ndimage as nd
a = np.asarray(Image.open(TX + 'outfit_shoes05.jpg').convert('RGB').resize((768, 768), Image.LANCZOS)).astype(np.float32) / 255
g = a.mean(2); yy, xx = np.mgrid[0:768, 0:768] / 768.0
closed = nd.gaussian_filter(nd.maximum_filter(g, 41), 6)
stripe = nd.gaussian_filter(((yy > 0.525) & (yy < 0.76) & (np.abs(xx - 0.5) > 0.115) & (nd.maximum_filter(g, 25) > 0.5)).astype(np.float32), 2)   # side stripes: painted over
base = g * (1 - stripe) + closed * stripe
det = np.clip(base, 0, 1); toe = yy > 0.8
light = np.clip(0.42 + 0.62 * det, 0, 1)
rgb = np.stack([light, light, light * 0.99], 2)
dark = nd.gaussian_filter(((g < 0.30) & (yy > 0.2)).astype(np.float32), 3)[..., None] * (1 - stripe[..., None]); rgb = rgb * (1 - dark) + np.array([0.33, 0.40, 0.50]) * (0.75 + 0.8 * g[..., None]) * dark
sole = (yy < 0.285) & (xx > 0.2) & (xx + yy * 0.2 > 0.24) & (g > -1)
in_sole = nd.binary_dilation(nd.binary_opening((yy < 0.29) & ~((np.abs(a[..., 0] - a[..., 2]) < 0.03) & (yy > 0.1) & (xx < 0.24)), iterations=1), iterations=1) & (yy < 0.285 - 0.13 * np.clip((0.3 - xx) / 0.1, 0, 1)) & ~((xx > 0.86) & (yy > 0.2)) & ~((xx < 0.2) & (yy > 0.05))
tread = 0.55 + 0.9 * (nd.gaussian_filter(g, 1.5) - 0.2); lx = (xx < 0.36); tread = np.where(lx, nd.gaussian_filter(tread, 25), tread)
rgb[in_sole] = (np.clip(tread, 0.35, 1)[..., None] * [0.95, 0.45, 0.3])[in_sole]
Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(OUT + 'shoes.webp', quality=84, method=6)

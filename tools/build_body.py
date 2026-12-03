"""Genera el cuerpo base de Unik a partir del base mesh de MakeHuman (CC0).
Uso: python tools/build_body.py <carpeta_makehuman> <salida_assets>
Salida: body.bin (índices, posiciones de 3 formas, regiones y pesos) + body.json (metadatos)."""
import sys, json, struct, os
import numpy as np

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)

# ---- malla base
V, faces, group = [], [], None
for line in open(os.path.join(src, 'base.obj'), encoding='utf-8'):
    if line.startswith('v '):
        V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('g '):
        group = line.split()[1]
    elif line.startswith('f ') and group in ('body', 'helper-l-eye', 'helper-r-eye'):
        idx = [int(t.split('/')[0]) - 1 for t in line.split()[1:]]
        faces.append(idx)
V = np.array(V, dtype=np.float64)
N0 = len(V)

def target(name):
    d = np.zeros_like(V)
    for line in open(os.path.join(src, name + '.target')):
        if line.startswith('#') or not line.strip():
            continue
        p = line.split()
        d[int(p[0])] = [float(p[1]), float(p[2]), float(p[3])]
    return d

races = ['african', 'asian', 'caucasian']
dF = sum(target(f'{r}-female-young') for r in races) / 3
dM = sum(target(f'{r}-male-young') for r in races) / 3
forms = {'fem': V + dF, 'masc': V + dM, 'neutral': V + (dF + dM) / 2}

# ---- esqueleto: articulaciones y regiones
sk = json.load(open(os.path.join(src, 'default.mhskel')))
bones, jdef = sk['bones'], sk['joints']
def joint(P, name):
    return P[jdef[name]].mean(axis=0)
KEY = {'upperarm01.L': 2, 'lowerarm01.L': 3, 'wrist.L': 4, 'upperarm01.R': 5, 'lowerarm01.R': 6, 'wrist.R': 7,
       'upperleg01.L': 8, 'lowerleg01.L': 9, 'foot.L': 10, 'upperleg01.R': 11, 'lowerleg01.R': 12, 'foot.R': 13, 'neck01': 1}
def region_of(b):
    while b:
        if b in KEY:
            return KEY[b]
        b = bones[b]['parent']
    return 0
W = json.load(open(os.path.join(src, 'default_weights.mhw')))['weights']
RW = np.zeros((N0, 14))
for b, lst in W.items():
    r = region_of(b)
    for vi, w in lst:
        RW[vi, r] += w
# ojos: siguen a la cabeza
used = sorted({i for f in faces for i in f})
remap = {o: n for n, o in enumerate(used)}
# vértices sin peso: toman la región de sus vecinos (propagación por la malla)
adj0 = {}
for f in faces:
    for a_ in f:
        adj0.setdefault(a_, set()).update(f)
for _ in range(50):
    zero = [i for i in used if RW[i].sum() == 0]
    if not zero:
        break
    for i in zero:
        acc = sum((RW[j] for j in adj0.get(i, ()) if RW[j].sum() > 0), np.zeros(14))
        if acc.sum() > 0:
            RW[i] = acc / acc.sum()
for i in used:
    if RW[i].sum() == 0:
        RW[i, 1] = 1
print('sin peso al inicio resueltos')
RW = RW / RW.sum(axis=1, keepdims=True)

# ---- triángulos
tris = []
for f in faces:
    g = [remap[i] for i in f]
    for k in range(1, len(g) - 1):
        tris.append((g[0], g[k], g[k + 1]))
tris = np.array(tris, dtype=np.uint16)

# top-2 regiones por vértice
U = np.array(used)
rw = RW[U]
order = np.argsort(-rw, axis=1)
r1, r2 = order[:, 0], order[:, 1]
w1 = rw[np.arange(len(U)), r1]; w2 = rw[np.arange(len(U)), r2]
s = w1 + w2; w1 /= s
reg = np.stack([r1, r2], 1).astype(np.uint8)
wq = np.round(w1 * 255).astype(np.uint8)

# ---- suavizado tipo maniquí (pecho y pelvis sin detalles anatómicos)
nb = [set() for _ in U]
for t3 in tris:
    a_, b_, c_ = int(t3[0]), int(t3[1]), int(t3[2])
    nb[a_] |= {b_, c_}; nb[b_] |= {a_, c_}; nb[c_] |= {a_, b_}
nb = [np.array(sorted(x)) for x in nb]
domU = reg[:, 0]
def mannequin_smooth(B, form):
    y0 = B[:, 1].min(); H = B[:, 1].max() - y0; Y = (B[:, 1] - y0) / H
    X = B[:, 0] / H; Zc = B[:, 2] / H
    torso = domU == 0
    hipY = np.median(Y[(domU == 8) & (Y > 0.47) & (Y < 0.56)]) if np.any((domU == 8) & (Y > 0.47) & (Y < 0.56)) else 0.52
    wt = np.zeros(len(B))
    for sgn in (1, -1):  # pezones: se reemplaza la zona por una superficie suave ajustada a la piel de alrededor
        m = torso & (Y > 0.68) & (Y < 0.77) & (sgn * X > 0.035) & (sgn * X < 0.11) & (Zc > np.median(Zc[torso]))
        if not m.any():
            continue
        i = np.where(m)[0][np.argmax(Zc[m])]
        d = np.sqrt((X - X[i]) ** 2 + (Y - Y[i]) ** 2 + (Zc - Zc[i]) ** 2)
        wt = np.maximum(wt, np.clip(1.4 - d / 0.02, 0, 1) * torso)
    zc = np.median(Zc[torso & (np.abs(Y - hipY) < 0.03)])
    front = (np.abs(X) < 0.07) & (Y > hipY - 0.1) & (Y < hipY + 0.03) & (Zc > zc)
    back = (np.abs(X) < 0.045) & (Y > hipY - 0.09) & (Y < hipY + 0.1) & (Zc < zc)
    fx = np.clip(1 - np.abs(X) / 0.07, 0, 1)
    wt = np.maximum(wt, np.where(front, np.clip(fx * 1.6, 0, 1), 0))
    wt = np.maximum(wt, np.where(back, np.clip((1 - np.abs(X) / 0.045) * 1.6, 0, 1), 0))
    idxs = np.where(wt > 0)[0]
    for _ in range(60):
        avg = np.array([B[nb[i]].mean(axis=0) for i in idxs])
        B[idxs] += (avg - B[idxs]) * (0.6 * wt[idxs])[:, None]
    return B

# ---- normaliza: pies en y=0, centro en x=z=0, unidades en metros relativas (altura 1)
meta = {'count': len(U), 'tris': len(tris), 'forms': {}}
blobs = []
JN = {'shoulderL': 'upperarm01.L____head', 'shoulderR': 'upperarm01.R____head', 'elbowL': 'lowerarm01.L____head', 'elbowR': 'lowerarm01.R____head',
      'wristL': 'wrist.L____head', 'wristR': 'wrist.R____head', 'hipL': 'upperleg01.L____head', 'hipR': 'upperleg01.R____head',
      'kneeL': 'lowerleg01.L____head', 'kneeR': 'lowerleg01.R____head', 'ankleL': 'foot.L____head', 'ankleR': 'foot.R____head',
      'neck': 'neck01____head', 'head': 'head____head'}
for k, P in forms.items():
    P = P.copy()
    B = P[U].copy()
    B = mannequin_smooth(B, k)
    y0, y1 = B[:, 1].min(), B[:, 1].max()
    cx, cz = (B[:, 0].min() + B[:, 0].max()) / 2, np.median(B[:, 2])
    H = y1 - y0
    T = lambda p: [(p[0] - cx) / H, (p[1] - y0) / H, (p[2] - cz) / H]
    meta['forms'][k] = {'joints': {n: [round(v, 5) for v in T(joint(P, j))] for n, j in JN.items()}}
    blobs.append(np.array([T(p) for p in B], dtype=np.float32))

with open(os.path.join(out, 'body.bin'), 'wb') as f:
    f.write(tris.tobytes())
    for b in blobs:
        f.write(b.tobytes())
    f.write(reg.tobytes())
    f.write(wq.tobytes())
meta['order'] = ['tris:uint16[tris*3]', 'pos:float32[count*3] x3 (fem, masc, neutral)', 'region:uint8[count*2]', 'w1:uint8[count]']
meta['source'] = 'MakeHuman base mesh hm08 + macro targets + default rig weights (CC0 1.0)'
json.dump(meta, open(os.path.join(out, 'body.json'), 'w'), indent=1)
print(meta['count'], meta['tris'], {k: v['joints']['shoulderL'] for k, v in meta['forms'].items()})
print('size', os.path.getsize(os.path.join(out, 'body.bin')))

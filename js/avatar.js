// Unik · Maniquí 3D realista (malla humana base de MakeHuman, CC0) deformada a las medidas + prendas moldeadas al cuerpo
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const U = 0.01; // cm -> metros
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/* ---------- carga de la malla base ---------- */
let DATA = null;
export const ready = (async () => {
  const [meta, buf] = await Promise.all([fetch('assets/body.json').then(r => r.json()), fetch('assets/body.bin').then(r => r.arrayBuffer())]);
  const n = meta.count, t = meta.tris; let o = 0;
  const idx = new Uint16Array(buf.slice(o, o + t * 6)); o += t * 6;
  const pos = {};
  for (const k of ['fem', 'masc', 'neutral']) { pos[k] = new Float32Array(buf.slice(o, o + n * 12)); o += n * 12; }
  const reg = new Uint8Array(buf.slice(o, o + n * 2)); o += n * 2;
  const w1 = new Uint8Array(buf.slice(o, o + n));
  DATA = { meta, n, t, idx, pos, reg, w1 };
  return DATA;
})();

// regiones: 0 torso · 1 cuello/cabeza · 2-4 brazo izq (brazo, antebrazo, mano) · 5-7 brazo der · 8-10 pierna izq (muslo, pantorrilla, pie) · 11-13 pierna der
const ARM = { la: [2, 3, 4], ra: [5, 6, 7] }, LEG = { ll: [8, 9, 10], rl: [11, 12, 13] };
const sideOfRegion = (r) => r >= 2 && r <= 4 ? 'la' : r >= 5 && r <= 7 ? 'ra' : r >= 8 && r <= 10 ? 'll' : r >= 11 ? 'rl' : null;

/* ---------- utilidades ---------- */
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
function projSeg(p, a, b) {
  const ab = b.clone().sub(a), t = p.clone().sub(a).dot(ab) / ab.lengthSq();
  return { t, q: a.clone().addScaledVector(ab, t), dir: ab.clone().normalize(), len: a.distanceTo(b) };
}
const rotAbout = (p, c, axis, ang) => p.clone().sub(c).applyAxisAngle(axis, ang).add(c);
function profile(points) { // [[y, v], ...] ascendente -> f(y) suave
  return (y) => {
    if (y <= points[0][0]) return points[0][1];
    for (let i = 0; i < points.length - 1; i++) {
      const [y0, v0] = points[i], [y1, v1] = points[i + 1];
      if (y <= y1) return lerp(v0, v1, smooth((y - y0) / (y1 - y0)));
    }
    return points[points.length - 1][1];
  };
}

/* ---------- cuerpo a la medida ---------- */
// m: medidas (cm) · limbs: {la,ra,ll,rl}: 'full'|'partial'|'none'|'prosthesis' · posture: 'stand'|'seat' · form: 'neutral'|'fem'|'masc'
export function buildRig(m, limbs = {}, posture = 'stand', form = 'neutral') {
  if (!DATA) throw new Error('Malla base no cargada');
  const D = DATA, n = D.n, H = m.height, seat = posture === 'seat';
  const base = D.pos[form] || D.pos.neutral, Jr = (D.meta.forms[form] || D.meta.forms.neutral).joints;
  const J = {}; for (const k in Jr) J[k] = Jr[k].map(v => v * H);
  const P0 = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P0[i] = base[i] * H;
  const dom = new Uint8Array(n), r2 = new Uint8Array(n), w = new Float32Array(n);
  for (let i = 0; i < n; i++) { dom[i] = D.reg[i * 2]; r2[i] = D.reg[i * 2 + 1]; w[i] = D.w1[i] / 255; }

  const shY = (J.shoulderL[1] + J.shoulderR[1]) / 2, hipY = (J.hipL[1] + J.hipR[1]) / 2, ankY = (J.ankleL[1] + J.ankleR[1]) / 2;
  const Tb = shY - hipY, Lb = hipY - ankY;

  // cortes del torso de la malla base (mismos niveles que usa el escaneo)
  const slice0 = (y, band = 0.012 * H) => {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, c = 0;
    for (let i = 0; i < n; i++) if ((dom[i] === 0 || dom[i] >= 8) && Math.abs(P0[i * 3 + 1] - y) < band) {
      const x = P0[i * 3], z = P0[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; c++;
    }
    return { a: (x1 - x0) / 2, b: (z1 - z0) / 2, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
  };
  const yC = shY - 0.3 * Tb, yW = shY - 0.66 * Tb, yH = hipY - 0.06 * Tb;
  const sC = slice0(yC), sW = slice0(yW), sH = slice0(yH);
  const baseShoulder = Math.abs(J.shoulderL[0] - J.shoulderR[0]) * 1.13;
  const R = (t, b) => clamp(t / b, 0.6, 2.4);
  const rxC = R(m.chestW / 2, sC.a), rzC = R(m.chestD / 2, sC.b);
  const rxW = R(m.waistW / 2, sW.a), rzW = R(m.waistD / 2, sW.b);
  const rxH = R(m.hipW / 2, sH.a), rzH = R(m.hipD / 2, sH.b);
  const rS = clamp(m.shoulderW / baseShoulder, 0.8, 1.35);
  const rx = profile([[hipY - 0.2 * Tb, rxH], [yH, rxH], [yW, rxW], [yC, rxC], [shY, (rS + rxC) / 2], [shY + 0.05 * H, 1 + (rS - 1) * 0.3]]);
  const rz = profile([[hipY - 0.2 * Tb, rzH], [yH, rzH], [yW, rzW], [yC, rzC], [shY, (rzC + 1) / 2], [shY + 0.05 * H, 1 + (rzC - 1) * 0.25]]);
  const czB = profile([[yH, sH.cz], [yW, sW.cz], [yC, sC.cz]]);

  // proporciones verticales
  const kT = clamp((m.torsoLen || Tb) / Tb, 0.88, 1.12), kL = clamp((m.legLen || Lb) / Lb, 0.9, 1.1);
  const hip2 = ankY + Lb * kL, sh2 = hip2 + Tb * kT, top2 = sh2 + (H - shY);
  const sY = H / top2;
  const Ymap = (y) => (y <= ankY ? y : y <= hipY ? ankY + (y - ankY) * kL : y <= shY ? hip2 + (y - hipY) * kT : sh2 + (y - shY)) * sY;

  // grosor de extremidades
  const gTorso = Math.sqrt(rxW * rzW);
  const gLeg = clamp((rxH + rzH) / 2, 0.75, 2.0);
  const gArm = clamp(0.45 + 0.55 * Math.sqrt(((rxW + rxC) / 2) * ((rzW + rzC) / 2)), 0.8, 1.8);
  const baseArm = V3(J.shoulderL).distanceTo(V3(J.elbowL)) + V3(J.elbowL).distanceTo(V3(J.wristL));
  const kA = clamp((m.armLen ? m.armLen - 3 : baseArm) / baseArm, 0.9, 1.1);

  const torsoT = (x, y, z) => { const cz = czB(clamp(y, yH, yC)); return [x * rx(y) * sY, Ymap(y), (cz + (z - cz) * rz(y)) * sY]; };
  const JT = {};
  for (const k of ['neck', 'head']) JT[k] = V3(torsoT(...J[k]));
  for (const s of ['L', 'R']) {
    const sh = J['shoulder' + s];
    JT['shoulder' + s] = V3([sh[0] * ((rS + rxC) / 2) * sY, Ymap(sh[1]), (czB(yC) + (sh[2] - czB(yC)) * rzC) * sY]);
    const hp = J['hip' + s];
    JT['hip' + s] = V3([hp[0] * (1 + (rxH - 1) * 0.85) * sY, Ymap(hp[1]), hp[2] * sY]);
  }
  const legT = (p, s) => {
    const Hh = V3(J['hip' + s]), K = V3(J['knee' + s]), A = V3(J['ankle' + s]);
    const a = projSeg(p, Hh, K), b = projSeg(p, K, A);
    const useB = b.t > 0 || a.t > 1, pr = useB ? b : a;
    const tt = useB ? 1 + clamp(b.t, 0, 1.3) : clamp(a.t, -0.4, 1);
    const g = tt < 1 ? lerp(gLeg, 1 + (gLeg - 1) * 0.45, tt) : tt <= 2 ? lerp(1 + (gLeg - 1) * 0.45, 1 + (gLeg - 1) * 0.15, tt - 1) : 1;
    const q = tt <= 2.02 ? pr.q.clone().add(p.clone().sub(pr.q).multiplyScalar(g)) : p.clone();
    const shiftX = (JT['hip' + s].x / sY - Hh.x) * lerp(1, 0.55, clamp(tt / 2, 0, 1));
    return [(q.x + shiftX) * sY, Ymap(q.y), q.z * sY];
  };
  const armT = (p, s) => {
    const S0 = V3(J['shoulder' + s]), E0 = V3(J['elbow' + s]), W0 = V3(J['wrist' + s]);
    const a = projSeg(p, S0, E0), b = projSeg(p, E0, W0);
    const useB = b.t > 0 || a.t > 1, pr = useB ? b : a;
    const tt = useB ? 1 + clamp(b.t, 0, 1.6) : clamp(a.t, -0.3, 1);
    const g = tt < 1 ? lerp(gArm, 1 + (gArm - 1) * 0.75, tt) : tt <= 2 ? lerp(1 + (gArm - 1) * 0.75, 1 + (gArm - 1) * 0.3, tt - 1) : 1 + (gArm - 1) * 0.2;
    const q = tt <= 2.02 ? pr.q.clone().add(p.clone().sub(pr.q).multiplyScalar(g)) : p.clone();
    const out = q.sub(S0).multiplyScalar(kA * sY).add(JT['shoulder' + s]);
    return [out.x, out.y, out.z];
  };
  const T = (r, x, y, z) => {
    if (r === 0) return torsoT(x, y, z);
    if (r === 1) {
      const c = V3(J.neck), d = JT.neck.clone().sub(c.clone().multiplyScalar(sY)), gN = 1 + (gTorso - 1) * 0.35, k = (y - c.y) < 0.06 * H ? gN : 1;
      return [x * k * sY + d.x, y * sY + d.y, (c.z + (z - c.z) * k) * sY + d.z];
    }
    const sd = sideOfRegion(r), p = new THREE.Vector3(x, y, z);
    if (sd === 'la' || sd === 'ra') return armT(p, sd === 'la' ? 'L' : 'R');
    return legT(p, sd === 'll' ? 'L' : 'R');
  };
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = P0[i * 3], y = P0[i * 3 + 1], z = P0[i * 3 + 2];
    const a = T(dom[i], x, y, z), wi = w[i];
    if (wi < 0.999 && r2[i] !== dom[i]) { const b = T(r2[i], x, y, z); for (let k = 0; k < 3; k++) P[i * 3 + k] = a[k] * wi + b[k] * (1 - wi); }
    else { P[i * 3] = a[0]; P[i * 3 + 1] = a[1]; P[i * 3 + 2] = a[2]; }
  }
  const JF = { neck: JT.neck, head: JT.head };
  for (const s of ['L', 'R']) {
    JF['shoulder' + s] = JT['shoulder' + s];
    for (const k of ['elbow', 'wrist']) JF[k + s] = V3(J[k + s]).sub(V3(J['shoulder' + s])).multiplyScalar(kA * sY).add(JT['shoulder' + s]);
    for (const k of ['hip', 'knee', 'ankle']) JF[k + s] = V3(legT(V3(J[k + s]), s));
  }

  // pose: brazos cerca del cuerpo (pose de maniquí) y sentado/a si corresponde
  const wIn = (i, rr) => { let s = 0; if (rr.includes(dom[i])) s += w[i]; if (r2[i] !== dom[i] && rr.includes(r2[i])) s += 1 - w[i]; return s; };
  const drop = clamp(0.4 - 0.25 * (gTorso - 1), 0.18, 0.4);
  const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0), tmp = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    tmp.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    for (const [side, s, sg] of [['la', 'L', -1], ['ra', 'R', 1]]) {
      const ww = wIn(i, ARM[side]); if (ww > 0) tmp.lerp(rotAbout(tmp, JF['shoulder' + s], Z, sg * drop), ww);
    }
    if (seat) for (const [side, s] of [['ll', 'L'], ['rl', 'R']]) {
      const [th, sh, ft] = LEG[side], wl = wIn(i, [th, sh, ft]); if (wl <= 0) continue;
      const hipC = JF['hip' + s], kneeC = rotAbout(JF['knee' + s], hipC, X, -Math.PI / 2);
      const q = rotAbout(tmp, hipC, X, -Math.PI / 2), wsh = wIn(i, [sh, ft]);
      if (wsh > 0) q.lerp(rotAbout(q, kneeC, X, Math.PI / 2), clamp(wsh / wl, 0, 1));
      tmp.lerp(q, wl);
    }
    P[i * 3] = tmp.x; P[i * 3 + 1] = tmp.y; P[i * 3 + 2] = tmp.z;
  }
  const JP = {}; for (const k in JF) JP[k] = JF[k].clone();
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? -1 : 1;
    for (const k of ['elbow', 'wrist']) JP[k + s] = rotAbout(JF[k + s], JF['shoulder' + s], Z, sg * drop);
    if (seat) {
      const hipC = JF['hip' + s], kneeP = rotAbout(JF['knee' + s], hipC, X, -Math.PI / 2);
      JP['knee' + s] = kneeP;
      JP['ankle' + s] = rotAbout(rotAbout(JF['ankle' + s], hipC, X, -Math.PI / 2), kneeP, X, Math.PI / 2);
    }
  }
  if (seat) { // pies en el suelo
    let minY = 1e9; for (let i = 0; i < n; i++) if (dom[i] >= 8) minY = Math.min(minY, P[i * 3 + 1]);
    for (let i = 0; i < n; i++) P[i * 3 + 1] -= minY; for (const k in JP) JP[k].y -= minY;
  }

  // cortes del cuerpo final (para prendas)
  const ny = Math.ceil(H) + 2, tab = new Array(ny).fill(null);
  {
    const acc = Array.from({ length: ny }, () => ({ x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, c: 0 }));
    for (let i = 0; i < n; i++) if (dom[i] === 0 || (dom[i] === 1 && P[i * 3 + 1] < JP.neck.y + 0.03 * H)) {
      const k = Math.round(P[i * 3 + 1]); if (k < 0 || k >= ny) continue; const A = acc[k], x = P[i * 3], z = P[i * 3 + 2];
      A.x0 = Math.min(A.x0, x); A.x1 = Math.max(A.x1, x); A.z0 = Math.min(A.z0, z); A.z1 = Math.max(A.z1, z); A.c++;
    }
    acc.forEach((A, k) => { if (A.c > 3) tab[k] = { a: (A.x1 - A.x0) / 2, b: (A.z1 - A.z0) / 2, cx: (A.x0 + A.x1) / 2, cz: (A.z0 + A.z1) / 2 }; });
    for (let k = 0; k < ny; k++) if (!tab[k]) { let j = k; while (j < ny && !tab[j]) j++; let i = k; while (i >= 0 && !tab[i]) i--; tab[k] = tab[j < ny ? j : i] || { a: 10, b: 8, cx: 0, cz: 0 }; }
  }
  const sl = (y) => { const k = clamp(y, 0, ny - 1.001), i = Math.floor(k), t = k - i, A = tab[i], B = tab[i + 1] || A; return { a: lerp(A.a, B.a, t), b: lerp(A.b, B.b, t), cx: lerp(A.cx, B.cx, t), cz: lerp(A.cz, B.cz, t) }; };
  // corte completo (torso + piernas) para faldas
  const tabA = new Array(ny).fill(null);
  { const acc = Array.from({ length: ny }, () => ({ x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, c: 0 }));
    for (let i = 0; i < n; i++) if (dom[i] === 0 || dom[i] >= 8) { const k = Math.round(P[i * 3 + 1]); if (k < 0 || k >= ny) continue; const A = acc[k];
      A.x0 = Math.min(A.x0, P[i * 3]); A.x1 = Math.max(A.x1, P[i * 3]); A.z0 = Math.min(A.z0, P[i * 3 + 2]); A.z1 = Math.max(A.z1, P[i * 3 + 2]); A.c++; }
    acc.forEach((A, k) => { tabA[k] = A.c > 3 ? { a: (A.x1 - A.x0) / 2, b: (A.z1 - A.z0) / 2, cx: (A.x0 + A.x1) / 2, cz: (A.z0 + A.z1) / 2 } : null; });
    for (let k = 0; k < ny; k++) if (!tabA[k]) tabA[k] = tab[k]; }
  const slAll = (y) => { const k = clamp(y, 0, ny - 1.001), i = Math.floor(k), t = k - i, A = tabA[i], B = tabA[i + 1] || A; return { a: lerp(A.a, B.a, t), b: lerp(A.b, B.b, t), cx: lerp(A.cx, B.cx, t), cz: lerp(A.cz, B.cz, t) }; };
  const shoulderY = (JP.shoulderL.y + JP.shoulderR.y) / 2, hipJ = (JP.hipL.y + JP.hipR.y) / 2, torsoLen = shoulderY - hipJ;
  const rig = {
    H, seat, form, limbs, m, P, dom, r2, w, idx: D.idx, J: JP, sl, slAll,
    shoulderY, hipJ, waistY: shoulderY - 0.66 * torsoLen, chestY: shoulderY - 0.3 * torsoLen, neckY: JP.neck.y,
    ankleY: (JP.ankleL.y + JP.ankleR.y) / 2, hx: Math.abs(JP.hipL.x),
  };
  let rTh = 0;
  for (let i = 0; i < n; i++) if (dom[i] === 8) { const p = new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); const pr = projSeg(p, JP.hipL, JP.kneeL); if (pr.t > 0.1 && pr.t < 0.35) rTh = Math.max(rTh, p.distanceTo(pr.q)); }
  rig.rTh = rTh || 0.09 * H;
  { let nx0 = 1e9, nx1 = -1e9, nz0 = 1e9, nz1 = -1e9; const yN = JP.neck.y + 0.03 * H;
    for (let i = 0; i < n; i++) if (dom[i] === 1 && Math.abs(P[i * 3 + 1] - yN) < 0.006 * H) { nx0 = Math.min(nx0, P[i * 3]); nx1 = Math.max(nx1, P[i * 3]); nz0 = Math.min(nz0, P[i * 3 + 2]); nz1 = Math.max(nz1, P[i * 3 + 2]); }
    rig.neck = nx1 > nx0 ? { a: (nx1 - nx0) / 2, b: (nz1 - nz0) / 2, cx: (nx0 + nx1) / 2, cz: (nz0 + nz1) / 2, y: JP.neck.y } : { a: 0.035 * H, b: 0.035 * H, cx: 0, cz: JP.neck.z, y: JP.neck.y }; }
  // parámetro a lo largo de brazos/piernas: 0 raíz · 1 codo/rodilla · 2 muñeca/tobillo · >2 mano/pie
  const tL = new Float32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const sd = sideOfRegion(dom[i]); if (!sd) continue;
    const arm = sd === 'la' || sd === 'ra', s = sd === 'la' || sd === 'll' ? 'L' : 'R';
    const [A0, A1, A2] = arm ? [JP['shoulder' + s], JP['elbow' + s], JP['wrist' + s]] : [JP['hip' + s], JP['knee' + s], JP['ankle' + s]];
    const p = new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const a = projSeg(p, A0, A1), b = projSeg(p, A1, A2), k = (ARM[sd] || LEG[sd]).indexOf(dom[i]);
    tL[i] = k === 0 ? clamp(a.t, -0.5, 1.05) : k === 1 ? 1 + clamp(b.t, -0.05, 1.05) : 2 + Math.max(0, b.t - 1);
  }
  rig.tL = tL;
  rig.ratios = { rxC, rzC, rxW, rzW, rxH, rzH, rS, kT, kL, kA, gArm, gLeg };
  return rig;
}

/* ---------- geometría del cuerpo ---------- */
const BODY_MAT = () => new THREE.MeshPhysicalMaterial({ color: '#ecebe7', roughness: 0.5, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.45 });
const PROS_MAT = () => new THREE.MeshStandardMaterial({ color: '#9aa0a8', roughness: 0.28, metalness: 0.8 });

export function buildBody(rig) {
  const grp = new THREE.Group(), H = rig.H;
  const hide = new Set(), metal = new Set();
  for (const k of ['la', 'ra', 'll', 'rl']) {
    const st = rig.limbs[k] || 'full', rr = ARM[k] || LEG[k];
    if (st === 'none') rr.forEach(r => hide.add(r));
    if (st === 'partial') rr.slice(1).forEach(r => hide.add(r));
    if (st === 'prosthesis') rr.slice(1).forEach(r => metal.add(r));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(rig.P, 3));
  const I = rig.idx, A = [], B = [];
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f], b = I[f + 1], c = I[f + 2], da = rig.dom[a], db = rig.dom[b], dc = rig.dom[c];
    if (hide.has(da) || hide.has(db) || hide.has(dc)) continue;
    (metal.has(da) && metal.has(db) && metal.has(dc) ? B : A).push(a, b, c);
  }
  g.setIndex([...A, ...B]);
  g.addGroup(0, A.length, 0); if (B.length) g.addGroup(A.length, B.length, 1);
  g.computeVertexNormals();
  rig.N = g.attributes.normal.array;
  const mesh = new THREE.Mesh(g, [BODY_MAT(), PROS_MAT()]);
  mesh.scale.setScalar(U); grp.add(mesh);
  // muñones redondeados
  for (const k of ['la', 'ra', 'll', 'rl']) {
    const st = rig.limbs[k]; if (st !== 'none' && st !== 'partial') continue;
    const arm = k[1] === 'a', s = k === 'la' || k === 'll' ? 'L' : 'R';
    const jn = st === 'none' ? (arm ? 'shoulder' : 'hip') : (arm ? 'elbow' : 'knee'), c = rig.J[jn + s];
    let r = 0, cnt = 0; const rr = ARM[k] || LEG[k];
    for (let i = 0; i < rig.dom.length; i++) if (rr.includes(rig.dom[i]) && !hide.has(rig.dom[i])) {
      const d = Math.hypot(rig.P[i * 3] - c.x, rig.P[i * 3 + 1] - c.y, rig.P[i * 3 + 2] - c.z); if (d < 0.05 * H) { r += d; cnt++; }
    }
    if (st === 'none') r = arm ? 0.045 * H : 0.075 * H, cnt = 1;
    const sp = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), BODY_MAT());
    sp.position.set(c.x * U, c.y * U, c.z * U); sp.scale.setScalar((cnt ? r / cnt : 0.03 * H) * 0.95 * U); grp.add(sp);
  }
  if (rig.seat) {
    const sm = new THREE.MeshStandardMaterial({ color: '#2b2b30', roughness: 0.6 });
    const seatY = rig.hipJ - rig.rTh * 0.95, kz = (rig.J.kneeL.z + rig.J.kneeR.z) / 2, hz = (rig.J.hipL.z + rig.J.hipR.z) / 2;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.3 * H * U, 0.02 * H * U, (kz - hz + 0.12 * H) * U), sm);
    seat.position.set(0, (seatY - 0.01 * H) * U, ((kz + hz) / 2 - 0.05 * H) * U);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.27 * H * U, (seatY - 0.02 * H) * U, (kz - hz) * U * 0.8), new THREE.MeshStandardMaterial({ color: '#1d1d21', roughness: 0.7 }));
    legs.position.set(0, (seatY - 0.02 * H) * U / 2, ((kz + hz) / 2 - 0.05 * H) * U);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.3 * H * U, 0.3 * H * U, 0.02 * H * U), sm);
    back.position.set(0, (seatY + 0.15 * H) * U, (rig.sl(rig.waistY).cz - rig.sl(rig.waistY).b - 0.03 * H) * U);
    grp.add(seat, legs, back);
  } else {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.26 * H * U, 0.008 * H * U, 0.24 * H * U), new THREE.MeshStandardMaterial({ color: '#8d8f94', roughness: 0.25, metalness: 0.9 }));
    base.position.set(0, -0.004 * H * U, (rig.J.ankleL.z + 0.04 * H) * U);
    grp.add(base);
  }
  return grp;
}

/* ---------- telas ---------- */
const texCache = {};
function patternTex(kind) {
  if (kind === 'liso' || !kind) return null;
  if (texCache[kind]) return texCache[kind];
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  if (kind === 'rayas') { g.fillStyle = '#00000038'; for (let x = 0; x < 256; x += 32) g.fillRect(0, x, 256, 12); }
  if (kind === 'cuadros') { g.fillStyle = '#00000030'; for (let x = 0; x < 256; x += 64) { g.fillRect(x, 0, 22, 256); g.fillRect(0, x, 256, 22); } }
  if (kind === 'flores') {
    const cols = ['#ffffff66', '#00000026', '#ffffff40'];
    for (let i = 0; i < 46; i++) { const x = (i * 97) % 256, y = (i * 53 + (i % 3) * 29) % 256; g.fillStyle = cols[i % 3];
      for (let k = 0; k < 5; k++) { const an = k / 5 * Math.PI * 2; g.beginPath(); g.arc(x + Math.cos(an) * 5, y + Math.sin(an) * 5, 4, 0, 7); g.fill(); } }
  }
  if (kind === 'denim') { for (let i = -256; i < 512; i += 4) { g.strokeStyle = i % 8 ? '#00000014' : '#ffffff22'; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke(); } }
  if (kind === 'tejido') { for (let y = 0; y < 256; y += 8) for (let x = 0; x < 256; x += 8) { g.fillStyle = (x + y) % 16 ? '#00000010' : '#ffffff10'; g.fillRect(x, y, 8, 8); } }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return texCache[kind] = t;
}
const FABRIC_LOOK = {
  algodon: { roughness: 0.92, sheen: 0.6 }, lino: { roughness: 0.95, sheen: 0.3, tex: 'tejido' }, denim: { roughness: 0.9, sheen: 0.2, tex: 'denim' },
  lana: { roughness: 1, sheen: 1 }, satin: { roughness: 0.35, sheen: 0.4 }, tecnico: { roughness: 0.55, sheen: 0.2 }, sastre: { roughness: 0.8, sheen: 0.5 },
};
function fabricMat(color, fabric = 'algodon', pattern = 'liso') {
  const L = FABRIC_LOOK[fabric] || FABRIC_LOOK.algodon;
  const map = patternTex(pattern !== 'liso' ? pattern : L.tex);
  return new THREE.MeshPhysicalMaterial({ color, roughness: L.roughness, metalness: 0, sheen: L.sheen, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ffffff'), map, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
}

/* ---------- prendas moldeadas sobre la malla ---------- */
// sel(i) -> null (fuera) o una función que devuelve la posición de la prenda para ese vértice
function shell(rig, sel, smoothIt = 10, minGap = 0.003) {
  const I = rig.idx, n = rig.dom.length, fn = new Array(n), map = new Int32Array(n).fill(-1), pos = [], uv = [], idx = [], src = [];
  for (let i = 0; i < n; i++) fn[i] = sel(i);
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f], b = I[f + 1], c = I[f + 2];
    if (!fn[a] || !fn[b] || !fn[c]) continue;
    for (const v of [a, b, c]) {
      if (map[v] < 0) {
        map[v] = pos.length / 3; src.push(v); const p = fn[v](); pos.push(p[0] * U, p[1] * U, p[2] * U);
        uv.push((Math.atan2(rig.P[v * 3], rig.P[v * 3 + 2]) / Math.PI + 1) * 3, rig.P[v * 3 + 1] / 12);
      }
      idx.push(map[v]);
    }
  }
  if (smoothIt) relax(pos, idx, smoothIt);
  // nunca dentro del cuerpo: separa cada punto de la piel al menos minGap·H
  const gap = minGap * rig.H * U;
  for (let k = 0; k < src.length; k++) {
    const v = src[k], bx = rig.P[v * 3] * U, by = rig.P[v * 3 + 1] * U, bz = rig.P[v * 3 + 2] * U, nx = rig.N[v * 3], ny = rig.N[v * 3 + 1], nz = rig.N[v * 3 + 2];
    const d = (pos[k * 3] - bx) * nx + (pos[k * 3 + 1] - by) * ny + (pos[k * 3 + 2] - bz) * nz;
    if (d < gap) { pos[k * 3] += nx * (gap - d); pos[k * 3 + 1] += ny * (gap - d); pos[k * 3 + 2] += nz * (gap - d); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// suaviza la tela (quita detalles del cuerpo) sin mover los bordes
function relax(pos, idx, it) {
  const n = pos.length / 3, nb = Array.from({ length: n }, () => new Set()), edge = new Map();
  for (let f = 0; f < idx.length; f += 3) for (let k = 0; k < 3; k++) {
    const a = idx[f + k], b = idx[f + (k + 1) % 3]; nb[a].add(b); nb[b].add(a);
    const key = a < b ? a * n + b : b * n + a; edge.set(key, (edge.get(key) || 0) + 1);
  }
  const border = new Uint8Array(n);
  edge.forEach((c, key) => { if (c === 1) { border[Math.floor(key / n)] = 1; border[key % n] = 1; } });
  const nbA = nb.map(s => [...s]), tmp = new Float32Array(pos.length);
  for (let t = 0; t < it; t++) {
    for (let i = 0; i < n; i++) {
      const L = nbA[i]; if (border[i] || !L.length) { tmp[i * 3] = pos[i * 3]; tmp[i * 3 + 1] = pos[i * 3 + 1]; tmp[i * 3 + 2] = pos[i * 3 + 2]; continue; }
      let x = 0, y = 0, z = 0; for (const j of L) { x += pos[j * 3]; y += pos[j * 3 + 1]; z += pos[j * 3 + 2]; }
      const k = 1 / L.length;
      tmp[i * 3] = pos[i * 3] * 0.45 + x * k * 0.55; tmp[i * 3 + 1] = pos[i * 3 + 1] * 0.45 + y * k * 0.55; tmp[i * 3 + 2] = pos[i * 3 + 2] * 0.45 + z * k * 0.55;
    }
    for (let i = 0; i < pos.length; i++) pos[i] = tmp[i];
  }
}
const vec = (rig, i) => new THREE.Vector3(rig.P[i * 3], rig.P[i * 3 + 1], rig.P[i * 3 + 2]);
const nrm = (rig, i) => new THREE.Vector3(rig.N[i * 3], rig.N[i * 3 + 1], rig.N[i * 3 + 2]);
function limbAxisAt(rig, sd, t) {
  const arm = sd === 'la' || sd === 'ra', s = sd === 'la' || sd === 'll' ? 'L' : 'R';
  const [A0, A1, A2] = arm ? [rig.J['shoulder' + s], rig.J['elbow' + s], rig.J['wrist' + s]] : [rig.J['hip' + s], rig.J['knee' + s], rig.J['ankle' + s]];
  const [a, b, tt] = t < 1 ? [A0, A1, t] : [A1, A2, Math.min(t - 1, 1.2)];
  return { q: a.clone().lerp(b, tt), dir: b.clone().sub(a).normalize(), seg: a.distanceTo(b) };
}
// torso: holgura radial, caída desde el pecho y bordes rectos (y entre y0 e y1)
function torsoPos(rig, i, { e, thick, hang = 0, y0 = -1e9, y1 = 1e9, flare = 0 }) {
  const p = vec(rig, i), nn = nrm(rig, i);
  p.y = clamp(p.y, y0, y1);
  const s = rig.sl(p.y), c = new THREE.Vector3(s.cx, p.y, s.cz), r = p.clone().sub(c); r.y = 0;
  let len = r.length() * e;
  if (hang > 0 && p.y < rig.chestY) {
    const ch = rig.sl(rig.chestY), ang = Math.atan2(r.x, r.z), ea = ch.a * e, eb = ch.b * e;
    const er = (ea * eb) / Math.hypot(eb * Math.sin(ang), ea * Math.cos(ang));
    len = Math.max(len, lerp(len, er, hang * smooth((rig.chestY - p.y) / (0.07 * rig.H))));
  }
  if (flare && p.y < y0 + 0.08 * rig.H) len *= 1 + flare * (1 - (p.y - y0) / (0.08 * rig.H));
  r.setLength(len); nn.y *= 0.25;
  return c.add(r).addScaledVector(nn.normalize(), thick).toArray();
}
// brazo/pierna: holgura radial alrededor del eje y corte recto en tcut
function limbPos(rig, i, { e, thick, tcut, minR = 0, cuff = 0 }) {
  const sd = sideOfRegion(rig.dom[i]), t = rig.tL[i], p = vec(rig, i);
  const ax = limbAxisAt(rig, sd, Math.min(t, tcut));
  if (t > tcut) { const ax1 = limbAxisAt(rig, sd, t); p.sub(ax1.q).add(ax.q); }
  const r = p.clone().sub(ax.q); r.addScaledVector(ax.dir, -r.dot(ax.dir));
  const l0 = r.length(); if (l0 < 1e-4) return p.toArray();
  let len = Math.max(l0 * e + thick, minR);
  if (cuff && t > tcut - 0.15) len = lerp(len, l0 + thick * 1.6, cuff);
  return p.clone().sub(r).add(r.setLength(len)).toArray();
}

const HANG = (e) => e <= 1.03 ? 0 : e <= 1.08 ? 0.6 : 0.95;
export function buildOutfit(rig, outfit) {
  const g = new THREE.Group(), H = rig.H, th = 0.0058 * H;
  const { top, bottom, colors = {}, fabrics = {}, patterns = {} } = outfit;
  const mTop = fabricMat(colors.top || '#eeeeee', fabrics.top, patterns.top);
  const mBot = fabricMat(colors.bottom || '#1c1c1c', fabrics.bottom, patterns.bottom);
  const dress = top && top.kind === 'dress';
  const lim = (k) => rig.limbs[k] || 'full';
  const add = (geo, mat) => { g.add(new THREE.Mesh(geo, mat)); };

  // ---- parte inferior
  const bot = dress ? { kind: 'skirt', length: top.skirtLen || 'midi', ease: top.ease } : bottom;
  const bm = dress ? mTop : mBot;
  if (bot && bot.kind) {
    const e = bot.ease || 1.05;
    if (bot.kind === 'skirt') add(skirtGeo(rig, bot, e), bm);
    else {
      const short = bot.kind === 'short', jog = bot.kind === 'jogger', tcut = short ? 0.38 : 1.96, wy = rig.waistY + 0.006 * H;
      const thighR = rig.rTh * e + th;
      add(shell(rig, (i) => {
        const d = rig.dom[i];
        if (d === 0) return rig.P[i * 3 + 1] <= wy + 0.02 * H ? () => torsoPos(rig, i, { e, thick: th, y1: wy }) : null;
        const sd = sideOfRegion(d); if (sd !== 'll' && sd !== 'rl') return null;
        const st = lim(sd); if (st === 'none') return null;
        const t = rig.tL[i], cut = st === 'partial' ? Math.min(tcut, 0.98) : tcut;
        if (t > cut + 0.25 || t > 2.05) return null;
        let minR = 0;
        if (!short && !jog && bot.fit === 'straight') minR = thighR * 0.8;
        if (!short && !jog && bot.fit === 'wide') minR = thighR * (0.92 + 0.14 * clamp(t, 0, 2));
        return () => limbPos(rig, i, { e, thick: th, tcut: cut, minR: t > 0.3 ? minR * smooth((t - 0.3) / 0.45) : 0, cuff: jog ? 0.85 : 0 });
      }), bm);
    }
  }

  // ---- parte superior
  if (top && top.kind) {
    const e = top.ease || 1.06, hang = HANG(e) * (dress ? 0.3 : 1);
    const len = dress ? 'waist' : (top.length || 'hip');
    let hemY = { waist: rig.waistY - 0.012 * H, crop: rig.waistY + 0.025 * H, hip: rig.hipJ + 0.03 * H, long: rig.hipJ - 0.005 * H }[len];
    if (rig.seat) hemY = Math.max(hemY, rig.hipJ + 0.015 * H);
    const neckY = rig.neckY - 0.004 * H;
    const sl = top.sleeve || 'short', tcutArm = { none: 0.02, short: 0.42, '3q': 1.45, long: 1.96 }[sl];
    const se = top.kind === 'blazer' || top.kind === 'hoodie' ? Math.max(e, 1.12) : Math.max(e, 1.05);
    const flare = top.kind === 'blusa' ? 0.06 : 0;
    add(shell(rig, (i) => {
      const d = rig.dom[i], y = rig.P[i * 3 + 1];
      if (d === 0 || (d === 1 && y < neckY + 0.012 * H)) {
        if (y < hemY - 0.006 * H || y > neckY + 0.015 * H) return null;
        return () => torsoPos(rig, i, { e, thick: th * 1.1, hang, y0: hemY, y1: neckY, flare });
      }
      const sd = sideOfRegion(d); if (sd !== 'la' && sd !== 'ra') return null;
      const st = lim(sd); if (st === 'none') return null;
      const t = rig.tL[i], cut = st === 'partial' ? Math.min(tcutArm, 0.98) : tcutArm;
      if (t > cut + 0.25 || t >= 2) return null;
      return () => limbPos(rig, i, { e: sl === 'none' ? e : se, thick: th, tcut: cut });
    }), mTop);
    if (top.kind === 'camisa' || top.kind === 'blazer' || top.kind === 'hoodie') {
      const nk = rig.neck;
      const tor = new THREE.Mesh(new THREE.TorusGeometry(1, top.kind === 'hoodie' ? 0.32 : 0.16, 12, 48), mTop);
      tor.rotation.x = Math.PI / 2;
      tor.position.set(nk.cx * U, (rig.neckY - 0.008 * H) * U, (nk.cz + (top.kind === 'hoodie' ? -0.012 * H : 0)) * U);
      tor.scale.set((nk.a * 1.25 + th * 2) * U, (nk.b * 1.25 + th * 2) * U, (top.kind === 'hoodie' ? 0.045 : 0.022) * H * U);
      g.add(tor);
    }
  }
  // ---- calzado (moldeado sobre el pie)
  if (outfit.shoes) {
    const [kind, col] = outfit.shoes;
    const sm = new THREE.MeshStandardMaterial({ color: col, roughness: kind === 'sneakers' ? 0.7 : 0.35, metalness: 0.05, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
    const t0 = kind === 'boots' ? 1.42 : 1.94, thk = kind === 'sneakers' ? 0.008 * H : kind === 'boots' ? 0.006 * H : 0.0035 * H;
    add(shell(rig, (i) => {
      const sd = sideOfRegion(rig.dom[i]); if (sd !== 'll' && sd !== 'rl') return null;
      const st = lim(sd); if (st === 'none' || st === 'partial') return null;
      if (rig.tL[i] < t0) return null;
      return () => { const p = vec(rig, i).addScaledVector(nrm(rig, i), thk); p.y = Math.max(p.y, 0); return p.toArray(); };
    }, 3), sm);
  }
  // ---- cinturón
  if (outfit.belt && top && top.kind !== 'hoodie' && top.kind !== 'blazer') {
    const y = rig.waistY - 0.004 * H, s = rig.sl(y), e = Math.max((dress ? top.ease : (bottom && bottom.ease)) || 1.05, 1.08);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 64), new THREE.MeshStandardMaterial({ color: outfit.belt, roughness: 0.45 }));
    belt.rotation.x = Math.PI / 2; belt.position.set(s.cx * U, y * U, s.cz * U);
    belt.scale.set((s.a * e + th * 2) * U, (s.b * e + th * 2) * U, 0.014 * H * U * 6);
    g.add(belt);
  }
  return g;
}

// falda / parte baja del vestido: cae desde la cintura
function skirtGeo(rig, bot, e) {
  const H = rig.H, th = 0.006 * H, segs = 72;
  const w = rig.sl(rig.waistY), hp = rig.sl(rig.hipJ - 0.02 * H);
  const enclose = rig.hx + rig.rTh + 0.012 * H;
  const rings = [];
  if (!rig.seat) {
    const hemFrac = { mini: 0.78, knee: 0.47, midi: 0.3, long: 0.06 }[bot.length || 'knee'];
    const hemY = rig.ankleY + (rig.hipJ - rig.ankleY) * hemFrac, flare = 1 + (1 - hemFrac) * 0.32;
    const ha = Math.max(hp.a * e + th, enclose), hb = hp.b * e + th * 1.6;
    rings.push([rig.waistY + 0.01 * H, w.a * e + th, w.b * e + th, w.cz]);
    rings.push([(rig.waistY + rig.hipJ) / 2, lerp(w.a * e, ha, 0.7) + th, lerp(w.b * e, hb, 0.7) + th, lerp(w.cz, hp.cz, 0.5)]);
    rings.push([rig.hipJ - 0.02 * H, ha, hb, hp.cz]);
    const N = 6; for (let k = 1; k <= N; k++) { const t = k / N, y = lerp(rig.hipJ - 0.02 * H, hemY, t), f = 1 + (flare - 1) * t; rings.push([y, ha * f, hb * f, hp.cz]); }
  } else {
    const kz = (rig.J.kneeL.z + rig.J.kneeR.z) / 2, ky = (rig.J.kneeL.y + rig.J.kneeR.y) / 2;
    const down = { mini: 0, knee: 0.05, midi: 0.14, long: 0.22 }[bot.length || 'knee'] * H;
    rings.push([rig.waistY + 0.01 * H, w.a * e + th, w.b * e + th, w.cz]);
    rings.push([rig.hipJ + 0.01 * H, Math.max(hp.a * e, enclose), hp.b * e + th, hp.cz]);
    for (let k = 1; k <= 4; k++) { const t = k / 4; rings.push([lerp(rig.hipJ, ky + rig.rTh * 0.9, t), enclose, lerp(hp.b * e, rig.rTh * 1.05, t) + th, lerp(hp.cz, kz * (bot.length === 'mini' ? 0.85 : 1.02), t)]); }
    if (down) rings.push([ky - down, enclose * 1.04, rig.rTh * 0.9, kz + 0.03 * H]);
  }
  if (!rig.seat) for (const R of rings) { const s = rig.slAll(R[0]); const k = 1.1; R[1] = Math.max(R[1], s.a * k + th); R[2] = Math.max(R[2], s.b * k + th); if (s.b * k + th >= R[2] - 1e-6) R[3] = s.cz; }
  for (let r = 1; r < rings.length; r++) if (!rig.seat && rings[r][0] < rig.hipJ) { rings[r][1] = Math.max(rings[r][1], rings[r - 1][1]); rings[r][2] = Math.max(rings[r][2], rings[r - 1][2]); }
  const pos = [], uv = [], idx = [];
  rings.forEach(([y, a, b, cz], r) => {
    for (let j = 0; j <= segs; j++) { const an = j / segs * Math.PI * 2; pos.push(Math.sin(an) * a * U, y * U, (cz + Math.cos(an) * b) * U); uv.push(j / segs * 6, y / 12); }
  });
  for (let r = 0; r < rings.length - 1; r++) for (let j = 0; j < segs; j++) { const a = r * (segs + 1) + j, b = a + segs + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* ---------- visor ---------- */
export class Viewer {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    this.camera.position.set(0.9, 1.15, 4.2);
    const hemi = new THREE.HemisphereLight('#ffffff', '#4a4a52', 0.9);
    const key = new THREE.DirectionalLight('#fffaf2', 2.3); key.position.set(1.6, 3.4, 2.6);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -1.3, right: 1.3, top: 2.4, bottom: -0.4, near: 0.5, far: 9 });
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.radius = 10; key.shadow.blurSamples = 16;
    const rim = new THREE.DirectionalLight('#dfe8ff', 1.5); rim.position.set(-3, 2.2, -2.5);
    const fill = new THREE.DirectionalLight('#fff0f6', 0.6); fill.position.set(-2.2, 0.8, 3);
    this.scene.add(hemi, key, rim, fill);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.32 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.0185; ground.receiveShadow = true; this.scene.add(ground);
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, '#00000088'); gr.addColorStop(1, '#00000000'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = -0.018; this.scene.add(sh);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true; this.controls.enablePan = false;
    this.controls.minDistance = 1.0; this.controls.maxDistance = 7;
    this.controls.autoRotate = true; this.controls.autoRotateSpeed = 1.6;
    this.controls.addEventListener('start', () => { this.controls.autoRotate = false; });
    this.ro = new ResizeObserver(() => this.resize());
    const loop = () => { requestAnimationFrame(loop); if (this.renderer.domElement.isConnected) { this.controls.update(); this.renderer.render(this.scene, this.camera); } };
    loop();
  }
  mount(el) {
    if (this.el) this.ro.unobserve(this.el);
    this.el = el; el.prepend(this.renderer.domElement); this.ro.observe(el); this.resize();
  }
  resize() {
    if (!this.el) return;
    const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  set(rig, outfit) {
    this.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    this.root.clear();
    this.root.add(buildBody(rig));
    if (outfit) this.root.add(buildOutfit(rig, outfit));
    this.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const H = rig.H * U, cy = (rig.seat ? 0.36 : 0.5) * H;
    if (this._lastH !== H || this._lastSeat !== rig.seat) {
      this.controls.target.set(0, cy, 0);
      const d = H * 2.5; this.camera.position.set(d * 0.28, cy + H * 0.08, d);
      this._lastH = H; this._lastSeat = rig.seat;
    }
  }
  snapshot(w = 360, h = 480, angle = 0.35) {
    const pc = this.camera.clone(), size = new THREE.Vector2(); this.renderer.getSize(size);
    const t = this.controls.target, d = this.camera.position.distanceTo(t);
    pc.aspect = w / h; pc.position.set(t.x + Math.sin(angle) * d, this.camera.position.y, t.z + Math.cos(angle) * d); pc.lookAt(t); pc.updateProjectionMatrix();
    this.renderer.setSize(w, h, false); this.renderer.render(this.scene, pc);
    const url = this.renderer.domElement.toDataURL('image/png');
    this.renderer.setSize(size.x, size.y, false); this.renderer.render(this.scene, this.camera);
    return url;
  }
}

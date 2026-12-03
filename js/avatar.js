// Unik · Maniquí 3D paramétrico (cuerpo esculpido + prendas) con Three.js
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const U = 0.01; // cm -> metros
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const gauss = (x, w) => Math.exp(-(x / w) * (x / w));

/* ---------- interpolación ---------- */
function catm(vals, f) {
  const n = vals.length, i = clamp(Math.floor(f), 0, n - 2), t = f - i;
  const p0 = vals[Math.max(0, i - 1)], p1 = vals[i], p2 = vals[i + 1], p3 = vals[Math.min(n - 1, i + 2)];
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
const lin = (vals, f) => { const n = vals.length, i = clamp(Math.floor(f), 0, n - 2), t = f - i; return vals[i] + (vals[i + 1] - vals[i]) * t; };

// Parámetros de forma de cada anillo (relieves anatómicos)
// f1: relieve frontal doble (busto/pectorales) · f1x: separación angular · f1w: ancho
// g: relieve posterior doble (glúteos / omóplatos) · sp: surco de la columna · n: superelipse
const SH = { f1: 0, f1x: 0.58, f1w: 0.42, g: 0, sp: 0, n: 2 };
const SHK = Object.keys(SH);

// Tubo de anillos a lo largo de una curva. ctrl: [{p:[x,y,z], a, b, ...SH}] en cm
function sweep(ctrl, { seg = 40, per = 8, capStart = false, capEnd = false } = {}) {
  const pts = ctrl.map(r => new THREE.Vector3(r.p[0] * U, r.p[1] * U, r.p[2] * U));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const n = Math.max(8, (ctrl.length - 1) * per);
  const A = ctrl.map(r => r.a * U), B = ctrl.map(r => r.b * U);
  const P = {}; for (const k of SHK) P[k] = ctrl.map(r => r[k] ?? SH[k]);
  const pos = [], uv = [], idx = [];
  const X = new THREE.Vector3(1, 0, 0), side = new THREE.Vector3(), nrm = new THREE.Vector3();
  const centers = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = curve.getPoint(t), tan = curve.getTangent(t).normalize();
    const f = (ctrl.length - 1) * t, a = Math.max(0.0005, catm(A, f)), b = Math.max(0.0005, catm(B, f));
    const q = {}; for (const k of SHK) q[k] = (k === 'f1' || k === 'g' || k === 'sp' ? catm : lin)(P[k], f);
    side.copy(X).addScaledVector(tan, -X.dot(tan));
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1);
    side.normalize();
    nrm.crossVectors(tan, side).normalize();
    centers.push(c.clone());
    const ex = 2 / Math.max(1.2, q.n);
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
      // ángulo respecto al frente (+Z) para ubicar los relieves
      const dx = side.x * cs + nrm.x * sn, dz = side.z * cs + nrm.z * sn, phi = Math.atan2(dx, dz);
      let m = 1;
      if (q.f1) m += q.f1 * (gauss(phi - q.f1x, q.f1w) + gauss(phi + q.f1x, q.f1w));
      if (q.g) m += q.g * (gauss(phi - (Math.PI - 0.55), 0.5) + gauss(phi + (Math.PI - 0.55), 0.5));
      if (q.sp) m -= q.sp * gauss(Math.PI - Math.abs(phi), 0.14);
      const u = Math.sign(cs) * Math.pow(Math.abs(cs), ex) * a * m, v = Math.sign(sn) * Math.pow(Math.abs(sn), ex) * b * m;
      pos.push(c.x + side.x * u + nrm.x * v, c.y + side.y * u + nrm.y * v, c.z + side.z * u + nrm.z * v);
      uv.push(j / seg, t);
    }
  }
  const W = seg + 1;
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
    const a = i * W + j, b = (i + 1) * W + j, c = i * W + j + 1, d = (i + 1) * W + j + 1;
    idx.push(a, c, b, c, d, b);
  }
  const ringCount = pos.length / 3;
  const cap = (ri, start) => {
    const ci = pos.length / 3, c = centers[ri];
    pos.push(c.x, c.y, c.z); uv.push(0.5, ri / n);
    for (let j = 0; j < seg; j++) { const p = ri * W + j, q = ri * W + j + 1; start ? idx.push(ci, q, p) : idx.push(ci, p, q); }
  };
  if (capStart) cap(0, true);
  if (capEnd) cap(n, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // costura suave: promedia normales del primer y último vértice de cada anillo
  const N = g.attributes.normal;
  for (let i = 0; i <= n && (i * W + seg) < ringCount; i++) {
    const a = i * W, b = i * W + seg;
    const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1;
    N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

function ellipsoid(c, rx, ry, rz, mat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), mat);
  m.position.set(c[0] * U, c[1] * U, c[2] * U);
  m.scale.set(rx * U, ry * U, rz * U);
  return m;
}

/* ---------- texturas de tela ---------- */
const texCache = {};
function patternTex(kind) {
  if (kind === 'liso' || !kind) return null;
  if (texCache[kind]) return texCache[kind];
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  if (kind === 'rayas') { g.fillStyle = '#00000038'; for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 12, 256); }
  if (kind === 'cuadros') { g.fillStyle = '#00000030'; for (let x = 0; x < 256; x += 64) { g.fillRect(x, 0, 22, 256); g.fillRect(0, x, 256, 22); } }
  if (kind === 'flores') {
    const cols = ['#ffffff66', '#00000026', '#ffffff40'];
    for (let i = 0; i < 46; i++) { const x = (i * 97) % 256, y = (i * 53 + (i % 3) * 29) % 256; g.fillStyle = cols[i % 3];
      for (let k = 0; k < 5; k++) { const an = k / 5 * Math.PI * 2; g.beginPath(); g.arc(x + Math.cos(an) * 5, y + Math.sin(an) * 5, 4, 0, 7); g.fill(); } }
  }
  if (kind === 'denim') { for (let i = -256; i < 512; i += 4) { g.strokeStyle = i % 8 ? '#00000014' : '#ffffff22'; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke(); } }
  if (kind === 'tejido') { for (let y = 0; y < 256; y += 8) for (let x = 0; x < 256; x += 8) { g.fillStyle = (x + y) % 16 ? '#00000010' : '#ffffff10'; g.fillRect(x, y, 8, 8); } }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(kind === 'denim' || kind === 'tejido' ? 6 : 4, kind === 'denim' || kind === 'tejido' ? 6 : 3);
  return texCache[kind] = t;
}

const FABRIC_LOOK = {
  algodon: { roughness: 0.92, sheen: 0.6 },
  lino: { roughness: 0.95, sheen: 0.3, tex: 'tejido' },
  denim: { roughness: 0.9, sheen: 0.2, tex: 'denim' },
  lana: { roughness: 1, sheen: 1 },
  satin: { roughness: 0.35, sheen: 0.4 },
  tecnico: { roughness: 0.55, sheen: 0.2 },
  sastre: { roughness: 0.8, sheen: 0.5 },
};
function fabricMat(color, fabric = 'algodon', pattern = 'liso') {
  const L = FABRIC_LOOK[fabric] || FABRIC_LOOK.algodon;
  const map = patternTex(pattern !== 'liso' ? pattern : L.tex);
  return new THREE.MeshPhysicalMaterial({
    color, roughness: L.roughness, metalness: 0, sheen: L.sheen, sheenRoughness: 0.8,
    sheenColor: new THREE.Color('#ffffff'), map, side: THREE.DoubleSide,
  });
}

/* ---------- esqueleto paramétrico ---------- */
// m: medidas (cm) · limbs: {la,ra,ll,rl}: 'full'|'partial'|'none'|'prosthesis' · posture: 'stand'|'seat' · form: 'neutral'|'fem'|'masc'
export function buildRig(m, limbs, posture, form = 'neutral') {
  const H = m.height;
  const vf = clamp(((m.waistC / H) / 0.45 + (m.hipC / H) / 0.56) / 2, 0.8, 1.9);
  const seat = posture === 'seat';
  const torso = clamp(m.torsoLen || 0.29 * H, 0.24 * H, 0.36 * H);
  const ankleY = 0.045 * H;
  let shoulderY, hipJ;
  if (!seat) { shoulderY = 0.818 * H; hipJ = shoulderY - torso; }
  else { hipJ = 0.27 * H; shoulderY = hipJ + torso; }
  const headC = shoulderY + 0.108 * H;
  const half = (c, d) => ({ a: c / 2, b: d / 2 });
  const sh = half(m.shoulderW, m.chestD * 0.9), ch = half(m.chestW, m.chestD), wa = half(m.waistW, m.waistD), hp = half(m.hipW, m.hipD);
  const waistY = hipJ + 0.42 * torso, chestY = shoulderY - 0.27 * torso;
  const fem = form === 'fem', masc = form === 'masc';
  const bust = fem ? clamp((m.chestC - m.waistC) / m.waistC * 0.55, 0.07, 0.2) : masc ? 0 : 0.035;
  const pec = masc ? 0.06 : 0;
  const glute = fem ? 0.075 : masc ? 0.05 : 0.065;
  const neckR = 0.029 * H * Math.sqrt(vf) * (fem ? 0.9 : masc ? 1.08 : 1);
  const R = (y, a, b, z = 0, ex = {}) => ({ p: [0, y, z], a, b, ...ex });
  const torsoRings = [
    R(hipJ - 0.07 * H, hp.a * 0.42, hp.b * 0.5, -0.004 * H, { g: 0.02 }),
    R(hipJ - 0.035 * H, hp.a * 0.8, hp.b * 0.88, -0.005 * H, { g: glute * 0.9 }),
    R(hipJ + 0.004 * H, hp.a, hp.b, -0.004 * H, { g: glute }),
    R(hipJ + 0.2 * torso, lerp(hp.a, wa.a, 0.5), lerp(hp.b, wa.b, 0.55), -0.002 * H, { g: glute * 0.25, sp: 0.02 }),
    R(waistY, wa.a, wa.b, 0, { sp: 0.035, n: 2.1 }),
    R(chestY - 0.13 * torso, lerp(wa.a, ch.a, 0.8), lerp(wa.b, ch.b, 0.7) * 0.96, 0.002 * H, { sp: 0.04, f1: bust * 0.25 + pec * 0.2, f1x: 0.62, f1w: 0.5, n: 2.15 }),
    R(chestY, ch.a, ch.b * (fem ? 0.86 : 0.92), 0.004 * H, { f1: bust + pec * 0.7, f1x: fem ? 0.56 : 0.5, f1w: fem ? 0.42 : 0.55, g: 0.035, sp: 0.04, n: 2.2 }),
    R((chestY + shoulderY - 0.03 * H) / 2, lerp(ch.a, sh.a, 0.55) * 0.97, ch.b * 0.84, 0.002 * H, { f1: bust * 0.35 + pec, f1x: 0.6, f1w: 0.55, g: 0.05, sp: 0.03, n: 2.35 }),
    R(shoulderY - 0.03 * H, lerp(ch.a, sh.a, 0.75) * 0.93, ch.b * 0.7, 0, { g: 0.03, n: 2.4 }),
    R(shoulderY + 0.004 * H, sh.a * 0.56, ch.b * 0.5, -0.003 * H, { n: 2.2 }),
    R(shoulderY + 0.03 * H, neckR * 1.22, neckR * 1.1, -0.002 * H),
    R(headC - 0.05 * H, neckR, neckR * 1.05, 0.004 * H),
    R(headC - 0.022 * H, neckR * 0.95, neckR, 0.009 * H),
  ];
  // brazos (pose A ~12°)
  const rUp = 0.026 * H * Math.pow(vf, 0.8) * (masc ? 1.08 : fem ? 0.93 : 1), rEl = 0.019 * H * Math.pow(vf, 0.6), rWr = 0.0145 * H * Math.pow(vf, 0.3);
  const arm = (s) => {
    const sx = s * (sh.a - rUp * 0.55), sy = shoulderY - 0.02 * H;
    const L = m.armLen || 0.33 * H, up = L * 0.46, fo = L * 0.42;
    const ang = 0.2, dx = Math.sin(ang) * s, dy = -Math.cos(ang);
    const el = [sx + dx * up, sy + dy * up, -0.012 * H], wr = [el[0] + dx * fo * 1.02, el[1] + dy * fo, 0.012 * H];
    return [
      { p: [s * (sh.a - rUp * 1.7), shoulderY - 0.008 * H, -0.002 * H], a: rUp * 0.75, b: rUp * 0.95 },
      { p: [sx + s * rUp * 0.02, sy - 0.004 * H, 0], a: rUp * 1.1, b: rUp * 1.12 },
      { p: [sx + dx * up * 0.55, sy + dy * up * 0.55, -0.006 * H], a: rUp * 0.86, b: rUp * 1.0 },
      { p: el, a: rEl * 0.92, b: rEl * 0.9 },
      { p: [el[0] + dx * fo * 0.28, el[1] + dy * fo * 0.28, -0.004 * H], a: rEl * 1.0, b: rEl * 1.12 },
      { p: wr, a: rWr * 0.72, b: rWr * 1.12 },
    ];
  };
  // piernas
  const hx = hp.a * 0.5, rTh = Math.max(hp.a * 0.52, 0.05 * H * Math.pow(vf, 0.8)), rKn = 0.027 * H * Math.pow(vf, 0.6), rCa = 0.033 * H * Math.pow(vf, 0.6), rAn = 0.016 * H * Math.pow(vf, 0.3);
  const leg = (s) => {
    const x = s * hx;
    if (!seat) {
      const kneeY = ankleY + (hipJ - ankleY) * 0.47;
      return [
        { p: [x * 0.9, hipJ + 0.012 * H, 0.002 * H], a: rTh, b: rTh },
        { p: [x * 0.98, hipJ - (hipJ - kneeY) * 0.42, 0.007 * H], a: rTh * 0.84, b: rTh * 0.9 },
        { p: [x * 0.84, kneeY, 0.005 * H], a: rKn * 0.95, b: rKn * 1.02 },
        { p: [x * 0.84, kneeY - (kneeY - ankleY) * 0.3, -0.007 * H], a: rCa * 0.9, b: rCa * 1.08 },
        { p: [x * 0.8, ankleY, -0.002 * H], a: rAn, b: rAn },
      ];
    }
    const thigh = 0.245 * H, kz = thigh;
    return [
      { p: [x * 0.92, hipJ + 0.01 * H, -0.02 * H], a: rTh, b: rTh },
      { p: [x, hipJ, kz * 0.5], a: rTh * 0.9, b: rTh * 0.82 },
      { p: [x * 0.95, hipJ - 0.005 * H, kz], a: rKn, b: rKn },
      { p: [x * 0.95, (hipJ + ankleY) / 2 + 0.03 * H, kz - 0.008 * H], a: rCa * 0.9, b: rCa * 1.05 },
      { p: [x * 0.92, ankleY, kz], a: rAn, b: rAn },
    ];
  };
  return { H, vf, seat, form, ankleY, hipJ, waistY, chestY, shoulderY, headC, torso, torsoRings, arms: { la: arm(1), ra: arm(-1) }, legs: { ll: leg(1), rl: leg(-1) }, hx, rTh, limbs: limbs || {}, m };
}

// anillo del torso interpolado a una altura y (para prendas)
function torsoAt(rig, y) {
  const Rr = rig.torsoRings;
  const pack = (r0, r1, s) => {
    const o = { a: lerp(r0.a, r1.a, s), b: lerp(r0.b, r1.b, s), z: lerp(r0.p[2], r1.p[2], s) };
    for (const k of SHK) o[k] = lerp(r0[k] ?? SH[k], r1[k] ?? SH[k], s);
    return o;
  };
  if (y <= Rr[0].p[1]) return pack(Rr[0], Rr[0], 0);
  for (let i = 0; i < Rr.length - 1; i++) {
    const y0 = Rr[i].p[1], y1 = Rr[i + 1].p[1];
    if (y >= y0 && y <= y1) { const t = (y - y0) / (y1 - y0); return pack(Rr[i], Rr[i + 1], t * t * (3 - 2 * t)); }
  }
  const l = Rr[Rr.length - 1]; return pack(l, l, 0);
}
// banda de prenda que sigue el torso entre y0 e y1
function torsoBand(rig, y0, y1, ease, off, topEase) {
  const ys = [y0, ...rig.torsoRings.map(r => r.p[1]).filter(y => y > y0 + 0.008 * rig.H && y < y1 - 0.008 * rig.H), y1];
  return ys.map((y, i) => {
    const r = torsoAt(rig, y), e = i === ys.length - 1 && topEase ? topEase : ease;
    return { p: [0, y, r.z], a: r.a * e + off, b: r.b * e + off, f1: r.f1 * 0.9, f1x: r.f1x, f1w: r.f1w * 1.15, g: r.g * 0.9, sp: 0, n: r.n };
  });
}

/* ---------- cuerpo ---------- */
const BODY_MAT = () => new THREE.MeshPhysicalMaterial({ color: '#ebe9e4', roughness: 0.48, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.55 });
const PROS_MAT = () => new THREE.MeshStandardMaterial({ color: '#9aa0a8', roughness: 0.28, metalness: 0.75 });

function limbCtrl(ctrl, state) {
  if (state === 'none') return null;
  if (state === 'partial') return ctrl.slice(0, ctrl.length === 6 ? 4 : 3); // hasta codo / rodilla
  return ctrl;
}

// cabeza de maniquí: ovoide con rasgos suaves (nariz, cejas, pómulos, mentón)
function headGeo() {
  let g = new THREE.SphereGeometry(1, 64, 48);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let { x, y, z } = v;
    if (y < 0) { const t = -y; x *= 1 - 0.24 * Math.pow(t, 1.6); z *= 1 - 0.1 * t * t; } // forma de huevo / mandíbula
    const fr = Math.max(0, z), ax = Math.abs(x);
    let d = 0;
    d += 0.12 * gauss(x, 0.075) * gauss(y + 0.06, 0.2) * fr;            // puente y dorso de la nariz
    d += 0.06 * gauss(x, 0.09) * gauss(y + 0.24, 0.07) * fr;            // punta de la nariz
    d += 0.035 * gauss(y - 0.2, 0.07) * gauss(ax - 0.3, 0.22) * fr;     // arco de las cejas
    d -= 0.05 * gauss(y - 0.07, 0.07) * gauss(ax - 0.33, 0.11) * fr;    // cuencas de los ojos
    d += 0.03 * gauss(y + 0.08, 0.12) * gauss(ax - 0.56, 0.16) * fr;    // pómulos
    d += 0.02 * gauss(x, 0.2) * gauss(y + 0.46, 0.05) * fr;             // labios
    d += 0.035 * gauss(y + 0.74, 0.12) * gauss(x, 0.28) * fr;           // mentón
    d += 0.05 * gauss(y + 0.02, 0.16) * gauss(z + 0.05, 0.14) * (ax > 0.85 ? 1 : 0); // orejas
    const l = Math.hypot(x, y, z);
    p.setXYZ(i, x + (x / l) * d, y + (y / l) * d, z + (z / l) * d);
  }
  g.computeVertexNormals();
  return g;
}
let HEAD_GEO = null;

// mano de maniquí: palma, dedos juntos y pulgar
function handMesh(wr, el, s, H, mat) {
  const grp = new THREE.Group();
  const dir = new THREE.Vector3(wr[0] - el[0], wr[1] - el[1], wr[2] - el[2]).normalize();
  grp.position.set(wr[0] * U, wr[1] * U, wr[2] * U);
  grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  const E = (c, r, rot) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), mat); m.position.set(c[0] * U, c[1] * U, c[2] * U); m.scale.set(r[0] * U, r[1] * U, r[2] * U); if (rot) m.rotation.set(...rot); grp.add(m); };
  E([0, -0.028 * H, 0.002 * H], [0.0105 * H, 0.03 * H, 0.022 * H]);                  // palma
  E([-s * 0.003 * H, -0.067 * H, 0.004 * H], [0.0085 * H, 0.032 * H, 0.019 * H], [0, 0, s * 0.12]); // dedos
  const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.0062 * H * U, 0.026 * H * U, 6, 14), mat);
  th.position.set(-s * 0.004 * H * U, -0.036 * H * U, 0.02 * H * U); th.rotation.set(0.5, 0, -s * 0.25); grp.add(th); // pulgar
  return grp;
}

// pie: de talón a dedos (a lo largo de +Z)
function footCtrl(x, z0, H, s, k = 1, lift = 0) {
  const P = (dx, y, dz, a, b) => ({ p: [x + s * dz * 0.12 + dx, y * k + lift, z0 + dz], a: a * k, b: b * k });
  return [
    P(0, 0.024 * H, -0.03 * H, 0.019 * H, 0.024 * H),
    P(0, 0.03 * H, 0.0, 0.023 * H, 0.03 * H),
    P(s * 0.001 * H, 0.02 * H, 0.045 * H, 0.028 * H, 0.02 * H),
    P(s * 0.002 * H, 0.0125 * H, 0.09 * H, 0.031 * H, 0.0125 * H),
    P(s * 0.002 * H, 0.0085 * H, 0.117 * H, 0.024 * H, 0.0085 * H),
  ];
}

export function buildBody(rig) {
  const g = new THREE.Group(), mat = BODY_MAT(), pmat = PROS_MAT();
  const H = rig.H;
  g.add(new THREE.Mesh(sweep(rig.torsoRings, { capStart: true, capEnd: true, per: 8, seg: 56 }), mat));
  HEAD_GEO = HEAD_GEO || headGeo();
  const head = new THREE.Mesh(HEAD_GEO, mat);
  head.position.set(0, rig.headC * U, 0.007 * H * U);
  head.scale.set(0.05 * H * U * (rig.form === 'masc' ? 1.04 : 1), 0.065 * H * U, 0.058 * H * U);
  head.rotation.x = 0.06;
  g.add(head);
  for (const k of ['la', 'ra']) {
    const st = rig.limbs[k] || 'full', c = limbCtrl(rig.arms[k], st);
    if (!c) continue;
    const mm = st === 'prosthesis' ? pmat : mat, s = k === 'la' ? 1 : -1;
    g.add(new THREE.Mesh(sweep(c, { per: 8, seg: 32, capStart: true }), mm));
    const e = c[c.length - 1];
    if (c.length === 6) g.add(handMesh(e.p, c[3].p, s, H, mm));
    else g.add(ellipsoid(e.p, e.a, e.a * 1.05, e.b, mm));
  }
  for (const k of ['ll', 'rl']) {
    const st = rig.limbs[k] || 'full', c = limbCtrl(rig.legs[k], st);
    if (!c) continue;
    const mm = st === 'prosthesis' ? pmat : mat, s = k === 'll' ? 1 : -1;
    g.add(new THREE.Mesh(sweep(c, { per: 9, seg: 36 }), mm));
    const e = c[c.length - 1];
    if (c.length === 5) g.add(new THREE.Mesh(sweep(footCtrl(e.p[0], e.p[2] + 0.005 * H, H, s), { per: 6, seg: 28, capStart: true, capEnd: true }), mm));
    else g.add(ellipsoid(e.p, e.a, e.a, e.b, mm));
  }
  if (rig.seat) { // banco minimalista
    const sm = new THREE.MeshStandardMaterial({ color: '#2b2b30', roughness: 0.6 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34 * H * U * 1.4, 0.02 * H * U, 0.3 * H * U), sm);
    seat.position.set(0, (rig.hipJ - rig.rTh - 0.012 * H) * U, 0.1 * H * U);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.34 * H * U * 1.4, 0.3 * H * U, 0.02 * H * U), sm);
    back.position.set(0, (rig.hipJ + 0.12 * H) * U, -0.13 * H * U);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.3 * H * U * 1.4, (rig.hipJ - rig.rTh - 0.022 * H) * U, 0.24 * H * U), new THREE.MeshStandardMaterial({ color: '#1d1d21', roughness: 0.7 }));
    legs.position.set(0, (rig.hipJ - rig.rTh - 0.022 * H) * U / 2, 0.1 * H * U);
    g.add(seat, back, legs);
  } else { // base metálica como la de los maniquíes de tienda
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.24 * H * U, 0.008 * H * U, 0.22 * H * U), new THREE.MeshStandardMaterial({ color: '#8d8f94', roughness: 0.25, metalness: 0.9 }));
    base.position.set(0, -0.004 * H * U, 0.035 * H * U);
    g.add(base);
  }
  return g;
}

/* ---------- prendas ---------- */
// top: {kind:'polo'|'camisa'|'blusa'|'hoodie'|'blazer'|'dress', sleeve, length, ease}
// bottom: {kind:'pant'|'jogger'|'short'|'skirt', fit, length, ease}
export function buildOutfit(rig, outfit) {
  const g = new THREE.Group(), H = rig.H, off = 0.006 * H;
  const { top, bottom, colors = {}, fabrics = {}, patterns = {} } = outfit;
  const mTop = fabricMat(colors.top || '#eeeeee', fabrics.top, patterns.top);
  const mBot = fabricMat(colors.bottom || '#1c1c1c', fabrics.bottom, patterns.bottom);
  const dress = top && top.kind === 'dress';

  // ---- parte inferior (o falda del vestido)
  const bot = dress ? { kind: 'skirt', length: top.skirtLen || 'midi', fit: 'regular', ease: top.ease } : bottom;
  const bm = dress ? mTop : mBot;
  if (bot && bot.kind) {
    const e = bot.ease || 1.05;
    if (bot.kind === 'skirt') {
      const hemFrac = { mini: 0.78, knee: 0.47, midi: 0.3, long: 0.08 }[bot.length || 'knee'];
      const enclose = rig.hx + rig.rTh + 0.014 * H;
      const w0 = torsoAt(rig, rig.waistY), h0 = torsoAt(rig, rig.hipJ);
      const ha = Math.max(h0.a * e + off, enclose), hb = h0.b * e + off * 1.6;
      if (!rig.seat) {
        const hemY = rig.ankleY + (rig.hipJ - rig.ankleY) * hemFrac, flare = 1 + (1 - hemFrac) * 0.35;
        g.add(new THREE.Mesh(sweep([
          { p: [0, rig.waistY + 0.01 * H, w0.z], a: w0.a * e + off, b: w0.b * e + off },
          { p: [0, rig.hipJ + 0.02 * H, h0.z], a: ha * 1.01, b: hb, g: h0.g * 0.8 },
          { p: [0, (rig.hipJ + hemY) / 2, 0], a: ha * (1 + (flare - 1) * 0.5), b: hb * (1 + (flare - 1) * 0.5) },
          { p: [0, hemY, 0], a: ha * flare, b: hb * flare },
        ].reverse(), { per: 10, seg: 48 }), bm));
      } else {
        const kz = rig.legs.ll[2].p[2], down = { mini: 0, knee: 0.04, midi: 0.12, long: 0.2 }[bot.length || 'knee'] * H;
        const ctrl = [
          { p: [0, rig.waistY + 0.01 * H, 0], a: w0.a * e + off, b: w0.b * e + off },
          { p: [0, rig.hipJ + 0.01 * H, 0.01 * H], a: ha, b: hb },
          { p: [0, rig.hipJ + 0.005 * H, kz * 0.55], a: enclose, b: rig.rTh + 0.015 * H },
          { p: [0, rig.hipJ, kz * (bot.length === 'mini' ? 0.8 : 1.0)], a: enclose, b: rig.rTh * 0.9 + 0.012 * H },
        ];
        if (down > 0) ctrl.push({ p: [0, rig.hipJ - down, kz + 0.04 * H], a: enclose * 1.05, b: 0.04 * H });
        g.add(new THREE.Mesh(sweep(ctrl, { per: 10, seg: 48 }), bm));
      }
    } else {
      // pantalón / jogger / short: pretina que sigue el torso + perneras
      g.add(new THREE.Mesh(sweep(torsoBand(rig, rig.hipJ - 0.055 * H, rig.waistY - 0.01 * H, e, off, Math.min(e, 1.03)), { per: 8, seg: 48 }), bm));
      for (const k of ['ll', 'rl']) {
        const st = rig.limbs[k] || 'full';
        let c = rig.legs[k].map(r => ({ p: [...r.p], a: r.a, b: r.b }));
        if (st === 'partial') c = c.slice(0, 3);
        const short = bot.kind === 'short';
        if (short || st === 'none') {
          const a0 = c[0], a1 = c[1];
          c = [a0, { p: [(a0.p[0] + a1.p[0]) / 2, (a0.p[1] + a1.p[1]) / 2, (a0.p[2] + a1.p[2]) / 2], a: (a0.a + a1.a) / 2, b: (a0.b + a1.b) / 2 }, a1];
        }
        const n = c.length, thighA = c[0].a;
        c = c.map((r, i) => {
          const t = i / (n - 1);
          let a = r.a * e + off, b = r.b * e + off;
          if (!short && bot.kind !== 'jogger') {
            if (bot.fit === 'straight') { const v = Math.max(a, b, thighA * 0.78); a = b = v; }
            if (bot.fit === 'wide') { const v = Math.max(a, b, thighA * (0.9 + t * 0.25)); a = b = v; }
          }
          if (bot.kind === 'jogger' && i === n - 1) { a = r.a * 1.15 + off; b = r.b * 1.15 + off; }
          return { p: [r.p[0] * (1 + (e - 1) * 0.5), r.p[1] - (i === n - 1 && !short && st === 'full' ? 0.022 * H : 0), r.p[2]], a, b };
        });
        if (st === 'none' && !short) continue;
        g.add(new THREE.Mesh(sweep(c, { per: 8, seg: 32 }), bm));
      }
    }
  }

  // ---- parte superior
  if (top && top.kind) {
    const e = top.ease || 1.06;
    const len = dress ? 'waist' : (top.length || 'hip');
    let hemY = { waist: rig.waistY - 0.01 * H, crop: rig.waistY + 0.01 * H, hip: rig.hipJ - 0.035 * H, long: rig.hipJ - 0.09 * H }[len];
    if (rig.seat) hemY = Math.max(hemY, rig.hipJ + 0.01 * H);
    const ctrl = torsoBand(rig, hemY, rig.shoulderY + 0.006 * H, e, off, 1 + (e - 1) * 0.4);
    if (top.kind === 'blusa') { ctrl[0].a *= 1.04; ctrl[0].b *= 1.04; }
    const neck = torsoAt(rig, rig.shoulderY + 0.03 * H);
    ctrl.push({ p: [0, rig.shoulderY + 0.028 * H, neck.z], a: neck.a * 1.25 + off, b: neck.b * 1.2 + off });
    g.add(new THREE.Mesh(sweep(ctrl, { per: 7, seg: 56 }), mTop));
    if (top.kind === 'camisa' || top.kind === 'blazer' || top.kind === 'hoodie') {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(1, top.kind === 'hoodie' ? 0.32 : 0.16, 12, 40), mTop);
      tor.rotation.x = Math.PI / 2;
      tor.position.set(0, (rig.shoulderY + 0.03 * H) * U, (top.kind === 'hoodie' ? -0.01 * H : 0) * U);
      tor.scale.set((neck.a * 1.35 + off) * U, (neck.b * 1.35 + off) * U, (top.kind === 'hoodie' ? 0.045 : 0.022) * H * U);
      g.add(tor);
    }
    const sl = top.sleeve || 'short';
    if (sl !== 'none') {
      const cut = { short: 3, '3q': 5, long: 6 }[sl];
      for (const k of ['la', 'ra']) {
        const st = rig.limbs[k] || 'full';
        if (st === 'none') continue;
        let c = rig.arms[k].slice(0, st === 'partial' ? Math.min(cut, 4) : cut);
        const se = top.kind === 'blazer' || top.kind === 'hoodie' ? Math.max(e, 1.12) : Math.max(e, 1.06);
        const last = c.length - 1;
        c = c.map((r, i) => {
          const ex = i === last && sl === 'short' ? 0.006 * H : 0;
          if (sl === 'long' && i === last && st !== 'partial') { const m = Math.max(r.a, r.b) * 1.25; return { p: [r.p[0], r.p[1] - 0.012 * H, r.p[2]], a: m + off, b: m + off }; }
          return { p: r.p, a: r.a * se + off + ex, b: r.b * se + off + ex };
        });
        g.add(new THREE.Mesh(sweep(c, { per: 8, seg: 32 }), mTop));
      }
    }
  }
  // ---- calzado
  if (outfit.shoes) {
    const [kind, col] = outfit.shoes;
    const sm = new THREE.MeshStandardMaterial({ color: col, roughness: kind === 'sneakers' ? 0.7 : 0.35, metalness: 0.05 });
    for (const k of ['ll', 'rl']) {
      const st = rig.limbs[k] || 'full'; if (st === 'none' || st === 'partial') continue;
      const c = rig.legs[k], a = c[4], s = k === 'll' ? 1 : -1;
      const fc = footCtrl(a.p[0], a.p[2] + 0.005 * H, H, s).map(r => ({ p: [r.p[0], r.p[1] * (kind === 'sneakers' ? 1.18 : 1.06) + (kind === 'sneakers' ? 0.004 * H : 0.001 * H), r.p[2] + (kind === 'sneakers' ? 0.004 * H : 0)], a: r.a * (kind === 'flats' ? 1.06 : 1.14) + 0.002 * H, b: r.b * (kind === 'sneakers' ? 1.35 : 1.12) + 0.002 * H }));
      g.add(new THREE.Mesh(sweep(fc, { per: 6, seg: 28, capStart: true, capEnd: true }), sm));
      if (kind === 'boots') {
        const lift = (r, f) => ({ p: [r.p[0], r.p[1], r.p[2]], a: r.a * f + off, b: r.b * f + off });
        const topR = { p: c[3].p.map((v, i) => v + (c[2].p[i] - v) * 0.25), a: (c[3].a + c[2].a) / 2, b: (c[3].b + c[2].b) / 2 };
        g.add(new THREE.Mesh(sweep([lift({ p: [a.p[0], rig.ankleY * 0.55, a.p[2]], a: a.a * 1.3, b: a.b * 1.6 }, 1.12), lift(a, 1.25), lift(c[3], 1.12), lift(topR, 1.12)], { per: 6, seg: 28, capStart: true }), sm));
      }
    }
  }
  // ---- cinturón
  if (outfit.belt && top && top.kind !== 'hoodie' && top.kind !== 'blazer') {
    const y = top.kind === 'dress' ? rig.waistY : rig.waistY - 0.012 * H, r = torsoAt(rig, y), e = (top.kind === 'dress' ? top.ease : (bottom && bottom.ease) || 1.05) || 1.05;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 48), new THREE.MeshStandardMaterial({ color: outfit.belt, roughness: 0.45 }));
    belt.rotation.x = Math.PI / 2; belt.position.set(0, y * U, r.z * U);
    belt.scale.set((r.a * e + off * 2.2) * U, (r.b * e + off * 2.2) * U, 0.014 * H * U * 6);
    g.add(belt);
  }
  return g;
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
    const hemi = new THREE.HemisphereLight('#ffffff', '#4a4a52', 0.95);
    const key = new THREE.DirectionalLight('#fffaf2', 2.4); key.position.set(1.6, 3.4, 2.6);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -1.3, right: 1.3, top: 2.4, bottom: -0.4, near: 0.5, far: 9 });
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.radius = 10; key.shadow.blurSamples = 16;
    const rim = new THREE.DirectionalLight('#dfe8ff', 1.4); rim.position.set(-3, 2.2, -2.5);
    const fill = new THREE.DirectionalLight('#fff0f6', 0.55); fill.position.set(-2.2, 0.8, 3);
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
    this.controls.minDistance = 1.2; this.controls.maxDistance = 7;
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
    this.root.traverse(o => { if (o.isMesh && o.geometry !== HEAD_GEO) o.geometry.dispose(); });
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

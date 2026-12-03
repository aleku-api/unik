// Unik · Avatar 3D paramétrico (cuerpo + prendas) con Three.js
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const U = 0.01; // cm -> metros
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- interpolación ---------- */
function catm(vals, f) {
  const n = vals.length, i = clamp(Math.floor(f), 0, n - 2), t = f - i;
  const p0 = vals[Math.max(0, i - 1)], p1 = vals[i], p2 = vals[i + 1], p3 = vals[Math.min(n - 1, i + 2)];
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

// Tubo de anillos elípticos a lo largo de una curva. ctrl: [{p:[x,y,z], a, b}] en cm
function sweep(ctrl, { seg = 32, per = 8, capStart = false, capEnd = false } = {}) {
  const pts = ctrl.map(r => new THREE.Vector3(r.p[0] * U, r.p[1] * U, r.p[2] * U));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  const n = Math.max(8, (ctrl.length - 1) * per);
  const A = ctrl.map(r => r.a * U), B = ctrl.map(r => r.b * U);
  const pos = [], uv = [], idx = [];
  const X = new THREE.Vector3(1, 0, 0), side = new THREE.Vector3(), nrm = new THREE.Vector3();
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = curve.getPoint(t), tan = curve.getTangent(t).normalize();
    const f = (ctrl.length - 1) * t, a = Math.max(0.001, catm(A, f)), b = Math.max(0.001, catm(B, f));
    side.copy(X).addScaledVector(tan, -X.dot(tan));
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1);
    side.normalize();
    nrm.crossVectors(tan, side).normalize();
    rings.push({ c: c.clone(), tan: tan.clone() });
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2;
      pos.push(c.x + side.x * Math.cos(th) * a + nrm.x * Math.sin(th) * b,
               c.y + side.y * Math.cos(th) * a + nrm.y * Math.sin(th) * b,
               c.z + side.z * Math.cos(th) * a + nrm.z * Math.sin(th) * b);
      uv.push(j / seg, t);
    }
  }
  const W = seg + 1;
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
    const a = i * W + j, b = (i + 1) * W + j, c = i * W + j + 1, d = (i + 1) * W + j + 1;
    idx.push(a, c, b, c, d, b);
  }
  const cap = (ri, start) => {
    const ci = pos.length / 3, c = rings[ri].c;
    pos.push(c.x, c.y, c.z); uv.push(0.5, ri / n);
    for (let j = 0; j < seg; j++) {
      const p = ri * W + j, q = ri * W + j + 1;
      start ? idx.push(ci, q, p) : idx.push(ci, p, q);
    }
  };
  if (capStart) cap(0, true);
  if (capEnd) cap(n, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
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

// Aspecto por tipo de tela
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
// m: medidas en cm. limbs: {la,ra,ll,rl}: 'full'|'partial'|'none'|'prosthesis'. posture: 'stand'|'seat'
export function buildRig(m, limbs, posture) {
  const H = m.height;
  const vf = clamp(((m.waistC / H) / 0.45 + (m.hipC / H) / 0.56) / 2, 0.8, 1.9);
  const seat = posture === 'seat';
  const torso = clamp(m.torsoLen || 0.29 * H, 0.24 * H, 0.36 * H);
  const ankleY = 0.045 * H;
  let shoulderY, hipJ, base = 0;
  if (!seat) { shoulderY = 0.818 * H; hipJ = shoulderY - torso; }
  else { hipJ = 0.27 * H; shoulderY = hipJ + torso; }
  const headC = shoulderY + 0.115 * H;
  const half = (c, d) => ({ a: c / 2, b: d / 2 });
  const sh = half(m.shoulderW, m.chestD * 0.9), ch = half(m.chestW, m.chestD), wa = half(m.waistW, m.waistD), hp = half(m.hipW, m.hipD);
  const waistY = hipJ + 0.42 * torso, chestY = shoulderY - 0.27 * torso;
  const torsoRings = [
    { p: [0, hipJ - 0.055 * H, 0], a: hp.a * 0.8, b: hp.b * 0.78 },
    { p: [0, hipJ, 0], a: hp.a, b: hp.b },
    { p: [0, waistY, 0], a: wa.a, b: wa.b },
    { p: [0, chestY, 0], a: ch.a, b: ch.b },
    { p: [0, shoulderY - 0.03 * H, 0], a: sh.a * 0.93, b: ch.b * 0.86 },
    { p: [0, shoulderY + 0.006 * H, 0], a: sh.a * 0.62, b: ch.b * 0.55 },
    { p: [0, shoulderY + 0.035 * H, 0], a: 0.034 * H * Math.sqrt(vf), b: 0.034 * H * Math.sqrt(vf) },
    { p: [0, headC - 0.03 * H, 0], a: 0.03 * H * Math.sqrt(vf), b: 0.031 * H * Math.sqrt(vf) },
  ];
  // brazos (pose A ~14°)
  const rUp = 0.027 * H * Math.pow(vf, 0.8), rEl = 0.02 * H * Math.pow(vf, 0.6), rWr = 0.0145 * H * Math.pow(vf, 0.3);
  const arm = (s) => {
    const sx = s * (sh.a - rUp * 0.55), sy = shoulderY - 0.018 * H;
    const L = m.armLen || 0.33 * H, up = L * 0.46, fo = L * 0.42;
    const ang = 0.24, dx = Math.sin(ang) * s, dy = -Math.cos(ang);
    const el = [sx + dx * up, sy + dy * up, -0.01 * H], wr = [el[0] + dx * fo * 1.05, el[1] + dy * fo, 0.01 * H];
    return [
      { p: [s * (sh.a - rUp * 1.25), shoulderY + 0.004 * H, 0], a: rUp * 0.85, b: rUp * 0.95 },
      { p: [sx, sy, 0], a: rUp * 1.05, b: rUp * 1.08 },
      { p: [sx + dx * up * 0.5, sy + dy * up * 0.5, -0.004 * H], a: rUp * 0.93, b: rUp * 0.98 },
      { p: el, a: rEl, b: rEl },
      { p: [el[0] + dx * fo * 0.5, el[1] + dy * fo * 0.5, 0], a: rEl * 0.95, b: rEl * 0.9 },
      { p: wr, a: rWr, b: rWr * 0.8 },
    ];
  };
  // piernas
  const hx = hp.a * 0.5, rTh = Math.max(hp.a * 0.5, 0.05 * H * Math.pow(vf, 0.8)), rKn = 0.028 * H * Math.pow(vf, 0.6), rCa = 0.032 * H * Math.pow(vf, 0.6), rAn = 0.017 * H * Math.pow(vf, 0.3);
  const leg = (s) => {
    const x = s * hx;
    if (!seat) {
      const kneeY = ankleY + (hipJ - ankleY) * 0.47;
      return [
        { p: [x * 0.92, hipJ + 0.01 * H, 0], a: rTh, b: rTh * 1.02 },
        { p: [x, hipJ - (hipJ - kneeY) * 0.45, 0.002 * H], a: rTh * 0.86, b: rTh * 0.9 },
        { p: [x * 0.92, kneeY, 0.004 * H], a: rKn, b: rKn * 1.05 },
        { p: [x * 0.92, kneeY - (kneeY - ankleY) * 0.3, -0.004 * H], a: rCa, b: rCa * 1.05 },
        { p: [x * 0.88, ankleY, 0], a: rAn, b: rAn },
      ];
    }
    const thigh = 0.245 * H, kz = thigh;
    return [
      { p: [x * 0.92, hipJ + 0.01 * H, -0.02 * H], a: rTh, b: rTh },
      { p: [x, hipJ, kz * 0.5], a: rTh * 0.9, b: rTh * 0.85 },
      { p: [x, hipJ - 0.005 * H, kz], a: rKn, b: rKn },
      { p: [x, (hipJ + ankleY) / 2, kz + 0.01 * H], a: rCa, b: rCa },
      { p: [x, ankleY, kz], a: rAn, b: rAn },
    ];
  };
  return { H, vf, seat, ankleY, hipJ, waistY, chestY, shoulderY, headC, torso, torsoRings, arms: { la: arm(1), ra: arm(-1) }, legs: { ll: leg(1), rl: leg(-1) }, hx, rTh, limbs: limbs || {}, m };
}

// radio del torso a una altura y (para prendas)
function torsoAt(rig, y) {
  const R = rig.torsoRings;
  if (y <= R[0].p[1]) return { a: R[0].a, b: R[0].b };
  for (let i = 0; i < R.length - 1; i++) {
    const y0 = R[i].p[1], y1 = R[i + 1].p[1];
    if (y >= y0 && y <= y1) { const t = (y - y0) / (y1 - y0), s = t * t * (3 - 2 * t); return { a: R[i].a + (R[i + 1].a - R[i].a) * s, b: R[i].b + (R[i + 1].b - R[i].b) * s }; }
  }
  const l = R[R.length - 1]; return { a: l.a, b: l.b };
}

/* ---------- cuerpo ---------- */
const BODY_MAT = () => new THREE.MeshStandardMaterial({ color: '#cfcfd3', roughness: 0.62, metalness: 0.02 });
const PROS_MAT = () => new THREE.MeshStandardMaterial({ color: '#9aa0a8', roughness: 0.28, metalness: 0.75 });

function limbCtrl(ctrl, state) {
  if (state === 'none') return null;
  if (state === 'partial') return ctrl.slice(0, ctrl.length === 6 ? 4 : 3); // hasta codo / rodilla
  return ctrl;
}

export function buildBody(rig) {
  const g = new THREE.Group(), mat = BODY_MAT(), pmat = PROS_MAT();
  const H = rig.H;
  // torso + cuello
  g.add(new THREE.Mesh(sweep(rig.torsoRings, { capStart: true, capEnd: true, per: 10 }), mat));
  // cabeza
  g.add(ellipsoid([0, rig.headC, 0.004 * H], 0.051 * H, 0.066 * H, 0.058 * H, mat));
  // brazos
  for (const k of ['la', 'ra']) {
    const st = rig.limbs[k] || 'full', c = limbCtrl(rig.arms[k], st);
    if (!c) continue;
    const mm = st === 'prosthesis' ? pmat : mat;
    g.add(new THREE.Mesh(sweep(c, { per: 8, seg: 24 }), mm));
    const e = c[c.length - 1];
    if (c.length === 6) g.add(ellipsoid([e.p[0] + (k === 'la' ? 0.006 : -0.006) * H, e.p[1] - 0.045 * H, e.p[2]], 0.022 * H, 0.05 * H, 0.012 * H, mm));
    else g.add(ellipsoid(e.p, e.a, e.a * 1.05, e.b, mm));
  }
  // piernas
  for (const k of ['ll', 'rl']) {
    const st = rig.limbs[k] || 'full', c = limbCtrl(rig.legs[k], st);
    if (!c) continue;
    const mm = st === 'prosthesis' ? pmat : mat;
    g.add(new THREE.Mesh(sweep(c, { per: 8, seg: 24 }), mm));
    const e = c[c.length - 1];
    if (c.length === 5) g.add(ellipsoid([e.p[0], rig.ankleY * 0.55, e.p[2] + 0.045 * H], 0.028 * H, 0.025 * H, 0.072 * H, mm));
    else g.add(ellipsoid(e.p, e.a, e.a, e.b, mm));
  }
  if (rig.seat) { // asiento minimalista
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34 * H * U * 1.4, 0.02 * H * U, 0.3 * H * U), new THREE.MeshStandardMaterial({ color: '#2b2b30', roughness: 0.6 }));
    seat.position.set(0, (rig.hipJ - rig.rTh - 0.012 * H) * U, 0.1 * H * U);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.34 * H * U * 1.4, 0.3 * H * U, 0.02 * H * U), seat.material);
    back.position.set(0, (rig.hipJ + 0.12 * H) * U, -0.13 * H * U);
    g.add(seat, back);
  }
  return g;
}

/* ---------- prendas ---------- */
// top: {kind:'polo'|'camisa'|'blusa'|'hoodie'|'blazer', sleeve:'none'|'short'|'3q'|'long', length:'crop'|'hip'|'long', ease}
// bottom: {kind:'pant'|'jogger'|'short'|'skirt', fit:'slim'|'straight'|'wide', length:'mini'|'knee'|'midi'|'long', ease}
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
      const enclose = rig.hx + rig.rTh + 0.012 * H;
      const w0 = torsoAt(rig, rig.waistY), h0 = torsoAt(rig, rig.hipJ);
      const ha = Math.max(h0.a * e + off, enclose), hb = h0.b * e + off;
      if (!rig.seat) {
        const hemY = rig.ankleY + (rig.hipJ - rig.ankleY) * hemFrac, flare = 1 + (1 - hemFrac) * 0.35;
        g.add(new THREE.Mesh(sweep([
          { p: [0, rig.waistY + 0.01 * H, 0], a: w0.a * e + off, b: w0.b * e + off },
          { p: [0, rig.hipJ + 0.02 * H, 0], a: ha * 1.01, b: hb },
          { p: [0, (rig.hipJ + hemY) / 2, 0], a: ha * (1 + (flare - 1) * 0.5), b: hb * (1 + (flare - 1) * 0.5) },
          { p: [0, hemY, 0], a: ha * flare, b: hb * flare },
        ].reverse(), { per: 10, seg: 40 }), bm));
      } else {
        const kz = rig.legs.ll[2].p[2], down = { mini: 0, knee: 0.04, midi: 0.12, long: 0.2 }[bot.length || 'knee'] * H;
        const ctrl = [
          { p: [0, rig.waistY + 0.01 * H, 0], a: w0.a * e + off, b: w0.b * e + off },
          { p: [0, rig.hipJ + 0.01 * H, 0.01 * H], a: ha, b: hb },
          { p: [0, rig.hipJ + 0.005 * H, kz * 0.55], a: enclose, b: rig.rTh + 0.015 * H },
          { p: [0, rig.hipJ, kz * (bot.length === 'mini' ? 0.8 : 1.0)], a: enclose, b: rig.rTh * 0.9 + 0.012 * H },
        ];
        if (down > 0) ctrl.push({ p: [0, rig.hipJ - down, kz + 0.04 * H], a: enclose * 1.05, b: 0.04 * H });
        g.add(new THREE.Mesh(sweep(ctrl, { per: 10, seg: 40 }), bm));
      }
    } else {
      // pantalón / jogger / short
      const rise0 = torsoAt(rig, rig.waistY - 0.01 * H), hipR = torsoAt(rig, rig.hipJ);
      g.add(new THREE.Mesh(sweep([
        { p: [0, rig.hipJ - 0.05 * H, 0], a: hipR.a * e * 0.84 + off, b: hipR.b * e * 0.8 + off },
        { p: [0, rig.hipJ, 0], a: hipR.a * e + off, b: hipR.b * e + off },
        { p: [0, rig.waistY - 0.01 * H, 0], a: rise0.a * Math.min(e, 1.03) + off, b: rise0.b * Math.min(e, 1.03) + off },
      ], { per: 8, seg: 36 }), bm));
      for (const k of ['ll', 'rl']) {
        const st = rig.limbs[k] || 'full';
        const legC = rig.legs[k];
        let c = legC.map(r => ({ p: [...r.p], a: r.a, b: r.b }));
        if (st === 'partial') c = c.slice(0, 3);
        const short = bot.kind === 'short';
        if (short || st === 'none') { // short: hasta medio muslo
          const a0 = c[0], a1 = c[1];
          c = [a0, { p: [(a0.p[0] + a1.p[0]) / 2, (a0.p[1] + a1.p[1]) / 2, (a0.p[2] + a1.p[2]) / 2], a: (a0.a + a1.a) / 2, b: (a0.b + a1.b) / 2 }, a1];
        }
        const n = c.length, thighA = c[0].a;
        c = c.map((r, i) => {
          const t = i / (n - 1);
          let a = r.a * e + off, b = r.b * e + off;
          if (!short && bot.kind !== 'jogger') {
            if (bot.fit === 'straight') { const v = Math.max(a, thighA * 0.78); a = b = v; }
            if (bot.fit === 'wide') { const v = Math.max(a, thighA * (0.9 + t * 0.25)); a = b = v; }
          }
          if (bot.kind === 'jogger' && i === n - 1) { a = r.a * 1.15 + off; b = r.b * 1.15 + off; }
          return { p: [r.p[0] * (1 + (e - 1) * 0.5), r.p[1] - (i === n - 1 && !short && st === 'full' ? 0.02 * H : 0), r.p[2]], a, b };
        });
        if (st === 'none' && !short) continue;
        g.add(new THREE.Mesh(sweep(c, { per: 8, seg: 28 }), bm));
      }
    }
  }

  // ---- parte superior
  if (top && top.kind) {
    const e = top.ease || 1.06;
    const len = dress ? 'waist' : (top.length || 'hip');
    let hemY = { waist: rig.waistY - 0.01 * H, crop: rig.waistY + 0.01 * H, hip: rig.hipJ - 0.035 * H, long: rig.hipJ - 0.09 * H }[len];
    if (rig.seat) hemY = Math.max(hemY, rig.hipJ + 0.01 * H);
    const ys = [hemY];
    const levels = [rig.hipJ, rig.waistY, rig.chestY, rig.shoulderY - 0.03 * H, rig.shoulderY + 0.006 * H];
    for (const y of levels) if (y > hemY + 0.01 * H) ys.push(y);
    const flareHem = top.kind === 'blusa' ? 1.04 : 1;
    const ctrl = ys.map((y, i) => {
      const r = torsoAt(rig, y), ee = i === ys.length - 1 ? 1 + (e - 1) * 0.4 : e;
      return { p: [0, y, 0], a: r.a * ee * (i === 0 ? flareHem : 1) + off, b: r.b * ee + off };
    });
    const neck = torsoAt(rig, rig.shoulderY + 0.03 * H);
    ctrl.push({ p: [0, rig.shoulderY + 0.028 * H, 0], a: neck.a * 1.25 + off, b: neck.b * 1.2 + off });
    g.add(new THREE.Mesh(sweep(ctrl, { per: 9, seg: 40 }), mTop));
    // cuello
    if (top.kind === 'camisa' || top.kind === 'blazer' || top.kind === 'hoodie') {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(1, top.kind === 'hoodie' ? 0.32 : 0.16, 12, 40), mTop);
      tor.rotation.x = Math.PI / 2;
      tor.position.set(0, (rig.shoulderY + 0.03 * H) * U, (top.kind === 'hoodie' ? -0.01 * H : 0) * U);
      tor.scale.set((neck.a * 1.35 + off) * U, (neck.b * 1.35 + off) * U, (top.kind === 'hoodie' ? 0.045 : 0.022) * H * U);
      g.add(tor);
    }
    // mangas
    const sl = top.sleeve || 'short';
    if (sl !== 'none') {
      const cut = { short: 3, '3q': 5, long: 6 }[sl];
      for (const k of ['la', 'ra']) {
        const st = rig.limbs[k] || 'full';
        if (st === 'none') continue;
        let c = rig.arms[k].slice(0, st === 'partial' ? Math.min(cut, 4) : cut);
        const se = top.kind === 'blazer' || top.kind === 'hoodie' ? Math.max(e, 1.12) : Math.max(e, 1.06);
        c = c.map((r, i) => ({ p: r.p, a: r.a * se + off + (i === c.length - 1 && sl === 'short' ? 0.006 * H : 0), b: r.b * se + off + (i === c.length - 1 && sl === 'short' ? 0.006 * H : 0) }));
        if (sl === 'long' && st !== 'partial') { const l = c[c.length - 1]; l.p = [l.p[0], l.p[1] - 0.012 * H, l.p[2]]; }
        g.add(new THREE.Mesh(sweep(c, { per: 8, seg: 28 }), mTop));
      }
    }
  }
  // ---- calzado
  if (outfit.shoes) {
    const [kind, col] = outfit.shoes;
    const sm = new THREE.MeshStandardMaterial({ color: col, roughness: kind === 'sneakers' ? 0.7 : 0.4, metalness: 0.05 });
    for (const k of ['ll', 'rl']) {
      const st = rig.limbs[k] || 'full'; if (st === 'none' || st === 'partial') continue;
      const c = rig.legs[k], a = c[4], fs = kind === 'flats' ? 1.07 : 1.13;
      g.add(ellipsoid([a.p[0], rig.ankleY * 0.55, a.p[2] + 0.045 * H], 0.028 * H * fs, 0.025 * H * (kind === 'flats' ? 1.05 : 1.2), 0.072 * H * fs, sm));
      if (kind === 'boots') {
        const lift = (r, f) => ({ p: [r.p[0], r.p[1], r.p[2]], a: r.a * f + off, b: r.b * f + off });
        const top = { p: c[3].p.map((v, i) => v + (c[2].p[i] - v) * 0.25), a: (c[3].a + c[2].a) / 2, b: (c[3].b + c[2].b) / 2 };
        g.add(new THREE.Mesh(sweep([lift({ p: [a.p[0], rig.ankleY * 0.5, a.p[2]], a: a.a * 1.25, b: a.b * 1.25 }, 1.12), lift(a, 1.2), lift(c[3], 1.12), lift(top, 1.12)], { per: 6, seg: 24, capStart: true }), sm));
      }
    }
  }
  // ---- cinturón
  if (outfit.belt && top && top.kind !== 'hoodie' && top.kind !== 'blazer') {
    const y = top.kind === 'dress' ? rig.waistY : rig.waistY - 0.012 * H, r = torsoAt(rig, y), e = (top.kind === 'dress' ? top.ease : (bottom && bottom.ease) || 1.05) || 1.05;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 48), new THREE.MeshStandardMaterial({ color: outfit.belt, roughness: 0.45 }));
    belt.rotation.x = Math.PI / 2; belt.position.y = y * U;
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
    this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    this.camera.position.set(0.9, 1.15, 4.2);
    const hemi = new THREE.HemisphereLight('#ffffff', '#3a3a40', 1.15);
    const key = new THREE.DirectionalLight('#ffffff', 2.0); key.position.set(2, 3.5, 3);
    const rim = new THREE.DirectionalLight('#dfe8ff', 1.2); rim.position.set(-3, 2, -2.5);
    const fill = new THREE.DirectionalLight('#ffe9f8', 0.45); fill.position.set(-2, 0.5, 3);
    this.scene.add(hemi, key, rim, fill);
    // sombra suave
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, '#000000aa'); gr.addColorStop(1, '#00000000'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.001; this.scene.add(sh);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true; this.controls.enablePan = false;
    this.controls.minDistance = 1.6; this.controls.maxDistance = 7;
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
    this.root.clear();
    this.root.add(buildBody(rig));
    if (outfit) this.root.add(buildOutfit(rig, outfit));
    const H = rig.H * U, cy = (rig.seat ? 0.36 : 0.5) * H;
    if (this._lastH !== H) {
      this.controls.target.set(0, cy, 0);
      const d = H * 2.5; this.camera.position.set(d * 0.28, cy + H * 0.08, d);
      this._lastH = H;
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

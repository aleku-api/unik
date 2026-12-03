// Unik · Escaneo corporal con MediaPipe Pose (landmarks + segmentación), todo en el dispositivo
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

let landmarker = null;
export async function loadDetector() {
  if (landmarker) return landmarker;
  const { PoseLandmarker, FilesetResolver } = await import(`${MP}/vision_bundle.mjs`);
  const vision = await FilesetResolver.forVisionTasks(`${MP}/wasm`);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO', numPoses: 1, outputSegmentationMasks: true,
    minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  try { landmarker = await PoseLandmarker.createFromOptions(vision, opts('GPU')); }
  catch { landmarker = await PoseLandmarker.createFromOptions(vision, opts('CPU')); }
  return landmarker;
}

const CONN = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
const med = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const mean = (a) => { const s = a.filter(Number.isFinite); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : NaN; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class Scanner {
  constructor(video, canvas) {
    this.video = video; this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.facing = 'user'; this.stream = null; this.running = false; this.last = null; this.collect = null; this.lastTs = 0;
  }
  async start() {
    this.stop();
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: this.facing, width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false });
    this.video.srcObject = this.stream; await this.video.play();
    const mir = this.facing === 'user';
    this.video.classList.toggle('mirror', mir); this.canvas.classList.toggle('mirror', mir);
    this.running = true; this.loop();
  }
  stop() {
    this.running = false;
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
  }
  async flip() { this.facing = this.facing === 'user' ? 'environment' : 'user'; await this.start(); }
  loop() {
    if (!this.running) return;
    requestAnimationFrame(() => this.loop());
    const v = this.video; if (v.readyState < 2 || !landmarker) return;
    let ts = performance.now(); if (ts <= this.lastTs) ts = this.lastTs + 1; this.lastTs = ts;
    let res;
    try { res = landmarker.detectForVideo(v, ts); } catch (e) { return; }
    const lm = res.landmarks && res.landmarks[0];
    let frame = null;
    if (lm) {
      frame = { lm, world: res.worldLandmarks && res.worldLandmarks[0], w: v.videoWidth, h: v.videoHeight };
      if (this.collect && res.segmentationMasks && res.segmentationMasks[0]) {
        const mk = res.segmentationMasks[0];
        frame.mask = mk.getAsFloat32Array().slice(); frame.mw = mk.width; frame.mh = mk.height;
      }
    }
    if (res.segmentationMasks) res.segmentationMasks.forEach(m => m.close && m.close());
    this.last = frame;
    this.draw(frame);
    if (this.collect && frame && frame.mask) this.collect(frame);
  }
  draw(f) {
    const c = this.canvas, v = this.video;
    const cw = c.clientWidth, ch = c.clientHeight;
    if (c.width !== cw * 2) { c.width = cw * 2; c.height = ch * 2; }
    const g = this.ctx; g.clearRect(0, 0, c.width, c.height);
    if (!f) return;
    // object-fit: cover mapping
    const s = Math.max(c.width / v.videoWidth, c.height / v.videoHeight), ox = (c.width - v.videoWidth * s) / 2, oy = (c.height - v.videoHeight * s) / 2;
    const P = (p) => [ox + p.x * v.videoWidth * s, oy + p.y * v.videoHeight * s];
    g.lineWidth = 5; g.strokeStyle = '#ffffffd0'; g.lineCap = 'round';
    for (const [a, b] of CONN) {
      if (f.lm[a].visibility < 0.5 || f.lm[b].visibility < 0.5) continue;
      const [x1, y1] = P(f.lm[a]), [x2, y2] = P(f.lm[b]);
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    }
    g.fillStyle = '#fff';
    for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
      if (f.lm[i].visibility < 0.5) continue;
      const [x, y] = P(f.lm[i]); g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
    }
  }
  // Estado de encuadre para guiar al usuario
  framing(posture) {
    const f = this.last; if (!f) return { ok: false, msg: 'No te vemos todavía. Colócate frente a la cámara.' };
    const L = f.lm, vis = (i) => L[i].visibility > 0.5;
    if (!vis(0) || L[0].y < 0.02) return { ok: false, msg: 'Aléjate un poco: necesitamos ver tu cabeza.' };
    if (!vis(11) || !vis(12) || !vis(23) && !vis(24)) return { ok: false, msg: 'Muestra tus hombros y caderas.' };
    if (posture === 'stand') {
      const feet = [27, 28, 29, 30, 31, 32].filter(vis);
      if (!feet.length) return { ok: true, partial: true, msg: 'No vemos tus pies. Aléjate un poco… o pulsa Iniciar si así está bien.' };
      if (Math.max(...feet.map(i => L[i].y)) > 0.99) return { ok: false, msg: 'Aléjate un poco: tus pies quedan al borde.' };
    }
    return { ok: true, msg: '¡Perfecto! Te vemos completo.' };
  }
  // Recoge n fotogramas con máscara
  capture(n, onProgress) {
    return new Promise((resolve) => {
      const frames = [];
      this.collect = (f) => { frames.push(f); onProgress && onProgress(frames.length / n); if (frames.length >= n) { this.collect = null; resolve(frames); } };
    });
  }
}

/* ---------- mediciones ---------- */
function maskAt(f, x, y) { // x,y normalizados
  const X = Math.round(x * (f.mw - 1)), Y = Math.round(y * (f.mh - 1));
  if (X < 0 || Y < 0 || X >= f.mw || Y >= f.mh) return 0;
  return f.mask[Y * f.mw + X];
}
function rowWidth(f, yN, cxN) { // ancho (px de la imagen) de la región de cuerpo que contiene cx en la fila y
  const Y = Math.round(yN * (f.mh - 1)); if (Y < 0 || Y >= f.mh) return NaN;
  const row = Y * f.mw; let cx = Math.round(cxN * (f.mw - 1));
  if (f.mask[row + cx] < 0.5) { // busca el cuerpo cerca del centro
    let found = -1; for (let d = 1; d < f.mw * 0.08; d++) { if (f.mask[row + cx + d] >= 0.5) { found = cx + d; break; } if (f.mask[row + cx - d] >= 0.5) { found = cx - d; break; } }
    if (found < 0) return NaN; cx = found;
  }
  let l = cx, r = cx;
  while (l > 0 && f.mask[row + l - 1] >= 0.5) l--;
  while (r < f.mw - 1 && f.mask[row + r + 1] >= 0.5) r++;
  return (r - l + 1) * (f.w / f.mw);
}
function headTop(f) {
  const n = f.lm[0];
  for (let y = 0; y < f.mh; y++) {
    const row = y * f.mw, cx = Math.round(n.x * (f.mw - 1)), span = Math.round(f.mw * 0.04);
    for (let x = cx - span; x <= cx + span; x++) if (x >= 0 && x < f.mw && f.mask[row + x] >= 0.5) return y / (f.mh - 1);
  }
  return NaN;
}
const px = (f, p) => ({ x: p.x * f.w, y: p.y * f.h });

// Escala cm/px: por estatura si se ve el cuerpo completo; si no, por la distancia real (3D) entre hombros
function scaleOf(f, heightCm, posture) {
  const L = f.lm, vis = (i) => L[i].visibility > 0.5;
  const feet = [29, 30, 31, 32, 27, 28].filter(vis);
  if (posture === 'stand' && feet.length && vis(0)) {
    const top = headTop(f), bottom = Math.max(...feet.map(i => L[i].y)) + 0.006;
    if (Number.isFinite(top) && bottom - top > 0.4) return heightCm / ((bottom - top) * f.h);
  }
  if (f.world) {
    const a = f.world[11], b = f.world[12];
    const real = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 100;
    const pxd = dist(px(f, L[11]), px(f, L[12]));
    if (pxd > 5) return real / pxd;
  }
  return NaN;
}

export function measureFront(frames, heightCm, posture) {
  const out = { scale: [], shoulderW: [], chestW: [], waistW: [], hipW: [], torsoLen: [], armL: [], armR: [], legL: [], legR: [], vis: { la: [], ra: [], ll: [], rl: [] } };
  for (const f of frames) {
    const L = f.lm, s = scaleOf(f, heightCm, posture);
    const shY = (L[11].y + L[12].y) / 2, hiY = (L[23].y + L[24].y) / 2, T = hiY - shY;
    const cx = (L[11].x + L[12].x + L[23].x + L[24].x) / 4;
    out.scale.push(s);
    out.shoulderW.push(dist(px(f, L[11]), px(f, L[12])) * s * 1.13);
    out.chestW.push(rowWidth(f, shY + 0.3 * T, cx) * s);
    out.waistW.push(rowWidth(f, shY + 0.66 * T, cx) * s);
    out.hipW.push(rowWidth(f, hiY + 0.06 * T, cx) * s);
    out.torsoLen.push(T * f.h * s);
    const seg = (a, b, c) => (dist(px(f, L[a]), px(f, L[b])) + dist(px(f, L[b]), px(f, L[c]))) * s;
    out.armL.push(seg(11, 13, 15) + 3); out.armR.push(seg(12, 14, 16) + 3);
    out.legL.push(seg(23, 25, 27)); out.legR.push(seg(24, 26, 28));
    // presencia de extremidades: visibilidad del modelo × máscara en esa posición
    const pres = (ids) => mean(ids.map(i => {
      const p = L[i], inside = p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99;
      return p.visibility * (inside ? (maskAt(f, p.x, p.y) > 0.3 ? 1 : 0.35) : 0.5);
    }));
    out.vis.la.push(pres([13, 15])); out.vis.ra.push(pres([14, 16]));
    out.vis.ll.push(pres([25, 27])); out.vis.rl.push(pres([26, 28]));
  }
  const r = {};
  for (const k of ['scale', 'shoulderW', 'chestW', 'waistW', 'hipW', 'torsoLen', 'armL', 'armR', 'legL', 'legR']) r[k] = med(out[k]);
  r.presence = { la: med(out.vis.la), ra: med(out.vis.ra), ll: med(out.vis.ll), rl: med(out.vis.rl) };
  return r;
}

export function measureSide(frames, heightCm, posture, frontScale) {
  const D = { chestD: [], waistD: [], hipD: [] };
  for (const f of frames) {
    const L = f.lm, vis = (i) => L[i].visibility > 0.4;
    const sh = [11, 12].filter(vis).map(i => L[i]), hp = [23, 24].filter(vis).map(i => L[i]);
    if (!sh.length || !hp.length) continue;
    const shY = mean(sh.map(p => p.y)), hiY = mean(hp.map(p => p.y)), T = hiY - shY;
    const cx = (mean(sh.map(p => p.x)) + mean(hp.map(p => p.x))) / 2;
    let s = scaleOf(f, heightCm, posture); if (!Number.isFinite(s)) s = frontScale;
    D.chestD.push(rowWidth(f, shY + 0.3 * T, cx) * s);
    D.waistD.push(rowWidth(f, shY + 0.66 * T, cx) * s);
    D.hipD.push(rowWidth(f, hiY + 0.06 * T, cx) * s);
  }
  return { chestD: med(D.chestD), waistD: med(D.waistD), hipD: med(D.hipD) };
}

// Unik · App principal
import { Viewer, buildRig, ready as bodyReady } from './avatar.js';
import { Scanner, loadDetector, measureFront, measureSide } from './scan.js';
import { STYLES, styleById } from './styles.js';
import { priceOf, soles, SHIPPING, IGV, LABOR_RATE, FABRIC_PRICE, MARKET_SOURCES } from './price.js';
import { completeMeasures, M_LABELS, recommendations, garmentSpecs, pickMaterial, GARMENT_LIST, silhouette, MATERIALS } from './reco.js';

try { await bodyReady; } catch (e) { console.error('No se pudo cargar el cuerpo 3D', e); }
let PHOTOS = {}; try { PHOTOS = await (await fetch('assets/styles/credits.json')).json(); } catch { }
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- estado ---------- */
const DEF_DESIGN = { garment: 'polo', style: 'minimalista', fit: 'regular', sleeve: 'short', length: 'hip', pantFit: 'straight', climate: 'templado', priority: ['comodidad'], color: '#f2f2f2', pattern: 'liso', owned: '0', notes: '' };
let S = load() || { name: '', height: null, posture: 'stand', m: null, limbs: { la: 'full', ra: 'full', ll: 'full', rl: 'full' }, needs: [], design: { ...DEF_DESIGN }, outfit: null, lookId: 'mine', orders: [], cart: [] };
function load() { try { return JSON.parse(localStorage.getItem('unik') || 'null'); } catch { return null; } }
function save() { localStorage.setItem('unik', JSON.stringify(S)); }
const needsSet = () => new Set(S.needs);
S.cart = S.cart || []; S.orders = S.orders || [];

/* ---------- navegación ---------- */
let viewer = null;
function getViewer() { return viewer || (viewer = new Viewer()); }
function show(id) {
  $$('.screen').forEach(s => s.classList.toggle('show', s.id === id));
  const tabbed = ['body', 'design', 'reco', 'fit', 'order', 'cart'].includes(id);
  $('#tabs').hidden = !tabbed;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.go === id || (id === 'reco' && b.dataset.go === 'design')));
  if (id !== 'scan' && scanner) { scanner.stop(); scanning = false; }
  if (id === 'body') renderBody();
  if (id === 'design') renderDesign();
  if (id === 'reco') renderReco();
  if (id === 'fit') renderFit();
  if (id === 'order') renderOrder();
  if (id === 'cart') renderCart();
  if (id === 'manual') renderManual();
  $('#' + id).scrollTop = 0;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  const id = b.dataset.go;
  if (['body', 'design', 'fit', 'order', 'cart'].includes(id) && !S.m) { toast('Primero crea tu modelo 3D'); return show('home'); }
  show(id);
});
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2600); }
function sheet(html, onMount) { $('#sheetIn').innerHTML = html; $('#sheet').classList.add('show'); onMount && onMount($('#sheetIn')); }
function closeSheet() { $('#sheet').classList.remove('show'); }
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
function chipGroup(el, { multi = false, value, onChange }) {
  const btns = [...el.querySelectorAll('.chip')];
  const set = (v) => btns.forEach(b => b.classList.toggle('on', multi ? v.includes(b.dataset.v) : b.dataset.v === v));
  if (value !== undefined) set(value);
  btns.forEach(b => b.onclick = () => {
    if (multi) { const cur = btns.filter(x => x.classList.contains('on')).map(x => x.dataset.v); const i = cur.indexOf(b.dataset.v); i >= 0 ? cur.splice(i, 1) : cur.push(b.dataset.v); set(cur); onChange && onChange(cur); }
    else { set(b.dataset.v); onChange && onChange(b.dataset.v); }
  });
}
const chips = (opts, multi) => `<div class="chips"${multi ? ' data-multi' : ''}>${opts.map(([v, l]) => `<button class="chip" data-v="${v}">${l}</button>`).join('')}</div>`;
function speak(t) { try { const u = new SpeechSynthesisUtterance(t); u.lang = 'es-ES'; u.rate = 1.02; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { } }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* ---------- inicio ---------- */
setTimeout(() => show('home'), 1500);
if (S.m) {
  const b = document.createElement('button'); b.className = 'btn ghost'; b.textContent = 'Ver mi modelo guardado';
  b.onclick = () => show('body'); $('#home .btn.primary').after(b);
}
const DEMOS = {
  fem: { name: 'Ejemplo', form: 'fem', m: { height: 165, shoulderW: 39, chestW: 30, chestD: 23, waistW: 25.5, waistD: 19, hipW: 35, hipD: 25.5, torsoLen: 48, armLen: 56, legLen: 79 } },
  masc: { name: 'Ejemplo', form: 'masc', m: { height: 176, shoulderW: 45, chestW: 34, chestD: 24.5, waistW: 29.5, waistD: 21, hipW: 34, hipD: 24, torsoLen: 52, armLen: 61, legLen: 84 } },
};
function loadDemo(k) {
  const D = DEMOS[k];
  S.name = D.name; S.height = D.m.height; S.posture = 'stand'; S.form = D.form; S.limbs = { la: 'full', ra: 'full', ll: 'full', rl: 'full' }; S.needs = [];
  S.m = completeMeasures(D.m); S.outfit = null; save(); toast('Cuerpo de ejemplo creado'); show('body');
}
$('#demoBtn').onclick = () => sheet(`<h2>Cuerpo de ejemplo</h2><p class="muted">Elige un maniquí para probar la app sin escanearte.</p>
  <button class="btn primary" id="dmF">Maniquí femenino</button><button class="btn ghost" id="dmM">Maniquí masculino</button>`, (el) => {
  el.querySelector('#dmF').onclick = () => { closeSheet(); loadDemo('fem'); };
  el.querySelector('#dmM').onclick = () => { closeSheet(); loadDemo('masc'); };
});

/* ---------- preparación ---------- */
$('#name').value = S.name || ''; if (S.height) $('#height').value = S.height;
chipGroup($('#postureChips'), { value: S.posture, onChange: v => { S.posture = v; save(); } });
chipGroup($('#formChips'), { value: S.form || 'neutral', onChange: v => { S.form = v; save(); } });
$('#toScan').onclick = () => {
  const h = Number($('#height').value);
  if (!(h >= 60 && h <= 230)) { toast('Escribe tu estatura en centímetros'); $('#height').focus(); return; }
  S.height = h; S.name = $('#name').value.trim(); save();
  show('scan'); startScan();
};

/* ---------- escaneo ---------- */
let scanner = null, scanning = false, skipSide = false;
async function startScan() {
  scanner = scanner || new Scanner($('#video'), $('#overlay'));
  $('#scanStart').disabled = true; $('#scanProg').style.width = '0';
  $('#scanStep').textContent = 'Escaneo 3D'; $('#scanMsg').textContent = 'Abriendo la cámara…';
  try { await scanner.start(); }
  catch (e) {
    toast('No pudimos abrir la cámara'); $('#scanMsg').innerHTML = 'Permite el acceso a la cámara (la app debe abrirse con <b>https</b>), o ingresa tus medidas a mano.';
    return;
  }
  $('#scanMsg').textContent = 'Cargando el detector de cuerpo…';
  try { await loadDetector(); } catch (e) { $('#scanMsg').textContent = 'No se pudo cargar el detector. Revisa tu conexión a internet.'; return; }
  $('#scanStart').disabled = false;
  guide();
}
function guide() {
  if (!scanner || !scanner.running) return;
  if (!scanning) { const f = scanner.framing(S.posture); $('#scanMsg').textContent = f.msg; $('.frame').classList.toggle('ok', f.ok && !f.partial); }
  setTimeout(guide, 350);
}
$('#scanBack').onclick = () => show('setup');
$('#flipCam').onclick = async () => { try { await scanner.flip(); } catch { toast('No hay otra cámara disponible'); } };
$('#skipSide').onclick = () => { skipSide = true; };
async function countdown(n) {
  const el = $('#countdown');
  for (let i = n; i > 0; i--) { el.textContent = i; el.classList.add('show'); await sleep(900); if (skipSide) break; }
  el.classList.remove('show');
}
$('#scanStart').onclick = async () => {
  const fr = scanner.framing(S.posture);
  if (!fr.ok) { toast(fr.msg); return; }
  scanning = true; skipSide = false; $('#scanStart').disabled = true;
  // 1) frente
  $('#scanStep').textContent = 'Paso 1 de 2 · De frente';
  $('#scanMsg').textContent = 'Mira a la cámara, brazos un poco separados.';
  speak('Mira a la cámara y quédate quieto un momento.');
  await countdown(3);
  $('#scanMsg').textContent = 'Escaneando… no te muevas';
  const front = await scanner.capture(24, p => $('#scanProg').style.width = (p * 50) + '%');
  const F = measureFront(front, S.height, S.posture);
  // 2) costado
  let SD = null;
  $('#scanStep').textContent = 'Paso 2 de 2 · De costado';
  $('#scanMsg').textContent = 'Gira hacia tu derecha y quédate de costado.';
  $('#skipSide').hidden = false;
  speak('Muy bien. Ahora gira hacia tu derecha y quédate de costado.');
  await countdown(5);
  if (!skipSide) {
    $('#scanMsg').textContent = 'Escaneando de costado…';
    const side = await Promise.race([scanner.capture(18, p => $('#scanProg').style.width = (50 + p * 50) + '%'), sleep(9000).then(() => null)]);
    if (side && side.length) SD = measureSide(side, S.height, S.posture, F.scale);
  }
  scanner.collect = null;
  $('#skipSide').hidden = true; $('#scanProg').style.width = '100%';
  speak('¡Listo! Estamos creando tu modelo en tres dimensiones.');
  scanning = false; scanner.stop();
  processScan(F, SD);
};

function processScan(F, SD) {
  const p = F.presence, good = (v) => v >= 0.55, low = (v) => !(v >= 0.42);
  const raw = { height: S.height, shoulderW: F.shoulderW, chestW: F.chestW, waistW: F.waistW, hipW: F.hipW, torsoLen: F.torsoLen };
  raw.armLen = Math.max(good(p.la) ? F.armL : 0, good(p.ra) ? F.armR : 0) || NaN;
  raw.legLen = Math.max(good(p.ll) ? F.legL : 0, good(p.rl) ? F.legR : 0) || NaN;
  const ok = (v) => Number.isFinite(v) && v > 0;
  raw.chestD = SD && ok(SD.chestD) ? SD.chestD : raw.chestW * 0.74;
  raw.waistD = SD && ok(SD.waistD) ? SD.waistD : raw.waistW * 0.76;
  raw.hipD = SD && ok(SD.hipD) ? SD.hipD : raw.hipW * 0.72;
  S.m = completeMeasures(raw); S.outfit = null; save();
  // preguntas respetuosas solo si detectamos algo que conviene confirmar
  const Q = [];
  const side = { la: 'brazo izquierdo', ra: 'brazo derecho', ll: 'pierna izquierda', rl: 'pierna derecha' };
  if (low(p.la) && good(p.ra)) Q.push({ type: 'limb', k: 'la' });
  if (low(p.ra) && good(p.la)) Q.push({ type: 'limb', k: 'ra' });
  if (S.posture === 'stand') {
    if (low(p.ll) && low(p.rl)) Q.push({ type: 'legs' });
    else { if (low(p.ll) && good(p.rl)) Q.push({ type: 'limb', k: 'll' }); if (low(p.rl) && good(p.ll)) Q.push({ type: 'limb', k: 'rl' }); }
  }
  if (S.m.waistC / S.m.height > 0.58 || S.posture === 'seat') Q.push({ type: 'comfort' });
  if (!Q.length) { toast('¡Tu modelo 3D está listo!'); return show('body'); }
  askQuestions(Q, side);
}

/* ---------- preguntas de adaptación (tono amable, sin suposiciones) ---------- */
function askQuestions(Q, side) {
  let i = 0;
  const next = () => {
    if (i >= Q.length) { save(); toast('¡Gracias! Tu modelo 3D está listo'); return show('body'); }
    const q = Q[i++], box = $('#checkBody');
    if (q.type === 'limb') {
      box.innerHTML = `<h2>Una pregunta rápida</h2>
        <p class="muted">No logramos ver con claridad tu <b>${side[q.k]}</b>. A veces pasa por la luz o el encuadre. Si nos cuentas un poco más, adaptaremos tu ropa a ti. Responder es opcional.</p>
        <div class="card">${['retry|Estaba fuera de cuadro, quiero repetir', 'none|No tengo esa extremidad', 'partial|Tengo parte de la extremidad', 'prosthesis|Uso prótesis', 'skip|Prefiero no responder'].map(o => { const [v, l] = o.split('|'); return `<button class="btn ghost" data-a="${v}">${l}</button>`; }).join('')}</div>`;
      box.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
        const a = b.dataset.a;
        if (a === 'retry') { show('scan'); return startScan(); }
        if (a !== 'skip') S.limbs[q.k] = a;
        next();
      });
    } else if (q.type === 'legs') {
      box.innerHTML = `<h2>Una pregunta rápida</h2>
        <p class="muted">No vimos tus piernas en el escaneo. Puede ser por el encuadre. Cuéntanos qué se ajusta mejor a ti para crear tu modelo correctamente:</p>
        <div class="card">
          <button class="btn ghost" data-a="retry">Quedé fuera de cuadro, quiero repetir</button>
          <button class="btn ghost" data-a="seat">Estoy sentado/a o uso silla de ruedas</button>
          <button class="btn ghost" data-a="limbs">No tengo una o ambas piernas, o uso prótesis</button>
          <button class="btn ghost" data-a="skip">Prefiero no responder</button>
        </div>`;
      box.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
        const a = b.dataset.a;
        if (a === 'retry') { show('scan'); return startScan(); }
        if (a === 'seat') { S.posture = 'seat'; S.needs = [...new Set([...S.needs, 'silla'])]; if (!Q.some(x => x.type === 'comfort')) Q.push({ type: 'comfort' }); }
        if (a === 'limbs') { openNeeds(() => next()); return; }
        next();
      });
    } else if (q.type === 'comfort') {
      box.innerHTML = `<h2>Hagamos tu ropa más cómoda</h2>
        <p class="muted">Queremos que lo que pidas te quede bien y sea fácil de usar. ¿Te gustaría que tengamos en cuenta alguna de estas opciones? Puedes elegir varias o ninguna.</p>
        <div class="card" id="cq">${chips(NEEDS, true)}</div>
        <button class="btn primary" id="cqOk">Continuar</button>
        <button class="link" id="cqNo">Ninguna por ahora</button>`;
      chipGroup(box.querySelector('#cq .chips'), { multi: true, value: S.needs, onChange: v => S.needs = v });
      box.querySelector('#cqOk').onclick = next; box.querySelector('#cqNo').onclick = next;
    }
    show('check');
  };
  next();
}
const NEEDS = [['comodidad', 'Máxima comodidad'], ['facil', 'Prendas fáciles de poner'], ['movilidad', 'Movilidad reducida'], ['silla', 'Uso silla de ruedas'], ['piel', 'Piel sensible']];

/* ---------- adaptaciones y extremidades ---------- */
function openNeeds(after) {
  const L = [['la', 'Brazo izquierdo'], ['ra', 'Brazo derecho'], ['ll', 'Pierna izquierda'], ['rl', 'Pierna derecha']];
  const opts = [['full', 'Completa'], ['partial', 'Parcial'], ['none', 'No tengo'], ['prosthesis', 'Prótesis']];
  sheet(`<h2>Adaptaciones</h2>
    <p class="muted tiny">Esta información solo se usa para adaptar tu modelo y tu ropa. Se guarda únicamente en tu teléfono.</p>
    ${L.map(([k, l]) => `<div class="limb" data-k="${k}"><span>${l}</span>${chips(opts)}</div>`).join('')}
    <div class="limb"><span>Postura del modelo</span><div id="np">${chips([['stand', 'De pie'], ['seat', 'Sentado/a']])}</div></div>
    <div class="limb"><span>Forma del maniquí</span><div id="nf">${chips([['neutral', 'Neutra'], ['fem', 'Femenina'], ['masc', 'Masculina']])}</div></div>
    <div class="limb"><span>Necesidades</span><div id="nn">${chips(NEEDS, true)}</div></div>
    <button class="btn primary" id="nOk">Guardar</button>`, (el) => {
    el.querySelectorAll('.limb[data-k]').forEach(d => chipGroup(d.querySelector('.chips'), { value: S.limbs[d.dataset.k], onChange: v => S.limbs[d.dataset.k] = v }));
    chipGroup(el.querySelector('#np .chips'), { value: S.posture, onChange: v => S.posture = v });
    chipGroup(el.querySelector('#nf .chips'), { value: S.form || 'neutral', onChange: v => S.form = v });
    chipGroup(el.querySelector('#nn .chips'), { multi: true, value: S.needs, onChange: v => S.needs = v });
    el.querySelector('#nOk').onclick = () => { save(); closeSheet(); toast('Adaptaciones guardadas'); if (after) after(); else if ($('#body').classList.contains('show')) renderBody(); };
  });
}
$('#openNeeds').onclick = () => openNeeds();
$('#openNeeds2').onclick = () => openNeeds();
$('#rescan').onclick = () => show('setup');

/* ---------- medidas manuales ---------- */
const MAN_FIELDS = [['height', 'Estatura'], ['shoulderW', 'Ancho de hombros'], ['chestC', 'Contorno de pecho'], ['waistC', 'Contorno de cintura'], ['hipC', 'Contorno de cadera'], ['torsoLen', 'Hombro a cadera'], ['armLen', 'Largo de brazo'], ['legLen', 'Cadera a tobillo']];
function renderManual() {
  const m = S.m || completeMeasures({ height: S.height || 165 });
  $('#manualForm').innerHTML = MAN_FIELDS.map(([k, l]) => `<label class="field"><span>${l} (cm)</span><input type="number" inputmode="decimal" data-k="${k}" value="${Math.round(m[k])}"></label>`).join('');
  chipGroup($('#postureChips2'), { value: S.posture, onChange: v => S.posture = v });
}
function readManual(root) {
  const raw = {}; root.querySelectorAll('input[data-k]').forEach(i => { const v = Number(i.value); if (v > 0) raw[i.dataset.k] = v; });
  const prev = S.m;
  // si se cambiaron contornos, recalculamos anchos a partir de ellos
  if (prev) for (const k of ['chestC', 'waistC', 'hipC']) if (raw[k] === Math.round(prev[k])) { const w = k.replace('C', 'W'), d = k.replace('C', 'D'); raw[w] = prev[w]; raw[d] = prev[d]; }
  return raw;
}
$('#saveManual').onclick = () => {
  const raw = readManual($('#manualForm'));
  if (!(raw.height >= 60)) return toast('Revisa tu estatura');
  S.height = raw.height; S.m = completeMeasures(raw); S.outfit = null; save(); show('body');
};

/* ---------- cuerpo ---------- */
function rig() { return buildRig(S.m, S.limbs, S.posture, S.form || 'neutral'); }
function renderBody() {
  if (!S.m) return;
  const v = getViewer(); v.mount($('#bodyViewer')); v.controls.autoRotate = true;
  v.set(rig(), null);
  const sil = silhouette(S.m);
  $('#silCard').innerHTML = `<span class="tiny muted">${S.name ? esc(S.name) + ', tu' : 'Tu'} silueta</span><div class="sil-name">${sil.name}</div><p class="muted">${sil.desc}</p><div>${sil.tags.map(t => `<span class="tag">${t}</span>`).join('')}</div><p class="tiny muted">Todas las siluetas son válidas: esto solo nos ayuda a sugerir cortes.</p>`;
  $('#mTable').innerHTML = M_LABELS.map(([k, l]) => `<span>${l}</span><span>${Math.round(S.m[k])} cm</span>`).join('');
}
$('#editM').onclick = () => {
  sheet(`<h2>Editar medidas</h2><p class="muted tiny">Ajusta con cinta métrica para mayor precisión.</p><div class="grid2" id="em">${MAN_FIELDS.map(([k, l]) => `<label class="field"><span>${l} (cm)</span><input type="number" inputmode="decimal" data-k="${k}" value="${Math.round(S.m[k])}"></label>`).join('')}</div><button class="btn primary" id="emOk">Guardar</button>`, (el) => {
    el.querySelector('#emOk').onclick = () => { const raw = readManual(el.querySelector('#em')); S.height = raw.height || S.height; S.m = completeMeasures(raw); save(); closeSheet(); renderBody(); toast('Medidas actualizadas'); };
  });
};

/* ---------- diseño ---------- */
const COLORS = ['#f2f2f2', '#d9d4cb', '#b8b8bd', '#6e6e75', '#2a2a2e', '#111113', '#1f2a44', '#3d4f3a', '#7a2e3a', '#c9a27e', '#e7c8cf', '#a9c4d9'];
const isTop = (g) => ['polo', 'camisa', 'blusa', 'hoodie', 'blazer', 'dress'].includes(g);
function renderDesign() {
  const d = S.design;
  const g = d.garment;
  const lenOpts = g === 'dress' || g === 'skirt' ? [['mini', 'Mini'], ['knee', 'A la rodilla'], ['midi', 'Midi'], ['long', 'Largo']] : [['crop', 'Corto'], ['hip', 'A la cadera'], ['long', 'Largo']];
  $('#designForm').innerHTML = `
    <p class="muted">${S.name ? esc(S.name) + ', cuéntanos' : 'Cuéntanos'} qué prenda quieres. Usaremos tus medidas para que te quede a la primera.</p>
    <div class="field"><span>1 · Elige tu estilo</span><p class="hint" style="margin:0">Cada outfit de referencia se muestra en tu propio cuerpo 3D. Toca uno para usarlo como base.</p>
      <div class="stylegrid" id="dSt">
        <button class="scard free${d.style === 'libre' ? ' on' : ''}" data-s="libre"><div class="ph">✎</div><b>Lo armo yo</b><small>No sé qué estilo: elijo cada detalle</small></button>
        ${STYLES.map(st => { const ph = (PHOTOS[st.id] || [])[0]; return `<button class="scard${d.style === st.id ? ' on' : ''}" data-s="${st.id}"><div class="sph">${ph ? `<img class="photo" src="assets/styles/${ph.file}" alt="${st.name}" loading="lazy">` : ''}<img class="${ph ? 'mini3d' : ''}" data-thumb="${st.id}" alt="${st.name} en 3D"${thumbs.map[st.id] ? ` src="${thumbs.map[st.id]}"` : ''}></div><b>${st.name}</b><small>${st.desc}</small></button>`; }).join('')}
      </div></div>
    <div class="card" id="dStInfo"></div>
    <div class="field"><span>2 · Personaliza tu prenda</span><p class="hint" style="margin:0">Ajusta lo que quieras; si elegiste «Lo armo yo», aquí decides todo.</p></div>
    <div class="field"><span>Prenda</span><div id="dG">${chips(GARMENT_LIST.map(x => [x.id, x.name]))}</div></div>
    <div class="field"><span>Ajuste</span><div id="dF">${chips([['ceñido', 'Ceñido'], ['regular', 'Regular'], ['holgado', 'Holgado']])}</div></div>
    ${isTop(g) ? `<div class="field"><span>Manga</span><div id="dM">${chips([['none', 'Sin manga'], ['short', 'Corta'], ['3q', '3/4'], ['long', 'Larga']])}</div></div>` : ''}
    ${g === 'pant' || g === 'jogger' ? `<div class="field"><span>Pierna</span><div id="dP">${chips([['slim', 'Slim'], ['straight', 'Recta'], ['wide', 'Ancha']])}</div></div>` : ''}
    ${g !== 'pant' && g !== 'jogger' && g !== 'short' ? `<div class="field"><span>Largo</span><div id="dL">${chips(lenOpts)}</div></div>` : ''}
    <div class="field"><span>¿Para qué clima?</span><div id="dC">${chips([['calor', 'Calor'], ['templado', 'Templado'], ['frio', 'Frío']])}</div></div>
    <div class="field"><span>Lo más importante para ti</span><div id="dPr">${chips([['comodidad', 'Comodidad'], ['durabilidad', 'Durabilidad'], ['sostenible', 'Sostenible'], ['cuidado', 'Fácil cuidado']], true)}</div></div>
    <div class="field"><span>Color</span><div class="swatches" id="dCol">${COLORS.map(c => `<button class="sw" data-c="${c}" style="background:${c}"></button>`).join('')}</div></div>
    <div class="field"><span>Diseño de la tela</span><div id="dPt">${chips([['liso', 'Liso'], ['rayas', 'Rayas'], ['cuadros', 'Cuadros'], ['flores', 'Flores']])}</div></div>
    <div class="field"><span>¿Cuántas prendas parecidas ya tienes?</span><div id="dO">${chips([['0', 'Ninguna'], ['1', '1 o 2'], ['3', '3 a 5'], ['6', 'Más de 5']])}</div></div>
    <label class="field"><span>Detalles que quieras <em>(opcional)</em></span><textarea id="dN" rows="2" placeholder="Bolsillos, botones, bordado…">${esc(d.notes)}</textarea></label>
    <button class="btn primary" id="dGo">Ver recomendaciones</button>`;
  const upd = (k, rerender) => (v) => { d[k] = v; S.outfit = null; S.lookId = 'mine'; if (k === 'garment') { if (v === 'dress' || v === 'skirt') d.length = ['mini', 'knee', 'midi', 'long'].includes(d.length) ? d.length : 'midi'; else if (isTop(v)) d.length = ['crop', 'hip', 'long'].includes(d.length) ? d.length : 'hip'; } save(); if (rerender) renderDesign(); };
  chipGroup($('#dG .chips'), { value: d.garment, onChange: upd('garment', true) });
  $$('#dSt .scard').forEach(b => b.onclick = () => {
    const sc = $('#design').scrollTop;
    if (b.dataset.s === 'libre') { d.style = 'libre'; S.lookId = 'mine'; S.outfit = null; save(); renderDesign(); }
    else { applyStyle(styleById(b.dataset.s)); renderDesign(); }
    $('#design').scrollTop = sc;
  });
  renderStyleInfo();
  genThumbs();
  chipGroup($('#dF .chips'), { value: d.fit, onChange: upd('fit') });
  if ($('#dM')) chipGroup($('#dM .chips'), { value: d.sleeve, onChange: upd('sleeve') });
  if ($('#dP')) chipGroup($('#dP .chips'), { value: d.pantFit, onChange: upd('pantFit') });
  if ($('#dL')) chipGroup($('#dL .chips'), { value: d.length, onChange: upd('length') });
  chipGroup($('#dC .chips'), { value: d.climate, onChange: upd('climate') });
  chipGroup($('#dPr .chips'), { multi: true, value: d.priority, onChange: upd('priority') });
  chipGroup($('#dPt .chips'), { value: d.pattern, onChange: upd('pattern') });
  chipGroup($('#dO .chips'), { value: d.owned, onChange: upd('owned') });
  $$('#dCol .sw').forEach(b => { b.classList.toggle('on', b.dataset.c === d.color); b.onclick = () => { d.color = b.dataset.c; S.outfit = null; S.lookId = 'mine'; save(); $$('#dCol .sw').forEach(x => x.classList.toggle('on', x === b)); }; });
  $('#dN').oninput = (e) => { d.notes = e.target.value; save(); };
  $('#dGo').onclick = () => { S.lookId = 'mine'; S.outfit = outfitFromDesign(d); save(); show('reco'); };
}

/* ---------- estilos: miniaturas y aplicación ---------- */
const thumbs = { key: '', map: {}, busy: false };
async function genThumbs() {
  if (!S.m) return;
  const key = JSON.stringify([S.m, S.limbs, S.posture, S.form]);
  if (thumbs.key === key || thumbs.busy) return;
  thumbs.busy = true; thumbs.map = {};
  const v = getViewer(), r = rig();
  for (const st of STYLES) {
    v.set(r, outfitFromStyle(st));
    thumbs.map[st.id] = v.snapshot(240, 330, 0.42);
    document.querySelectorAll(`img[data-thumb="${st.id}"]`).forEach(i => i.src = thumbs.map[st.id]);
    await sleep(10);
  }
  thumbs.key = key; thumbs.busy = false;
  if ($('#fit').classList.contains('show')) drawFit();
  else if ($('#body').classList.contains('show')) v.set(r, null);
}
function renderStyleInfo() {
  const el = $('#dStInfo'); if (!el) return;
  const st = styleById(S.design.style);
  if (st.id === 'libre') { el.innerHTML = `<h3>✎ Diseño libre</h3><p class="muted">Elige abajo la prenda, el ajuste, el color y la tela. Puedes volver a elegir un estilo cuando quieras.</p>`; return; }
  const ph = PHOTOS[st.id] || [];
  el.innerHTML = `<div class="card-h"><h3>${st.name}</h3><button class="link" data-go="fit">Ver en mi cuerpo 3D</button></div>
    ${ph.length ? `<div class="refs">${ph.map(p => `<figure><img src="assets/styles/${p.file}" alt="${esc(p.title || st.name)}" loading="lazy"><figcaption>Foto: <a href="${p.source}" target="_blank" rel="noopener">${esc(p.creator || 'autor')}</a> · <a href="${p.license_url}" target="_blank" rel="noopener">${p.license}</a></figcaption></figure>`).join('')}${thumbs.map[st.id] ? `<figure><img src="${thumbs.map[st.id]}" alt="En tu cuerpo"><figcaption>Así se vería en tu cuerpo</figcaption></figure>` : ''}</div>` : ''}
    <p class="muted">${st.tip}</p><b class="tiny">Piezas clave del outfit</b><ul>${st.pieces.map(x => `<li>${x}</li>`).join('')}</ul>`;
}
function applyStyle(st) {
  const d = S.design; d.style = st.id;
  if (st.dress) { const [sl, len, fit] = st.dress; Object.assign(d, { garment: 'dress', sleeve: sl, length: len, fit }); }
  else if (st.main === 'top') { const [k, sl, len, fit] = st.top; Object.assign(d, { garment: k, sleeve: sl, length: len, fit }); }
  else { const [k, pf, len] = st.bottom; Object.assign(d, { garment: k, pantFit: pf || 'straight', length: len || 'knee', fit: st.bottomFit || 'regular' }); }
  const i = st.dress || st.main === 'top' ? 0 : 1;
  d.color = st.colors[i]; d.pattern = (st.patterns && st.patterns[i]) || 'liso';
  S.lookId = st.id; S.outfit = outfitFromStyle(st); save();
}

/* ---------- prenda -> avatar ---------- */
const EASE = { 'ceñido': 1.02, regular: 1.06, holgado: 1.14 };
function outfitFromDesign(d) {
  const st = STYLES.find(x => x.id === d.style);
  if (st) {
    const o = outfitFromStyle(st), mat = pickMaterial(d, needsSet()), ease = EASE[d.fit] || 1.06;
    const zone = d.garment === 'dress' ? 'dress' : isTop(d.garment) ? 'top' : 'bottom';
    if (zone === 'dress') { o.top = { kind: 'dress', sleeve: d.sleeve, skirtLen: d.length, ease }; delete o.bottom; o.colors.top = d.color; o.fabrics.top = mat.look; o.patterns.top = d.pattern; o.pieces = [{ ...d }]; return o; }
    if (zone === 'top') { o.top = { kind: d.garment, sleeve: d.sleeve, length: d.length, ease }; o.colors.top = d.color; o.fabrics.top = mat.look; o.patterns.top = d.pattern; }
    else { o.bottom = { kind: d.garment, fit: d.pantFit, length: d.length, ease }; o.colors.bottom = d.color; o.fabrics.bottom = mat.look; o.patterns.bottom = d.pattern; }
    if (!o.bottom) { o.bottom = { kind: 'pant', fit: 'straight', ease: 1.05 }; o.colors.bottom = '#1c1c1f'; o.fabrics.bottom = 'sastre'; }
    if (zone === 'bottom' && o.top && o.top.kind === 'dress') { o.top = { kind: 'polo', sleeve: 'short', length: 'hip', ease: 1.06 }; o.colors.top = '#f2f2f2'; o.fabrics.top = 'algodon'; }
    const other = o.pieces.find(p => (zone === 'top') !== isTop(p.garment) && p.garment !== 'dress');
    o.pieces = [{ ...d }, ...(other ? [other] : [])];
    return o;
  }
  const mat = pickMaterial(d, needsSet()), ease = EASE[d.fit] || 1.06;
  const o = { colors: {}, fabrics: {}, patterns: {}, pieces: [] };
  if (d.garment === 'dress') { o.top = { kind: 'dress', sleeve: d.sleeve, skirtLen: d.length, ease }; o.colors.top = d.color; o.fabrics.top = mat.look; o.patterns.top = d.pattern; o.pieces.push({ ...d }); return o; }
  if (isTop(d.garment)) {
    o.top = { kind: d.garment, sleeve: d.sleeve, length: d.length, ease }; o.colors.top = d.color; o.fabrics.top = mat.look; o.patterns.top = d.pattern; o.pieces.push({ ...d });
    o.bottom = { kind: 'pant', fit: 'straight', ease: 1.05 }; o.colors.bottom = d.color === '#111113' || d.color === '#2a2a2e' ? '#b8b8bd' : '#1c1c1f'; o.fabrics.bottom = 'sastre';
  } else {
    o.bottom = { kind: d.garment, fit: d.pantFit, length: d.length, ease }; o.colors.bottom = d.color; o.fabrics.bottom = mat.look; o.patterns.bottom = d.pattern; o.pieces.push({ ...d });
    o.top = { kind: 'polo', sleeve: 'short', length: 'hip', ease: 1.06 }; o.colors.top = d.color === '#f2f2f2' ? '#2a2a2e' : '#f2f2f2'; o.fabrics.top = 'algodon';
  }
  return o;
}
function outfitFromStyle(st) {
  const o = { colors: {}, fabrics: {}, patterns: {}, pieces: [], shoes: st.shoes, belt: st.belt };
  const P = st.patterns || [];
  if (st.dress) {
    const [sleeve, len, fit] = st.dress; o.top = { kind: 'dress', sleeve, skirtLen: len, ease: EASE[fit] };
    o.colors.top = st.colors[0]; o.fabrics.top = st.fab[0]; o.patterns.top = P[0] || 'liso';
    o.pieces.push({ ...S.design, garment: 'dress', sleeve, length: len, fit, style: st.id, color: st.colors[0], pattern: P[0] || 'liso' });
    return o;
  }
  const [tk, sl, tl, tf] = st.top, [bk, bf, bl] = st.bottom;
  o.top = { kind: tk, sleeve: sl, length: tl, ease: EASE[tf] };
  o.bottom = { kind: bk, fit: bf || 'straight', length: bl || 'knee', ease: st.bottomFit ? EASE[st.bottomFit] : bk === 'skirt' ? 1.06 : 1.05 };
  o.colors = { top: st.colors[0], bottom: st.colors[1] }; o.fabrics = { top: st.fab[0], bottom: st.fab[1] }; o.patterns = { top: P[0] || 'liso', bottom: P[1] || 'liso' };
  const pt = { ...S.design, garment: tk, sleeve: sl, length: tl, fit: tf, style: st.id, color: st.colors[0], pattern: P[0] || 'liso' };
  const pb = { ...S.design, garment: bk, pantFit: bf || 'straight', length: bl || 'knee', fit: st.bottomFit || 'regular', style: st.id, color: st.colors[1], pattern: P[1] || 'liso' };
  o.pieces = st.main === 'bottom' ? [pb, pt] : [pt, pb];
  return o;
}

/* ---------- recomendaciones ---------- */
function renderReco() {
  const d = S.design, R = recommendations(S.m, d, needsSet(), S.limbs, S.posture), mt = R.material;
  const owned = Number(d.owned || 0);
  $('#recoBody').innerHTML = `
    <div class="card"><span class="tiny muted">Para tu ${R.sil.name.toLowerCase()}</span><h2>${GARMENT_LIST.find(x => x.id === d.garment).name} · ${styleById(d.style).name}</h2><p class="muted">${R.sil.desc}</p></div>
    ${owned >= 3 ? `<div class="card notice"><h3>♻ Antes de pedir</h3><p class="muted">Nos contaste que ya tienes ${owned >= 6 ? 'más de 5' : '3 a 5'} prendas parecidas. ¿Y si esta vez la diseñas en un color o corte que combine con lo que ya tienes? Así cada prenda se usa más.</p></div>` : ''}
    ${R.sections.map(s => `<div class="card rsec"><h3><span>${s.icon}</span>${s.title}</h3><ul>${s.items.map(i => `<li>${i}</li>`).join('')}</ul></div>`).join('')}
    <div class="card"><h3>🧵 Materiales recomendados</h3>
      <div class="mat"><b>${mt.name}</b><div class="comp">${mt.comp}</div><p>${mt.why}</p><p>Cuidado: ${mt.care}</p><p>🌱 ${mt.eco}</p></div>
      <div class="mat"><ul>${mt.extras.map(x => `<li>${x}</li>`).join('')}</ul></div>
    </div>
    <button class="btn primary" data-go="fit">Verme con la prenda en 3D</button>
    <button class="btn ghost" data-go="order">Ir a la ficha de confección</button>`;
}

/* ---------- probador ---------- */
function curOutfit() { return S.outfit || outfitFromDesign(S.design); }
function renderFit() {
  const v = getViewer(); v.mount($('#fitViewer'));
  const looks = [{ id: 'mine', name: 'Mi diseño' }, ...STYLES];
  $('#looks').innerHTML = looks.map(l => `<button class="chip${S.lookId === l.id ? ' on' : ''}" data-l="${l.id}">${l.name}</button>`).join('');
  $$('#looks .chip').forEach(b => b.onclick = () => { selectLook(b.dataset.l); });
  drawFit();
}
function selectLook(id) {
  S.lookId = id; S.outfit = id === 'mine' ? outfitFromDesign(S.design) : outfitFromStyle(styleById(id)); save();
  $$('#looks .chip').forEach(b => b.classList.toggle('on', b.dataset.l === id));
  drawFit();
}
function drawFit() {
  const o = curOutfit(); getViewer().set(rig(), o);
  const L = S.lookId !== 'mine' ? styleById(S.lookId) : null;
  const mat = o.pieces.map(p => pickMaterial(p, needsSet()).name);
  $('#lookInfo').innerHTML = `<h3>${L ? L.name : 'Mi diseño'}</h3><p class="muted">${L ? L.tip : 'La prenda que diseñaste, con tus medidas.'}</p>${L ? `<ul>${L.pieces.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}<div>${[...new Set(mat)].map(m => `<span class="tag">${m}</span>`).join('')}</div>`;
  const sw = (el, part) => {
    el.innerHTML = COLORS.map(c => `<button class="sw${o.colors[part] === c ? ' on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('');
    el.querySelectorAll('.sw').forEach(b => b.onclick = () => {
      o.colors[part] = b.dataset.c;
      const piece = o.pieces.find(p => (part === 'top') === isTop(p.garment)); if (piece) piece.color = b.dataset.c;
      S.outfit = o; save(); drawFit();
    });
  };
  sw($('#swTop'), 'top'); $('#swBottom').parentElement.hidden = !o.bottom; if (o.bottom) sw($('#swBottom'), 'bottom');
}
$('#compareBtn').onclick = async () => {
  const box = $('#compare');
  box.innerHTML = STYLES.map(st => `<figure data-l="${st.id}"><img data-thumb="${st.id}" alt="${st.name}"${thumbs.map[st.id] ? ` src="${thumbs.map[st.id]}"` : ''}><figcaption>${st.name}</figcaption></figure>`).join('');
  box.querySelectorAll('figure').forEach(f => f.onclick = () => { selectLook(f.dataset.l); $('#fit').scrollTo({ top: 0, behavior: 'smooth' }); });
  await genThumbs();
};
$('#chooseLook').onclick = () => { if (S.lookId !== 'mine') applyStyle(styleById(S.lookId)); S.outfit = curOutfit(); save(); show('order'); };

/* ---------- ficha de confección ---------- */
const GNAME = (id) => GARMENT_LIST.find(x => x.id === id)?.name || id;
const LBL = { short: 'Manga corta', long: 'Manga larga', '3q': 'Manga 3/4', none: 'Sin manga', crop: 'Corto', hip: 'A la cadera', mini: 'Mini', knee: 'A la rodilla', midi: 'Midi', slim: 'Pierna slim', straight: 'Pierna recta', wide: 'Pierna ancha' };
function pieceInfo(p) {
  const mat = pickMaterial(p, needsSet()), specs = garmentSpecs(S.m, p, S.posture), R = recommendations(S.m, p, needsSet(), S.limbs, S.posture);
  const adapt = (R.sections.find(s => s.title.startsWith('Adaptaciones')) || { items: [] }).items;
  const det = [p.fit && `Ajuste ${p.fit}`, isTop(p.garment) && LBL[p.sleeve], p.garment === 'pant' || p.garment === 'jogger' ? LBL[p.pantFit] : LBL[p.length], p.pattern && p.pattern !== 'liso' ? `Tela a ${p.pattern}` : null].filter(Boolean);
  return { p, mat, specs, adapt, det };
}
function renderOrder() {
  const o = curOutfit(); const v = getViewer(); v.mount($('#fitViewer')); v.set(rig(), o);
  const snap = v.snapshot(360, 480, 0.35);
  const P = o.pieces.map(pieceInfo);
  const owned = Number(S.design.owned || 0);
  $('#orderBody').innerHTML = `
    <img class="snap" src="${snap}" alt="Vista previa">
    <div class="card"><h3>Cliente</h3><table class="otable"><tr><td>Nombre</td><td>${esc(S.name || '—')}</td></tr><tr><td>Postura de uso</td><td>${S.posture === 'seat' ? 'Sentado/a' : 'De pie'}</td></tr>
      ${M_LABELS.map(([k, l]) => `<tr><td>${l}</td><td>${Math.round(S.m[k])} cm</td></tr>`).join('')}</table></div>
    ${P.map((x, i) => `<div class="card"><div class="card-h"><h3>${i + 1}. ${GNAME(x.p.garment)} · ${styleById(x.p.style).name}</h3><label class="tiny"><input type="checkbox" data-pi="${i}" checked> Incluir</label></div>
      <div>${x.det.map(d => `<span class="tag">${d}</span>`).join('')}<span class="tag"><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${x.p.color};vertical-align:-1px"></i> Color</span></div>
      <table class="otable">${x.specs.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
      <div class="mat"><b>${x.mat.name}</b><div class="comp">${x.mat.comp}</div><ul>${x.mat.extras.map(e => `<li>${e}</li>`).join('')}</ul></div>
      ${x.adapt.length ? `<div class="mat"><b>Adaptaciones</b><ul>${x.adapt.map(a => `<li>${a}</li>`).join('')}</ul></div>` : ''}
      <div class="price-row"><span>Precio estimado</span><b>${soles(priceOf(x.p, S.m, needsSet(), S.posture).total)}</b></div>
    </div>`).join('')}
    ${S.design.notes ? `<div class="card"><h3>Detalles</h3><p class="muted">${esc(S.design.notes)}</p></div>` : ''}
    <div class="card notice"><h3>♻ Compra consciente</h3><p class="muted">Cantidad: <b>1 unidad por prenda</b>, hecha a tu medida.${owned >= 3 ? ' Ya tienes varias prendas parecidas: revisa si esta combina con ellas antes de enviarla.' : ''} Medidas estimadas por escaneo: pide al taller que las confirme con cinta métrica en la primera prueba.</p></div>
    <button class="btn primary" id="oCart">🛒 Añadir al carrito</button>
    <button class="btn ghost" id="oPdf">Descargar ficha (PDF)</button>
    <button class="btn ghost" id="oShare">Compartir con mi taller</button>`;
  const chosen = () => P.filter((_, i) => $(`[data-pi="${i}"]`).checked);
  $('#oPdf').onclick = () => { buildPrint(chosen(), snap); window.print(); };
  $('#oShare').onclick = async () => {
    const txt = orderText(chosen());
    try { if (navigator.share) await navigator.share({ title: 'Ficha de confección · Unik', text: txt }); else { await navigator.clipboard.writeText(txt); toast('Ficha copiada al portapapeles'); } } catch { }
  };
  $('#oCart').onclick = () => {
    const ch = chosen(); if (!ch.length) return toast('Marca al menos una prenda');
    for (const x of ch) S.cart.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), piece: x.p, snap, note: S.design.notes || '' });
    save(); updateBadge(); toast(`${ch.length === 1 ? 'Prenda añadida' : ch.length + ' prendas añadidas'} al carrito`); show('cart');
  };
}

/* ---------- carrito y compra ---------- */
let ship = 'lima';
function updateBadge() { const b = $('#cartBadge'); if (!b) return; b.textContent = S.cart.length; b.hidden = !S.cart.length; }
function cartTotals() {
  const items = S.cart.map(it => ({ it, pr: priceOf(it.piece, S.m, needsSet(), S.posture) }));
  const sub = items.reduce((a, x) => a + x.pr.total, 0), sh = S.cart.length ? SHIPPING[ship][1] : 0;
  return { items, sub, sh, total: sub + sh };
}
function renderCart() {
  updateBadge();
  const T = cartTotals();
  if (!T.items.length) {
    $('#cartBody').innerHTML = `<div class="card center-card"><div class="big-ico">🛒</div><h3>Tu carrito está vacío</h3><p class="muted">Diseña una prenda y añádela desde la ficha de confección.</p></div>
      <button class="btn primary" data-go="design">Diseñar una prenda</button>${S.orders.length ? ordersHtml() : ''}`;
    return;
  }
  $('#cartBody').innerHTML = `
    ${T.items.map(({ it, pr }) => `<div class="card citem">
      <div class="crow"><img src="${it.snap}" alt=""><div class="cinfo"><b>${GNAME(it.piece.garment)}</b><span class="muted tiny">${styleById(it.piece.style).name} · ${pr.material.name}</span>
        <span class="tiny"><i class="dot" style="background:${it.piece.color}"></i>${[isTop(it.piece.garment) ? LBL[it.piece.sleeve] : (it.piece.garment === 'pant' || it.piece.garment === 'jogger' ? LBL[it.piece.pantFit] : LBL[it.piece.length]), 'ajuste ' + it.piece.fit].filter(Boolean).join(' · ')}</span>
        <b class="cprice">${soles(pr.total)}</b></div><button class="icon rm" data-rm="${it.id}" title="Quitar">✕</button></div>
      <details><summary>¿Cómo se calcula este precio?</summary>
        <table class="otable">
          <tr><td>Tela: ${pr.meters} m × ${soles(FABRIC_PRICE[pr.material.key] || 30)}</td><td>${soles(pr.fabric)}</td></tr>
          <tr><td>Avíos (${pr.trims.map(t => t[0].toLowerCase()).join(', ')})</td><td>${soles(pr.trimCost)}</td></tr>
          <tr><td>Confección: ${pr.hours} h × ${soles(LABOR_RATE)}</td><td>${soles(pr.labor)}</td></tr>
          <tr><td>Patronaje a tu medida</td><td>${soles(pr.pattern)}</td></tr>
          <tr><td>Margen del taller (30 %)</td><td>${soles(pr.margin)}</td></tr>
          <tr><td>IGV (${IGV * 100} %)</td><td>${soles(pr.igv)}</td></tr>
          <tr><td><b>Precio final</b></td><td>${soles(pr.total)}</td></tr>
        </table>
        <div class="mkt"><b class="tiny">Análisis de mercado · ${GNAME(it.piece.garment)}</b>
          ${[['Producción en serie (Gamarra)', pr.market.serie], ['Tienda por departamento', pr.market.tienda], ['Hecho a medida (sastrería)', pr.market.medida]].map(([l, [a, b]]) => `<div class="mrow"><span>${l}</span><span>${soles(a)} – ${soles(b)}</span></div>`).join('')}
          ${marketBar(pr)}
          <p class="tiny muted">Tu prenda está ${pr.position}. Pagas un poco más que en una tienda, pero compras una sola prenda que te queda a la primera.</p>
        </div>
      </details>
    </div>`).join('')}
    <div class="card"><h3>Entrega</h3><div class="chips" id="shipChips">${Object.entries(SHIPPING).map(([k, [l, v]]) => `<button class="chip${ship === k ? ' on' : ''}" data-v="${k}">${l}${v ? ' · ' + soles(v) : ' · gratis'}</button>`).join('')}</div></div>
    <div class="card"><table class="otable">
      <tr><td>Subtotal (${T.items.length} ${T.items.length === 1 ? 'prenda' : 'prendas'}, IGV incluido)</td><td>${soles(T.sub)}</td></tr>
      <tr><td>${SHIPPING[ship][0]}</td><td>${T.sh ? soles(T.sh) : 'Gratis'}</td></tr>
      <tr class="tot"><td>Total</td><td>${soles(T.total)}</td></tr></table>
      <p class="tiny muted">Precios estimados con costos referenciales de tela, avíos y mano de obra en Perú. El taller confirma el precio final antes de cobrar.</p></div>
    <button class="btn primary" id="buyBtn">Comprar · ${soles(T.total)}</button>
    <details class="card src"><summary class="tiny">Fuentes del análisis de mercado</summary><ul class="tiny">${MARKET_SOURCES.map(([t, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${t}</a></li>`).join('')}</ul></details>
    ${S.orders.length ? ordersHtml() : ''}`;
  $$('#cartBody [data-rm]').forEach(b => b.onclick = () => { S.cart = S.cart.filter(x => x.id !== b.dataset.rm); save(); renderCart(); });
  chipGroup($('#shipChips'), { value: ship, onChange: v => { ship = v; renderCart(); } });
  $('#buyBtn').onclick = checkout;
}
function marketBar(pr) {
  const lo = pr.market.serie[0], hi = Math.max(pr.market.medida[1], pr.total) * 1.05, pc = (v) => ((v - lo) / (hi - lo) * 100).toFixed(1);
  const seg = (r, c) => `<i style="left:${pc(r[0])}%;width:${(pc(r[1]) - pc(r[0])).toFixed(1)}%;background:${c}"></i>`;
  return `<div class="mbar">${seg(pr.market.serie, '#3a3a40')}${seg(pr.market.tienda, '#6e6e75')}${seg(pr.market.medida, '#b8b8bd')}<b style="left:${pc(pr.total)}%"></b></div>
    <div class="mleg tiny"><span><i style="background:#3a3a40"></i>Serie</span><span><i style="background:#6e6e75"></i>Tienda</span><span><i style="background:#b8b8bd"></i>A medida</span><span><i class="you"></i>Tu prenda</span></div>`;
}
function ordersHtml() {
  return `<div class="card"><h3>Mis pedidos</h3>${S.orders.slice().reverse().filter(o => o.code).map(o => `<div class="mrow"><span>${o.code} · ${new Date(o.date).toLocaleDateString('es-PE')}</span><span>${soles(o.total)}</span></div>`).join('') || '<p class="muted tiny">Aún no tienes pedidos.</p>'}</div>`;
}
function checkout() {
  const T = cartTotals();
  sheet(`<h2>Finalizar compra</h2>
    <label class="field"><span>Nombre</span><input id="ckName" type="text" value="${esc(S.name || '')}" autocomplete="name"></label>
    <label class="field"><span>Celular</span><input id="ckPhone" type="tel" inputmode="tel" placeholder="9XX XXX XXX" autocomplete="tel"></label>
    ${ship !== 'recojo' ? `<label class="field"><span>Dirección de entrega</span><input id="ckAddr" type="text" placeholder="Calle, número, distrito" autocomplete="street-address"></label>` : ''}
    <div class="field"><span>Forma de pago</span><div id="ckPay">${chips([['yape', 'Yape / Plin'], ['transfer', 'Transferencia'], ['card', 'Tarjeta (link de pago)'], ['cash', 'Efectivo al recoger']])}</div></div>
    <div class="card"><table class="otable"><tr class="tot"><td>Total a pagar</td><td>${soles(T.total)}</td></tr></table>
    <p class="tiny muted">Pagas el 50 % para iniciar la confección y el resto en la prueba final. El taller te confirmará el precio y te enviará los datos de pago por WhatsApp.</p></div>
    <button class="btn primary" id="ckOk">Confirmar pedido</button>`, (el) => {
    let pay = 'yape'; chipGroup(el.querySelector('#ckPay .chips'), { value: pay, onChange: v => pay = v });
    el.querySelector('#ckOk').onclick = () => {
      const name = el.querySelector('#ckName').value.trim(), phone = el.querySelector('#ckPhone').value.replace(/\D/g, ''), addr = el.querySelector('#ckAddr')?.value.trim() || '';
      if (!name) return toast('Escribe tu nombre');
      if (phone.length < 9) return toast('Escribe un celular válido');
      if (ship !== 'recojo' && !addr) return toast('Escribe la dirección de entrega');
      const code = 'UNK-' + Date.now().toString(36).toUpperCase().slice(-6);
      const payL = { yape: 'Yape / Plin', transfer: 'Transferencia', card: 'Tarjeta (link de pago)', cash: 'Efectivo al recoger' }[pay];
      const lines = T.items.map(({ it, pr }) => `- ${GNAME(it.piece.garment)} (${styleById(it.piece.style).name}, ${pr.material.name}, color ${it.piece.color}): ${soles(pr.total)}`).join('\n');
      const text = `PEDIDO ${code} · UNIK\nCliente: ${name} · ${phone}\nEntrega: ${SHIPPING[ship][0]}${addr ? ' · ' + addr : ''}\nPago: ${payL}\n\n${lines}\nEnvío: ${T.sh ? soles(T.sh) : 'gratis'}\nTOTAL: ${soles(T.total)}\n\n` + orderText(T.items.map(({ it }) => pieceInfo(it.piece)));
      S.orders.push({ code, date: new Date().toISOString(), total: T.total, text, name, phone, ship, pay });
      S.name = S.name || name; S.cart = []; save(); updateBadge();
      sheet(`<div class="center-card"><div class="big-ico">✓</div><h2>¡Pedido ${code} registrado!</h2>
        <p class="muted">Total ${soles(T.total)}. Envíalo al taller para que confirme el precio, coordine el pago y agende tu primera prueba.</p></div>
        <a class="btn primary" id="ckWa" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Enviar pedido por WhatsApp</a>
        <button class="btn ghost" id="ckCopy">Copiar pedido</button>
        <button class="btn ghost" id="ckClose">Listo</button>`, (e2) => {
        e2.querySelector('#ckCopy').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Pedido copiado'); } catch { } };
        e2.querySelector('#ckClose').onclick = () => { closeSheet(); renderCart(); };
      });
    };
  });
}
updateBadge();
function orderText(P) {
  let t = `FICHA DE CONFECCIÓN · UNIK\nCliente: ${S.name || '—'} · Postura: ${S.posture === 'seat' ? 'sentado/a' : 'de pie'}\n\nMEDIDAS DEL CUERPO\n` + M_LABELS.map(([k, l]) => `- ${l}: ${Math.round(S.m[k])} cm`).join('\n');
  P.forEach((x, i) => {
    t += `\n\n${i + 1}. ${GNAME(x.p.garment).toUpperCase()} (${styleById(x.p.style).name}) · ${x.det.join(', ')} · color ${x.p.color}\n` + x.specs.map(([k, v]) => `- ${k}: ${v}`).join('\n');
    t += `\nMaterial: ${x.mat.name} (${x.mat.comp})\n` + x.mat.extras.map(e => `- ${e}`).join('\n');
    if (x.adapt.length) t += '\nAdaptaciones:\n' + x.adapt.map(a => `- ${a}`).join('\n');
  });
  if (S.design.notes) t += `\n\nDetalles: ${S.design.notes}`;
  t += '\n\nCantidad: 1 unidad por prenda. Medidas estimadas por escaneo 3D: confirmar con cinta métrica.';
  return t;
}
function buildPrint(P, snap) {
  $('#print').innerHTML = `<img class="logo" src="logo.png"><h1>Ficha de confección</h1><img class="snap" src="${snap}">
    <p>Cliente: <b>${esc(S.name || '—')}</b> · Postura de uso: ${S.posture === 'seat' ? 'sentado/a' : 'de pie'} · Fecha: ${new Date().toLocaleDateString('es-PE')}</p>
    <h2>Medidas del cuerpo</h2><table>${M_LABELS.map(([k, l]) => `<tr><td>${l}</td><td>${Math.round(S.m[k])} cm</td></tr>`).join('')}</table>
    ${P.map((x, i) => `<h2>${i + 1}. ${GNAME(x.p.garment)} · ${styleById(x.p.style).name} · ${x.det.join(', ')} · color ${x.p.color}</h2>
      <table>${x.specs.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
      <p><b>Material:</b> ${x.mat.name} — ${x.mat.comp}</p><ul>${x.mat.extras.map(e => `<li>${e}</li>`).join('')}</ul>
      ${x.adapt.length ? `<p><b>Adaptaciones</b></p><ul>${x.adapt.map(a => `<li>${a}</li>`).join('')}</ul>` : ''}`).join('')}
    ${S.design.notes ? `<p><b>Detalles:</b> ${esc(S.design.notes)}</p>` : ''}
    <p style="font-size:11px">Cantidad: 1 unidad por prenda. Medidas estimadas por escaneo 3D (±3 cm): confirmar con cinta métrica en la primera prueba.</p>`;
}

// exponer para pruebas
window.__unik = { S, show, selectLook, STYLES, processScan, genThumbs, checkout, snap: (a) => getViewer().snapshot(600, 900, a) };

// Unik · Medidas, silueta, recomendaciones y materiales
// Lenguaje siempre positivo: describimos prendas y efectos visuales, nunca juzgamos el cuerpo.

export const ellipseC = (w, d) => { const a = w / 2, b = d / 2; return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); };
const r1 = (v) => Math.round(v);

// Valores de referencia proporcionales a la estatura (si falta una medida)
export function defaults(H) {
  return {
    height: H, shoulderW: 0.245 * H, chestW: 0.19 * H, chestD: 0.14 * H, waistW: 0.165 * H, waistD: 0.12 * H,
    hipW: 0.205 * H, hipD: 0.145 * H, torsoLen: 0.29 * H, armLen: 0.33 * H, legLen: 0.47 * H,
  };
}

// Completa y valida medidas (cm). Si hay contornos (C) y no anchos, deriva anchos y viceversa.
export function completeMeasures(raw) {
  const H = Number(raw.height) || 165, d = defaults(H), m = { ...d };
  for (const k in raw) if (Number.isFinite(raw[k]) && raw[k] > 0) m[k] = raw[k];
  const ok = (v, lo, hi) => Number.isFinite(v) && v > lo * H && v < hi * H;
  for (const [k, lo, hi] of [['shoulderW', .17, .36], ['chestW', .12, .4], ['waistW', .1, .45], ['hipW', .13, .45], ['chestD', .08, .4], ['waistD', .07, .45], ['hipD', .09, .4], ['torsoLen', .2, .4], ['armLen', .22, .42], ['legLen', .3, .58]])
    if (!ok(m[k], lo, hi)) m[k] = d[k];
  // contornos dados a mano -> anchos/profundidades (relación típica ancho:prof)
  for (const [c, w, dd, ratio] of [['chestC', 'chestW', 'chestD', 0.74], ['waistC', 'waistW', 'waistD', 0.76], ['hipC', 'hipW', 'hipD', 0.72]]) {
    if (Number.isFinite(raw[c]) && raw[c] > 0 && !(Number.isFinite(raw[w]) && raw[w] > 0)) {
      const per = ellipseC(1, ratio); m[w] = raw[c] / per; m[dd] = m[w] * ratio;
    }
  }
  m.chestC = r1(ellipseC(m.chestW, m.chestD));
  m.waistC = r1(ellipseC(m.waistW, m.waistD));
  m.hipC = r1(ellipseC(m.hipW, m.hipD));
  for (const c of ['chestC', 'waistC', 'hipC']) if (Number.isFinite(raw[c]) && raw[c] > 0) m[c] = r1(raw[c]);
  return m;
}

export const M_LABELS = [
  ['height', 'Estatura'], ['shoulderW', 'Ancho de hombros'], ['chestC', 'Contorno de pecho'], ['waistC', 'Contorno de cintura'],
  ['hipC', 'Contorno de cadera'], ['torsoLen', 'Largo de torso'], ['armLen', 'Largo de brazo'], ['legLen', 'Largo de pierna'],
];

/* ---------- silueta ---------- */
export function silhouette(m) {
  const { chestC: c, waistC: w, hipC: h, shoulderW: s, hipW } = m;
  if (w >= h * 0.96 && w >= c * 0.94) return { id: 'O', name: 'Silueta con centro protagonista', tags: ['Volumen al centro', 'Líneas verticales'], desc: 'Tu volumen se concentra en el centro del cuerpo. Las prendas con caída vertical y escotes abiertos crean líneas largas, cómodas y muy estilizadas.' };
  if (w <= Math.min(c, h) * 0.78 && Math.abs(c - h) / h < 0.07) return { id: 'X', name: 'Silueta de cintura definida', tags: ['Hombros y caderas en equilibrio', 'Cintura marcada'], desc: 'Hombros y caderas están en equilibrio y tu cintura se marca. Las prendas que siguen esa línea natural resaltan tus proporciones.' };
  if (h > c * 1.05 || hipW > s * 1.08) return { id: 'A', name: 'Silueta de caderas protagonistas', tags: ['Caderas marcadas', 'Hombros finos'], desc: 'Tus caderas son la parte más amplia de tu silueta. Dar protagonismo a la parte superior y elegir faldas y pantalones con caída genera una línea muy armoniosa.' };
  if (c > h * 1.05 || s > hipW * 1.22) return { id: 'V', name: 'Silueta de hombros protagonistas', tags: ['Hombros marcados', 'Caderas finas'], desc: 'Tus hombros y espalda son tu rasgo más amplio. Los cortes limpios arriba y un poco de volumen abajo equilibran la silueta con naturalidad.' };
  return { id: 'H', name: 'Silueta recta', tags: ['Medidas parejas', 'Línea continua'], desc: 'Pecho, cintura y cadera tienen medidas parecidas. Puedes jugar con capas, cinturones o cortes que creen la forma que prefieras.' };
}

const SIL_TIPS = {
  O: {
    cortes: ['Prendas con caída vertical: camisas fluidas, blazers abiertos y vestidos línea A o imperio.', 'Pretinas suaves o elástico ancho, que acompañan sin presionar.', 'Capas abiertas (cárdigan, sobrecamisa) que forman líneas verticales.'],
    escote: 'Escote en V o cuello camisero abierto: alargan el torso y dan frescura.',
    largo: 'Prendas superiores a la altura de la cadera; pantalones rectos o de pierna ancha con largo completo.',
  },
  X: {
    cortes: ['Prendas que marquen la cintura: vestidos cruzados, blusas entalladas o pantalones de tiro alto.', 'Cinturones finos para resaltar tu cintura.', 'Telas con caída que acompañan tus curvas.'],
    escote: 'Escote en V, corazón o redondo amplio.',
    largo: 'Faldas a la rodilla o midi; pantalones de tiro alto.',
  },
  A: {
    cortes: ['Volumen o detalles arriba: mangas con textura, hombros estructurados, colores claros en la parte superior.', 'Faldas línea A y pantalones rectos o acampanados, con caída.', 'Tonos oscuros o lisos en la parte inferior para una línea continua.'],
    escote: 'Escote barco, cuadrado o cuello amplio: dan presencia a los hombros.',
    largo: 'Prendas superiores a la cintura o un poco más abajo; faldas midi.',
  },
  V: {
    cortes: ['Cortes limpios arriba, sin hombreras; mangas raglán.', 'Volumen o detalles abajo: pantalones de pierna ancha, faldas con vuelo o bolsillos.', 'Colores o estampados en la parte inferior.'],
    escote: 'Escote en V profundo o cuello redondo sencillo.',
    largo: 'Prendas superiores a la cadera; pantalones rectos o anchos.',
  },
  H: {
    cortes: ['Cinturones o pretinas que creen cintura, si lo deseas.', 'Capas: chaquetas cortas, chalecos, sobrecamisas.', 'Peplum, pinzas o drapeados para dar forma.'],
    escote: 'Casi todos te funcionan: prueba cuello alto, en V o asimétrico.',
    largo: 'Prendas cortas con tiro alto, o prendas largas con cinturón.',
  },
};

/* ---------- materiales ---------- */
export const MATERIALS = {
  pima: { name: 'Algodón pima peruano', comp: '100 % algodón pima · jersey 180 g/m²', look: 'algodon', why: 'Fibra extralarga: muy suave, transpirable y resistente al bolitado.', care: 'Lavar a 30 °C, secar a la sombra.', eco: 'Fibra natural local; elegir proveedores con certificación orgánica.' },
  pimaStretch: { name: 'Algodón pima con elastano', comp: '95 % algodón pima · 5 % elastano · 200 g/m²', look: 'algodon', why: 'Se adapta al movimiento y recupera su forma.', care: 'Lavar a 30 °C, sin secadora.', eco: 'Elastano en baja proporción para facilitar el reciclaje.' },
  organico: { name: 'Algodón orgánico', comp: '100 % algodón orgánico · popelina 120 g/m²', look: 'algodon', why: 'Fresco y liso, ideal para camisas y blusas.', care: 'Lavar a 30 °C, planchar tibio.', eco: 'Cultivo sin pesticidas sintéticos.' },
  lino: { name: 'Lino', comp: '100 % lino · 160 g/m²', look: 'lino', why: 'Muy fresco para el calor; con cada lavado se vuelve más suave.', care: 'Lavar a 30 °C; se arruga con facilidad.', eco: 'Requiere poca agua para su cultivo.' },
  tencel: { name: 'Tencel™ (lyocell)', comp: '100 % lyocell · 150 g/m²', look: 'satin', why: 'Caída fluida, tacto sedoso y muy suave con la piel.', care: 'Lavado delicado a 30 °C.', eco: 'Celulosa de madera en circuito cerrado de solventes.' },
  alpaca: { name: 'Lana de alpaca', comp: '70 % alpaca · 30 % algodón pima · punto', look: 'lana', why: 'Abriga sin pesar y no pica como otras lanas.', care: 'Lavar a mano en agua fría, secar en plano.', eco: 'Fibra andina renovable y biodegradable.' },
  denim: { name: 'Denim con elastano', comp: '98 % algodón · 2 % elastano · 12 oz', look: 'denim', why: 'Duradero y cómodo al sentarse.', care: 'Lavar al revés, en agua fría.', eco: 'Preferir denim de algodón reciclado o de bajo consumo de agua.' },
  gabardina: { name: 'Gabardina de algodón', comp: '97 % algodón · 3 % elastano · 240 g/m²', look: 'sastre', why: 'Estructura limpia para pantalones y faldas formales.', care: 'Lavar a 30 °C, planchar a temperatura media.', eco: 'Larga vida útil.' },
  merino: { name: 'Lana fría (merino)', comp: '100 % lana merino · tela de sastrería 230 g/m²', look: 'sastre', why: 'Tejido de sastrería que respira y casi no se arruga.', care: 'Limpieza en seco o lavado delicado.', eco: 'Natural y muy duradera.' },
  french: { name: 'French terry de algodón', comp: '90 % algodón · 10 % poliéster reciclado · 300 g/m²', look: 'algodon', why: 'Suave por dentro y con cuerpo: ideal para poleras y joggers.', care: 'Lavar a 30 °C.', eco: 'Incluye fibra reciclada.' },
  tecnico: { name: 'Tejido técnico reciclado', comp: '88 % poliéster reciclado · 12 % elastano · 160 g/m²', look: 'tecnico', why: 'Seca rápido y se estira para el deporte.', care: 'Lavar en frío, sin suavizante.', eco: 'Hecho con botellas recicladas; lavar con bolsa anti-microfibras.' },
  modal: { name: 'Modal', comp: '92 % modal · 8 % elastano · 190 g/m²', look: 'satin', why: 'Muy suave, fresco y sin costuras que molesten.', care: 'Lavado delicado.', eco: 'Celulosa de haya.' },
};

const GARMENTS = {
  polo: { name: 'Polo', zone: 'top' }, camisa: { name: 'Camisa', zone: 'top' }, blusa: { name: 'Blusa', zone: 'top' },
  hoodie: { name: 'Polera (hoodie)', zone: 'top' }, blazer: { name: 'Blazer', zone: 'top' }, dress: { name: 'Vestido', zone: 'top' },
  pant: { name: 'Pantalón', zone: 'bottom' }, jogger: { name: 'Jogger', zone: 'bottom' }, short: { name: 'Short', zone: 'bottom' }, skirt: { name: 'Falda', zone: 'bottom' },
};
export const GARMENT_LIST = Object.entries(GARMENTS).map(([id, g]) => ({ id, ...g }));

export function pickMaterial(d, needs) {
  const g = d.garment, st = d.style, cl = d.climate, pr = d.priority || [];
  const sens = needs.has('piel');
  let k;
  if (g === 'polo') k = st === 'deportivo' ? 'tecnico' : (d.fit === 'ceñido' || needs.has('movilidad')) ? 'pimaStretch' : 'pima';
  else if (g === 'camisa' || g === 'blusa') k = cl === 'calor' ? 'lino' : st === 'elegante' || sens ? 'tencel' : 'organico';
  else if (g === 'hoodie' || g === 'jogger') k = st === 'deportivo' ? 'tecnico' : cl === 'frio' ? 'alpaca' : 'french';
  else if (g === 'blazer') k = cl === 'calor' ? 'lino' : st === 'formal' || st === 'elegante' ? 'merino' : 'gabardina';
  else if (g === 'dress') k = cl === 'calor' ? 'lino' : cl === 'frio' ? 'modal' : 'tencel';
  else if (g === 'pant') k = st === 'formal' || st === 'elegante' ? (cl === 'frio' ? 'merino' : 'gabardina') : st === 'deportivo' ? 'tecnico' : 'denim';
  else if (g === 'short') k = st === 'deportivo' ? 'tecnico' : cl === 'calor' ? 'lino' : 'gabardina';
  else if (g === 'skirt') k = st === 'formal' ? 'gabardina' : cl === 'calor' ? 'lino' : 'tencel';
  if (sens && ['tecnico', 'denim', 'merino'].includes(k)) k = k === 'tecnico' ? 'modal' : k === 'denim' ? 'gabardina' : 'tencel';
  if (pr.includes('sostenible') && k === 'tecnico' && !sens) k = 'tecnico';
  const main = MATERIALS[k];
  // forro / avíos
  const extras = [];
  if (g === 'blazer') extras.push('Forro: 100 % cupro o viscosa (transpirable).');
  if (g === 'pant' || g === 'skirt' || g === 'short' || g === 'jogger') extras.push(needs.has('facil') || needs.has('movilidad') || needs.has('silla') ? 'Pretina: elástico ancho de 4 cm forrado.' : 'Pretina: entretela termoadhesiva ligera.');
  extras.push(sens ? 'Hilo: poliéster recubierto de algodón; costuras planas y etiqueta estampada (sin etiqueta de tela).' : 'Hilo: poliéster recubierto de algodón, resistente.');
  if (needs.has('facil') || needs.has('brazo')) extras.push('Cierres: imanes cosidos o botones con imán; velcro silencioso donde convenga.');
  else if (g === 'camisa' || g === 'blazer') extras.push('Botones: corozo o coco (naturales).');
  if (pr.includes('durabilidad')) extras.push('Refuerzos: costuras dobles en zonas de tensión.');
  return { key: k, ...main, extras };
}

/* ---------- recomendaciones ---------- */
export function recommendations(m, d, needs, limbs, posture) {
  const sil = silhouette(m), tips = SIL_TIPS[sil.id];
  const S = [];
  S.push({ icon: '✂', title: 'Cortes que te favorecen', items: tips.cortes });
  S.push({ icon: '◡', title: 'Escote y largo', items: [tips.escote, tips.largo] });
  // ajuste según elección
  const fitTxt = { 'ceñido': 'Elegiste un ajuste ceñido: usa tela con 3–5 % de elastano para moverte con libertad.', regular: 'Ajuste regular: deja unos 8–10 cm de holgura en el pecho para un calce cómodo y limpio.', holgado: 'Ajuste holgado: elige telas con buena caída (tencel, modal, lino) para que el volumen se vea intencional.' }[d.fit];
  const styleTxt = {
    minimal: 'Minimal: líneas limpias, sin estampados; colores neutros que combinan con todo tu armario.',
    casual: 'Casual: tejidos suaves y cortes relajados; añade un detalle (bolsillo, botones) para darle carácter.',
    formal: 'Formal: costuras rectas, pinzas y telas con cuerpo (gabardina, lana fría).',
    urbano: 'Urbano: volúmenes amplios, puños y bastas con elástico; tonos sobrios.',
    deportivo: 'Deportivo: tejidos técnicos, costuras planas y paneles que acompañan el movimiento.',
    elegante: 'Elegante: telas con caída y brillo suave (tencel, modal); acabados limpios.',
  }[d.style];
  S.push({ icon: '◇', title: 'Tu estilo y ajuste', items: [styleTxt, fitTxt].filter(Boolean) });
  // adaptaciones
  const A = [];
  if (posture === 'seat' || needs.has('silla')) A.push('Para estar sentado/a: tiro trasero más alto y delantero más bajo, sin bolsillos ni costuras gruesas atrás; bastas 3–5 cm más largas.', 'Casacas y blazers más cortos atrás para que no se arruguen al sentarse; puños ajustados para que las mangas no rocen las ruedas.');
  for (const k of ['la', 'ra']) {
    const s = limbs[k];
    if (s === 'none' || s === 'partial') { A.push(`Manga ${k === 'la' ? 'izquierda' : 'derecha'} a tu medida: puede ser más corta, con pinza o cerrada, como prefieras.`); }
    if (s === 'prosthesis') A.push(`Manga ${k === 'la' ? 'izquierda' : 'derecha'} con un poco más de holgura y refuerzo interno donde roza la prótesis.`);
  }
  if (['la', 'ra'].some(k => limbs[k] && limbs[k] !== 'full')) A.push('Cierres que se usan con una mano: imanes, cremalleras con tirador grande o botones imantados.');
  for (const k of ['ll', 'rl']) {
    const s = limbs[k];
    if (s === 'prosthesis') A.push(`Pierna ${k === 'll' ? 'izquierda' : 'derecha'} del pantalón con cierre lateral para colocar o ajustar la prótesis, y refuerzo antirroce por dentro.`);
    if (s === 'none' || s === 'partial') A.push(`Pierna ${k === 'll' ? 'izquierda' : 'derecha'} del pantalón ajustada a tu medida (se puede acortar, plegar o cerrar).`);
  }
  if (needs.has('movilidad') || needs.has('facil')) A.push('Fácil de poner: aberturas amplias, cintura elástica, cierres magnéticos y velcro silencioso.');
  if (needs.has('piel')) A.push('Piel sensible: costuras planas, sin etiquetas de tela y fibras suaves (algodón pima, tencel, modal).');
  if (needs.has('comodidad')) A.push('Máxima comodidad: pretina elástica ancha, refuerzo antirroce en la entrepierna y telas transpirables con 3–5 % de elastano.');
  if (A.length) S.push({ icon: '♿', title: 'Adaptaciones para ti', items: A });
  const mat = pickMaterial(d, needs);
  return { sil, sections: S, material: mat };
}

/* ---------- medidas de la prenda ---------- */
const EASE = { 'ceñido': { chest: 4, waist: 2, hip: 4 }, regular: { chest: 10, waist: 6, hip: 8 }, holgado: { chest: 18, waist: 14, hip: 14 } };
export function garmentSpecs(m, d, posture) {
  const e = EASE[d.fit] || EASE.regular, g = d.garment, H = m.height, rows = [];
  const add = (k, v) => rows.push([k, `${r1(v)} cm`]);
  const top = ['polo', 'camisa', 'blusa', 'hoodie', 'blazer', 'dress'].includes(g);
  if (top) {
    const ext = g === 'blazer' || g === 'hoodie' ? 4 : 0;
    add('Contorno de pecho', m.chestC + e.chest + ext);
    add('Contorno de cintura', m.waistC + e.waist + ext);
    if (g !== 'dress') add('Contorno de bajo (cadera)', m.hipC + e.hip + ext);
    add('Ancho de hombros', m.shoulderW + (d.fit === 'holgado' ? 4 : 1));
    const sl = { none: 0, short: 0.22 * H / 1.65 * 1, '3q': m.armLen * 0.75, long: m.armLen + 2 }[d.sleeve || 'short'];
    if (sl) add('Largo de manga', d.sleeve === 'short' ? 22 * H / 165 : sl);
    if (g === 'dress') {
      const L = { mini: 0.78, knee: 0.47, midi: 0.3, long: 0.08 }[d.length || 'midi'];
      add('Contorno de cadera', m.hipC + e.hip);
      add('Largo total (hombro a basta)', m.torsoLen + 0.06 * H + (m.legLen * (1 - L)) + (posture === 'seat' ? 0 : 0));
    } else {
      const L = { crop: 0.7, hip: 1.12, long: 1.3 }[d.length || 'hip'];
      add('Largo de cuerpo (hombro a basta)', m.torsoLen * L + 4 - (posture === 'seat' && d.length === 'long' ? 6 : 0));
    }
  } else {
    add('Contorno de cintura', m.waistC + (d.fit === 'holgado' ? 4 : 2));
    add('Contorno de cadera', m.hipC + e.hip);
    if (g === 'skirt') {
      const L = { mini: 0.22, knee: 0.5, midi: 0.68, long: 0.9 }[d.length || 'knee'];
      add('Largo (cintura a basta)', 0.06 * H + m.legLen * L + (posture === 'seat' ? 3 : 0));
    } else {
      const seat = posture === 'seat';
      add('Contorno de muslo', 0.32 * m.hipC + e.hip / 2);
      add('Tiro delantero', 0.155 * H + (d.fit === 'holgado' ? 2 : 0) - (seat ? 3 : 0));
      add('Tiro trasero', 0.205 * H + (seat ? 6 : 0));
      const len = g === 'short' ? 0.28 * m.legLen + 0.07 * H : m.legLen + 0.07 * H + (seat ? 4 : 0);
      add('Largo exterior (cintura a basta)', len);
      if (g !== 'short') add('Ancho de basta', { slim: 34, straight: 42, wide: 56 }[d.pantFit || 'straight'] * H / 165 / 2);
    }
  }
  return rows;
}

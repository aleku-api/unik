// Unik · Estimación de precio: materiales + confección a medida + comparación con el mercado (Perú, soles)
// Todos los valores son REFERENCIALES: el taller debe confirmarlos con sus cotizaciones.
import { pickMaterial } from './reco.js';

// Precio estimado por metro lineal de tela (S/, ancho ~1,50 m)
export const FABRIC_PRICE = {
  pima: 35, pimaStretch: 38, organico: 30, lino: 45, tencel: 40, alpaca: 90,
  denim: 28, gabardina: 25, merino: 110, french: 30, tecnico: 22, modal: 30,
};
// Metros base para una talla media (pecho ~92 cm, estatura ~165 cm) y horas de confección
const GARMENT = {
  polo: { m: 1.1, h: 1.5, trims: ['hilo', 'etiqueta'] },
  camisa: { m: 1.8, h: 3.5, trims: ['hilo', 'etiqueta', 'botones6', 'entretela'] },
  blusa: { m: 1.6, h: 3, trims: ['hilo', 'etiqueta', 'botones4'] },
  hoodie: { m: 2.0, h: 3, trims: ['hilo', 'etiqueta', 'cordon'] },
  blazer: { m: 2.2, h: 10, trims: ['hilo', 'etiqueta', 'botones4', 'entretela', 'forro', 'hombreras'] },
  dress: { m: 2.6, h: 5, trims: ['hilo', 'etiqueta', 'cierre'] },
  pant: { m: 1.4, h: 4, trims: ['hilo', 'etiqueta', 'cierre', 'boton', 'entretela'] },
  jogger: { m: 1.5, h: 2.5, trims: ['hilo', 'etiqueta', 'elastico', 'cordon'] },
  short: { m: 0.8, h: 2, trims: ['hilo', 'etiqueta', 'cierre', 'boton'] },
  skirt: { m: 1.2, h: 2.5, trims: ['hilo', 'etiqueta', 'cierre', 'boton'] },
};
const TRIM = {
  hilo: ['Hilo', 3], etiqueta: ['Etiqueta estampada', 2], botones6: ['Botones (6)', 6], botones4: ['Botones (4)', 4], boton: ['Botón', 1.5],
  entretela: ['Entretela', 5], forro: ['Forro (1,5 m)', 27], hombreras: ['Hombreras', 6], cierre: ['Cierre', 4], cordon: ['Cordón', 3],
  elastico: ['Elástico ancho', 4], imanes: ['Cierres magnéticos', 12], velcro: ['Velcro silencioso', 5],
};
export const LABOR_RATE = 18;      // S/ por hora de costura (referencial)
const PATTERN = 25;                // patronaje a medida por prenda
const MARGIN = 0.3;                // margen del taller
export const IGV = 0.18;           // impuesto general a las ventas (Perú)
export const SHIPPING = { recojo: ['Recojo en taller', 0], lima: ['Delivery Lima', 12], provincia: ['Envío a provincia', 20] };

// Referencias de mercado para prendas terminadas (S/): producción en serie, tienda por departamento y hecho a medida
export const MARKET = {
  polo: { serie: [14, 25], tienda: [40, 90], medida: [60, 120] },
  camisa: { serie: [30, 50], tienda: [100, 190], medida: [150, 320] },
  blusa: { serie: [19, 40], tienda: [70, 150], medida: [120, 260] },
  hoodie: { serie: [35, 60], tienda: [100, 200], medida: [150, 280] },
  blazer: { serie: [80, 150], tienda: [200, 450], medida: [450, 1200] },
  dress: { serie: [40, 80], tienda: [120, 300], medida: [220, 600] },
  pant: { serie: [25, 50], tienda: [90, 270], medida: [150, 350] },
  jogger: { serie: [25, 45], tienda: [70, 150], medida: [110, 200] },
  short: { serie: [20, 35], tienda: [50, 110], medida: [80, 160] },
  skirt: { serie: [28, 45], tienda: [70, 160], medida: [110, 260] },
};
export const MARKET_SOURCES = [
  ['Gestión: precios de Gamarra en la campaña escolar 2025 (blusa desde S/ 19, pantalón desde S/ 25, falda desde S/ 28)', 'https://gestion.pe/economia/campana-escolar-2025-gamarra-se-alista-y-amplia-oferta-con-telas-hipoalergenicas-precios-y-tendencias-emporio-comercial-noticia/'],
  ['Andina: Gamarra en invierno (casacas drill desde S/ 150)', 'https://andina.pe/agencia/noticia-gamarra-ya-vive-invierno-vitrinas-se-llenan-casacas-pijamas-frazadas-y-mas-1030827.aspx'],
  ['Falabella Perú: pantalones de sastre (S/ 90 a 270 aprox.)', 'https://www.falabella.com.pe/falabella-pe/shop/pantalon-de-sastre'],
  ['América TV: polos de jersey y pima (desde S/ 14)', 'https://www.americatv.com.pe/noticias/util-e-interesante/algodon-jersey-pima-y-reactivo-que-tipo-tela-polos-mejor-n482679'],
  ['Gestión: sastrería a medida en Lima', 'https://gestion.pe/tendencias/exigencia-traje-hecho-medida-negocio-dar-puntada-hilo-230055-noticia/'],
];

const r2 = (v) => Math.round(v * 100) / 100;
export const soles = (v) => 'S/ ' + v.toFixed(2);

// Calcula el precio de una pieza (diseño) para unas medidas, necesidades y postura
export function priceOf(piece, m, needs, posture) {
  const G = GARMENT[piece.garment] || GARMENT.polo;
  const mat = pickMaterial(piece, needs);
  // metros según talla: escala por contorno y estatura; holgado y largos suman tela
  const girth = ['pant', 'jogger', 'short', 'skirt'].includes(piece.garment) ? m.hipC / 96 : m.chestC / 92;
  const height = m.height / 165;
  let meters = G.m * (0.55 + 0.45 * girth) * (0.7 + 0.3 * height);
  if (piece.fit === 'holgado') meters *= 1.15;
  if (piece.sleeve === 'long') meters += 0.2; if (piece.sleeve === 'none') meters -= 0.15;
  if (piece.length === 'long' || piece.length === 'midi') meters += 0.3;
  if (piece.garment === 'pant' && piece.pantFit === 'wide') meters += 0.25;
  if (piece.pattern === 'cuadros' || piece.pattern === 'rayas') meters *= 1.1; // casar el diseño
  meters = Math.max(0.5, Math.ceil(meters * 10) / 10);
  const fabric = meters * (FABRIC_PRICE[mat.key] || 30);
  const trims = [...G.trims];
  if (needs.has('facil') || needs.has('brazo')) trims.push('imanes');
  if (needs.has('movilidad')) trims.push('velcro');
  if ((needs.has('comodidad') || needs.has('silla')) && ['pant', 'skirt', 'short'].includes(piece.garment)) trims.push('elastico');
  const trimList = trims.map(t => TRIM[t]);
  const trimCost = trimList.reduce((a, t) => a + t[1], 0);
  let hours = G.h;
  if (piece.fit === 'ceñido') hours += 0.5;
  const adapt = [...needs].filter(x => ['facil', 'movilidad', 'silla', 'piel', 'comodidad'].includes(x)).length + (posture === 'seat' ? 1 : 0);
  hours += adapt * 0.75;
  const labor = hours * LABOR_RATE;
  const cost = fabric + trimCost + labor + PATTERN;
  const base = cost * (1 + MARGIN);
  const total = Math.ceil(base * (1 + IGV));
  const mk = MARKET[piece.garment] || MARKET.polo;
  let position = 'dentro del rango de prendas hechas a medida';
  if (total < mk.medida[0]) position = 'por debajo del rango habitual de prendas a medida';
  if (total > mk.medida[1]) position = 'por encima del rango habitual: puedes bajar el precio eligiendo otra tela';
  return {
    material: mat, meters, fabric: r2(fabric), trims: trimList, trimCost: r2(trimCost), hours: r2(hours), labor: r2(labor),
    pattern: PATTERN, margin: r2(cost * MARGIN), igv: r2(total - base), total, market: mk, position,
  };
}

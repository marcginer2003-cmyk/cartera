// Formato, fechas, colores y ayudas de DOM

const fmtPct2 = new Intl.NumberFormat('es-ES', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const fmtPct1 = new Intl.NumberFormat('es-ES', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const fmtPctSinSigno = new Intl.NumberFormat('es-ES', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtNum2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtFechaCorta = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmtFechaMes = new Intl.DateTimeFormat('es-ES', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const fmtFechaDia = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const ND = 'n/d';

// Importes: formato español y lectura flexible (12.500 / 12500 / 12.500,50 / 12500.5)
const fmtImporteCache = {};
export function dinero(v, moneda = 'EUR', dec = 0) {
  const k = `${moneda}-${dec}`;
  fmtImporteCache[k] ??= new Intl.NumberFormat('es-ES', { style: 'currency', currency: moneda, minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: 'always' });
  return Number.isFinite(v) ? fmtImporteCache[k].format(v) : ND;
}
const fmtPrecioCache = {};
/** Precio de un título en su divisa, con más decimales cuanto más pequeño: 0,3146 €, 3,942 €, 441,60 $. */
export function precioActivo(v, moneda = 'EUR', dec = null) {
  if (!Number.isFinite(v)) return ND;
  const max = dec ?? (Math.abs(v) < 1 ? 4 : Math.abs(v) < 10 ? 3 : 2), min = dec ?? 2;
  const m = (moneda || 'EUR').toUpperCase();
  const k = `${m}-${min}-${max}`;
  fmtPrecioCache[k] ??= m === 'GBX' ? new Intl.NumberFormat('es-ES', { minimumFractionDigits: min, maximumFractionDigits: max })
    : new Intl.NumberFormat('es-ES', { style: 'currency', currency: m, currencyDisplay: 'narrowSymbol', minimumFractionDigits: min, maximumFractionDigits: max });
  return fmtPrecioCache[k].format(v) + (m === 'GBX' ? ' p' : '');
}
/** Etiqueta del eje de precios: los decimales justos para que dos marcas seguidas no digan lo mismo. */
export const precioEje = (v, paso, moneda) => precioActivo(v, moneda, Math.min(4, Math.max(0, -Math.floor(Math.log10(paso || 1) + 1e-9))));
/** Lo que ha cambiado un precio, con signo: +0,35 €. */
export const cambioPrecio = (d, ref, moneda) => {
  const t = precioActivo(Math.abs(d), moneda, Math.abs(ref) < 1 ? 4 : Math.abs(ref) < 10 ? 3 : 2);
  return `${/[1-9]/.test(t) ? (d > 0 ? '+' : '−') : ''}${t}`;
};
const fmtCifra0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
const fmtCifra2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
export const cifra = v => (v > 0 ? (Math.abs(v - Math.round(v)) < 0.005 ? fmtCifra0 : fmtCifra2).format(v) : '');
export function leerImporte(txt) {
  let s = String(txt ?? '').replace(/[^\d.,]/g, '');
  if (!s) return 0;
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const x = parseFloat(s);
  return x > 0 ? x : 0;
}
export const ok = v => v !== null && v !== undefined && Number.isFinite(v);

export const pct = (v, dec = 2) => ok(v) ? (dec === 1 ? fmtPct1 : fmtPct2).format(v) : ND;
export const pctSinSigno = v => ok(v) ? fmtPctSinSigno.format(v) : ND;
export const num = v => ok(v) ? fmtNum2.format(v) : ND;
export const fecha = t => fmtFechaCorta.format(new Date(t)).replace('.', '');
export const fechaMes = t => fmtFechaMes.format(new Date(t)).replace('.', '');
export const fechaDia = t => fmtFechaDia.format(new Date(t)).replace('.', '');
export const fechaIso = t => new Date(t).toISOString().slice(0, 10);
export const fechaDMA = t => { const d = new Date(t); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`; };
export const signo = v => !ok(v) || v === 0 ? '' : v > 0 ? 'sube' : 'baja';
export const DIA = 864e5;

export function deIso(s) {
  const [a, m, d] = s.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}
export function restarMeses(t, meses) {
  const d = new Date(t);
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - meses);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d.getTime();
}

// Búsqueda binaria: último índice con t[i] <= x (o -1)
export function ultimoHasta(t, x) {
  let lo = 0, hi = t.length - 1, r = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (t[m] <= x) { r = m; lo = m + 1; } else hi = m - 1;
  }
  return r;
}

// ── Colores ────────────────────────────────────────────────────────────────

export const CATS = ['Renta Variable', 'Mixto', 'Renta Fija', 'Acciones', 'Otros'];
export const CAT_CORTA = { 'Renta Variable': 'RV', 'Mixto': 'MX', 'Renta Fija': 'RF', 'Acciones': 'AC', 'Otros': 'OT' };
const CAT_VAR = { 'Renta Variable': '--cat-rv', 'Mixto': '--cat-mx', 'Renta Fija': '--cat-rf', 'Acciones': '--cat-ac', 'Otros': '--cat-ot' };

export const css = nombre => getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();

// Color de cada cartera (por su orden): el mismo en Todas las carteras y en los puntos de compra y venta
const PALETA_CARTERAS = ['--cat-rv', '--cat-ac', '--cat-mx', '--cat-rf'];
const MAS_CARTERAS = ['#D6336C', '#5856D6', '#A2845E', '#30B0C7', '#8E8E93'];
export function colorCartera(E, c) {
  const i = Math.max(0, (E.carteras || []).findIndex(x => x.id === (c?.id ?? c)));
  return i < PALETA_CARTERAS.length ? css(PALETA_CARTERAS[i]) : MAS_CARTERAS[(i - PALETA_CARTERAS.length) % MAS_CARTERAS.length];
}

/**
 * Compras y ventas de un activo en las carteras indicadas (todas si no se dice),
 * colocadas en el día del eje de precios en que ocurrieron (o el anterior con dato).
 */
// ajustar(movimientos): los pasa a títulos de ahora si hubo un split (aplicarSplits)
export function entradasYSalidas(E, id, carteras = E.carteras || [], ajustar = x => x) {
  const a = E.porId?.get(id);
  if (!a?.p) return [];
  const out = [];
  for (const c of carteras) {
    const color = colorCartera(E, c);
    for (const m of ajustar(c.movimientos || [])) {
      if (m.activo !== id || (m.tipo !== 'compra' && m.tipo !== 'venta')) continue;
      const dia = deIso(m.fecha);
      let i = ultimoHasta(E.t, dia);
      while (i > 0 && !(a.p[i] > 0)) i--;
      if (i < 0 || !(a.p[i] > 0)) continue;
      out.push({ i, t: E.t[i], fecha: dia, cartera: c, color, tipo: m.tipo, titulos: +m.titulos || 0, precio: +m.precio || 0, moneda: m.moneda_precio || a.moneda, importe: +m.importe || 0 });
    }
  }
  return out.sort((x, y) => x.t - y.t);
}
export const colorCat = cat => css(CAT_VAR[cat] || '--cat-ot');
export const esOscuro = () => getComputedStyle(document.documentElement).colorScheme === 'dark';

function hexARgb(h) {
  h = h.replace('#', '');
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
function rgbAHex(r) { return '#' + r.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join(''); }
export function mezclar(hex, otro, t) {
  const a = hexARgb(hex), b = hexARgb(otro);
  return rgbAHex(a.map((v, i) => v + (b[i] - v) * t));
}

// Tono propio de cada activo dentro del color de su categoría
export function tonoActivo(base, i, n) {
  if (n <= 1) return base;
  const oscuro = esOscuro();
  // reparte entre algo más oscuro y algo más claro que la base
  const x = i / (n - 1);                    // 0..1
  const t = -0.38 + x * 0.80;               // -0.38..0.42
  if (t < 0) return mezclar(base, oscuro ? '#0c0c0e' : '#0a0a14', -t);
  return mezclar(base, oscuro ? '#ffffff' : '#ffffff', t * (oscuro ? 0.85 : 1));
}

// Colores para ver muchas líneas a la vez (evolución): ocho tonos bien distintos entre sí,
// también con daltonismo, en este orden. Del noveno al decimosexto, los mismos en discontinuo.
const LINEAS_CLARO = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const LINEAS_OSCURO = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
export function colorLinea(k) {
  const p = esOscuro() ? LINEAS_OSCURO : LINEAS_CLARO;
  return { color: p[k % 8], discontinua: Math.floor(k / 8) % 2 === 1 };
}
/** Fondo para la muestrita de una línea en leyendas y tablas (rayada si es discontinua). */
export const fondoClave = (color, discontinua = false) =>
  (discontinua ? `repeating-linear-gradient(90deg, ${color} 0 5px, transparent 5px 8px)` : color);

// Tinte de fondo para celdas: v en [-1, 1]
export function tinte(v) {
  if (!ok(v) || Math.abs(v) < 0.02) return '';
  const a = Math.min(Math.abs(v), 1) * (esOscuro() ? 0.36 : 0.30);
  const rgb = v > 0 ? css('--sube-tinte') : css('--baja-tinte');
  return `rgba(${rgb}, ${a.toFixed(3)})`;
}

// ── DOM ────────────────────────────────────────────────────────────────────

export function el(tag, props = {}, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;   // solo con marcado propio, nunca con nombres
    else if (k in n && typeof v !== 'string') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat()) {
    if (h === null || h === undefined || h === false) continue;
    n.append(h instanceof Node ? h : document.createTextNode(String(h)));
  }
  return n;
}
export const vaciar = n => { while (n.firstChild) n.firstChild.remove(); return n; };
// append que ignora null/false (append(null) escribiría «null»)
export const poner = (n, ...hijos) => { n.append(...hijos.flat().filter(h => h !== null && h !== undefined && h !== false)); return n; };

export function debounce(fn, ms = 150) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function guardarLocal(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }
export function leerLocal(k, def) {
  try { const v = localStorage.getItem(k); return v === null ? def : JSON.parse(v); } catch (e) { return def; }
}

// Iconos de línea al estilo SF Symbols
const P = {
  resumen: '<path d="M4 19V10M10 19V5M16 19v-7M22 19H2" />',
  cartera: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6.4 6.4"/>',
  activos: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  evolucion: '<path d="M3 17l5-6 4 3 5-7 4 4"/><path d="M3 21h18"/>',
  correl: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  optim: '<path d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  actualizar: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  buscar: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  papelera: '<path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  movimientos: '<path d="M7 4v16M7 4l-3.5 3.5M7 4l3.5 3.5M17 20V4M17 20l-3.5-3.5M17 20l3.5-3.5"/>',
  todas: '<rect x="3.5" y="4" width="17" height="5" rx="1.5"/><rect x="3.5" y="11" width="17" height="5" rx="1.5"/><path d="M6 20h12"/>',
  chevron: '<path d="M8 10l4 4 4-4"/>',
  atras: '<path d="M15 5l-7 7 7 7"/>',
  adelante: '<path d="M9 5l7 7-7 7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  presentar: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
  importar: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"/>',
  documento: '<path d="M7 3.5h7l4.5 4.5v11A1.5 1.5 0 0 1 17 20.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M14 3.5V8h4.5M8.5 12.5h7M8.5 16h5"/>',
  editar: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
};
export function icono(nombre) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = P[nombre] || '';
  return s;
}

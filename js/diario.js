// Lo ganado cada día, por cartera o sumando varias: el calendario. Lo usan el PC y el iPhone.
//
// Cada día cuenta lo que cambió el valor desde el cierre anterior, sin el dinero que entró o
// salió ese día:  ganancia = valor + salidas − (valor de ayer + entradas),  y el % es esa
// ganancia sobre (valor de ayer + entradas), el mismo cálculo que la rentabilidad de la cartera.
//
// Los fondos publican su valor liquidativo uno o dos días después. Mientras no llega, el fondo
// cuenta con su último valor y no mueve la cartera; cuando llega, lo que ganó se apunta al día
// al que pertenece. Por eso el último día o los dos últimos pueden estar «pendientes».
import { el, ok, pct, signo, css, DIA } from './util.js';
import { gananciaPeriodo } from './calc.js';

const RECIENTE = 10 * DIA;   // sin precio desde hace más: ese activo ya no publica, no está pendiente
const ESCALA = 0.015;        // un 1,5 % en un día ya colorea la celda del todo

// fondo de la celda: más intenso cuanto más se movió, sin tapar el color de la cifra
function tinte(v) {
  if (!ok(v) || Math.abs(v) < 0.03) return '';
  const rgb = v > 0 ? css('--sube-tinte') : css('--baja-tinte');
  return `rgba(${rgb}, ${(Math.min(Math.abs(v), 1) * 0.22).toFixed(3)})`;
}

const fmtCifra = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
const fmtMil = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const fmtMes = new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' });
const fmtDiaLargo = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const fmtDiaCorto = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const DIAS_SEMANA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

// el signo menos de verdad, como en los euros
export const pctD = (v, dec = 2) => (ok(v) ? pct(v, dec).replace('-', '−') : '');
const mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
export const nombreMes = (año, mes) => `${mayus(fmtMes.format(Date.UTC(año, mes, 15)))} ${año}`;
export const soloMes = mes => fmtMes.format(Date.UTC(2000, mes, 15));
export const diaLargo = t => mayus(fmtDiaLargo.format(t));
export const diaCorto = t => mayus(fmtDiaCorto.format(t).replace(/\./g, ''));
export const hoyMadrid = () => Date.parse(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }));
const diaSemana = t => (new Date(t).getUTCDay() + 6) % 7;   // lunes = 0

/** Euros sin decimales y con signo: «+1.234 €», «−56 €», «0 €»; desde 10.000, «+12,3 mil €». */
export function euros(v, { mil = true, simbolo = true } = {}) {
  if (!ok(v)) return '';
  const r = Math.round(v);
  const s = r > 0 ? '+' : r < 0 ? '−' : '';
  const a = Math.abs(r);
  const cifra = mil && a >= 10000 ? `${fmtMil.format(a / 1000)} mil` : fmtCifra.format(a);
  return `${s}${cifra}${simbolo ? ' €' : ''}`;
}
/** Para dar color: un cambio que se queda en 0 € o en 0,00 % no es ni verde ni rojo. */
export const signoDia = (g, r) => (ok(g) && Math.abs(g) >= 0.5 ? signo(g) : ok(r) && Math.abs(r) >= 5e-5 ? signo(r) : '');

function primerDesde(t, x) {
  let lo = 0, hi = t.length - 1, r = t.length;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (t[m] >= x) { r = m; hi = m - 1; } else lo = m + 1; }
  return r;
}

/**
 * Por cada día del eje: lo ganado (g), la base sobre la que se gana (b) y los activos que tenías
 * ese día y aún no tienen su precio (pend: Map día -> nombres). R es el resultado de carteraReal.
 */
export function diasDe(R, t) {
  if (!R) return null;
  const n = t.length;
  const g = new Float64Array(n).fill(NaN), b = new Float64Array(n).fill(NaN);
  for (let i = R.i0; i < n; i++) {
    const previo = i > 0 && R.valor[i - 1] > 0 ? R.valor[i - 1] : 0;
    const base = previo + R.entradas[i];
    const gan = R.valor[i] + R.salidas[i] - base;
    if (!ok(gan)) continue;
    if (base > 1e-6) { g[i] = gan; b[i] = base; }
    else if (Math.abs(gan) >= 0.005) { g[i] = gan; b[i] = 0; }
  }
  const pend = new Map();
  const fin = t[n - 1];
  for (const p of R.pos.values()) {
    const s = p.a?.p;
    if (!s) continue;
    let u = n - 1;
    while (u >= 0 && !(s[u] > 0)) u--;
    if (u < 0 || u === n - 1 || fin - t[u] > RECIENTE) continue;
    for (let i = u + 1; i < n; i++) {
      if (!(p.unidades[i] > 0)) continue;
      if (!pend.has(i)) pend.set(i, []);
      pend.get(i).push({ id: p.id, nombre: p.a.nombre || p.id });
    }
  }
  return { g, b, pend, R };
}

/** Un día, sumando las carteras de la lista ([{ c, d, color }]). null si ninguna tenía nada. */
export function dia(lista, i, t) {
  let g = 0, b = 0, hay = false;
  const por = [], pend = new Set();
  for (const x of lista) {
    const d = x.d;
    if (!d || !ok(d.g[i])) continue;
    hay = true;
    g += d.g[i]; b += d.b[i] || 0;
    const pc = (d.pend.get(i) || []).map(y => y.nombre);
    pc.forEach(nm => pend.add(nm));
    por.push({ ...x, g: d.g[i], r: d.b[i] > 0 ? d.g[i] / d.b[i] : NaN, valor: d.R.valor[i], pend: pc });
  }
  if (!hay) return null;
  return { i, t: t[i], g, b, r: b > 0 ? g / b : NaN, por, pend: [...pend] };
}

/** Suma de varios días: euros sumados y % encadenado (como la rentabilidad de la cartera). */
export function acumular(dias) {
  let g = 0, f = 1, hay = false, positivos = 0, mejor = null, peor = null;
  for (const x of dias) {
    if (!x) continue;
    hay = true;
    g += x.g;
    if (ok(x.r)) f *= 1 + x.r;
    if (x.g >= 0.5) positivos++;
    if (!mejor || x.g > mejor.g) mejor = x;
    if (!peor || x.g < peor.g) peor = x;
  }
  return hay ? { g, r: f - 1, n: dias.filter(Boolean).length, positivos, mejor, peor } : null;
}

/** Primer y último mes con datos para la lista: [{ año, mes }, { año, mes }]. */
export function mesesPosibles(lista, t) {
  let i0 = Infinity;
  for (const x of lista) if (x.d) i0 = Math.min(i0, x.d.R.i0);
  if (!Number.isFinite(i0) || !t.length) return null;
  const a = new Date(t[Math.min(i0, t.length - 1)]), b = new Date(Math.max(t[t.length - 1], hoyMadrid()));
  return [{ año: a.getUTCFullYear(), mes: a.getUTCMonth() }, { año: b.getUTCFullYear(), mes: b.getUTCMonth() }];
}

/**
 * Un mes en semanas para pintarlo. Las semanas empiezan en lunes; los días de los meses vecinos
 * que caen en esas semanas también se ven (más apagados), para que el día 1 tenga a su lado el
 * día de antes. Los fines de semana solo salen si ese mes hay datos en alguno.
 */
export function mesDe(lista, t, año, mes) {
  const desde = Date.UTC(año, mes, 1), hasta = Date.UTC(año, mes + 1, 1);
  let lunes = desde - diaSemana(desde) * DIA;
  const fin = hasta - DIA;
  const domingoFin = fin + (6 - diaSemana(fin)) * DIA;
  // los días del eje en ese tramo
  const porDia = new Map();
  for (let i = primerDesde(t, lunes); i < t.length && t[i] <= domingoFin; i++) {
    const x = dia(lista, i, t);
    if (x) porDia.set(t[i], x);
  }
  const conFinde = [...porDia.keys()].some(x => diaSemana(x) >= 5);
  const cols = conFinde ? 7 : 5;
  const semanas = [];
  for (; lunes <= fin; lunes += 7 * DIA) {
    const celdas = [];
    for (let k = 0; k < cols; k++) {
      const x = lunes + k * DIA;
      celdas.push({ t: x, fuera: x < desde || x >= hasta, dato: porDia.get(x) || null });
    }
    // una semana sin ningún día laborable de este mes (el 1 en sábado o domingo) sobra
    if (!celdas.some(c => !c.fuera)) continue;
    semanas.push({ lunes, celdas, total: acumular(celdas.map(c => c.dato)) });
  }
  const delMes = [...porDia.values()].filter(x => x.t >= desde && x.t < hasta);
  return { año, mes, desde, hasta, cols, semanas, dias: delMes, total: acumular(delMes) };
}

/**
 * Qué movió el día i: lo ganado por cada activo sumando las carteras de la lista, de más a
 * menos, y lo que queda (efectivo e intereses).
 */
export function aportaciones(lista, i) {
  const porId = new Map();
  let total = 0;
  for (const x of lista) {
    const d = x.d;
    if (!d || !ok(d.g[i]) || i < 1) continue;
    total += d.g[i];
    const gp = gananciaPeriodo(d.R, i - 1, i);
    for (const y of gp.porActivo) {
      if (!(y.fin > 0) && !(y.inicio > 0) && Math.abs(y.ganancia) < 0.005) continue;
      const k = y.p.id;
      const z = porId.get(k) || { id: k, a: y.p.a, nombre: y.p.a?.nombre || k, g: 0, valor: 0, pendiente: false };
      z.g += y.ganancia; z.valor += y.fin;
      if ((d.pend.get(i) || []).some(q => q.id === k)) z.pendiente = true;
      porId.set(k, z);
    }
  }
  // primero lo que más ha movido el día, suba o baje
  const filas = [...porId.values()].filter(z => Math.abs(z.g) >= 0.5 || z.pendiente)
    .sort((a, b) => Math.abs(b.g) - Math.abs(a.g) || a.pendiente - b.pendiente);
  const resto = total - [...porId.values()].reduce((s, z) => s + z.g, 0);
  return { filas, resto: Math.abs(resto) >= 0.5 ? resto : 0 };
}

/**
 * La rejilla del mes. M viene de mesDe. Opciones: semana (columna con el total de cada semana),
 * elegido (fecha marcada), alElegir(dato), hoy (fecha de hoy).
 */
export function rejillaMes(M, { semana = false, elegido = null, alElegir = null, hoy = hoyMadrid() } = {}) {
  const raiz = el('div', { class: `cal${semana ? ' con-semana' : ''}`, role: 'grid', 'aria-label': nombreMes(M.año, M.mes) });
  raiz.style.setProperty('--cols', String(M.cols));
  raiz.append(el('div', { class: 'cal-cab', role: 'row' },
    ...DIAS_SEMANA.slice(0, M.cols).map(d => el('span', { role: 'columnheader' }, d)),
    semana ? el('span', { role: 'columnheader', class: 'cal-cab-semana' }, 'Semana') : null));
  for (const s of M.semanas) {
    const fila = el('div', { class: 'cal-fila', role: 'row' });
    for (const c of s.celdas) fila.append(celda(c, { elegido, alElegir, hoy }));
    if (semana) {
      const tot = s.total;
      fila.append(el('div', { class: `cal-semana ${tot ? signoDia(tot.g, tot.r) : ''}`, role: 'gridcell' },
        tot ? [el('b', { class: 'num' }, euros(tot.g)), el('span', { class: 'num' }, pctD(tot.r))] : el('span', { class: 'apagado' }, '')));
    }
    raiz.append(fila);
  }
  return raiz;
}

function celda(c, { elegido, alElegir, hoy }) {
  const d = new Date(c.t).getUTCDate();
  const x = c.dato;
  const clases = ['cal-dia', c.fuera ? 'fuera' : '', c.t === hoy ? 'hoy' : '', c.t === elegido ? 'elegido' : ''];
  if (!x) {
    return el('div', { class: [...clases, 'vacio', c.t > hoy ? 'futuro' : ''].filter(Boolean).join(' '), role: 'gridcell' },
      el('span', { class: 'cal-num' }, String(d)));
  }
  const s = signoDia(x.g, x.r);
  const pend = x.pend.length > 0;
  if (pend) clases.push('pendiente');
  const etiqueta = `${diaLargo(x.t)}: ${euros(x.g)}, ${pctD(x.r)}${pend ? ', pendiente de algún fondo' : ''}`;
  return el('button', {
    class: [...clases, s].filter(Boolean).join(' '), type: 'button', role: 'gridcell', 'aria-label': etiqueta,
    style: (() => { const k = c.fuera ? '' : tinte(ok(x.r) ? x.r / ESCALA : 0); return k ? { backgroundImage: `linear-gradient(${k}, ${k})` } : null; })(),
    onclick: alElegir ? () => alElegir(x) : null,
  },
  el('span', { class: 'cal-num' }, String(d), pend ? el('i', { class: 'cal-pend', 'aria-hidden': 'true' }) : null),
  el('b', { class: 'num cal-euros' }, euros(x.g)),
  el('span', { class: 'num cal-pct' }, pctD(x.r)));
}

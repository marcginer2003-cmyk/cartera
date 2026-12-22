// Motor de cálculo: ventanas temporales, métricas, cartera y correlaciones
import { DIA, ultimoHasta, restarMeses, ok } from './util.js';

export const DIAS_ANUALES = 252;

export const PERIODOS = [
  { id: '1D', corto: '1D', largo: '1 día' },
  { id: '1S', corto: '1S', largo: '1 semana' },
  { id: '1M', corto: '1M', largo: '1 mes' },
  { id: '3M', corto: '3M', largo: '3 meses' },
  { id: '6M', corto: '6M', largo: '6 meses' },
  { id: 'YTD', corto: 'YTD', largo: 'En lo que va de año' },
  { id: '1A', corto: '1A', largo: '1 año' },
  { id: '3A', corto: '3A', largo: '3 años' },
  { id: '5A', corto: '5A', largo: '5 años' },
  { id: 'MAX', corto: 'Máx', largo: 'Todo el historial' },
];

/**
 * Ventana temporal sobre el eje común de fechas.
 *  desde  fecha objetivo del punto de partida (el cierre desde el que se mide)
 *  sIdx   último índice del eje con fecha <= desde
 *  eIdx   último índice con fecha <= hasta
 *  gIdx   primer índice que se dibuja en los gráficos
 */
export function calcularVentana(t, periodo, rango) {
  const n = t.length;
  if (!n) return null;
  let eIdx = n - 1;
  if (periodo === 'RANGO' && rango) eIdx = Math.max(1, ultimoHasta(t, rango.hasta));
  const hasta = t[eIdx];
  let desde;
  switch (periodo) {
    case '1D': desde = t[Math.max(0, eIdx - 1)]; break;
    case '1S': desde = hasta - 7 * DIA; break;
    case '1M': desde = restarMeses(hasta, 1); break;
    case '3M': desde = restarMeses(hasta, 3); break;
    case '6M': desde = restarMeses(hasta, 6); break;
    case 'YTD': desde = Date.UTC(new Date(hasta).getUTCFullYear() - 1, 11, 31); break;
    case '1A': desde = restarMeses(hasta, 12); break;
    case '3A': desde = restarMeses(hasta, 36); break;
    case '5A': desde = restarMeses(hasta, 60); break;
    case 'RANGO': desde = rango.desde; break;
    default: desde = t[0];
  }
  const sIdx = Math.max(0, ultimoHasta(t, desde));
  const gIdx = periodo === '1D' ? Math.max(0, ultimoHasta(t, hasta - 8 * DIA)) : sIdx;
  const dias = (hasta - desde) / DIA;
  return { id: periodo, desde: Math.max(desde, t[0]), hasta, sIdx, eIdx, gIdx, dias };
}

/**
 * Ventana de una cartera con movimientos: si su primera compra es posterior al
 * inicio del periodo, todo (ella y su referencia) se mide desde ese día, para
 * comparar lo mismo con lo mismo.
 */
export function ventanaReal(v, R, t) {
  if (!v || !R || v.id === '1D') return v;
  const ini = R.i0 > 0 ? R.i0 - 1 : 0;
  if (ini <= v.sIdx && v.id !== 'MAX') return v;
  if (v.id === 'MAX' && ini === 0) return v;
  return { ...v, id: v.id === 'MAX' ? 'DESDE' : v.id, sIdx: ini, gIdx: Math.max(v.gIdx, ini), desde: t[ini], dias: (v.hasta - t[ini]) / DIA, recortada: true };
}

// Índices de partida (b) y final (f) de un activo dentro de la ventana
export function extremos(p, v) {
  let f = v.eIdx;
  while (f >= 0 && !(p[f] > 0)) f--;
  if (f < 0) return null;
  let b, parcial = false;
  if (v.id === '1D') {
    b = f - 1;
    while (b >= 0 && !(p[b] > 0)) b--;
    if (b < 0) return null;
  } else if (v.id === 'MAX') {
    b = 0;
    while (b < f && !(p[b] > 0)) b++;
  } else {
    b = v.sIdx;
    while (b >= 0 && !(p[b] > 0)) b--;
    if (b < 0) {
      b = v.sIdx;
      while (b < f && !(p[b] > 0)) b++;
      parcial = true;
    }
  }
  if (b >= f) return null;
  return { b, f, parcial };
}

const VACIO = { rent: null, anual: null, vol: null, mdd: null, sharpe: null, mejor: null, peor: null };

export function metricas(p, t, v, rf = 0) {
  if (!p) return { ...VACIO, sinDatos: true };
  const ex = extremos(p, v);
  if (!ex) return { ...VACIO, sinDatos: true };
  const { b, f, parcial } = ex;

  let prev = p[b], pico = p[b], mdd = 0, suma = 0, suma2 = 0, n = 0;
  let mejor = -Infinity, peor = Infinity;
  for (let i = b + 1; i <= f; i++) {
    const x = p[i];
    if (!(x > 0)) continue;
    const r = x / prev - 1;
    suma += r; suma2 += r * r; n++;
    if (r > mejor) mejor = r;
    if (r < peor) peor = r;
    prev = x;
    if (x > pico) pico = x;
    const dd = x / pico - 1;
    if (dd < mdd) mdd = dd;
  }
  const rent = p[f] / p[b] - 1;
  const dias = (t[f] - t[b]) / DIA;
  const media = n ? suma / n : 0;
  const varianza = n > 1 ? (suma2 - n * media * media) / (n - 1) : 0;
  const sd = Math.sqrt(Math.max(varianza, 0));

  return {
    rent,
    anual: dias >= 360 && rent > -1 ? Math.pow(1 + rent, 365.25 / dias) - 1 : null,
    vol: n >= 5 ? sd * Math.sqrt(DIAS_ANUALES) : null,
    sharpe: n >= 20 && sd > 0 ? (media - rf / DIAS_ANUALES) / sd * Math.sqrt(DIAS_ANUALES) : null,
    mdd: n >= 1 ? mdd : null,
    mejor: n >= 2 ? mejor : null,
    peor: n >= 2 ? peor : null,
    desde: t[b], hasta: t[f], parcial, n,
    desfasado: v.hasta - t[f] > 6 * DIA,
  };
}

/**
 * Cartera con pesos constantes y rebalanceo diario (igual que el script).
 * Si un activo aún no tenía datos, su peso se reparte entre los demás ese día.
 */
export function serieCartera(activos, pesos, n) {
  const lista = activos.filter(a => a.p && pesos[a.id] > 0);
  if (!lista.length) return null;
  const w = lista.map(a => pesos[a.id]);
  const ultimo = new Float64Array(lista.length).fill(NaN);
  const out = new Float64Array(n).fill(NaN);
  let nivel = NaN;
  for (let i = 0; i < n; i++) {
    let sw = 0, sr = 0, hay = false;
    for (let k = 0; k < lista.length; k++) {
      const x = lista[k].p[i];
      if (x > 0) {
        hay = true;
        if (ultimo[k] > 0) { sw += w[k]; sr += w[k] * (x / ultimo[k] - 1); }
        ultimo[k] = x;
      } else if (ultimo[k] > 0) {
        sw += w[k];   // sin precio ese día: rentabilidad 0
      }
    }
    if (Number.isNaN(nivel)) { if (hay) nivel = 100; }
    else if (sw > 0) nivel *= 1 + sr / sw;
    // un día sin ningún precio nuevo de tus activos no cuenta como observación
    out[i] = hay ? nivel : NaN;
  }
  return out;
}

// Serie re-escalada a 100 en el punto de partida de la ventana, para gráficos
export function serieBase100(p, t, v, modo = 'base') {
  const ex = extremos(p, v);
  if (!ex) return null;
  const { b, f } = ex;
  const base = p[b];
  const datos = [];
  let ult = NaN, pico = -Infinity;
  const ini = Math.min(v.gIdx, b);
  for (let i = ini; i <= v.eIdx; i++) {
    if (p[i] > 0) ult = p[i];
    if (!(ult > 0) || i > f) continue;
    if (i < b && v.id !== '1D') continue;
    const nivel = 100 * ult / base;
    if (modo === 'caida') {
      if (i >= b) pico = Math.max(pico, nivel);
      datos.push([t[i], i >= b ? 100 * (nivel / pico - 1) : null]);
    } else {
      datos.push([t[i], nivel]);
    }
  }
  return datos;
}

// ── Correlaciones ──────────────────────────────────────────────────────────

const semana = ts => Math.floor((ts + 3 * DIA) / (7 * DIA));

export function correlaciones(lista, t, v, frecuencia = 'diaria') {
  // índices de muestreo
  let idx = [];
  for (let i = v.sIdx; i <= v.eIdx; i++) idx.push(i);
  if (frecuencia === 'semanal') {
    const porSemana = new Map();
    for (const i of idx) porSemana.set(semana(t[i]), i);
    idx = [...porSemana.values()];
  }
  const minObs = frecuencia === 'semanal' ? 8 : 15;

  // rentabilidades por activo (con el último precio conocido)
  const R = lista.map(a => {
    const out = new Float64Array(Math.max(idx.length - 1, 0)).fill(NaN);
    if (!a.p) return out;
    let ult = NaN;
    for (let i = 0; i <= v.sIdx; i++) if (a.p[i] > 0) ult = a.p[i];
    let prev = NaN, j = 0;
    let cursor = v.sIdx;
    for (let k = 0; k < idx.length; k++) {
      const hasta = idx[k];
      for (let i = cursor + 1; i <= hasta; i++) if (a.p[i] > 0) ult = a.p[i];
      cursor = Math.max(cursor, hasta);
      const x = ult;
      if (k > 0) out[j++] = prev > 0 && x > 0 ? x / prev - 1 : NaN;
      prev = x;
    }
    return out;
  });

  const m = lista.length;
  const C = Array.from({ length: m }, () => new Array(m).fill(null));
  const N = Array.from({ length: m }, () => new Array(m).fill(0));
  for (let a = 0; a < m; a++) {
    for (let b = a; b < m; b++) {
      const x = R[a], y = R[b];
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (let k = 0; k < x.length; k++) {
        const u = x[k], w = y[k];
        if (Number.isNaN(u) || Number.isNaN(w)) continue;
        n++; sx += u; sy += w; sxx += u * u; syy += w * w; sxy += u * w;
      }
      let c = null;
      if (n >= minObs) {
        const cov = sxy - sx * sy / n;
        const vx = sxx - sx * sx / n, vy = syy - sy * sy / n;
        if (vx > 0 && vy > 0) c = Math.max(-1, Math.min(1, cov / Math.sqrt(vx * vy)));
      }
      if (a === b && n >= minObs) c = 1;
      C[a][b] = C[b][a] = c;
      N[a][b] = N[b][a] = n;
    }
  }
  return { C, N, obs: Math.max(idx.length - 1, 0), minObs };
}

export function promedioEntreCategorias(lista, C, cats) {
  const res = {};
  for (const c1 of cats) {
    res[c1] = {};
    for (const c2 of cats) {
      let s = 0, n = 0;
      for (let i = 0; i < lista.length; i++) {
        if (lista[i].categoria !== c1) continue;
        for (let j = 0; j < lista.length; j++) {
          if (lista[j].categoria !== c2 || i === j) continue;
          const v = C[i][j];
          if (ok(v)) { s += v; n++; }
        }
      }
      res[c1][c2] = n ? s / n : null;
    }
  }
  return res;
}

// Escala de color por categoría, como en el Excel
export function escalaColumna(valores, tipo) {
  const v = valores.filter(ok);
  if (v.length < 2) return () => 0;
  const min = Math.min(...v), max = Math.max(...v);
  if (tipo === 'simetrica') {
    const L = Math.max(Math.abs(min), Math.abs(max)) || 1;
    return x => ok(x) ? x / L : 0;
  }
  if (max === min) return () => 0;
  if (tipo === 'menor_mejor') return x => ok(x) ? (max - x) / (max - min) : 0;   // mínimo verde, máximo blanco
  if (tipo === 'mayor_mejor') return x => ok(x) ? (x - min) / (max - min) : 0;   // peor blanco, mejor verde
  return () => 0;
}

// ── Cartera real a partir de movimientos ───────────────────────────────────

/**
 * Factor para pasar el precio de un activo a euros en el día i.
 * divisas[m][i] = unidades de la moneda m por 1 euro (BCE). GBX son peniques.
 */
export function factorEuros(moneda, i, divisas) {
  const m = (moneda || 'EUR').toUpperCase();
  if (m === 'EUR') return 1;
  const base = m === 'GBX' ? 'GBP' : m;
  const serie = divisas?.[base];
  if (!serie) return NaN;
  let x = serie[i];
  if (!(x > 0)) { for (let k = i; k >= 0; k--) if (serie[k] > 0) { x = serie[k]; break; } }
  if (!(x > 0)) { for (let k = i; k < serie.length; k++) if (serie[k] > 0) { x = serie[k]; break; } }
  if (!(x > 0)) return NaN;
  return (m === 'GBX' ? 0.01 : 1) / x;
}

// ── Splits y contrasplits ────────────────────────────────────────────────────

/** Acciones nuevas por cada antigua: un contrasplit 1 por 25 da 0,04. */
export const factorSplit = m => (m?.nuevas > 0 && m?.antiguas > 0 ? m.nuevas / m.antiguas : 1);

const primerDiaDesde = (t, x) => { let lo = 0, hi = t.length - 1, r = t.length; while (lo <= hi) { const k = (lo + hi) >> 1; if (t[k] >= x) { r = k; hi = k - 1; } else lo = k + 1; } return r; };

/** ¿La serie salta justo ese día en la proporción del split? Entonces no está ajustada. */
function serieSinAjustar(p, t, fechaTxt, f) {
  if (!p || !t?.length || Math.abs(Math.log(f)) < Math.log(1.5)) return false;
  const i = primerDiaDesde(t, Date.parse(fechaTxt));
  let k0 = -1, k1 = -1;
  for (let k = i - 1; k >= Math.max(0, i - 10); k--) if (p[k] > 0) { k0 = k; break; }
  for (let k = i; k < Math.min(t.length, i + 10); k++) if (p[k] > 0) { k1 = k; break; }
  if (k0 < 0 || k1 < 0) return false;
  return Math.abs(Math.log((p[k1] / p[k0]) * f)) < Math.log(1.4);
}

/**
 * Morningstar da el histórico ya ajustado: antes del contrasplit 1 por 25 de Amper, el precio
 * aparece multiplicado por 25. Así que los títulos de las compras y ventas anteriores al split
 * se pasan a acciones de ahora (el importe no cambia). Si la serie de ese activo no estuviera
 * ajustada (salta justo ese día), el split se deja como movimiento y se aplica ese día.
 */
export function aplicarSplits(movs, porId, t) {
  const splits = (movs || []).filter(m => m.tipo === 'split' && factorSplit(m) !== 1);
  if (!splits.length) return (movs || []).filter(m => m.tipo !== 'split');
  let out = movs.filter(m => m.tipo !== 'split');
  const quedan = [];
  for (const s of splits) {
    const f = factorSplit(s);
    if (serieSinAjustar(porId?.get(s.activo)?.p, t, s.fecha, f)) { quedan.push(s); continue; }
    out = out.map(m => (m.activo === s.activo && m.fecha < s.fecha && (m.tipo === 'compra' || m.tipo === 'venta') && m.titulos > 0
      ? { ...m, titulos: m.titulos * f, precio: m.precio > 0 ? m.precio / f : m.precio } : m));
  }
  return out.concat(quedan);
}

const ordenMov = (a, b) => a.fecha.localeCompare(b.fecha) || (b.tipo === 'split') - (a.tipo === 'split');

/** Movimientos de dinero que no van con ningún activo. */
export const TIPOS_EFECTIVO = new Set(['ingreso', 'retirada', 'interes', 'ajuste']);
export const esEfectivo = m => TIPOS_EFECTIVO.has(m?.tipo);
// con efectivo, dentro de un día: primero entra dinero (ingresos, ventas, dividendos), luego se compra y al final se retira
// el saldo del banco (ajuste) va lo último: es como queda la cuenta al cerrar el día
const ORDEN_DIA = { ingreso: 0, split: 0, venta: 1, dividendo: 1, interes: 1, compra: 2, retirada: 3, ajuste: 9 };

const RAZONES = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100, 200];

/**
 * Operaciones cuyo precio por título es varias veces distinto del de Morningstar ese día.
 * Por activo devuelve una propuesta: un split o contrasplit sin apuntar (la proporción más
 * cercana a la mediana) o, si la serie de Morningstar casi no tiene datos, un ID que
 * seguramente es de otra cotización (tipo 'id').
 */
export function posiblesSplits(movs, porId, t, divisas) {
  if (!movs?.length || !t?.length) return [];
  const porActivo = new Map();
  for (const m of aplicarSplits(movs, porId, t)) {
    if ((m.tipo !== 'compra' && m.tipo !== 'venta') || !(m.titulos > 0) || !(m.importe > 0)) continue;
    const a = porId.get(m.activo);
    if (!a?.p) continue;
    const i = Math.min(primerDiaDesde(t, Date.parse(m.fecha) + 1) - 1, t.length - 1);
    let k = -1;
    for (let j = i; j >= Math.max(0, i - 7); j--) if (a.p[j] > 0) { k = j; break; }
    if (k < 0) continue;
    const fx = factorEuros(a.moneda, k, divisas);
    if (!(fx > 0)) continue;
    const mercado = a.p[k] * fx, pagado = m.importe / m.titulos, q = mercado / pagado;
    const e = porActivo.get(m.activo) || { activo: m.activo, a, malos: [], buenos: [] };
    if (Math.abs(Math.log(q)) > Math.log(1.6)) e.malos.push({ m, q, i, mercado, pagado });
    else if (Math.abs(Math.log(q)) < Math.log(1.3)) e.buenos.push(m);
    porActivo.set(m.activo, e);
  }
  const lista = [];
  for (const e of porActivo.values()) {
    if (!e.malos.length) continue;
    const qs = e.malos.map(x => Math.log(x.q)).sort((a, b) => a - b);
    const qMed = Math.exp(qs[qs.length >> 1]);
    let mejor = null;
    for (const x of RAZONES) {
      for (const [nuevas, antiguas, objetivo] of [[1, x, x], [x, 1, 1 / x]]) {
        const d = Math.abs(Math.log(qMed / objetivo));
        if (d < Math.log(1.25) && (!mejor || d < mejor.d)) mejor = { nuevas, antiguas, d };
      }
    }
    // ¿la serie tiene datos casi todos los días alrededor de esas operaciones?
    const iMax = Math.max(...e.malos.map(x => x.i));
    let con = 0, total = 0;
    for (let j = Math.max(0, iMax - 120); j <= iMax; j++) { total++; if (e.a.p[j] > 0) con++; }
    const escasa = total > 20 && con / total < 0.5;
    const ultima = e.malos.reduce((f, x) => (x.m.fecha > f ? x.m.fecha : f), e.malos[0].m.fecha);
    const despues = e.buenos.filter(m => m.fecha > ultima).map(m => m.fecha).sort();
    const ejemplo = e.malos[e.malos.length - 1];
    const base = { activo: e.activo, a: e.a, operaciones: e.malos.length, ultima, primeraBuena: despues[0] || null,
      mercado: ejemplo.mercado, pagado: ejemplo.pagado };
    if (mejor && !escasa) {
      const d = new Date(Date.parse(ultima) + 86400000);
      lista.push({ ...base, tipo: 'split', nuevas: mejor.nuevas, antiguas: mejor.antiguas, fecha: d.toISOString().slice(0, 10) });
    } else {
      lista.push({ ...base, tipo: 'id' });
    }
  }
  return lista;
}

/**
 * Rentabilidad ponderada en el tiempo (TWR) con los movimientos reales.
 * Las compras entran al principio del día y las ventas y dividendos salen al
 * final, así que la rentabilidad de cada día es
 *     r = (valor_hoy + ventas + dividendos) / (valor_ayer + compras) − 1
 * y las aportaciones o retiradas de dinero no la distorsionan.
 *
 * Con efectivo, la cartera tiene además una cuenta: las ventas, los dividendos y los
 * intereses dejan el dinero en ella y las compras lo gastan. Entonces el dinero que entra
 * o sale de fuera son los ingresos y las retiradas (y, si una compra no tiene efectivo
 * suficiente, lo que falta, que se da por ingresado ese día). El valor incluye el efectivo.
 * Todo se valora en euros; si falta el precio de mercado, se usa el de la última operación.
 */
export function carteraReal(movs, porId, t, divisas, { efectivo: conCaja = false } = {}) {
  const n = t.length;
  if (!movs?.length || !n) return null;
  const ordenados = aplicarSplits(movs, porId, t).filter(m => conCaja || !esEfectivo(m)).sort(ordenMov);
  if (!ordenados.length) return null;
  // cada movimiento va al primer día del eje que sea igual o posterior a su fecha
  const dia = f => { const x = Date.parse(f); let lo = 0, hi = n - 1, r = n - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (t[m] >= x) { r = m; hi = m - 1; } else lo = m + 1; } return r; };
  const porDia = new Map();
  for (const m of ordenados) { const i = dia(m.fecha); if (!porDia.has(i)) porDia.set(i, []); porDia.get(i).push(m); }
  const i0 = Math.min(...porDia.keys());

  const pos = new Map();   // id -> estado del activo
  const estado = id => {
    if (!pos.has(id)) {
      const a = porId.get(id);
      pos.set(id, { id, a, titulos: 0, coste: 0, realizado: 0, dividendos: 0, ultimoPrecioEur: NaN,
        unidades: new Float64Array(n), flujo: new Map(), avisos: [] });
    }
    return pos.get(id);
  };
  const precioEur = (p, i) => {
    const serie = p.a?.p;
    if (serie) {
      for (let k = i; k >= 0; k--) {
        if (serie[k] > 0) { const f = factorEuros(p.a.moneda, i, divisas); if (f > 0) return serie[k] * f; break; }
      }
    }
    return p.ultimoPrecioEur;
  };

  const indice = new Float64Array(n).fill(NaN);
  const valor = new Float64Array(n).fill(NaN);
  const neto = new Float64Array(n).fill(NaN);   // dinero aportado menos retirado (acumulado)
  const entradas = new Float64Array(n), salidas = new Float64Array(n);
  let nivel = 100, vPrevio = 0, acumNeto = 0;
  if (i0 > 0) { indice[i0 - 1] = 100; valor[i0 - 1] = 0; neto[i0 - 1] = 0; }
  const avisos = [];
  const caja = conCaja ? new Float64Array(n).fill(NaN) : null;
  let saldo = 0, implicito = 0, intereses = 0, ingresado = 0, retirado = 0, retenido = 0, ajustado = 0;
  if (conCaja && i0 > 0) caja[i0 - 1] = 0;
  // la retención de una venta o un dividendo nunca llega a la cuenta: sale hacia Hacienda ese día
  // (la rentabilidad sigue siendo antes de impuestos, como en los bancos)
  let S = 0;
  const retener = m => { const r = +m.retencion || 0; if (r > 0) { saldo -= r; S += r; retenido += r; } };

  for (let i = i0; i < n; i++) {
    let B = 0;
    S = 0;
    const delDia = porDia.get(i) || [];
    if (conCaja && delDia.length > 1) delDia.sort((a, b) => (ORDEN_DIA[a.tipo] ?? 1) - (ORDEN_DIA[b.tipo] ?? 1));
    for (const m of delDia) {
      if (esEfectivo(m)) {
        if (m.tipo === 'ajuste') {
          // el banco dice que ese día había m.importe: la diferencia entró o salió sin apuntar
          const d = m.importe - saldo;
          if (d > 0) { B += d; ajustado += d; } else if (d < 0) { S -= d; ajustado += d; }
          saldo = m.importe;
        } else if (m.tipo === 'ingreso') { saldo += m.importe; B += m.importe; ingresado += m.importe; }
        else if (m.tipo === 'interes') { saldo += m.importe; intereses += m.importe; retener(m); }
        else {
          // si se retira más de lo que hay, lo que falta entró antes sin apuntar (pasa con varios
          // bancos en una cartera: el efectivo de uno ha pagado compras del otro)
          const falta = Math.max(0, m.importe - Math.max(saldo, 0));
          if (falta > 5) avisos.push(`${m.fecha}: retiras ${m.importe.toFixed(2)} € pero en efectivo solo había ${Math.max(saldo, 0).toFixed(2)} €; cuento la diferencia como un ingreso de ese día`);
          if (falta > 0) { B += falta; implicito += falta; }
          saldo = Math.max(saldo, 0) + falta - m.importe; S += m.importe; retirado += m.importe;
        }
        continue;
      }
      const p = estado(m.activo);
      if (m.tipo === 'compra') {
        p.titulos += m.titulos; p.coste += m.importe;
        if (conCaja) {
          // se paga con el efectivo; si no llega, lo que falta entra de fuera ese día
          const falta = Math.max(0, m.importe - Math.max(saldo, 0));
          if (falta > 0) { B += falta; implicito += falta; }
          saldo = Math.max(saldo, 0) + falta - m.importe;
        } else B += m.importe;
        p.flujo.set(i, (p.flujo.get(i) || 0) + m.importe);
        if (m.titulos > 0) p.ultimoPrecioEur = m.importe / m.titulos;
      } else if (m.tipo === 'venta') {
        let tv = m.titulos;
        if (tv > p.titulos + 1e-9) { avisos.push(`${m.fecha}: vendes ${tv} títulos de ${p.a?.nombre || m.activo} pero solo había ${+p.titulos.toFixed(6)}`); tv = p.titulos; }
        const costeVendido = p.titulos > 0 ? p.coste * tv / p.titulos : 0;
        p.realizado += m.importe - costeVendido;
        p.coste -= costeVendido; p.titulos -= tv;
        if (p.titulos < 1e-9) { p.titulos = 0; p.coste = 0; }
        if (conCaja) { saldo += m.importe; retener(m); } else S += m.importe;
        p.flujo.set(i, (p.flujo.get(i) || 0) - m.importe);
        if (m.titulos > 0) p.ultimoPrecioEur = m.importe / m.titulos;
      } else if (m.tipo === 'dividendo') {
        p.dividendos += m.importe;
        if (conCaja) { saldo += m.importe; retener(m); } else S += m.importe;
        p.flujo.set(i, (p.flujo.get(i) || 0) - m.importe);
      } else if (m.tipo === 'split') {
        // solo llegan aquí si la serie de precios no está ajustada: se aplica ese día
        const f = factorSplit(m);
        p.titulos *= f;
        if (p.ultimoPrecioEur > 0) p.ultimoPrecioEur /= f;
      }
    }
    let V = 0;
    for (const p of pos.values()) {
      p.unidades[i] = p.titulos;
      if (p.titulos > 0) {
        const pe = precioEur(p, i);
        if (pe > 0) V += p.titulos * pe;
      }
    }
    if (conCaja) {
      if (Math.abs(saldo) < 0.005) saldo = 0;
      caja[i] = saldo;
      V += saldo;
    }
    const den = vPrevio + B;
    const r = den > 1e-9 ? (V + S) / den - 1 : 0;
    nivel *= 1 + r;
    acumNeto += B - S;
    indice[i] = nivel; valor[i] = V; neto[i] = acumNeto; entradas[i] = B; salidas[i] = S;
    vPrevio = V;
  }

  // activos sin divisa conocida
  for (const p of pos.values()) {
    if (p.a && p.a.moneda && p.a.moneda !== 'EUR' && !(factorEuros(p.a.moneda, n - 1, divisas) > 0)) {
      avisos.push(`Sin tipo de cambio ${p.a.moneda} para ${p.a.nombre}: se valora con el precio de tu última operación.`);
    }
    if (!p.a) avisos.push(`El activo ${p.id} ya no está en tu universo.`);
  }
  return { indice, valor, neto, entradas, salidas, pos, i0, avisos, precioEur,
    caja, efectivo: conCaja ? { implicito, intereses, ingresado, retirado, retenido, ajustado } : null };
}

/** Posiciones a final del día e (por defecto, el último). */
export function posiciones(R, e) {
  const lista = [];
  const efectivo = R.caja && R.caja[e] > 0 ? R.caja[e] : 0;
  let total = efectivo;
  for (const p of R.pos.values()) {
    const tit = p.unidades[e];
    const precio = tit > 0 ? R.precioEur(p, e) : NaN;
    const valor = tit > 0 && precio > 0 ? tit * precio : 0;
    total += valor;
    lista.push({ ...p, tit, precioEur: precio, valor });
  }
  for (const x of lista) {
    // coste medio a fecha e: se reconstruye con los movimientos hasta e
    x.peso = total > 0 ? x.valor / total : 0;
  }
  return { lista, total, efectivo, valores: total - efectivo, pesoEfectivo: total > 0 ? efectivo / total : 0 };
}

/** Coste y resultado de cada posición hasta el día e (precio medio ponderado). */
export function costesHasta(movs, e, t, porId = null) {
  const limite = t[e];
  const c = new Map();
  for (const m of aplicarSplits(movs, porId, t).sort(ordenMov)) {
    if (Date.parse(m.fecha) > limite) break;
    if (esEfectivo(m) || !m.activo) continue;
    const x = c.get(m.activo) || { titulos: 0, coste: 0, realizado: 0, dividendos: 0, comprado: 0 };
    if (m.tipo === 'compra') { x.titulos += m.titulos; x.coste += m.importe; x.comprado += m.importe; }
    else if (m.tipo === 'venta') {
      const tv = Math.min(m.titulos, x.titulos);
      const cv = x.titulos > 0 ? x.coste * tv / x.titulos : 0;
      x.realizado += m.importe - cv; x.coste -= cv; x.titulos -= tv;
      if (x.titulos < 1e-9) { x.titulos = 0; x.coste = 0; }
    } else if (m.tipo === 'dividendo') x.dividendos += m.importe;
    else if (m.tipo === 'split') x.titulos *= factorSplit(m);
    c.set(m.activo, x);
  }
  return c;
}

/** Ganancia en euros entre el cierre del día b y el del día e, total y por activo. */
export function gananciaPeriodo(R, b, e) {
  const vb = R.valor[b] > 0 ? R.valor[b] : 0, ve = R.valor[e] > 0 ? R.valor[e] : 0;
  let entra = 0, sale = 0;
  for (let i = b + 1; i <= e; i++) { entra += R.entradas[i]; sale += R.salidas[i]; }
  const porActivo = [];
  for (const p of R.pos.values()) {
    const v = i => { const tt = p.unidades[i]; if (!(tt > 0)) return 0; const pe = R.precioEur(p, i); return pe > 0 ? tt * pe : 0; };
    let f = 0;
    for (const [i, x] of p.flujo) if (i > b && i <= e) f += x;
    const g = v(e) - v(b) - f;
    if (Math.abs(g) > 1e-9 || v(e) > 0 || v(b) > 0) porActivo.push({ p, ganancia: g, inicio: v(b), fin: v(e) });
  }
  return { inicio: vb, fin: ve, entra, sale, ganancia: ve - vb - entra + sale, porActivo };
}

/**
 * Rentabilidad de cada mes y de cada año (como el calendario de Finect).
 * Cada mes va del último precio del mes anterior al último de ese mes; el primero, desde el
 * primer precio. Devuelve los años de más reciente a más antiguo.
 */
export function calendario(p, t) {
  if (!p || !t?.length) return [];
  const finMes = new Map();
  let primero = null;
  for (let i = 0; i < t.length; i++) {
    if (!(p[i] > 0)) continue;
    const d = new Date(t[i]);
    const k = d.getUTCFullYear() * 12 + d.getUTCMonth();
    finMes.set(k, p[i]);
    if (primero === null) primero = p[i];
  }
  const años = new Map();
  let previo = null;
  for (const k of [...finMes.keys()].sort((a, b) => a - b)) {
    const fin = finMes.get(k);
    const r = fin / (previo ?? primero) - 1;
    previo = fin;
    const y = Math.floor(k / 12);
    if (!años.has(y)) años.set(y, { año: y, meses: Array(12).fill(null), total: null });
    años.get(y).meses[k % 12] = r;
  }
  for (const x of años.values()) {
    let acum = null;
    for (const r of x.meses) if (r != null) acum = (acum ?? 1) * (1 + r);
    x.total = acum == null ? null : acum - 1;
  }
  return [...años.values()].sort((a, b) => b.año - a.año);
}

// ── Ratios frente a una referencia (como Finect) ────────────────────────────

/** Precios a cierre de cada viernes (el último dato de esa semana o anterior). */
function semanales(p, t, desde, hasta) {
  const out = [];
  let i = 0;
  // primer viernes en o después de «desde»
  const d0 = new Date(desde);
  let viernes = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate() + ((5 - d0.getUTCDay() + 7) % 7));
  let ultimo = NaN;
  while (i < t.length && t[i] < desde) { if (p[i] > 0) ultimo = p[i]; i++; }
  out.push({ t: desde, v: ultimo });
  for (; viernes <= hasta + 2 * 864e5; viernes += 7 * 864e5) {
    while (i < t.length && t[i] <= viernes) { if (p[i] > 0) ultimo = p[i]; i++; }
    out.push({ t: viernes, v: ultimo });
  }
  return out;
}

const media = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
function cov(a, b) { const ma = media(a), mb = media(b); let s = 0; for (let k = 0; k < a.length; k++) s += (a[k] - ma) * (b[k] - mb); return s / (a.length - 1); }

/**
 * Ratios de una serie p frente a otra q en los últimos «años» (1, 3 o 5).
 * Con rentabilidades semanales: así el desfase de un día de los fondos no los estropea.
 */
export function ratios(p, q, t, años, rf = 0, { desde = null, hasta = null } = {}) {
  if (!p || !t?.length) return null;
  const fin = hasta ?? t[t.length - 1];
  const d = new Date(fin);
  let inicio = Date.UTC(d.getUTCFullYear() - años, d.getUTCMonth(), d.getUTCDate());
  if (desde != null) { inicio = desde; años = Math.max((fin - desde) / (365.25 * 864e5), 1 / 52); }
  // tiene que haber datos desde el principio del periodo
  let primero = -1;
  for (let i = 0; i < t.length; i++) if (p[i] > 0) { primero = i; break; }
  if (primero < 0 || t[primero] > inicio + 10 * 864e5) return { sinHistoria: true };
  const sp = semanales(p, t, inicio, fin);
  const sq = q ? semanales(q, t, inicio, fin) : null;
  const rp = [], rq = [];
  for (let k = 1; k < sp.length; k++) {
    const a = sp[k].v / sp[k - 1].v - 1;
    const b = sq ? sq[k].v / sq[k - 1].v - 1 : 0;
    if (Number.isFinite(a) && (!sq || Number.isFinite(b))) { rp.push(a); rq.push(b); }
  }
  if (rp.length < (desde != null ? 8 : 20)) return { sinHistoria: true };
  // la rentabilidad, con los precios exactos de esas fechas (igual que «por periodos»)
  const valorEn = (serie, x) => { let v = null; for (let i = 0; i < t.length && t[i] <= x; i++) if (serie[i] > 0) v = serie[i]; return v; };
  const total = valorEn(p, fin) / valorEn(p, inicio) - 1;
  const anual = (1 + total) ** (1 / años) - 1;
  const vol = Math.sqrt(cov(rp, rp)) * Math.sqrt(52);
  // máxima caída con los datos diarios
  let max = -Infinity, mdd = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] < inicio || t[i] > fin || !(p[i] > 0)) continue;
    max = Math.max(max, p[i]);
    mdd = Math.min(mdd, p[i] / max - 1);
  }
  const out = { años, rent: años <= 1 ? total : anual, total, anual: años < 1 ? null : anual, vol, mdd,
    sharpe: vol > 0 ? ((años < 1 ? (1 + total) ** (1 / años) - 1 : anual) - rf) / vol : null, semanas: rp.length };
  if (!sq) return out;
  const rfS = (1 + rf) ** (1 / 52) - 1;
  const ep = rp.map(x => x - rfS), eq = rq.map(x => x - rfS);
  const varQ = cov(eq, eq);
  const beta = varQ > 0 ? cov(ep, eq) / varQ : null;
  const corr = varQ > 0 && cov(ep, ep) > 0 ? cov(rp, rq) / Math.sqrt(cov(rp, rp) * cov(rq, rq)) : null;
  const dif = rp.map((x, k) => x - rq[k]);
  const te = Math.sqrt(cov(dif, dif)) * Math.sqrt(52);
  const qTotal = valorEn(q, fin) / valorEn(q, inicio) - 1;
  const qAnual = (1 + qTotal) ** (1 / años) - 1;
  return { ...out,
    beta,
    alpha: beta == null ? null : (media(ep) - beta * media(eq)) * 52,
    r2: corr == null ? null : corr * corr,
    corr,
    te,
    ir: te > 0 ? ((años <= 1 ? total : anual) - (años <= 1 ? qTotal : qAnual)) / te : null,
    refRent: años <= 1 ? qTotal : qAnual };
}

/** Rentabilidad por periodos (año actual, 1, 2, 3, 5 y 10 años); de 2 años en adelante, anualizada. */
export function rentPorPeriodos(p, t) {
  if (!p || !t?.length) return [];
  const fin = t[t.length - 1], d = new Date(fin);
  let primero = -1;
  for (let i = 0; i < t.length; i++) if (p[i] > 0) { primero = i; break; }
  const valorEn = x => { let v = null; for (let i = 0; i < t.length && t[i] <= x; i++) if (p[i] > 0) v = p[i]; return v; };
  const vFin = valorEn(fin);
  const periodos = [['ytd', 'Año actual', Date.UTC(d.getUTCFullYear(), 0, 0), 0],
    ...[1, 2, 3, 5, 10].map(n => [`${n}a`, n === 1 ? 'Un año' : `${n} años`, Date.UTC(d.getUTCFullYear() - n, d.getUTCMonth(), d.getUTCDate()), n])];
  const out = periodos.map(([id, texto, desde, n]) => {
    if (primero < 0 || t[primero] > desde + 10 * 864e5) return { id, texto, r: null };
    const v0 = valorEn(desde);
    if (!v0 || !vFin) return { id, texto, r: null };
    const total = vFin / v0 - 1;
    return { id, texto, r: n > 1 ? (1 + total) ** (1 / n) - 1 : total, anualizada: n > 1 };
  });
  // desde el primer dato, acumulada (para carteras y fondos jóvenes)
  out.push({ id: 'inicio', texto: 'Desde el inicio', r: primero >= 0 && vFin ? vFin / p[primero] - 1 : null, desde: primero >= 0 ? t[primero] : null });
  return out;
}

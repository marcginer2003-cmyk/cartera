// Cotizaciones en directo encima de los precios de cierre. Lo usan la app del PC y la del iPhone.
//
// q = { t, cotizaciones: { código: { precio, moneda, fecha: 'AAAA-MM-DD', hora, abierto } },
//       divisas: { USD: 1.08, … } (unidades por euro), simbolos?: { id: código } }
//
// El precio del momento se pone en el día de su sesión. Si ese día aún no está en el eje
// (hoy, antes de que Morningstar publique el cierre), se añade: los fondos siguen con su
// último valor liquidativo y las acciones con el precio del momento.
import { deIso } from './util.js';

const CENTIMOS = { GBP: 'GBP', GBX: 'GBP', ZAC: 'ZAR', ILA: 'ILS' };

/** Unidades de la moneda m por euro: la del momento o la última conocida. */
function cambio(m, q, E) {
  if (m === 'EUR') return 1;
  const vivo = q.divisas?.[m];
  if (vivo > 0) return vivo;
  const s = E.divisas?.[m];
  if (s) for (let k = s.length - 1; k >= 0; k--) if (s[k] > 0) return s[k];
  return NaN;
}

/** Precio de Yahoo pasado a la moneda en la que guardamos la serie del activo. */
function enMonedaDelActivo(c, a, q, E) {
  let precio = +c.precio;
  let mq = String(c.moneda || 'EUR');
  if (mq === 'GBp' || mq === 'GBX') { precio /= 100; mq = 'GBP'; }
  else if (mq === 'ZAc') { precio /= 100; mq = 'ZAR'; }
  else if (mq === 'ILA') { precio /= 100; mq = 'ILS'; }
  mq = mq.toUpperCase();
  const ma = String(a.moneda || 'EUR').toUpperCase();
  const base = CENTIMOS[ma] || ma;
  const enEuros = mq === 'EUR' ? precio : precio / cambio(mq, q, E);
  let out = base === 'EUR' ? enEuros : enEuros * cambio(base, q, E);
  if (ma === 'GBX' || ma === 'ZAC' || ma === 'ILA') out *= 100;   // series en céntimos
  return out;
}

function alargar(E, dia, q) {
  E.t.push(dia);
  const n = E.t.length;
  for (const a of E.activos) {
    if (!a.p) continue;
    const p = new Float64Array(n).fill(NaN);
    p.set(a.p);
    a.p = p;
  }
  for (const [m, s] of Object.entries(E.divisas || {})) {
    const x = new Float64Array(n);
    x.set(s);
    x[n - 1] = q.divisas?.[m] > 0 ? q.divisas[m] : s[s.length - 1];
    E.divisas[m] = x;
  }
}

/**
 * Pone las cotizaciones en E (in situ). Devuelve { aplicadas, hora, abierto, descartadas }.
 * Se puede llamar cada vez que llegan precios nuevos: sobrescribe el día en directo.
 */
export function aplicarVivo(E, q) {
  const info = { aplicadas: 0, hora: 0, abierto: false, descartadas: [] };
  if (!q || !E.t?.length) return info;
  const cot = q.cotizaciones || {};
  // primero, el día más reciente de las sesiones que llegan (para añadirlo una sola vez)
  let ultimoDia = E.t[E.t.length - 1];
  for (const a of E.activos) {
    const c = cot[q.simbolos?.[a.id] ?? a.yahoo];
    if (a.p && c?.fecha && c.precio > 0) ultimoDia = Math.max(ultimoDia, deIso(c.fecha));
  }
  if (ultimoDia > E.t[E.t.length - 1]) alargar(E, ultimoDia, q);
  const n = E.t.length;

  for (const a of E.activos) {
    const sim = q.simbolos?.[a.id] ?? a.yahoo;
    const c = sim ? cot[sim] : null;
    if (!a.p || !c || !(c.precio > 0) || !c.fecha) continue;
    const dia = deIso(c.fecha);
    let i = n - 1;
    while (i >= 0 && E.t[i] > dia) i--;
    if (i < 0 || E.t[i] !== dia) continue;
    // nunca por detrás de lo que ya hay de ese activo
    let u = n - 1;
    while (u >= 0 && !(a.p[u] > 0)) u--;
    if (u > i) continue;
    const precio = enMonedaDelActivo(c, a, q, E);
    let previo = NaN;
    for (let k = i - 1; k >= 0; k--) if (a.p[k] > 0) { previo = a.p[k]; break; }
    // un código o una moneda equivocados dan saltos imposibles: mejor no usarlos
    if (!(precio > 0) || (previo > 0 && !(precio / previo > 0.6 && precio / previo < 1.6))) {
      info.descartadas.push(a.nombre || a.id);
      continue;
    }
    a.p[i] = precio;
    a.vivo = { hora: c.hora, abierto: !!c.abierto, simbolo: sim };
    info.aplicadas++;
    info.hora = Math.max(info.hora, c.hora || 0);
    info.abierto = info.abierto || !!c.abierto;
  }
  // tipos de cambio del momento en el último día
  if (info.aplicadas) for (const [m, x] of Object.entries(q.divisas || {})) if (E.divisas?.[m] && x > 0) E.divisas[m][n - 1] = x;
  return info;
}

/** Códigos de Yahoo y monedas que hacen falta pedir para estos activos. */
export function peticionVivo(activos) {
  const s = new Set(), fx = new Set(['USD', 'GBP']);
  for (const a of activos) {
    if (a.yahoo && a.p) s.add(a.yahoo);
    const m = String(a.moneda || 'EUR').toUpperCase();
    if (m !== 'EUR') fx.add(CENTIMOS[m] || m);
  }
  return { simbolos: [...s].sort(), monedas: [...fx].sort() };
}

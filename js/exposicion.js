// Costes (TER) y exposición real de una cartera: qué hay de verdad dentro de los fondos.
import { el, vaciar, pct, dinero, css, colorCat } from './util.js';
import { segmentado } from './componentes.js';

export const NOMBRES = {
  clases: { acciones: 'Acciones', bonos: 'Renta fija', liquidez: 'Liquidez', otros: 'Otros' },
  regiones: {
    norteamerica: 'Norteamérica', europa: 'Europa', reino_unido: 'Reino Unido', japon: 'Japón',
    asia_desarrollada: 'Asia desarrollada', asia_emergente: 'Asia emergente', australasia: 'Australia y N. Zelanda',
    latinoamerica: 'Latinoamérica', europa_emergente: 'Europa emergente', africa_oriente: 'África y Oriente Medio',
  },
  sectores: {
    tecnologia: 'Tecnología', financiero: 'Financiero', salud: 'Salud', industria: 'Industria',
    consumo_ciclico: 'Consumo cíclico', consumo_defensivo: 'Consumo defensivo', comunicaciones: 'Comunicaciones',
    energia: 'Energía', materiales: 'Materiales', servicios_publicos: 'Servicios públicos', inmobiliario: 'Inmobiliario',
  },
  renta_fija: { publica: 'Deuda pública', corporativa: 'Deuda de empresas', titulizada: 'Titulizaciones',
    municipal: 'Deuda municipal', liquidez: 'Liquidez', derivados: 'Derivados' },
  divisas: { USD: 'Dólar', EUR: 'Euro', GBP: 'Libra', JPY: 'Yen', EUR_OTRAS: 'Otras de Europa', EMERGENTES: 'Emergentes y otras' },
};

// Moneda aproximada de las acciones de cada región
const DIVISA_REGION = {
  norteamerica: 'USD', europa: 'EUR', reino_unido: 'GBP', japon: 'JPY', asia_desarrollada: 'EMERGENTES',
  asia_emergente: 'EMERGENTES', australasia: 'EMERGENTES', latinoamerica: 'EMERGENTES', europa_emergente: 'EMERGENTES',
  africa_oriente: 'EMERGENTES',
};
const CUBIERTO = /\b(hdg|hedged|cubiert[oa])\b|\(eurh|eurh\b|eur[- ]?hedged|hdg\)/i;
// sin datos de Morningstar: un reparto razonable según la categoría
const CLASE_CATEGORIA = { 'Renta Variable': { acciones: 100 }, 'Acciones': { acciones: 100 },
  'Renta Fija': { bonos: 100 }, 'Mixto': { acciones: 50, bonos: 50 }, 'Otros': { otros: 100 } };

const normalizar = o => {
  const t = Object.values(o || {}).reduce((s, x) => s + (x > 0 ? x : 0), 0);
  return t > 0 ? Object.fromEntries(Object.entries(o).filter(([, x]) => x > 0).map(([k, x]) => [k, x / t])) : null;
};
const sumar = (dest, o, w) => { for (const [k, x] of Object.entries(o)) dest[k] = (dest[k] || 0) + x * w; };

/** partes: [{ id, valor }] en euros; efectivo en euros. */
export function exposicion(E, partes, efectivo = 0) {
  const clases = {}, regiones = {}, sectores = {}, rentaFija = {}, divisas = {};
  let total = efectivo > 0 ? efectivo : 0, conDatos = 0, rv = 0, rvConRegion = 0, rvConSector = 0, rf = 0, rfConTipo = 0;
  if (efectivo > 0) { clases.liquidez = efectivo; divisas.EUR = efectivo; conDatos += efectivo; }
  for (const { id, valor } of partes) {
    if (!(valor > 0)) continue;
    total += valor;
    const a = E.porId.get(id);
    const f = a?.ficha || {};
    const esAccion = a?.tipo === 'stock';
    let cl = normalizar(f.clases) || (esAccion ? { acciones: 1 } : null);
    if (cl) conDatos += valor; else cl = normalizar(CLASE_CATEGORIA[a?.categoria] || { otros: 100 });
    sumar(clases, cl, valor);
    const enAcciones = valor * (cl.acciones || 0), enBonos = valor * (cl.bonos || 0);
    rv += enAcciones; rf += enBonos;
    // regiones y sectores de la parte en acciones
    const reg = esAccion ? (f.region ? { [f.region]: 1 } : null) : normalizar(f.regiones);
    if (reg && enAcciones > 0) { sumar(regiones, reg, enAcciones); rvConRegion += enAcciones; }
    const sec = esAccion ? (f.sector ? { [f.sector]: 1 } : null) : normalizar(f.sectores);
    if (sec && enAcciones > 0) { sumar(sectores, sec, enAcciones); rvConSector += enAcciones; }
    const tipoRf = normalizar(f.renta_fija);
    if (tipoRf && enBonos > 0) { sumar(rentaFija, tipoRf, enBonos); rfConTipo += enBonos; }
    // divisa aproximada
    const cubierto = CUBIERTO.test(a?.nombre || '');
    const moneda = (a?.moneda || 'EUR') === 'GBX' ? 'GBP' : (a?.moneda || 'EUR');
    if (esAccion) sumar(divisas, { [['USD', 'EUR', 'GBP', 'JPY'].includes(moneda) ? moneda : 'EMERGENTES']: 1 }, valor);
    else if (cubierto) sumar(divisas, { EUR: 1 }, valor);
    else {
      if (enAcciones > 0) {
        if (reg) { for (const [r, x] of Object.entries(reg)) sumar(divisas, { [DIVISA_REGION[r] || 'EMERGENTES']: x }, enAcciones); }
        else sumar(divisas, { [moneda === 'EUR' ? 'EUR' : moneda]: 1 }, enAcciones);
      }
      const resto = valor - enAcciones;
      if (resto > 0) sumar(divisas, { [['USD', 'EUR', 'GBP', 'JPY'].includes(moneda) ? moneda : 'EMERGENTES']: 1 }, resto);
    }
  }
  const en = (o, base) => Object.entries(o).map(([k, x]) => ({ k, w: base > 0 ? x / base : 0 })).filter(x => x.w > 0.0005).sort((a, b) => b.w - a.w);
  return {
    total,
    cobertura: total > 0 ? conDatos / total : 0,
    clases: en(clases, total),
    regiones: en(regiones, rvConRegion), coberturaRegiones: rv > 0 ? rvConRegion / rv : 0,
    sectores: en(sectores, rvConSector), coberturaSectores: rv > 0 ? rvConSector / rv : 0,
    rentaFija: en(rentaFija, rfConTipo), coberturaRentaFija: rf > 0 ? rfConTipo / rf : 0,
    divisas: en(divisas, total),
    pesoAcciones: total > 0 ? rv / total : 0,
  };
}

/** Coste anual de cada activo (TER × valor). */
export function costes(E, partes, efectivo = 0) {
  const filas = [];
  let total = efectivo > 0 ? efectivo : 0, coste = 0, invertido = 0, sinDato = 0, enFondosConDato = 0;
  for (const { id, valor } of partes) {
    if (!(valor > 0)) continue;
    total += valor; invertido += valor;
    const a = E.porId.get(id);
    const f = a?.ficha;
    const accion = a?.tipo === 'stock';
    const ter = accion ? 0 : (f?.ter ?? null);
    const soloGestion = (f?.fuente_ter || '').startsWith('gestion');
    if (ter == null) sinDato += valor;
    else if (!accion) enFondosConDato += valor;
    const c = ter != null ? valor * ter / 100 : null;
    if (c != null) coste += c;
    filas.push({ a, id, valor, ter, coste: c, accion, soloGestion });
  }
  filas.sort((x, y) => (y.coste ?? -1) - (x.coste ?? -1));
  // el TER medio es el de los fondos (las acciones no tienen y lo bajarían)
  return { filas, total, coste, invertido, terMedio: enFondosConDato > 0 ? coste / enFondosConDato : null, sinDato,
    sobreTotal: total > 0 ? coste / total : null };
}

const COLOR_CLASE = { acciones: '--cat-rv', bonos: '--cat-rf', liquidez: '--texto-3', otros: '--cat-ot' };

function barras(lista, nombres, colorDe) {
  return el('div', { class: 'barras-exposicion' }, ...lista.map(({ k, w }) => el('div', { class: 'barra-exp' },
    el('span', { class: 'nombre' }, nombres[k] || k),
    el('span', { class: 'pista' }, el('i', { style: { width: `${Math.max(1, 100 * w).toFixed(1)}%`, background: colorDe(k) } })),
    el('span', { class: 'valor num' }, pct(w, 1).replace('+', '')))));
}

let pestana = 'clases';

/** Panel «Costes y exposición real» para la vista de una cartera. */
export function panelCostesExposicion(E, ctx, partes, efectivo = 0, { porCada = null } = {}) {
  const x = exposicion(E, partes, efectivo);
  const k = costes(E, partes, efectivo);
  const sinFichas = !partes.some(p => E.porId.get(p.id)?.ficha);
  const actualizar = el('button', { class: 'boton', type: 'button', onclick: () => { ctx.actualizar(false, true); ctx.aviso('Descargando costes y composición de Morningstar…'); } },
    'Actualizar desde Morningstar');

  // ── Costes ──
  const unidad = porCada ? `por cada ${dinero(porCada, 'EUR')}` : 'al año';
  const tablaCostes = el('table', { class: 'tabla tabla-compacta' },
    el('thead', {}, el('tr', {}, el('th', {}, 'Fondo'), el('th', {}, 'TER'), el('th', {}, porCada ? 'Coste al año' : 'Coste al año'))),
    el('tbody', {}, ...k.filas.filter(f => !f.accion).map(f => el('tr', {},
      el('td', {}, el('div', { class: 'celda-nombre' }, el('span', { class: 'punto-cat', style: { background: f.a?.color || css('--texto-3') } }),
        el('span', { title: f.a?.nombre }, f.a?.nombre || f.id),
        f.soloGestion ? el('span', { class: 'etiqueta-mini', title: 'Morningstar solo da la comisión de gestión: el coste total es algo mayor' }, 'solo gestión') : null)),
      el('td', { class: f.ter == null ? 'vacio' : '' }, f.ter == null ? 'sin dato' : `${f.ter.toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`),
      el('td', {}, f.coste == null ? '' : dinero(f.coste, 'EUR'))))),
    el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'),
      el('td', {}, k.terMedio != null ? `${(100 * k.terMedio).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %` : ''),
      el('td', {}, dinero(k.coste, 'EUR')))));
  const acciones = k.filas.filter(f => f.accion).length;
  const resumenCostes = el('p', { class: 'nota' },
    k.coste > 0 || k.terMedio != null
      ? `Los fondos cuestan ${dinero(k.coste, 'EUR')} ${unidad}: un ${(100 * (k.terMedio || 0)).toLocaleString('es-ES', { maximumFractionDigits: 2 })} % medio de lo invertido en ellos. `
        + 'Este coste ya está descontado del valor liquidativo, así que la rentabilidad que ves es después de pagarlo.'
        + (acciones ? ` Las ${acciones === 1 ? 'acción no tiene' : `${acciones} acciones no tienen`} coste de gestión.` : '')
        + (k.sinDato > 0 ? ` Falta el dato de ${dinero(k.sinDato, 'EUR')} invertidos.` : '')
      : 'Aún no hay costes descargados.');

  // ── Exposición ──
  const zona = el('div');
  const opciones = [{ id: 'clases', texto: 'Tipo de activo' }, { id: 'regiones', texto: 'Regiones' }, { id: 'sectores', texto: 'Sectores' }];
  if (x.rentaFija.length) opciones.push({ id: 'rentaFija', texto: 'Renta fija' });
  opciones.push({ id: 'divisas', texto: 'Divisas' });
  if (!opciones.some(o => o.id === pestana)) pestana = 'clases';
  const pintar = () => {
    vaciar(zona);
    const lista = x[pestana];
    const paleta = [css('--cat-rv'), css('--cat-rf'), css('--cat-mx'), css('--cat-ac'), css('--cat-ot')];
    const colorDe = pestana === 'clases' ? c => css(COLOR_CLASE[c] || '--cat-ot') : (c => paleta[lista.findIndex(y => y.k === c) % paleta.length]);
    if (!lista.length) {
      zona.append(el('p', { class: 'nota', style: { padding: '8px 0' } }, 'Sin datos todavía. Pulsa «Actualizar desde Morningstar».'));
      return;
    }
    zona.append(barras(lista, NOMBRES[pestana === 'rentaFija' ? 'renta_fija' : pestana], colorDe));
    const notas = {
      clases: x.cobertura < 0.999 ? `Con datos de Morningstar para el ${pct(x.cobertura, 0).replace('+', '')} de la cartera; el resto se estima por su categoría.` : 'Lo que tienen de verdad los fondos por dentro, más las acciones y el efectivo.',
      regiones: `De la parte en acciones (${pct(x.pesoAcciones, 0).replace('+', '')} de la cartera)` + (x.coberturaRegiones < 0.999 ? `; con datos para el ${pct(x.coberturaRegiones, 0).replace('+', '')}.` : '.'),
      sectores: `De la parte en acciones (${pct(x.pesoAcciones, 0).replace('+', '')} de la cartera)` + (x.coberturaSectores < 0.999 ? `; con datos para el ${pct(x.coberturaSectores, 0).replace('+', '')}.` : '.'),
      rentaFija: `De la parte en renta fija` + (x.coberturaRentaFija < 0.999 ? `; con datos para el ${pct(x.coberturaRentaFija, 0).replace('+', '')}.` : '.'),
      divisas: 'Aproximada: la de las regiones donde invierten los fondos y la de cada acción. Los fondos con cobertura (Hdg, EURH) cuentan como euros.',
    };
    zona.append(el('p', { class: 'nota', style: { marginTop: '10px' } }, notas[pestana]));
  };
  const selector = segmentado(opciones, pestana, id => { pestana = id; pintar(); }, { pequeno: true, etiqueta: 'Exposición' });
  pintar();

  return el('div', { class: 'costes-exposicion', style: { marginTop: '20px' } },
    el('section', { class: 'panel' },
      el('div', { class: 'panel-cabecera' }, el('div', {}, el('h2', {}, 'Costes'), el('p', {}, 'Gastos corrientes de cada fondo (TER)'))),
      el('div', { style: { padding: '0 16px' } }, tablaCostes),
      el('div', { style: { padding: '8px 16px 14px' } }, resumenCostes)),
    el('section', { class: 'panel' },
      el('div', { class: 'panel-cabecera' }, el('div', {}, el('h2', {}, 'Exposición real'), el('p', {}, 'Mirando dentro de los fondos')), sinFichas ? actualizar : null),
      el('div', { style: { padding: '0 16px 6px' } }, selector),
      el('div', { style: { padding: '6px 16px 14px' } }, zona),
      sinFichas ? null : el('div', { style: { padding: '0 16px 14px', display: 'flex', justifyContent: 'flex-end' } }, actualizar)));
}

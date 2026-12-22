// Piezas reutilizables: control segmentado, selector de activos, hoja, avisos
import { el, vaciar, poner, icono, CATS, colorCat, pct, num, fecha, fechaDMA, signo, ok, ND, debounce, tinte, guardarLocal, leerLocal, css, dinero, entradasYSalidas, fondoClave, precioActivo, cambioPrecio } from './util.js';
import { PERIODOS, calcularVentana, metricas, extremos, serieBase100, calendario, ratios, rentPorPeriodos, aplicarSplits } from './calc.js';
import * as G from './graficos.js';

// ── Control segmentado ─────────────────────────────────────────────────────

export function segmentado(opciones, activo, alCambiar, { pequeno = false, etiqueta = '' } = {}) {
  const raiz = el('div', { class: 'segmentado' + (pequeno ? ' pequeno' : ''), role: 'group', 'aria-label': etiqueta });
  for (const o of opciones) {
    const b = el('button', {
      type: 'button', 'aria-pressed': String(o.id === activo), title: o.titulo || null,
      onclick: () => {
        for (const x of raiz.children) x.setAttribute('aria-pressed', String(x === b));
        alCambiar(o.id);
      },
    }, o.texto);
    raiz.append(b);
  }
  return raiz;
}

// ── Avisos ─────────────────────────────────────────────────────────────────

export function aviso(texto, { error = false, ms = 4200 } = {}) {
  const caja = document.getElementById('avisos');
  const n = el('div', { class: 'aviso-toast' + (error ? ' error' : '') }, texto);
  caja.append(n);
  setTimeout(() => { n.style.transition = 'opacity .3s'; n.style.opacity = '0'; setTimeout(() => n.remove(), 320); }, ms);
}

// ── Tooltip propio (mapa de correlaciones, barras) ─────────────────────────

const tip = () => document.getElementById('tooltip');
export function mostrarTooltip(ev, nodos) {
  const t = tip();
  vaciar(t).append(...nodos);
  t.hidden = false;
  const { innerWidth: W, innerHeight: H } = window;
  const r = t.getBoundingClientRect();
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + r.width > W - 8) x = ev.clientX - r.width - 14;
  if (y + r.height > H - 8) y = ev.clientY - r.height - 14;
  t.style.left = `${x}px`;
  t.style.top = `${y}px`;
}
export function ocultarTooltip() { tip().hidden = true; }

// ── Selector de activos agrupado por categoría ─────────────────────────────

/**
 * E          estado global
 * seleccion  Set de IDs (se modifica en sitio)
 * alCambiar  callback
 * conCartera incluye la fila «Mi cartera» (ID especial 'CARTERA')
 */
/** Qué activos enseñar: todo el universo, los de la cartera abierta o los de cualquier cartera. */
export function selectorAmbito(E, valor, alCambiar) {
  const opciones = [['universo', 'Todo el universo'], ['cartera', `En ${E.nombreCartera || 'esta cartera'}`]];
  if (!E.presentacion) opciones.push(['todas', 'En alguna de mis carteras']);
  if (E.presentacion && valor === 'todas') valor = 'cartera';
  return el('select', { class: 'campo selector-ambito', 'aria-label': 'Qué activos mostrar', onchange: e => alCambiar(e.target.value) },
    ...opciones.map(([id, texto]) => el('option', { value: id, selected: id === valor }, texto)));
}

// colorDe(id) -> { color, discontinua } | null: la muestra de cada fila con el color de su línea.
// carteras: [{ id, nombre, color }] para poder elegir también carteras enteras.
export function selectorActivos(E, seleccion, alCambiar, { titulo = 'Activos', conCartera = false, soloIds = null, extra = null, colorDe = null, carteras = null } = {}) {
  const panel = el('section', { class: 'panel selector' });
  let filtro = '';

  const cuenta = el('p');
  const cabecera = el('div', { class: 'panel-cabecera' }, el('h2', {}, titulo), cuenta);
  const busca = el('input', {
    class: 'campo', type: 'search', placeholder: 'Buscar', 'aria-label': 'Buscar activos',
    oninput: debounce(e => { filtro = e.target.value.trim().toLowerCase(); pintar(); }, 80),
  });
  const buscador = el('div', { class: 'buscador' }, icono('buscar'), busca);

  const dentro = a => { const ids = soloIds?.(); return !ids || ids.has(a.id); };
  const conDatos = () => E.activos.filter(a => a.p && dentro(a));
  const acciones = el('div', { class: 'acciones-selector' },
    el('button', { class: 'boton-texto', type: 'button', onclick: () => { conDatos().forEach(a => seleccion.add(a.id)); (carteras || []).forEach(c => seleccion.add(c.id)); listo(); } }, 'Todos'),
    el('button', { class: 'boton-texto', type: 'button', onclick: () => { seleccion.clear(); listo(); } }, 'Ninguno'),
    el('button', {
      class: 'boton-texto', type: 'button', title: 'Solo los activos de la cartera activa',
      onclick: () => {
        seleccion.clear();
        for (const [id, w] of Object.entries(E.cartera)) if (w > 0) seleccion.add(id);
        if (conCartera) seleccion.add('CARTERA');
        listo();
      },
    }, E.nombreCartera || 'Cartera'),
  );
  const lista = el('div', { class: 'selector-lista' });
  panel.append(...[cabecera, extra, buscador, acciones, lista].filter(Boolean));

  function listo() { pintar(); alCambiar(); }

  function fila(id, nombre, color, { sinDatos = false, grueso = false } = {}) {
    const c = el('input', {
      class: 'check', type: 'checkbox', checked: seleccion.has(id), disabled: sinDatos,
      onchange: e => { e.target.checked ? seleccion.add(id) : seleccion.delete(id); listo(); },
    });
    const propio = colorDe?.(id);
    return el('label', { class: 'selector-fila' + (sinDatos ? ' sin-datos' : ''), title: sinDatos ? 'Sin datos' : nombre },
      c,
      el('span', { class: 'clave-linea', style: { background: propio ? fondoClave(propio.color, propio.discontinua) : color, height: grueso ? '3.5px' : '2.5px' } }),
      el('span', { class: 'nombre', style: { fontWeight: grueso ? '600' : null } }, nombre));
  }

  function pintar() {
    vaciar(lista);
    const idsCarteras = new Set((carteras || []).map(c => c.id));
    const n = [...seleccion].filter(id => id === 'CARTERA' || idsCarteras.has(id) || E.porId.get(id)?.p).length;
    cuenta.textContent = `${n} seleccionados`;
    if (carteras?.length) {
      const visibles = carteras.filter(c => !filtro || c.nombre.toLowerCase().includes(filtro));
      if (visibles.length) {
        const marcados = carteras.filter(c => seleccion.has(c.id)).length;
        const cg = el('input', {
          class: 'check', type: 'checkbox',
          checked: marcados === carteras.length,
          indeterminate: marcados > 0 && marcados < carteras.length,
          onchange: e => { carteras.forEach(c => e.target.checked ? seleccion.add(c.id) : seleccion.delete(c.id)); listo(); },
        });
        const grupo = el('div', { class: 'selector-grupo' },
          el('label', { class: 'selector-fila' }, cg,
            el('span', { class: 'punto-cat', style: { background: 'var(--texto-2)' } }),
            el('span', { class: 'nombre' }, 'Carteras', ' ', el('span', { class: 'cuenta' }, `${marcados}/${carteras.length}`))));
        for (const c of visibles) grupo.append(fila(c.id, c.nombre, c.color, { grueso: true }));
        lista.append(grupo);
      }
    }
    if (conCartera && (!filtro || (E.nombreCartera || 'cartera').toLowerCase().includes(filtro))) {
      lista.append(fila('CARTERA', E.nombreCartera || 'Cartera', getComputedStyle(document.documentElement).getPropertyValue('--cartera').trim(), { grueso: true, sinDatos: !E.pCartera }));
    }
    for (const cat of CATS) {
      const deCat = E.activos.filter(a => a.categoria === cat && dentro(a));
      const visibles = deCat.filter(a => !filtro || a.nombre.toLowerCase().includes(filtro));
      if (!visibles.length) continue;
      const elegibles = deCat.filter(a => a.p);
      const marcados = elegibles.filter(a => seleccion.has(a.id)).length;
      const cg = el('input', {
        class: 'check', type: 'checkbox',
        checked: marcados === elegibles.length && marcados > 0,
        indeterminate: marcados > 0 && marcados < elegibles.length,
        onchange: e => { elegibles.forEach(a => e.target.checked ? seleccion.add(a.id) : seleccion.delete(a.id)); listo(); },
      });
      const grupo = el('div', { class: 'selector-grupo' },
        el('label', { class: 'selector-fila' }, cg,
          el('span', { class: 'punto-cat', style: { background: colorCat(cat) } }),
          el('span', { class: 'nombre' }, cat, ' ', el('span', { class: 'cuenta' }, `${marcados}/${elegibles.length}`))));
      for (const a of visibles) grupo.append(fila(a.id, a.nombre, a.color, { sinDatos: !a.p }));
      lista.append(grupo);
    }
  }
  pintar();
  panel.repintar = pintar;
  return panel;
}

// ── Ratios y rentabilidad (como en Finect) ─────────────────────────────────

const AYUDA = {
  rent: 'Lo que ha ganado o perdido. A 3 y 5 años, por año (anualizada).',
  vol: 'Cuánto se mueve: la desviación típica de las rentabilidades semanales, en términos anuales.',
  mdd: 'La peor caída desde un máximo dentro del periodo.',
  alpha: 'Lo que gana de más (o de menos) frente a lo que le tocaría por su beta respecto a la referencia, por año.',
  beta: 'Cuánto se mueve cuando se mueve la referencia: 1 es igual, 0,5 la mitad.',
  sharpe: 'Rentabilidad por encima del tipo sin riesgo por cada unidad de volatilidad.',
  r2: 'Qué parte de sus movimientos explica la referencia.',
  te: 'Cuánto se separa de la referencia (desviación típica de la diferencia, anual).',
  corr: 'Lo que se parecen sus movimientos a los de la referencia.',
  ir: 'Lo que gana de más frente a la referencia por cada unidad de tracking error.',
};
const FILAS_RATIOS = [
  ['rent', a => (a === 1 ? 'Rentabilidad' : 'Rentabilidad anualizada'), v => pct(v), true],
  ['vol', () => 'Volatilidad', v => pct(v).replace('+', ''), true],
  ['mdd', () => 'Máxima caída', v => pct(v), true],
  ['alpha', () => 'Alfa', v => pct(v), false],
  ['beta', () => 'Beta', v => num(v), false],
  ['sharpe', () => 'Ratio de Sharpe', v => num(v), true],
  ['r2', () => 'R cuadrado', v => pct(v).replace('+', ''), false],
  ['te', () => 'Tracking error', v => pct(v).replace('+', ''), false],
  ['corr', () => 'Correlación', v => pct(v).replace('+', ''), false],
  ['ir', () => 'Ratio de información', v => num(v), false],
];
let añosRatios = 1;
const tactil = () => window.matchMedia?.('(hover: none)').matches;
let vistaRent = 'periodos';

/** Ratios (12 meses, 3 y 5 años) y rentabilidad por periodos y por años de una serie, frente a una referencia. */
export function bloqueAnalisis(E, p, { refPorDefecto = null, mismo = null } = {}) {
  const conDatos = E.activos.filter(x => x.p);
  let refId = leerLocal('ratios_ref', null);
  if (!refId || !E.porId.get(refId)?.p) refId = refPorDefecto && E.porId.get(refPorDefecto)?.p ? refPorDefecto : (E.porId.get('0P0001CLDK')?.p ? '0P0001CLDK' : conDatos[0]?.id);
  const zonaRatios = el('div'), zonaRent = el('div');
  const selector = el('select', { class: 'campo', 'aria-label': 'Referencia para comparar', style: { maxWidth: '230px' },
    onchange: e => { refId = e.target.value; guardarLocal('ratios_ref', refId); pintarRatios(); pintarRent(); } },
  ...conDatos.map(x => el('option', { value: x.id, selected: x.id === refId }, x.nombre)));
  // primer dato de la serie: si no llega a un año, se empieza por «Desde el inicio»
  let primerT = null;
  for (let i = 0; i < E.t.length; i++) if (p?.[i] > 0) { primerT = E.t[i]; break; }
  const hayAño = primerT != null && primerT <= E.t[E.t.length - 1] - 355 * 864e5;
  if (!hayAño && añosRatios !== 0) añosRatios = 0;
  const tabsRatios = segmentado([{ id: 1, texto: '12 meses' }, { id: 3, texto: '3 años' }, { id: 5, texto: '5 años' }, { id: 0, texto: 'Desde el inicio' }], añosRatios,
    id => { añosRatios = id; pintarRatios(); }, { pequeno: true, etiqueta: 'Periodo de los ratios' });
  const tabsRent = segmentado([{ id: 'periodos', texto: 'Por periodos' }, { id: 'años', texto: 'Por años' }], vistaRent,
    id => { vistaRent = id; pintarRent(); }, { pequeno: true, etiqueta: 'Rentabilidad' });

  function pintarRatios() {
    vaciar(zonaRatios);
    const ref = E.porId.get(refId);
    const opciones = añosRatios === 0 ? { desde: primerT } : {};
    const r = primerT == null ? null : ratios(p, ref?.p, E.t, añosRatios || 1, E.rf, opciones);
    if (!r || r.sinHistoria) {
      zonaRatios.append(el('p', { class: 'nota', style: { padding: '14px 0' } }, añosRatios === 0
        ? 'Hace falta al menos un par de meses de datos.'
        : `No hay ${añosRatios === 1 ? 'un año' : `${añosRatios} años`} de historia todavía. Mira «Desde el inicio».`));
      return;
    }
    const rr = ref?.p ? ratios(ref.p, null, E.t, añosRatios || 1, E.rf, opciones) : null;
    zonaRatios.append(el('table', { class: 'tabla tabla-ratios' },
      el('thead', {}, el('tr', {}, el('th', {}, ''), el('th', {}, 'Este'), el('th', { title: ref?.nombre }, 'Referencia'))),
      el('tbody', {}, ...FILAS_RATIOS.map(([k, etiqueta, fmt, propio]) => el('tr', { title: AYUDA[k], onclick: tactil() ? () => aviso(AYUDA[k], { ms: 6000 }) : null },
        el('td', {}, etiqueta(añosRatios === 0 ? (r.años > 1 ? 2 : 1) : añosRatios)),
        el('td', { class: ['rent', 'mdd', 'alpha'].includes(k) ? signo(r[k]) : '' }, ok(r[k]) ? fmt(r[k]) : ND),
        el('td', { class: 'apagado' }, propio && rr && !rr.sinHistoria && ok(rr[k]) ? fmt(rr[k]) : ''))))));
    zonaRatios.append(el('p', { class: 'nota', style: { marginTop: '6px' } },
      `${añosRatios === 0 ? `Desde el ${fechaDMA(primerT)}. ` : ''}Con rentabilidades semanales. ${tactil() ? 'Toca' : 'Pasa el ratón por'} cada ratio para ver qué mide.${mismo && mismo === refId ? ' Estás comparando el activo consigo mismo.' : ''}`));
  }

  function pintarRent() {
    vaciar(zonaRent);
    const div = el('div', { style: { height: '270px' } });
    zonaRent.append(div);
    const ref = E.porId.get(refId);
    const serieRef = ref?.p && refId !== mismo ? ref : null;
    if (vistaRent === 'periodos') {
      const a = rentPorPeriodos(p, E.t);
      // la referencia, en los mismos tramos (y «desde el inicio», desde el mismo día)
      const b = serieRef ? rentPorPeriodos(serieRef.p, E.t).map(x => {
        if (x.id !== 'inicio') return x;
        const desde = a.find(y => y.id === 'inicio')?.desde;
        if (desde == null) return { ...x, r: null };
        let v0 = null, v1 = null;
        for (let i = 0; i < E.t.length; i++) { if (serieRef.p[i] > 0) { if (E.t[i] <= desde) v0 = serieRef.p[i]; v1 = serieRef.p[i]; } }
        return { ...x, r: v0 && v1 ? v1 / v0 - 1 : null };
      }) : null;
      const usados = a.filter(x => x.r != null);
      const series = [{ nombre: 'Este', valores: usados.map(x => x.r) }];
      if (b) series.push({ nombre: serieRef.nombre, valores: usados.map(x => b.find(y => y.id === x.id)?.r ?? null), color: css('--texto-3') });
      requestAnimationFrame(() => G.barras(div, usados.map(x => x.texto), series));
      zonaRent.append(el('p', { class: 'nota' }, 'De 2 años en adelante, rentabilidad anualizada (por año); desde el inicio, acumulada.'));
    } else {
      const cal = calendario(p, E.t).slice(0, 10).reverse();
      const deRef = serieRef ? new Map(calendario(serieRef.p, E.t).map(x => [x.año, x.total])) : null;
      const series = [{ nombre: 'Este', valores: cal.map(x => x.total) }];
      if (deRef) series.push({ nombre: serieRef.nombre, valores: cal.map(x => deRef.get(x.año) ?? null), color: css('--texto-3') });
      requestAnimationFrame(() => G.barras(div, cal.map(x => String(x.año)), series));
      zonaRent.append(el('p', { class: 'nota' }, 'El primer año cuenta desde el primer dato; el último, hasta hoy.'));
    }
  }
  pintarRatios();
  pintarRent();
  return el('div', { class: 'bloque-analisis' },
    el('section', { class: 'panel' },
      el('div', { class: 'panel-cabecera' }, el('div', {}, el('h2', {}, 'Ratios'), el('p', {}, 'Frente a la referencia')), selector),
      el('div', { style: { padding: '0 16px 4px' } }, tabsRatios),
      el('div', { style: { padding: '4px 16px 14px' } }, zonaRatios)),
    el('section', { class: 'panel' },
      el('div', { class: 'panel-cabecera' }, el('div', {}, el('h2', {}, 'Rentabilidad'), el('p', {}, 'Con la misma referencia, en gris'))),
      el('div', { style: { padding: '0 16px 4px' } }, tabsRent),
      el('div', { style: { padding: '4px 12px 12px' } }, zonaRent)));
}

// ── Calendario de rentabilidades ───────────────────────────────────────────

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/** Años por meses, con el total del año y, si se da, el de la referencia. */
export function tablaCalendario(E, p, ref = null) {
  const años = calendario(p, E.t);
  if (!años.length) return null;
  const deRef = ref ? new Map(calendario(ref.p, E.t).map(x => [x.año, x.total])) : null;
  const celda = (r, escala, fuerte = false) => el('td', {
    class: r == null ? 'vacio' : signo(r),
    style: { backgroundColor: r == null ? '' : tinte(r / escala), fontWeight: fuerte ? '650' : null },
  }, r == null ? '' : pct(r, 1));
  return el('div', { class: 'tabla-contenedor' }, el('table', { class: 'tabla calendario' },
    el('thead', {}, el('tr', {}, el('th', {}, 'Año'), ...MESES_CORTOS.map(m => el('th', {}, m)), el('th', {}, 'Año'),
      deRef ? el('th', {}, 'Ref.') : null)),
    el('tbody', {}, ...años.map(x => el('tr', {},
      el('td', {}, String(x.año)),
      ...x.meses.map(r => celda(r, 0.06)),
      celda(x.total, 0.25, true),
      deRef ? el('td', { class: `apagado ${deRef.get(x.año) == null ? 'vacio' : ''}` }, deRef.get(x.año) == null ? '' : pct(deRef.get(x.año), 1)) : null)))));
}

// ── Hoja con el detalle de un activo ───────────────────────────────────────

let periodoHoja = null;
let destruirHoja = () => {};

export function abrirDetalle(E, id) {
  const esCartera = id === 'CARTERA';
  const a = esCartera
    ? { id, nombre: E.nombreCartera || 'Mi cartera', categoria: null, tipo: 'cartera', p: E.pCartera, color: getComputedStyle(document.documentElement).getPropertyValue('--cartera').trim() }
    : E.porId.get(id);
  if (!a) return;
  const fondo = document.getElementById('hoja-fondo');
  const hoja = vaciar(document.getElementById('hoja'));
  periodoHoja = E.periodo === 'RANGO' ? '1A' : E.periodo;

  const cerrar = () => { destruirHoja(); fondo.hidden = true; document.removeEventListener('keydown', tecla); };
  const tecla = e => { if (e.key === 'Escape') cerrar(); };
  document.addEventListener('keydown', tecla);
  fondo.onclick = e => { if (e.target === fondo) cerrar(); };

  const ultimo = a.p ? (() => { for (let i = a.p.length - 1; i >= 0; i--) if (a.p[i] > 0) return E.t[i]; return null; })() : null;
  const primero = a.p ? (() => { for (let i = 0; i < a.p.length; i++) if (a.p[i] > 0) return E.t[i]; return null; })() : null;

  const meta = el('div', { class: 'meta' },
    a.categoria ? el('span', {}, el('span', { class: 'punto-cat', style: { background: colorCat(a.categoria), marginRight: '6px' } }), a.categoria) : null,
    a.tipo !== 'cartera' ? el('span', {}, a.tipo === 'stock' ? 'Acción' : 'Fondo') : null,
    a.tipo !== 'cartera' ? el('span', {}, `ID ${a.id}`) : null,
    primero ? el('span', {}, `Datos del ${fecha(primero)} al ${fecha(ultimo)}`) : null,
    esCartera ? el('span', {}, E.esReal ? 'Rentabilidad ponderada en el tiempo con tus movimientos reales' : 'Pesos constantes con rebalanceo diario') : null,
  );
  hoja.append(el('header', { class: 'hoja-cabecera' },
    el('div', {}, el('h2', {}, a.nombre), meta),
    el('button', { class: 'cerrar', type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, icono('cerrar'))));

  const cuerpo = el('div', { class: 'hoja-cuerpo' });
  hoja.append(cuerpo);

  if (!a.p) {
    cuerpo.append(el('div', { class: 'vacio-estado' },
      el('strong', {}, 'Este activo no tiene datos'),
      a.error ? `Morningstar respondió: ${a.error}` : 'Pulsa Actualizar para descargarlos. Si sigue igual, revisa el ID en Ajustes.'));
    fondo.hidden = false;
    return;
  }

  const zonaHero = el('div');
  const zonaGrafico = el('div', { class: 'grafico medio' });
  const zonaLeyenda = el('div', { class: 'leyenda-movs' });
  // compras y ventas de este activo: de todas las carteras, o solo de la que se presenta
  const marcasTodas = esCartera ? [] : entradasYSalidas(E, id, E.presentacion ? E.carteras.filter(c => c.id === E.activa) : E.carteras, movs => aplicarSplits(movs, E.porId, E.t));
  const control = segmentado(PERIODOS.map(p => ({ id: p.id, texto: p.corto, titulo: p.largo })), periodoHoja,
    id2 => { periodoHoja = id2; pintar(); }, { pequeno: true, etiqueta: 'Periodo del detalle' });

  cuerpo.append(el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px', flexWrap: 'wrap', margin: '10px 0 6px' } }, zonaHero, control), zonaGrafico, zonaLeyenda);

  // Ratios y rentabilidad por periodos y por años, frente a una referencia
  cuerpo.append(bloqueAnalisis(E, a.p, { refPorDefecto: E.carteras?.find(c => c.id === E.activa)?.referencia, mismo: id }));
  if (a.error) cuerpo.append(el('p', { class: 'nota aviso', style: { marginTop: '12px' } }, `Última descarga con error: ${a.error}`));

  let grafico = null;
  destruirHoja = () => { grafico?.__ro?.disconnect(); grafico?.dispose(); grafico = null; };

  function pintar() {
    const v = calcularVentana(E.t, periodoHoja);
    const m = metricas(a.p, E.t, v, E.rf);
    const largo = PERIODOS.find(p => p.id === periodoHoja).largo.toLowerCase();
    const datos = serieBase100(a.p, E.t, v);
    // una cartera no tiene precio: se ve su rentabilidad. Un activo, su precio de cada día en su divisa
    const ex = esCartera ? null : extremos(a.p, v);
    const base = ex ? a.p[ex.b] : 100;
    if (ex) {
      const cambio = a.p[ex.f] - base;
      poner(vaciar(zonaHero),
        el('div', { class: 'hero-etiqueta' }, `Precio el ${fecha(E.t[ex.f])}`),
        el('div', { class: 'hero-fila' },
          el('span', { class: 'hero-cifra', style: { fontSize: '40px' } }, precioActivo(a.p[ex.f], a.moneda)),
          el('span', { class: `hero-detalle ${signo(m.rent)}` }, `${cambioPrecio(cambio, a.p[ex.f], a.moneda)} (${pct(m.rent).replace("-", "−")})`)),
        el('div', { class: 'nota' }, `Cambio desde el ${fecha(E.t[ex.b])}, a ${precioActivo(base, a.moneda)}`));
    } else poner(vaciar(zonaHero),
      el('div', { class: 'hero-etiqueta' }, `Rentabilidad en ${largo === 'todo el historial' ? 'todo el historial' : largo}`),
      el('div', { class: 'hero-fila' },
        el('span', { class: `hero-cifra ${signo(m.rent)}`, style: { fontSize: '40px' } }, pct(m.rent)),
        ok(m.anual) ? el('span', { class: 'hero-detalle' }, `${pct(m.anual)} anual`) : null),
      ok(m.desde) ? el('div', { class: 'nota' }, `Del ${fecha(m.desde)} al ${fecha(m.hasta)}`) : null,
    );
    destruirHoja();
    vaciar(zonaGrafico);
    if (!datos || datos.length < 2) return;
    const color = m.rent >= 0 ? getComputedStyle(document.documentElement).getPropertyValue('--sube-marca').trim()
      : getComputedStyle(document.documentElement).getPropertyValue('--baja-marca').trim();
    const linea = ex ? datos.map(([dia, y]) => [dia, y * base / 100]) : datos;
    const marcas = marcasDelGrafico(E, a, marcasTodas, linea);
    grafico = G.lineas(zonaGrafico, [{ id: a.id, nombre: a.nombre, color, datos: linea, area: true }],
      { ...(ex ? { modo: 'precio', moneda: a.moneda } : { modo: 'base', referencia: 100 }), dias: v.dias, aislado: true, marcas });
    pintarLeyendaMovs(zonaLeyenda, E, marcasTodas, marcas);
  }
  fondo.hidden = false;
  pintar();
}

// ── Compras y ventas sobre el gráfico de un activo ────────────────────────

const escHtml = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtTitulos = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 4 });

/** Las marcas que caen dentro del tramo dibujado, con su texto para el tooltip. */
export function marcasDelGrafico(E, a, todas, datos) {
  if (!todas.length || !datos?.length) return [];
  const valor = new Map(datos.map(d => [d[0], d[1]]));
  const t0 = datos[0][0], t1 = datos[datos.length - 1][0];
  let ultimo = NaN;
  for (let k = a.p.length - 1; k >= 0; k--) if (a.p[k] > 0) { ultimo = a.p[k]; break; }
  const T = { texto2: css('--texto-2') };
  return todas.filter(m => m.t >= t0 && m.t <= t1 && valor.has(m.t)).map(m => {
    const desde = ultimo / a.p[m.i] - 1;
    const punto = m.tipo === 'venta'
      ? `border:2.5px solid ${m.color};box-sizing:border-box`
      : `background:${m.color}`;
    const precio = m.precio > 0 ? ` a ${escHtml(precioActivo(m.precio, m.moneda))}` : '';
    const html = `<div style="display:flex;align-items:center;gap:8px;line-height:1.5">
        <span style="width:9px;height:9px;border-radius:50%;${punto};flex:none"></span>
        <span><b>${escHtml(m.cartera.nombre)}</b> ${m.tipo === 'venta' ? 'vendió' : 'compró'} ${fmtTitulos.format(m.titulos)} tít.${precio}${m.importe ? ` · ${dinero(m.importe, 'EUR')}` : ''}</span>
      </div>
      <div style="color:${T.texto2};padding-left:17px;line-height:1.5">${m.tipo === 'venta' ? 'Desde la venta' : 'Desde entonces'}: <b style="color:${desde >= 0 ? css('--sube') : css('--baja')}">${pct(desde)}</b></div>`;
    return { t: m.t, v: valor.get(m.t), color: m.color, tipo: m.tipo, html };
  });
}

/** Debajo del gráfico: qué color es cada cartera y cuántas entradas y salidas se ven. */
export function pintarLeyendaMovs(zona, E, todas, visibles) {
  vaciar(zona);
  if (!todas.length) return;
  const porCartera = new Map();
  for (const m of todas) {
    const x = porCartera.get(m.cartera.id) || { c: m.cartera, color: m.color, compras: 0, ventas: 0 };
    x[m.tipo === 'venta' ? 'ventas' : 'compras']++;
    porCartera.set(m.cartera.id, x);
  }
  const fuera = todas.length - visibles.length;
  zona.append(
    ...[...porCartera.values()].map(x => el('span', { class: 'leyenda-mov' },
      el('i', { style: { background: x.color } }), x.c.nombre,
      el('small', {}, [x.compras ? `${x.compras} compra${x.compras > 1 ? 's' : ''}` : '', x.ventas ? `${x.ventas} venta${x.ventas > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ')))),
    el('span', { class: 'leyenda-mov apagada' }, el('i', { class: 'lleno' }), 'compra', el('i', { class: 'aro' }), 'venta'),
    ...(fuera > 0 ? [el('span', { class: 'leyenda-mov apagada' }, `${fuera} fuera de este periodo`)] : []));
}

export function celdaPct(v, conSigno = false, estilo = null) {
  return el('td', { class: ok(v) ? '' : 'vacio', style: estilo }, ok(v) ? (conSigno ? pct(v) : pct(v).replace('+', '')) : ND);
}
export function celdaNum(v, estilo = null) {
  return el('td', { class: ok(v) ? '' : 'vacio', style: estilo }, ok(v) ? num(v) : ND);
}


// ── Hoja genérica (formularios, importación…) ──────────────────────────────

let alCerrarHoja = null;
export function hojaAbierta() { return !document.getElementById('hoja-fondo').hidden; }
export function cerrarHoja() {
  const fondo = document.getElementById('hoja-fondo');
  if (fondo.hidden) return;
  fondo.hidden = true;
  vaciar(document.getElementById('hoja'));
  const f = alCerrarHoja; alCerrarHoja = null;
  document.removeEventListener('keydown', escHoja);
  f?.();
}
function escHoja(e) { if (e.key === 'Escape' && !document.querySelector('.menu')) cerrarHoja(); }

/** Abre una hoja con título, cuerpo y botones. Devuelve el nodo del cuerpo. */
export function abrirHoja({ titulo, subtitulo = null, cuerpo, acciones = [], ancho = 720, alCerrar = null }) {
  const fondo = document.getElementById('hoja-fondo');
  const hoja = vaciar(document.getElementById('hoja'));
  hoja.style.width = `min(${ancho}px, calc(100vw - 48px))`;
  alCerrarHoja = alCerrar;
  const zonaAcciones = el('footer', { class: 'hoja-pie' }, ...acciones);
  poner(hoja,
    el('header', { class: 'hoja-cabecera' },
      el('div', {}, el('h2', {}, titulo), subtitulo ? el('div', { class: 'meta' }, subtitulo) : null),
      el('button', { class: 'cerrar', type: 'button', 'aria-label': 'Cerrar', onclick: cerrarHoja }, icono('cerrar'))),
    el('div', { class: 'hoja-cuerpo' }, cuerpo),
    acciones.length ? zonaAcciones : null);
  fondo.onclick = e => { if (e.target === fondo) cerrarHoja(); };
  document.addEventListener('keydown', escHoja);
  fondo.hidden = false;
  return { hoja, acciones: zonaAcciones };
}

// ── Buscador de Morningstar ────────────────────────────────────────────────

/**
 * Campo de búsqueda con sugerencias. alElegir(resultado) recibe
 * { id, nombre, isin, tipo, clase, ticker, mercado, moneda }.
 */
export function buscadorMorningstar(E, api, alElegir, { inicial = '', autofoco = true } = {}) {
  const raiz = el('div', { class: 'buscador-ms' });
  const lista = el('div', { class: 'resultados', role: 'listbox' });
  const estado = el('p', { class: 'nota' }, 'Escribe el nombre, el ticker o el ISIN.');
  let pedida = 0;
  const campo = el('input', {
    class: 'campo', type: 'search', placeholder: 'Ej. Novavax, NVAX, IE00B4L5Y983, Cobas…', value: inicial,
    'aria-label': 'Buscar en Morningstar', autocomplete: 'off',
    oninput: debounce(() => buscar(), 380),
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } },
  });
  raiz.append(el('div', { class: 'buscador' }, icono('buscar'), campo), estado, lista);

  async function buscar() {
    const q = campo.value.trim();
    vaciar(lista);
    if (q.length < 2) { estado.textContent = 'Escribe el nombre, el ticker o el ISIN.'; return; }
    const yo = ++pedida;
    estado.textContent = 'Buscando en Morningstar… La primera búsqueda tarda unos segundos porque abre la conexión.';
    try {
      const r = await api.get(`/api/buscar?q=${encodeURIComponent(q)}`);
      if (yo !== pedida) return;
      const res = r.resultados || [];
      estado.textContent = res.length ? `${res.length} resultados` : 'No hay resultados. Prueba con el ISIN o con otra palabra del nombre.';
      for (const x of res) {
        const ya = E.porId.get(x.en_universo || x.id);
        lista.append(el('button', { class: 'resultado', type: 'button', role: 'option', onclick: () => alElegir(x, ya) },
          el('span', { class: 'r-nombre' }, x.nombre, ya ? el('span', { class: 'etiqueta-mini' }, 'ya en tu universo') : null),
          el('span', { class: 'r-meta' }, [x.clase, x.isin, x.ticker, x.mercado, x.moneda].filter(Boolean).join(', ')),
          el('span', { class: 'r-id' }, x.id)));
      }
    } catch (e) {
      if (yo === pedida) estado.textContent = `No se ha podido buscar: ${e.message}`;
    }
  }
  if (inicial) setTimeout(buscar, 0);
  if (autofoco) setTimeout(() => campo.focus(), 60);
  return raiz;
}

/** Categoría probable a partir del tipo y el nombre. */
export function categoriaProbable(r) {
  if (r.tipo === 'stock') return 'Acciones';
  const n = (r.nombre || '').toLowerCase();
  if (/(bond|renta fija|short duration|money market|monetari|tr[eé]sorerie|treasury|obligation|credit|high yield|duration|aggregate|corporate|govt|government|fixed income|cat bond)/.test(n)) return 'Renta Fija';
  if (/(mixto|mixta|allocation|balanced|flexible|multi[- ]asset|patrimonial|conservative|moderate)/.test(n)) return 'Mixto';
  return 'Renta Variable';
}

/**
 * Formulario para añadir al universo un resultado del buscador.
 * Devuelve el nodo; alConfirmar({ id, nombre, tipo, categoria, moneda, isin }).
 */
export function formularioActivo(r, alConfirmar, { textoBoton = 'Añadir al universo' } = {}) {
  const nombre = el('input', { class: 'campo', value: r.nombre || '', 'aria-label': 'Nombre' });
  const cat = el('select', { class: 'campo', 'aria-label': 'Categoría' },
    ...CATS.map(c => el('option', { value: c, selected: c === categoriaProbable(r) }, c)));
  const moneda = el('select', { class: 'campo', 'aria-label': 'Divisa del precio' },
    ...['EUR', 'USD', 'GBP', 'GBX', 'CHF', 'JPY', 'CAD', 'SEK', 'DKK', 'NOK'].map(m => el('option', { value: m, selected: m === (r.moneda || 'EUR') }, m)));
  return el('div', { class: 'formulario' },
    el('div', { class: 'ficha-activo' },
      el('strong', {}, r.nombre), el('span', { class: 'nota' }, [r.clase, r.isin, r.ticker, r.mercado, `ID ${r.id}`].filter(Boolean).join(', '))),
    el('div', { class: 'fila-form' },
      el('label', { class: 'campo-etiquetado', style: { flex: '2' } }, 'Nombre en la app', nombre),
      el('label', { class: 'campo-etiquetado' }, 'Categoría', cat),
      el('label', { class: 'campo-etiquetado', style: { maxWidth: '110px' } }, 'Divisa', moneda)),
    el('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
      el('button', { class: 'boton primario', type: 'button', onclick: () => alConfirmar({
        id: r.id, nombre: nombre.value.trim() || r.nombre, tipo: r.tipo, categoria: cat.value, moneda: moneda.value, isin: r.isin || undefined,
        perf_id: r.perf && r.perf !== r.id ? r.perf : undefined, meta_buscado: new Date().toISOString().slice(0, 10), meta_v: 2,
      }) }, textoBoton)));
}

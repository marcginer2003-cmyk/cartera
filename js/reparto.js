// Reparto de una cartera con movimientos: gráfico circular por activo o por categoría.
// Al pasar por encima (o tocar) cada porción sale qué es, cuánto vale y cuánto se ha ganado
// o perdido desde que se compró: el valor de hoy frente a lo que costó (precio medio), como
// en la tabla de posiciones. Lo usan la app del PC y la del iPhone.
import { el, vaciar, pct, dinero, ok, CATS, colorCat, css, mezclar, colorLinea, guardarLocal, leerLocal } from './util.js';
import { segmentado } from './componentes.js';
import * as G from './graficos.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pctSin = (v, d = 1) => pct(v, d).replace('+', '');
const pctS = (v, d = 1) => pct(v, d).replace('-', '−');
function euros(v, dec = 0) {
  const r = Math.round(v * 10 ** dec) / 10 ** dec;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${dinero(Math.abs(r), 'EUR', dec)}`;
}
const signoE = v => (ok(v) && Math.abs(v) >= 0.5 ? (v > 0 ? 'sube' : 'baja') : '');

// por activo, ocho tonos bien distintos entre sí; del noveno al decimosexto, los mismos más claros
function colorPorcion(k) {
  const { color } = colorLinea(k % 8);
  return k % 16 < 8 ? color : mezclar(color, '#ffffff', 0.45);
}

/** Las porciones: [{ nombre, valor, color, coste, cobrado, n, precioMedio, id, efectivo }]. */
export function partesReparto({ abiertas, costes, efectivo, modo }) {
  const pos = abiertas.filter(x => x.valor > 0.005).map(x => {
    const k = costes.get(x.id) || { coste: 0, titulos: 0, realizado: 0, dividendos: 0 };
    return {
      id: x.id, a: x.a, nombre: x.a?.nombre || x.id, valor: x.valor, coste: k.coste || 0, n: 1,
      cobrado: (k.realizado || 0) + (k.dividendos || 0),
      precioMedio: k.titulos > 0 ? k.coste / k.titulos : NaN,
    };
  }).sort((a, b) => b.valor - a.valor);
  let out;
  if (modo === 'categoria') {
    out = CATS.map(cat => {
      const xs = pos.filter(x => (CATS.includes(x.a?.categoria) ? x.a.categoria : 'Otros') === cat);
      const suma = k => xs.reduce((s, x) => s + x[k], 0);
      return { nombre: cat, color: colorCat(cat), valor: suma('valor'), coste: suma('coste'), cobrado: suma('cobrado'), n: xs.length };
    }).filter(x => x.valor > 0.005).sort((a, b) => b.valor - a.valor);
  } else {
    out = pos.map((x, k) => ({ ...x, color: colorPorcion(k) }));
  }
  if (efectivo > 0.5) out.push({ nombre: 'Efectivo', valor: efectivo, color: css('--texto-3'), coste: 0, cobrado: 0, n: 0, efectivo: true });
  return out;
}

function ventanita(x, total, T) {
  const lineas = [
    `<div style="font-weight:650;max-width:260px;white-space:normal;line-height:1.3">${esc(x.nombre)}</div>`,
    `<div style="color:${T.texto2};margin-top:1px">${dinero(x.valor, 'EUR')} · ${pctSin(x.valor / total)} de la cartera</div>`,
  ];
  if (!x.efectivo && x.coste > 0.005) {
    const g = x.valor - x.coste;
    const color = Math.abs(g) < 0.5 ? T.texto : g > 0 ? css('--sube') : css('--baja');
    lineas.push(`<div style="margin-top:6px;font-weight:650;font-size:13px;color:${color}">${euros(g)} · ${pctS(g / x.coste)} desde la compra</div>`);
    lineas.push(`<div style="color:${T.texto2}">Invertido ${dinero(x.coste, 'EUR')}${x.n === 1 && ok(x.precioMedio) ? `, a ${dinero(x.precioMedio, 'EUR', 2)} de media` : x.n > 1 ? ` en ${x.n} activos` : ''}</div>`);
  }
  if (!x.efectivo && Math.abs(x.cobrado) >= 0.5) {
    lineas.push(`<div style="color:${T.texto2}">Además, ${euros(x.cobrado)} ya cobrados en ventas y dividendos</div>`);
  }
  return lineas.join('');
}

/**
 * El bloque entero: { selector, cuerpo }. Cada app lo mete en su panel.
 * vertical: el gráfico arriba y la lista debajo (en el PC, al lado del gráfico de evolución).
 */
export function bloqueReparto({ abiertas, costes, efectivo, total, vertical = false }) {
  let modo = leerLocal('reparto_por', 'activo');
  const cuerpo = el('div', { class: `donut-reparto${vertical ? ' vertical' : ''}` });
  const pintar = () => {
    vaciar(cuerpo);
    const partes = partesReparto({ abiertas, costes, efectivo, modo });
    const grafico = el('div', { class: 'donut' });
    let g = null, tocada = null;
    const resaltar = (i, si) => {
      if (!g) return;
      g.dispatchAction({ type: si ? 'highlight' : 'downplay', seriesIndex: 0, dataIndex: i });
      g.dispatchAction(si ? { type: 'showTip', seriesIndex: 0, dataIndex: i } : { type: 'hideTip' });
    };
    const leyenda = el('div', { class: 'leyenda-donut' }, ...partes.map((x, i) => {
      const gan = !x.efectivo && x.coste > 0.005 ? x.valor - x.coste : null;
      // con ratón, al pasar por encima; con el dedo, al tocar (se queda hasta tocar otra)
      return el('div', { class: 'fila-leyenda con-ganancia', tabindex: '0',
        onpointerenter: e => { if (e.pointerType === 'mouse') resaltar(i, true); },
        onpointerleave: e => { if (e.pointerType === 'mouse') resaltar(i, false); },
        onclick: () => { if (tocada !== null) resaltar(tocada, false); tocada = i; resaltar(i, true); },
        onfocus: () => resaltar(i, true), onblur: () => { resaltar(i, false); if (tocada === i) tocada = null; } },
      el('span', { class: 'clave-caja', style: { background: x.color } }),
      el('span', { class: 'n', title: x.nombre }, x.nombre),
      el('span', { class: `g num ${signoE(gan)}` }, gan === null ? '' : euros(gan)),
      el('b', { class: 'p' }, pctSin(x.valor / total)));
    }));
    cuerpo.append(grafico, leyenda);
    const n = abiertas.filter(x => x.valor > 0.005).length;
    requestAnimationFrame(() => {
      g = G.donut(grafico, partes, { centro: dinero(total, 'EUR'), sub: `${n} ${n === 1 ? 'posición' : 'posiciones'}`, tip: (x, T) => ventanita(x, total, T) });
    });
  };
  const selector = segmentado([{ id: 'activo', texto: 'Por activo' }, { id: 'categoria', texto: 'Por categoría' }], modo,
    id => { modo = id; guardarLocal('reparto_por', id); pintar(); }, { pequeno: true, etiqueta: 'Reparto por' });
  pintar();
  return { selector, cuerpo };
}

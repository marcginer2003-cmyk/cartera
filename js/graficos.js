// Gráficos con ECharts, vestidos con los colores del sistema
import { css, fecha, fechaDia, fechaMes, pct, num, ok, DIA, precioActivo, precioEje } from './util.js';

const vivos = new Set();

export function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function crear(div, aislado = false) {
  const g = echarts.init(div, null, { renderer: 'canvas' });
  const ro = new ResizeObserver(() => g.resize());
  ro.observe(div);
  g.__ro = ro;
  if (!aislado) vivos.add(g);
  return g;
}

export function destruirTodos() {
  for (const g of vivos) { g.__ro?.disconnect(); g.dispose(); }
  vivos.clear();
}

function tema() {
  return {
    texto: css('--texto'), texto2: css('--texto-2'), texto3: css('--texto-3'),
    sep: css('--separador'), sepFuerte: css('--separador-fuerte'),
    sup: css('--superficie'), elevada: css('--elevada'), fuente: css('--fuente'),
  };
}

function tooltipBase(T) {
  return {
    backgroundColor: T.elevada,
    borderWidth: 0,
    padding: [8, 10],
    textStyle: { color: T.texto, fontFamily: T.fuente, fontSize: 12 },
    extraCssText: 'border-radius:9px; box-shadow:0 10px 30px rgba(0,0,0,.16), 0 0 0 .5px rgba(0,0,0,.1);',
    confine: true,
  };
}

function formatoEjeFecha(dias) {
  return v => (dias < 120 ? fechaDia(v) : fechaMes(v));
}

/**
 * Gráfico de líneas temporales.
 * series: [{ id, nombre, color, datos: [[t, v]], ancho, area, apagada }]
 * opciones: { modo: 'base'|'caida'|'nivel', log, referencia, dias, alturaTooltip }
 */
export function lineas(div, series, opciones = {}) {
  const T = tema();
  const g = crear(div, opciones.aislado);
  const modo = opciones.modo || 'base';
  let pasoEje = 1;
  if (modo === 'precio') {   // lo que hay entre dos marcas del eje, para saber cuántos decimales poner
    let lo = Infinity, hi = -Infinity;
    for (const s of series) for (const d of s.datos) if (ok(d[1])) { lo = Math.min(lo, d[1]); hi = Math.max(hi, d[1]); }
    pasoEje = hi > lo ? (hi - lo) / 5 : Math.abs(hi) / 5;
  }
  const fmtY = modo === 'caida'
    ? v => `${num(v).replace(',00', '')} %`
    : modo === 'precio' ? v => precioEje(v, pasoEje, opciones.moneda)
    : modo === 'euros'
      ? v => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} mil €` : `${v.toLocaleString('es-ES', { maximumFractionDigits: 0 })} €`)
      : v => Math.abs(v) >= 1000 ? v.toLocaleString('es-ES', { maximumFractionDigits: 0 }) : v.toLocaleString('es-ES', { maximumFractionDigits: 1 });

  const formatoValor = (v) => {
    if (!ok(v)) return 'n/d';
    if (modo === 'caida') return pct(v / 100);
    if (modo === 'base') return pct(v / 100 - 1);
    if (modo === 'precio') return precioActivo(v, opciones.moneda);
    if (modo === 'euros') return v.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
    return num(v);
  };

  const maxFilas = opciones.maxFilasTooltip || 14;
  const muchas = series.length > 8;

  g.setOption({
    animation: false,
    textStyle: { fontFamily: T.fuente },
    grid: { left: 8, right: opciones.etiquetasFinales ? 120 : 16, top: 14, bottom: 8, containLabel: true },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: T.sepFuerte } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: T.texto2, fontSize: 11, hideOverlap: true, formatter: formatoEjeFecha(opciones.dias || 365) },
      axisPointer: { label: { show: false } },
    },
    yAxis: {
      type: opciones.log && modo === 'base' ? 'log' : 'value',
      scale: true,
      position: 'right',
      splitNumber: 5,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: T.sep, width: 1 } },
      axisLabel: { color: T.texto2, fontSize: 11, formatter: fmtY },
      max: modo === 'caida' ? 0 : undefined,
    },
    tooltip: {
      ...tooltipBase(T),
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: T.texto3, width: 1 } },
      formatter: params => {
        if (!params.length) return '';
        const t = params[0].value[0];
        const filas = params
          .filter(p => p.seriesId !== 'marcas' && ok(p.value[1]))
          .sort((a, b) => b.value[1] - a.value[1]);
        let lista = filas;
        let resto = 0;
        if (filas.length > maxFilas) {
          const mitad = Math.floor(maxFilas / 2);
          lista = [...filas.slice(0, mitad), null, ...filas.slice(-mitad)];
          resto = filas.length - 2 * mitad;
        }
        const html = lista.map(p => p === null
          ? `<div style="color:${T.texto3};padding:2px 0 2px 22px">y ${resto} más</div>`
          : `<div style="display:flex;align-items:center;gap:8px;line-height:1.55">
               <span style="width:14px;height:2.5px;border-radius:2px;background:${series[p.seriesIndex]?.discontinua ? `repeating-linear-gradient(90deg, ${p.color} 0 4px, transparent 4px 6px)` : p.color};flex:none"></span>
               <span style="font-weight:650;font-variant-numeric:tabular-nums;min-width:64px;text-align:right">${formatoValor(p.value[1])}</span>
               <span style="color:${T.texto2};max-width:230px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.seriesName)}</span>
             </div>`).join('');
        // con años de datos cada píxel son varios días: valen las marcas que caen bajo el ratón
        const datos0 = series[0]?.datos || [];
        const margen = Math.max(0.5 * DIA, ((datos0[datos0.length - 1]?.[0] ?? 0) - (datos0[0]?.[0] ?? 0)) / 220);
        const delDia = (opciones.marcas || []).filter(m => Math.abs(m.t - t) <= margen)
          .map(m => (m.t === t ? m.html : m.html.replace('<b>', `<span style="color:${T.texto2}">${fecha(m.t)}</span> <b>`)));
        const movs = delDia.length ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid ${T.sep}">${delDia.join('')}</div>` : '';
        return `<div style="color:${T.texto2};margin-bottom:4px">${fecha(t)}</div>${html}${movs}`;
      },
    },
    series: series.map((s, i) => ({
      id: s.id || String(i),
      name: s.nombre,
      type: 'line',
      data: s.datos,
      showSymbol: false,
      symbol: 'circle',
      symbolSize: 7,
      smooth: false,
      sampling: s.datos.length > 1500 ? 'lttb' : undefined,
      connectNulls: false,
      lineStyle: { color: s.color, width: s.ancho || (muchas ? 1.6 : 2), cap: 'round', join: 'round', opacity: s.apagada ? 0.55 : 1, type: s.discontinua ? [6, 4] : 'solid' },
      itemStyle: { color: s.color, borderColor: T.sup, borderWidth: 2 },
      areaStyle: s.area ? {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: s.color + '2A' }, { offset: 1, color: s.color + '00' },
        ]),
        origin: modo === 'caida' ? 'end' : 'auto',
      } : undefined,
      emphasis: { focus: muchas ? 'series' : 'none', lineStyle: { width: (s.ancho || 2) + 1 } },
      blur: { lineStyle: { opacity: 0.15 } },
      triggerLineEvent: true,
      z: s.z || 2,
      endLabel: opciones.etiquetasFinales && s.etiqueta ? {
        show: true, formatter: () => s.etiqueta, color: T.texto, fontSize: 11.5, fontWeight: 600, distance: 8,
      } : undefined,
      markLine: i === 0 && opciones.referencia !== undefined ? {
        silent: true, symbol: 'none',
        lineStyle: { color: T.texto3, type: [2, 3], width: 1 },
        label: { show: false },
        data: [{ yAxis: opciones.referencia }],
      } : undefined,
    })).concat(opciones.marcas?.length ? [{
      // compras (punto relleno) y ventas (aro) de cada cartera, en su color
      id: 'marcas',
      name: 'Compras y ventas',
      type: 'scatter',
      z: 6,
      symbol: 'circle',
      symbolSize: m => (m[2] === 'venta' ? 10 : 9),
      data: opciones.marcas.map(m => ({
        value: [m.t, m.v, m.tipo],
        itemStyle: m.tipo === 'venta'
          ? { color: T.sup, borderColor: m.color, borderWidth: 2.6 }
          : { color: m.color, borderColor: T.sup, borderWidth: 1.6 },
      })),
      emphasis: { scale: 1.5 },
    }] : []),
  });
  return g;
}

/**
 * Dispersión riesgo / rentabilidad.
 * puntos: [{ nombre, x, y, color, forma: 'circle'|'diamond', tam, etiqueta, sub }]
 */
export function dispersion(div, puntos, opciones = {}) {
  const T = tema();
  const g = crear(div);
  const { xMin, xMax, yMin, yMax } = opciones.limites || {};
  const enX = opciones.nombreX || 'Volatilidad';
  const ejePct = v => `${(v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`;
  g.setOption({
    animation: false,
    textStyle: { fontFamily: T.fuente },
    grid: { left: 12, right: 40, top: 36, bottom: 30, containLabel: true },
    xAxis: {
      type: 'value', name: enX, nameLocation: 'middle', nameGap: 28,
      nameTextStyle: { color: T.texto2, fontSize: 12 },
      axisLine: { lineStyle: { color: T.sepFuerte } }, axisTick: { show: false },
      splitLine: { lineStyle: { color: T.sep } },
      axisLabel: { color: T.texto2, fontSize: 11, formatter: ejePct },
      min: xMin ?? 0, max: xMax,
    },
    yAxis: {
      type: 'value', name: opciones.nombreY || 'Rentabilidad', nameTextStyle: { color: T.texto2, fontSize: 12, align: 'left' },
      axisLine: { show: false }, axisTick: { show: false },
      splitLine: { lineStyle: { color: T.sep } },
      axisLabel: { color: T.texto2, fontSize: 11, formatter: ejePct },
      min: yMin, max: yMax,
    },
    tooltip: {
      ...tooltipBase(T), trigger: 'item',
      formatter: p => {
        const d = p.data.ref;
        return `<div style="font-weight:650;margin-bottom:2px">${esc(d.nombre)}</div>
          <div style="color:${T.texto2}">${esc(d.sub || '')}</div>
          <div style="margin-top:4px;font-variant-numeric:tabular-nums">${esc(opciones.nombreY || 'Rentabilidad')}: <b>${pct(d.y)}</b><br>${esc(enX)}: <b>${pct(d.x).replace(/^\+/, '')}</b></div>`;
      },
    },
    series: [...(opciones.linea ? [{
      type: 'line', data: opciones.linea, showSymbol: false, silent: true, z: 1, smooth: 0.2,
      lineStyle: { color: T.texto3, width: 2 }, tooltip: { show: false },
      markArea: opciones.banda ? {
        silent: true, itemStyle: { color: css('--acento-suave') },
        label: { show: true, position: 'insideTop', color: T.texto2, fontSize: 11, fontFamily: T.fuente },
        data: [[{ name: opciones.banda.nombre, xAxis: opciones.banda.desde }, { xAxis: opciones.banda.hasta }]],
      } : undefined,
    }] : []), {
      type: 'scatter', cursor: opciones.alPulsar ? 'pointer' : 'default',
      data: puntos.map(p => ({
        value: [p.x, p.y], ref: p,
        symbol: p.forma || 'circle', symbolSize: p.tam || 9,
        itemStyle: { color: p.color, borderColor: T.sup, borderWidth: 2, opacity: p.apagado ? 0.5 : 1 },
        label: p.etiqueta ? { show: true, formatter: p.etiqueta, position: 'right', distance: 10, color: T.texto, fontSize: 11.5, fontWeight: 600, backgroundColor: T.sup, padding: [1, 3], borderRadius: 3 } : undefined,
        z: p.cartera ? 5 : 2,
      })),
      emphasis: { scale: 1.4 },
      labelLayout: { moveOverlap: 'shiftY', hideOverlap: false },
      labelLine: { show: true, lineStyle: { color: T.texto3, width: 1 } },
    }],
  });
  if (opciones.alPulsar) g.on('click', p => { if (p.data?.ref) opciones.alPulsar(p.data.ref); });
  return g;
}

export const DIA_MS = DIA;


/**
 * Barras verticales con el valor encima (rentabilidades por periodos o por años).
 * series: [{ nombre, valores, color? }]; la primera se pinta verde o roja según el signo.
 */
export function barras(div, categorias, series, { formato = v => pct(v, 2) } = {}) {
  const T = tema();
  const g = crear(div);
  const sube = css('--sube-marca'), baja = css('--baja-marca');
  g.setOption({
    animation: false,
    grid: { left: 44, right: 12, top: 26, bottom: series.length > 1 ? 44 : 28 },
    legend: series.length > 1 ? { bottom: 0, textStyle: { color: T.texto2, fontFamily: T.fuente, fontSize: 11.5 }, itemWidth: 12, itemHeight: 8 } : undefined,
    tooltip: { ...tooltipBase(T), trigger: 'axis', axisPointer: { type: 'shadow' },
      valueFormatter: v => (v == null ? 'sin datos' : formato(v)) },
    xAxis: { type: 'category', data: categorias, axisTick: { show: false },
      axisLine: { lineStyle: { color: T.sepFuerte } }, axisLabel: { color: T.texto2, fontFamily: T.fuente, fontSize: 11.5, interval: 0, hideOverlap: false } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: T.sep } }, axisLabel: { color: T.texto3, fontFamily: T.fuente, fontSize: 11, formatter: v => `${Math.round(v * 100)} %` } },
    series: series.map((s, k) => ({
      name: s.nombre, type: 'bar', barCategoryGap: series.length > 1 ? '28%' : '22%', barMaxWidth: 46,
      itemStyle: { color: k === 0 ? sube : (s.color || T.texto3) },
      data: s.valores.map(v => (v == null ? null : {
        value: v,
        itemStyle: { color: k === 0 ? (v >= 0 ? sube : baja) : (s.color || T.texto3), borderRadius: v >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4] },
      })),
      label: { show: true, position: 'top', formatter: p => (p.value == null ? '' : formato(p.value)),
        color: k === 0 ? T.texto : T.texto3, fontFamily: T.fuente, fontSize: series.length > 1 ? 10 : 11.5, fontWeight: k === 0 ? 600 : 400 },
    })),
  });
  return g;
}

/** Donut con el total en el centro. partes: [{ nombre, valor, color }]. */
// tip(parte, T): html propio para la ventanita de cada porción
export function donut(div, partes, { centro = '', sub = '', formato = v => v, tip = null } = {}) {
  const T = tema();
  const g = crear(div);
  const total = partes.reduce((s, x) => s + x.valor, 0) || 1;
  g.setOption({
    animation: false,
    tooltip: { ...tooltipBase(T), trigger: 'item',
      formatter: p => (tip && partes[p.dataIndex]
        ? tip(partes[p.dataIndex], T)
        : `<div style="font-weight:600">${esc(p.name)}</div><div>${formato(p.value)}, ${pct(p.value / total, 1).replace('+', '')}</div>`) },
    title: { text: centro, subtext: sub, left: 'center', top: 'center', itemGap: 4,
      textStyle: { color: T.texto, fontFamily: T.fuente, fontSize: 19, fontWeight: 650 },
      subtextStyle: { color: T.texto2, fontFamily: T.fuente, fontSize: 11.5 } },
    series: [{ type: 'pie', radius: ['58%', '84%'], center: ['50%', '50%'], avoidLabelOverlap: true,
      label: { show: false }, labelLine: { show: false },
      itemStyle: { borderColor: T.sup, borderWidth: 2 },
      emphasis: { scale: true, scaleSize: 4 },
      data: partes.map(x => ({ name: x.nombre, value: x.valor, itemStyle: { color: x.color } })) }],
  });
  return g;
}

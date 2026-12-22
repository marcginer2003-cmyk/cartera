// Gráfico de líneas para el dedo: al deslizarlo se ve cada día, como en la app Bolsa.
import { css, fecha } from './util.js';

function paso(rango, n) {
  const bruto = rango / Math.max(n, 1);
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const f = bruto / pot;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pot;
}

function ultimoMenorIgual(t, x) {
  let lo = 0, hi = t.length - 1, r = 0;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (t[m] <= x) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}

/**
 * series: [{ t: [ms], y: [valor], color, ancho, discontinua, area }]; la primera manda.
 * formatoEje(v) para las etiquetas de la derecha; base: línea de puntos (100 = sin cambio).
 * alMover(k) recibe la posición dentro de la primera serie, o null al soltar.
 */
export function graficoTactil(div, { series, formatoEje = v => String(v), base = null, alMover = () => {}, alto = 210, marcas = [] }) {
  const lienzo = document.createElement('canvas');
  lienzo.className = 'lienzo-tactil';
  lienzo.style.height = `${alto}px`;
  lienzo.setAttribute('role', 'img');
  div.append(lienzo);
  const g = lienzo.getContext('2d');
  const pri = series[0];
  let W = 0, H = 0, toque = null, activo = false;
  const n = pri?.t.length || 0;
  if (n < 2) return { destruir() {} };
  const t0 = pri.t[0], t1 = pri.t[n - 1];

  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (let k = 0; k < s.t.length; k++) {
    if (s.t[k] < t0 || s.t[k] > t1) continue;
    const v = s.y[k];
    if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  }
  if (base != null) { lo = Math.min(lo, base); hi = Math.max(hi, base); }
  if (!(hi > lo)) { hi = lo + 1; lo -= 1; }
  const margen = (hi - lo) * 0.08;
  lo -= margen; hi += margen;
  const ARR = 10, ABA = 22;
  let DER = 46;   // sitio para las etiquetas de la derecha; crece si son largas (12.345,00 €)

  const X = t => ((t - t0) / (t1 - t0 || 1)) * (W - DER);
  const Y = v => ARR + ((hi - v) / (hi - lo)) * (H - ARR - ABA);

  function dibujar() {
    const dpr = window.devicePixelRatio || 1;
    W = lienzo.clientWidth; H = lienzo.clientHeight;
    if (!W || !H) return;
    if (lienzo.width !== Math.round(W * dpr)) { lienzo.width = Math.round(W * dpr); lienzo.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const fuente = css('--fuente');
    const sep = css('--separador'), t2 = css('--texto-2'), t3 = css('--texto-3');

    // rejilla con tres o cuatro valores redondos
    const p = paso(hi - lo, 3);
    g.font = `11px ${fuente}`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    DER = 46;
    for (let v = Math.ceil(lo / p) * p; v <= hi; v += p) DER = Math.max(DER, Math.ceil(g.measureText(formatoEje(v, p)).width) + 10);
    for (let v = Math.ceil(lo / p) * p; v <= hi; v += p) {
      const y = Math.round(Y(v)) + 0.5;
      g.strokeStyle = sep; g.lineWidth = 1; g.setLineDash([]);
      g.beginPath(); g.moveTo(0, y); g.lineTo(W - DER + 4, y); g.stroke();
      g.fillStyle = t2;
      g.fillText(formatoEje(v, p), W - DER + 8, y);
    }
    if (base != null) {
      const y = Math.round(Y(base)) + 0.5;
      g.strokeStyle = t3; g.setLineDash([2, 3]); g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, y); g.lineTo(W - DER + 4, y); g.stroke();
      g.setLineDash([]);
    }
    // fechas de los extremos
    g.fillStyle = t2; g.textBaseline = 'alphabetic';
    g.textAlign = 'left'; g.fillText(fecha(t0), 0, H - 5);
    g.textAlign = 'right'; g.fillText(fecha(t1), W - DER, H - 5);

    // series, de la última a la primera (la principal queda encima)
    for (let si = series.length - 1; si >= 0; si--) {
      const s = series[si];
      g.beginPath();
      let dentro = false, primeraX = null, ultimaX = null;
      for (let k = 0; k < s.t.length; k++) {
        const v = s.y[k];
        if (!Number.isFinite(v) || s.t[k] < t0 || s.t[k] > t1) { dentro = false; continue; }
        const x = X(s.t[k]), y = Y(v);
        if (!dentro) { g.moveTo(x, y); dentro = true; if (primeraX == null) primeraX = x; } else g.lineTo(x, y);
        ultimaX = x;
      }
      g.strokeStyle = s.color; g.lineWidth = s.ancho || 2; g.lineJoin = 'round'; g.lineCap = 'round';
      g.setLineDash(s.discontinua ? [4, 4] : []);
      g.globalAlpha = toque && si > 0 ? 0.8 : 1;
      g.stroke();
      g.setLineDash([]); g.globalAlpha = 1;
      if (s.area && primeraX != null) {
        g.lineTo(ultimaX, H - ABA); g.lineTo(primeraX, H - ABA); g.closePath();
        const grad = g.createLinearGradient(0, ARR, 0, H - ABA);
        grad.addColorStop(0, `${s.color}33`); grad.addColorStop(1, `${s.color}00`);
        g.fillStyle = grad; g.fill();
      }
    }

    // compras (punto relleno) y ventas (aro), en el color de cada cartera
    const fondo = css('--fondo');
    for (const m of marcas) {
      if (m.t < t0 || m.t > t1) continue;
      const k = ultimoMenorIgual(pri.t, m.t);
      const v = pri.y[k];
      if (!Number.isFinite(v)) continue;
      g.beginPath(); g.arc(X(pri.t[k]), Y(v), m.tipo === 'venta' ? 4.5 : 4.2, 0, 2 * Math.PI);
      if (m.tipo === 'venta') { g.fillStyle = fondo; g.fill(); g.lineWidth = 2.4; g.strokeStyle = m.color; g.stroke(); }
      else { g.fillStyle = m.color; g.fill(); g.lineWidth = 1.5; g.strokeStyle = fondo; g.stroke(); }
    }

    if (toque != null) {
      const tt = pri.t[toque];
      const x = Math.round(X(tt)) + 0.5;
      g.strokeStyle = t3; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, ARR - 4); g.lineTo(x, H - ABA); g.stroke();
      for (const s of series) {
        const k = s === pri ? toque : ultimoMenorIgual(s.t, tt);
        const v = s.y[k];
        if (!Number.isFinite(v)) continue;
        g.beginPath(); g.arc(X(s.t[k]), Y(v), s === pri ? 5 : 4, 0, 2 * Math.PI);
        g.fillStyle = s.color; g.fill();
        g.lineWidth = 2; g.strokeStyle = css('--fondo'); g.stroke();
      }
    }
  }

  const indiceEn = clientX => {
    const r = lienzo.getBoundingClientRect();
    const x = Math.min(Math.max(clientX - r.left, 0), W - DER);
    const t = t0 + (x / (W - DER || 1)) * (t1 - t0);
    let k = ultimoMenorIgual(pri.t, t);
    if (k < n - 1 && Math.abs(pri.t[k + 1] - t) < Math.abs(pri.t[k] - t)) k++;
    while (k > 0 && !Number.isFinite(pri.y[k])) k--;
    return k;
  };
  const cerca = k => {
    if (!marcas.length) return [];
    const x = X(pri.t[k]);
    return marcas.filter(m => m.t >= t0 && m.t <= t1 && Math.abs(X(m.t) - x) <= 5);
  };
  const mover = e => {
    const k = indiceEn(e.clientX);
    if (k !== toque) { toque = k; dibujar(); alMover(k, cerca(k)); }
  };
  const soltar = () => { activo = false; if (toque != null) { toque = null; dibujar(); alMover(null); } };
  lienzo.addEventListener('pointerdown', e => { activo = true; mover(e); });
  lienzo.addEventListener('pointermove', e => { if (activo || e.pointerType === 'mouse') mover(e); });
  lienzo.addEventListener('pointerup', soltar);
  lienzo.addEventListener('pointercancel', soltar);
  lienzo.addEventListener('pointerleave', soltar);

  const ro = new ResizeObserver(() => dibujar());
  ro.observe(lienzo);
  dibujar();
  return { destruir() { ro.disconnect(); } };
}

/** Línea mínima sin ejes para las tarjetas de la portada. */
export function minigrafico(lienzo, ys, color) {
  const pintar = () => {
    const dpr = window.devicePixelRatio || 1;
    const W = lienzo.clientWidth, H = lienzo.clientHeight;
    if (!W || !H) return;
    lienzo.width = Math.round(W * dpr); lienzo.height = Math.round(H * dpr);
    const g = lienzo.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vals = ys.filter(Number.isFinite);
    if (vals.length < 2) return;
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (!(hi > lo)) { hi += 1; lo -= 1; }
    const X = k => (k / (ys.length - 1)) * (W - 2) + 1;
    const Y = v => 3 + ((hi - v) / (hi - lo)) * (H - 6);
    g.beginPath();
    let empezado = false;
    ys.forEach((v, k) => { if (!Number.isFinite(v)) return; if (!empezado) { g.moveTo(X(k), Y(v)); empezado = true; } else g.lineTo(X(k), Y(v)); });
    g.strokeStyle = color; g.lineWidth = 1.6; g.lineJoin = 'round'; g.stroke();
  };
  requestAnimationFrame(pintar);
}

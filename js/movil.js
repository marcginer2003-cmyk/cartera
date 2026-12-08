// Cartera en el iPhone. Solo para mirar: los datos los publica, cifrados, la app del PC.
import { el, vaciar, poner, deIso, fecha, fechaIso, pct, num, dinero, signo, ok, ND, CATS, colorCat, tonoActivo, css, guardarLocal, leerLocal, DIA, entradasYSalidas, colorCartera } from './util.js';
import { PERIODOS, calcularVentana, ventanaReal, metricas, extremos, serieCartera, carteraReal, posiciones, costesHasta, gananciaPeriodo } from './calc.js';
import { aviso, bloqueAnalisis, tablaCalendario, segmentado } from './componentes.js';
import { panelCostesExposicion } from './exposicion.js';
import * as G from './graficos.js';
import * as K from './cripto.js';
import { graficoTactil, minigrafico } from './tactil.js';
import { aplicarVivo, peticionVivo } from './vivo.js';
import { diasDe, mesDe, mesesPosibles, rejillaMes, aportaciones, euros, pctD, signoDia, nombreMes, soloMes, diaLargo, diaCorto } from './diario.js';

const PERIODOS_M = ['1D', '1S', '1M', '3M', '6M', 'YTD', '1A', '3A', '5A', 'MAX'];
// horizonte de las tarjetas de la portada
const HORIZONTES = [['1D', '1 día'], ['1S', '1 semana'], ['1M', '1 mes'], ['3M', '3 meses'], ['6M', '6 meses'],
  ['YTD', 'Este año'], ['1A', '1 año'], ['3A', '3 años'], ['5A', '5 años'], ['MAX', 'Desde el inicio']];
const fmtTit = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 4 });
const fmtHora = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
const fmtLarga = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const app = document.getElementById('app');
const aPeriodo = id => (id === 'RANGO' && !leerLocal('m_rango', null) ? '1A' : id);

// El mismo estado que usan los componentes de la app del PC
const E = {
  t: [], activos: [], porId: new Map(), carteras: [], divisas: {}, rf: 0, ajustes: {}, moneda: 'EUR',
  periodo: aPeriodo(leerLocal('m_periodo', '1A')),
  periodoActivo: aPeriodo(leerLocal('m_periodo_activo', '1A')),
  rango: leerLocal('m_rango', null),          // fechas elegidas a mano: { desde, hasta }
  horizonte: leerLocal('m_horizonte', '1D'),  // el de las tarjetas de la portada
  vivo: null,                                 // cotizaciones en directo aplicadas
  activa: null, nombreCartera: '', esReal: false, real: null, pCartera: null, movs: [],
};
const ctx = { aviso, actualizar() {}, ir() {}, repintar: () => pintar({ mismoScroll: true }) };

let P = null;               // lo que hay dentro de privado.bin
let llaveSesion = null;     // la clave de la contraseña, mientras la app está abierta
let firmaPrivado = '', firmaPrecios = '', cargadoEn = 0;
let infoActual = null;      // sal e iteraciones del privado.bin abierto
const reales = new Map();
const scrolls = new Map();
let limpiezas = [];

// ── Iconos propios (los del PC no tienen flechas laterales) ────────────────

function svg(d, { ancho = 2, caja = '0 0 24 24' } = {}) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', caja); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', String(ancho)); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = d;
  return s;
}
const ic = {
  atras: () => svg('<path d="M15 5l-7 7 7 7"/>', { ancho: 2.6 }),
  siguiente: () => svg('<path d="M9 5l7 7-7 7"/>', { ancho: 2.4 }),
  ajustes: () => svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', { ancho: 1.7 }),
  recargar: () => svg('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>', { ancho: 2.2 }),
  calendario: () => svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>', { ancho: 2 }),
  abajo: () => svg('<path d="M7 10l5 5 5-5"/>', { ancho: 2.4 }),
  candado: () => svg('<rect x="5" y="11" width="14" height="9.5" rx="2.2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', { ancho: 1.8 }),
};

// ── Descarga y descifrado ──────────────────────────────────────────────────

async function bajar(ruta) {
  const r = await fetch(ruta, { cache: 'no-cache' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${ruta}: ${r.status}`);
  return r.arrayBuffer();
}

async function firma(...bufs) {
  const partes = await Promise.all(bufs.map(b => (b ? crypto.subtle.digest('SHA-256', b) : new ArrayBuffer(0))));
  return partes.map(h => [...new Uint8Array(h)].slice(0, 6).map(x => x.toString(16).padStart(2, '0')).join('')).join('');
}

async function cargarPrecios() {
  const clave = await K.claveDatos(P.clave);
  const años = new Set((P.años || []).map(String));
  const hoy = new Date().getFullYear();
  años.add(String(hoy));
  const lista = [...años].sort();
  const bufs = await Promise.all(lista.map(a => bajar(`datos/p/${a}.bin`).catch(() => null)));
  const f = await firma(...bufs);
  if (f === firmaPrecios && E.t.length) return false;
  const trozos = [];
  for (let k = 0; k < lista.length; k++) {
    if (!bufs[k]) continue;
    try { trozos.push(await K.abrir(bufs[k], clave, `p/${lista[k]}`)); } catch (e) { console.warn('No se ha podido abrir', lista[k], e); }
  }
  construir(trozos);
  firmaPrecios = f;
  cargadoEn = Date.now();
  return true;
}

// Mismo eje de fechas y mismas series que la app del PC
function construir(trozos) {
  const ids = new Set(P.activos.map(a => a.id));
  const filas = [];
  for (const tr of trozos) {
    const f = tr.p?.f || [], s = tr.p?.s || {};
    const cols = Object.keys(s).filter(id => ids.has(id));
    for (let r = 0; r < f.length; r++) if (cols.some(id => s[id][r] != null)) filas.push([deIso(f[r]), s, r]);
  }
  filas.sort((a, b) => a[0] - b[0]);
  const n = filas.length;
  E.t = filas.map(x => x[0]);
  E.activos = P.activos.map(a => {
    const p = new Float64Array(n).fill(NaN);
    let hay = false;
    for (let i = 0; i < n; i++) {
      const v = filas[i][1][a.id]?.[filas[i][2]];
      if (v > 0) { p[i] = v; hay = true; }
    }
    return { ...a, p: hay ? p : null };
  });
  E.porId = new Map(E.activos.map(a => [a.id, a]));

  // tipos de cambio: el último conocido en cada fecha del eje
  const fx = [];
  const monedas = new Set();
  for (const tr of trozos) {
    const f = tr.x?.f || [], s = tr.x?.s || {};
    Object.keys(s).forEach(m => monedas.add(m));
    for (let r = 0; r < f.length; r++) fx.push([deIso(f[r]), s, r]);
  }
  fx.sort((a, b) => a[0] - b[0]);
  E.divisas = {};
  for (const m of monedas) {
    const out = new Float64Array(n).fill(NaN);
    let j = 0, ultimo = NaN;
    for (let i = 0; i < n; i++) {
      while (j < fx.length && fx[j][0] <= E.t[i]) { const v = fx[j][1][m]?.[fx[j][2]]; if (v > 0) ultimo = v; j++; }
      out[i] = ultimo;
    }
    E.divisas[m] = out;
  }

  E.carteras = P.carteras || [];
  E.ajustes = P.ajustes || {};
  E.rf = +E.ajustes.tipo_sin_riesgo || 0;
  E.moneda = E.ajustes.moneda || 'EUR';
  colorear();
  if (vivoUltimo && Date.now() - vivoUltimo.t < 20 * 60e3) E.vivo = aplicarVivo(E, vivoUltimo);
  reales.clear();
}

function colorear() {
  for (const cat of CATS) {
    const lista = E.activos.filter(a => a.categoria === cat);
    const base = colorCat(cat);
    lista.forEach((a, i) => { a.color = tonoActivo(base, i, lista.length); });
  }
}

// ── Arranque ───────────────────────────────────────────────────────────────

// La barra de estado (la hora, la batería) con el mismo color que el fondo de la app, también
// cuando la apariencia elegida en Ajustes no es la del iPhone.
function colorBarraEstado() {
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = css('--fondo') || (esOscuroM() ? '#000000' : '#F2F2F7');
}
const esOscuroM = () => getComputedStyle(document.documentElement).colorScheme === 'dark';
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(colorBarraEstado, 0)); } catch (e) { /* Safari antiguo */ }

async function arrancar() {
  colorBarraEstado();
  registrarSW();
  if (!K.soportado()) {
    pantallaMensaje('Hace falta un iOS más reciente', 'Actualiza el iPhone (Ajustes, General, Actualización de software) y vuelve a abrir Cartera.');
    return;
  }
  let buf;
  try { buf = await bajar('datos/privado.bin'); }
  catch (e) {
    pantallaMensaje('Sin conexión', 'La primera vez hace falta internet. Después, Cartera también se abre sin conexión con los últimos datos.', arrancar);
    return;
  }
  if (!buf) {
    pantallaMensaje('Todavía no hay nada publicado', 'En el PC, abre Cartera, ve a Ajustes y, en el apartado iPhone, pulsa Publicar ahora.', arrancar);
    return;
  }
  let info;
  try { info = K.infoPrivado(buf); } catch (e) { pantallaMensaje('Datos dañados', e.message, arrancar); return; }
  const guardada = await K.llaveGuardada(info);
  if (guardada && guardada !== 'cambiada') {
    try { P = await K.abrirPrivado(buf, guardada); llaveSesion = guardada; } catch (e) { await K.olvidarLlave(); }
  }
  if (!P) await pedirContrasena(buf, info, guardada === 'cambiada');
  infoActual = info;
  firmaPrivado = await firma(buf);
  try { await cargarPrecios(); }
  catch (e) { pantallaMensaje('No se han podido leer los precios', String(e.message || e), arrancar); return; }
  pintar();
  traerVivo().catch(() => {});
  if (!arrancar.vigilando) {
    arrancar.vigilando = true;
    prepararTirar();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || !P) return;
      if (Date.now() - cargadoEn > 60e3) recargar({ silencio: true });
      if (Date.now() - (vivoUltimo?.t || 0) > 45e3) traerVivo().catch(() => {});
    });
    // con la bolsa abierta, cada minuto; con todo cerrado, cada diez
    setInterval(() => {
      if (document.visibilityState !== 'visible' || !P) return;
      if (E.vivo?.abierto || Date.now() - (vivoUltimo?.t || 0) > 10 * 60e3) traerVivo().catch(() => {});
    }, 60e3);
  }
}

async function recargar({ silencio = false, devolver = false } = {}) {
  try {
    let cambio = false;
    const buf = await bajar('datos/privado.bin');
    if (buf) {
      const f = await firma(buf);
      if (f !== firmaPrivado) {
        const info = K.infoPrivado(buf);
        try { P = await K.abrirPrivado(buf, llaveSesion); infoActual = info; firmaPrivado = f; cambio = true; }
        catch (e) {
          // la contraseña ha cambiado en el PC
          await K.olvidarLlave(); llaveSesion = null; P = null;
          await pedirContrasena(buf, info, true);
          infoActual = info; firmaPrivado = f; cambio = true;
        }
      }
    }
    if (cambio) firmaPrecios = '';
    if (await cargarPrecios()) cambio = true;
    cargadoEn = Date.now();
    if (devolver) return cambio;
    if (cambio) { reales.clear(); pintar({ mismoScroll: true }); }
    const precios = E.t.length ? ` Precios del ${fecha(E.t[E.t.length - 1])}.` : '';
    if (!silencio) aviso(cambio ? `Actualizado.${precios}` : `Ya tienes lo último.${precios}`);
  } catch (e) {
    if (devolver) throw e;
    if (!silencio) aviso('Sin conexión: ves los últimos datos guardados', { error: true });
  }
}

// ── Cotizaciones en directo (acciones), a través de la función de Vercel ──

let vivoUltimo = null, pidiendoVivo = null, ultimoToque = 0;
const huellaVivo = q => JSON.stringify(Object.entries(q?.cotizaciones || {}).map(([k, c]) => [k, c.precio, c.hora]));
window.addEventListener('touchstart', () => { ultimoToque = Date.now(); }, { passive: true, capture: true });

/** Pide el precio del momento de las acciones. Devuelve true si ha cambiado algo. */
function traerVivo({ repintar = true } = {}) {
  if (!P?.vivo || !E.t.length) return Promise.resolve(false);
  if (pidiendoVivo) return pidiendoVivo;
  pidiendoVivo = (async () => {
    const { simbolos, monedas } = peticionVivo(E.activos);
    if (!simbolos.length) return false;
    const url = `${P.vivo.replace(/\/$/, '')}/api/cotizaciones?s=${encodeURIComponent(simbolos.join(','))}&fx=${monedas.join(',')}`;
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(`cotizaciones: ${r.status}`);
    const q = await r.json();
    const cambia = huellaVivo(q) !== huellaVivo(vivoUltimo);
    vivoUltimo = q;
    E.vivo = aplicarVivo(E, q);
    E.vivo.t = q.t;
    if (cambia) {
      reales.clear();
      // sin cambiar la pantalla debajo del dedo ni con una hoja abierta
      if (repintar && Date.now() - ultimoToque > 3000 && !document.querySelector('.hoja-m-fondo')) pintar({ mismoScroll: true });
    }
    return cambia;
  })().finally(() => { pidiendoVivo = null; });
  return pidiendoVivo;
}

const horaCorta = s => new Date(s * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

let recargando = null;
function actualizarAhora() {
  if (recargando) return recargando;
  document.querySelectorAll('.boton-recargar').forEach(b => b.classList.add('girando'));
  recargando = (async () => {
    let cambio = false, error = null;
    try { cambio = await recargar({ silencio: true, devolver: true }); } catch (e) { error = e; }
    try { if (await traerVivo({ repintar: false })) cambio = true; } catch (e) { error = error || e; }
    if (cambio) pintar({ mismoScroll: true });
    const partes = [];
    if (E.vivo?.aplicadas) partes.push(`Acciones a las ${horaCorta(E.vivo.hora)}`);
    const f = fechaFondos();
    if (f) partes.push(`fondos del ${fecha(f)}`);
    if (error && !partes.length) aviso('Sin conexión: ves los últimos datos guardados', { error: true });
    else aviso(`${cambio ? 'Actualizado' : 'Ya tienes lo último'}. ${partes.join(', ')}.`.replace('. a', '. A'));
  })().finally(() => {
    recargando = null;
    document.querySelectorAll('.boton-recargar').forEach(b => b.classList.remove('girando'));
  });
  return recargando;
}

/** Último día con valor liquidativo de los fondos (sin contar el día en directo). */
function fechaFondos() {
  let f = 0;
  for (const a of E.activos) {
    if (!a.p || a.tipo === 'stock') continue;
    for (let i = a.p.length - 1; i >= 0; i--) if (a.p[i] > 0) { f = Math.max(f, E.t[i]); break; }
  }
  return f || null;
}

// tirar hacia abajo desde arriba del todo, como en las apps de iOS
function prepararTirar() {
  const tirador = el('div', { class: 'tirador', 'aria-hidden': 'true' }, ic.recargar());
  document.body.append(tirador);
  const UMBRAL = 75;
  let tiro = null;
  const soltar = () => { tirador.style.transform = ''; tirador.style.opacity = ''; tirador.classList.remove('listo'); };
  window.addEventListener('touchstart', e => {
    tiro = null;
    if (!P || recargando || window.scrollY > 0 || e.touches.length !== 1) return;
    if (e.target.closest('.lienzo-tactil, .hoja-m-fondo, .bloqueo, input, select, .tabla-contenedor')) return;
    tiro = { y: e.touches[0].clientY, d: 0 };
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (!tiro) return;
    tiro.d = e.touches[0].clientY - tiro.y;
    if (tiro.d <= 0) { soltar(); return; }
    const d = Math.min(tiro.d, 140);
    tirador.style.transform = `translateY(${d * 0.55}px) rotate(${d * 2.4}deg)`;
    tirador.style.opacity = String(Math.min(1, d / UMBRAL));
    tirador.classList.toggle('listo', tiro.d >= UMBRAL);
  }, { passive: true });
  const fin = () => {
    if (!tiro) return;
    const listo = tiro.d >= UMBRAL;
    tiro = null;
    soltar();
    if (listo) actualizarAhora();
  };
  window.addEventListener('touchend', fin, { passive: true });
  window.addEventListener('touchcancel', () => { tiro = null; soltar(); }, { passive: true });
}

function registrarSW() {
  if (!('serviceWorker' in navigator) || registrarSW.hecho) return;
  registrarSW.hecho = true;
  const habia = !!navigator.serviceWorker.controller;
  let recargado = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (habia && !recargado && !document.querySelector('.bloqueo input:focus')) { recargado = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ── Pantallas sueltas ──────────────────────────────────────────────────────

function pantallaMensaje(titulo, texto, reintentar = null) {
  vaciar(app).append(el('div', { class: 'pantalla-centro' },
    el('img', { src: 'iconos/icono-192.png', alt: '', width: 64, height: 64, class: 'icono-app' }),
    el('h1', {}, titulo), el('p', {}, texto),
    reintentar ? el('button', { class: 'boton-grande', type: 'button', onclick: () => { vaciar(app); reintentar(); } }, 'Volver a intentarlo') : null));
}

function pedirContrasena(buf, info, cambiada) {
  return new Promise(resolver => {
    const campo = el('input', { class: 'campo-grande', type: 'password', name: 'password', autocomplete: 'current-password',
      placeholder: 'Contraseña', 'aria-label': 'Contraseña', required: true, enterkeyhint: 'go' });
    const recordar = el('input', { type: 'checkbox', class: 'interruptor', checked: leerLocal('m_recordar', true) });
    const error = el('p', { class: 'error-bloqueo', role: 'alert' });
    const boton = el('button', { class: 'boton-grande', type: 'submit' }, 'Abrir');
    const form = el('form', { class: 'bloqueo', autocomplete: 'on',
      onsubmit: async e => {
        e.preventDefault();
        if (!campo.value) return;
        boton.disabled = true; boton.textContent = 'Abriendo…'; error.textContent = '';
        try {
          const llave = await K.derivar(campo.value, info.sal, info.iter);
          const datos = await K.abrirPrivado(buf, llave);
          guardarLocal('m_recordar', recordar.checked);
          if (recordar.checked) await K.guardarLlave(llave, info); else await K.olvidarLlave();
          P = datos; llaveSesion = llave;
          resolver();
        } catch (err) {
          error.textContent = 'Esa contraseña no abre tus carteras. Es la que pusiste en la app del PC, en Ajustes, iPhone.';
          boton.disabled = false; boton.textContent = 'Abrir';
          campo.select();
        }
      } },
    el('div', { class: 'candado' }, ic.candado()),
    el('h1', {}, 'Cartera'),
    el('p', { class: 'nota-bloqueo' }, cambiada
      ? 'La contraseña ha cambiado en el PC. Escribe la nueva.'
      : 'Tus carteras están cifradas. Escribe la contraseña que pusiste en la app del PC.'),
    // el llavero de iOS asocia la contraseña a un usuario
    el('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'Cartera', class: 'invisible', tabindex: -1, 'aria-hidden': 'true', readOnly: true }),
    campo, error, boton,
    el('label', { class: 'fila-recordar' }, el('span', {}, 'Recordar en este iPhone'), recordar));
    vaciar(app).append(el('div', { class: 'pantalla-centro' }, form));
    setTimeout(() => campo.focus(), 250);
  });
}

// ── Navegación ─────────────────────────────────────────────────────────────

const ruta = () => Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
const enlace = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString();

function ir(o) {
  scrolls.set(location.hash, window.scrollY);
  history.pushState({ app: (history.state?.app || 0) + 1 }, '', `#${enlace(o)}`);
  pintar({ entrada: true });
}
function volver(padre) {
  if (history.state?.app) history.back();
  else { history.replaceState(null, '', `#${enlace(padre)}`); pintar(); }
}
window.addEventListener('popstate', () => { if (P) pintar({ restaurar: true }); });

// deslizar desde el borde izquierdo para volver, como en las apps de iOS
let gesto = null;
window.addEventListener('touchstart', e => {
  const t = e.touches[0];
  gesto = t.clientX < 22 && ruta().v ? { x: t.clientX, y: t.clientY } : null;
}, { passive: true });
window.addEventListener('touchend', e => {
  if (!gesto) return;
  const t = e.changedTouches[0];
  if (t.clientX - gesto.x > 70 && Math.abs(t.clientY - gesto.y) < 60) document.querySelector('.boton-atras')?.click();
  gesto = null;
}, { passive: true });

function pintar({ mismoScroll = false, restaurar = false, entrada = false } = {}) {
  const y = mismoScroll ? window.scrollY : restaurar ? (scrolls.get(location.hash) || 0) : 0;
  limpiezas.forEach(f => f()); limpiezas = [];
  G.destruirTodos();
  vaciar(app);
  const r = ruta();
  if (r.v === 'cartera') vistaCartera(r.c);
  else if (r.v === 'activo') vistaActivo(r.a, r.c);
  else if (r.v === 'ajustes') vistaAjustes();
  else if (r.v === 'calendario') vistaCalendario();
  else vistaInicio();
  if (entrada && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) app.firstElementChild?.nextElementSibling?.classList.add('entrando');
  requestAnimationFrame(() => window.scrollTo(0, y));
}

/** Barra de arriba: botón de volver y el título pequeño, que aparece al subir el grande. */
function botonRecargar() {
  return el('button', { class: `boton-icono boton-recargar${recargando ? ' girando' : ''}`, type: 'button', 'aria-label': 'Buscar datos nuevos',
    onclick: () => actualizarAhora() }, ic.recargar());
}

function barra({ atras = null, titulo = '', derecha = null, izquierda = null }) {
  const pequeno = el('div', { class: 'barra-titulo' }, titulo);
  const b = el('header', { class: 'barra-nav' },
    el('div', { class: 'barra-lado' }, atras ? el('button', { class: 'boton-atras', type: 'button', onclick: () => volver(atras.padre) },
      ic.atras(), el('span', {}, atras.texto)) : izquierda),
    pequeno,
    el('div', { class: 'barra-lado derecha' }, derecha));
  app.append(b);
  return {
    vigilar(grande) {
      const io = new IntersectionObserver(([x]) => b.classList.toggle('compacta', !x.isIntersecting), { rootMargin: '-52px 0px 0px 0px' });
      io.observe(grande);
      limpiezas.push(() => io.disconnect());
    },
  };
}

function pantalla() {
  const p = el('main', { class: 'pantalla' });
  app.append(p);
  return p;
}

const seccion = (titulo, ...hijos) => el('section', { class: 'seccion-m' }, el('h2', {}, titulo), ...hijos);
const grupo = (...filas) => el('div', { class: 'grupo' }, ...filas);
function vacio(titulo, texto) { return el('div', { class: 'vacio-m' }, el('strong', {}, titulo), el('p', {}, texto)); }

function cuando(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  const hoy = new Date(); const ayer = new Date(Date.now() - 864e5);
  const mismo = (a, b) => a.toDateString() === b.toDateString();
  if (mismo(d, hoy)) return `hoy a las ${fmtHora.format(d)}`;
  if (mismo(d, ayer)) return `ayer a las ${fmtHora.format(d)}`;
  return `el ${fecha(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))}`;
}
const conSigno = (v, dec = 0) => {
  if (!ok(v)) return ND;
  const r = Math.round(v * 10 ** dec) / 10 ** dec;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${dinero(Math.abs(r), 'EUR', dec)}`;
};
// sin color para cambios que se redondean a cero
const signoV = (v, umbral = 5e-5) => (ok(v) && Math.abs(v) >= umbral ? signo(v) : '');
const pctSin = (v, dec = 1) => pct(v, dec).replace('+', '');

// ── Cálculos por cartera ───────────────────────────────────────────────────

function realDe(c) {
  if (!reales.has(c.id)) {
    reales.set(c.id, c.movimientos?.length ? carteraReal(c.movimientos, E.porId, E.t, E.divisas, { efectivo: c.efectivo !== false }) : null);
  }
  return reales.get(c.id);
}
function serieDe(c) {
  const R = realDe(c);
  if (R) return R.indice;
  return serieCartera(E.activos, c.pesos || {}, E.t.length);
}
function ventanaDe(id, R) {
  const v = id === 'RANGO' && E.rango ? calcularVentana(E.t, 'RANGO', E.rango) : calcularVentana(E.t, id === 'RANGO' ? '1A' : id);
  return R ? ventanaReal(v, R, E.t) : v;
}
const hoyMadrid = () => Date.parse(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }));

function textoPeriodo(v) {
  if (v.id === '1D') return E.t[v.eIdx] === hoyMadrid() ? 'hoy' : `el ${fecha(E.t[v.eIdx]).replace(/ \d{4}$/, '')}`;
  if (v.id === 'RANGO') return `del ${fecha(E.t[v.sIdx])} al ${fecha(v.hasta)}${v.recortada ? ' (desde la primera compra)' : ''}`;
  if (v.recortada) return `desde el ${fecha(E.t[v.sIdx + 1] ?? v.desde)}`;
  if (v.id === 'MAX') return 'desde el inicio';
  if (v.id === 'YTD') return 'en lo que va de año';
  return `en ${PERIODOS.find(p => p.id === v.id)?.largo || ''}`;
}

const textoHorizonte = v => textoPeriodo(v);

function resumen(c) {
  const R = realDe(c);
  const p = serieDe(c);
  if (!p || !E.t.length) return { tipo: 'vacia' };
  const n = E.t.length - 1;
  const rent = id => metricas(p, E.t, ventanaDe(id, R), E.rf).rent;
  const vH = ventanaDe(E.horizonte, R);
  const exH = extremos(p, vH);
  // la línea: el horizonte elegido, y al menos dos semanas para que se vea algo
  const spark = [];
  if (exH) {
    let desde = exH.b;
    let sesiones = 0;
    for (let i = exH.f; i > 0 && sesiones < 10; i--) { if (p[i] > 0) sesiones++; if (i < desde) desde = i; }
    let u = NaN;
    for (let i = Math.min(desde, exH.b); i <= exH.f; i++) { if (p[i] > 0) u = p[i]; spark.push(u); }
  }
  return {
    tipo: R ? 'real' : 'modelo',
    valor: R ? R.valor[n] : null,
    rH: exH ? p[exH.f] / p[exH.b] - 1 : null,
    gH: R && exH ? gananciaPeriodo(R, exH.b, exH.f).ganancia : null,
    textoH: exH ? textoHorizonte(vH, exH) : '',
    ytd: rent('YTD'), r1a: rent('1A'), inicio: rent('MAX'),
    spark,
  };
}

// ── Inicio ─────────────────────────────────────────────────────────────────

function vistaInicio() {
  const b = barra({ titulo: 'Carteras', izquierda: selectorHorizonte(),
    derecha: [
      el('button', { class: 'boton-icono boton-calendario', type: 'button', 'aria-label': 'Calendario: lo ganado cada día', onclick: () => { mesCal = null; ir({ v: 'calendario' }); } }, ic.calendario()),
      botonRecargar(),
      el('button', { class: 'boton-icono', type: 'button', 'aria-label': 'Ajustes', onclick: () => ir({ v: 'ajustes' }) }, ic.ajustes())] });
  const p = pantalla();
  const titulo = el('h1', { class: 'titulo-grande' }, 'Carteras');
  p.append(titulo, estadoDatos());
  b.vigilar(titulo);
  const lista = el('div', { class: 'lista-carteras' });
  p.append(lista);
  for (const c of E.carteras) lista.append(tarjeta(c));
  if (!E.carteras.length) p.append(vacio('No hay carteras', 'Crea una en la app del PC.'));
}

function selectorHorizonte() {
  const actual = HORIZONTES.find(h => h[0] === E.horizonte) || HORIZONTES[0];
  const sel = el('select', { 'aria-label': 'Horizonte de las carteras', onchange: e => {
    E.horizonte = e.target.value; guardarLocal('m_horizonte', E.horizonte); pintar({ mismoScroll: true });
  } }, ...HORIZONTES.map(([id, t]) => el('option', { value: id, selected: id === actual[0] }, t)));
  return el('label', { class: 'selector-horizonte' }, el('span', {}, actual[1]), ic.abajo(), sel);
}

/** Debajo del título: de cuándo son los datos. */
function estadoDatos() {
  const ff = fechaFondos();
  const partes = [];
  if (E.vivo?.aplicadas) {
    partes.push(el('span', { class: 'en-directo' }, el('i', { class: E.vivo.abierto ? 'abierto' : '' }),
      `Acciones ${E.vivo.abierto ? 'en directo' : 'al cierre'}, ${horaCorta(E.vivo.hora)}`), '. ');
    if (ff) partes.push(`Fondos del ${fmtLarga.format(ff)}. `);
  } else {
    const ultimo = E.t[E.t.length - 1];
    partes.push(ultimo ? `Precios del ${fmtLarga.format(ultimo)}. ` : 'Sin precios todavía. ');
  }
  if (P.publicado) partes.push(`Publicado ${cuando(P.publicado)}.`);
  return el('p', { class: 'subtitulo-grande' }, ...partes);
}

function tarjeta(c) {
  const s = resumen(c);
  const abrir = () => ir({ v: 'cartera', c: c.id });
  if (s.tipo === 'vacia') {
    return el('button', { class: 'tarjeta vacia', type: 'button', onclick: abrir },
      el('div', { class: 'tarjeta-cab' }, el('span', { class: 'tarjeta-nombre' }, c.nombre), ic.siguiente()),
      el('p', { class: 'tarjeta-nota' }, 'Sin movimientos todavía'));
  }
  const lienzo = el('canvas', { class: 'tarjeta-mini', 'aria-hidden': 'true' });
  const color = (s.rH ?? 0) >= 0 ? css('--sube-marca') : css('--baja-marca');
  const dato = (t, v) => el('div', { class: 'tarjeta-dato' }, el('span', {}, t), el('b', { class: `num ${signo(v)}` }, pct(v, 1)));
  const dia = s.tipo === 'real'
    ? `${conSigno(s.gH)} · ${pct(s.rH)}`
    : pct(s.rH);
  const b = el('button', { class: 'tarjeta', type: 'button', onclick: abrir },
    el('div', { class: 'tarjeta-cab' }, el('span', { class: 'tarjeta-nombre' }, c.nombre), ic.siguiente()),
    el('div', { class: 'tarjeta-cuerpo' },
      el('div', {},
        el('div', { class: 'tarjeta-valor num' }, s.tipo === 'real' ? dinero(s.valor, 'EUR') : pct(s.r1a)),
        el('div', { class: `tarjeta-dia num ${signoV(s.rH)}` }, dia,
          el('span', { class: 'apagado' }, ` ${s.textoH}`))),
      lienzo),
    s.tipo === 'modelo' ? el('p', { class: 'tarjeta-nota' }, 'Cartera modelo, con pesos fijos: rentabilidad de 1 año') : null,
    el('div', { class: 'tarjeta-pie' }, dato('Este año', s.ytd), dato('1 año', s.r1a), dato('Desde el inicio', s.inicio)));
  minigrafico(lienzo, s.spark, color);
  return b;
}

// ── Una cartera ────────────────────────────────────────────────────────────

function chipsPeriodo(actual, alCambiar) {
  const raiz = el('div', { class: 'chips', role: 'group', 'aria-label': 'Periodo' });
  const marcar = b => { for (const x of raiz.children) x.setAttribute('aria-pressed', String(x === b)); };
  for (const id of PERIODOS_M) {
    const p = PERIODOS.find(x => x.id === id);
    const b = el('button', { type: 'button', 'aria-pressed': String(id === actual), 'aria-label': p.largo,
      onclick: () => { marcar(b); alCambiar(id); } }, p.corto);
    raiz.append(b);
  }
  const fechas = el('button', { type: 'button', class: 'chip-fechas', 'aria-pressed': String(actual === 'RANGO' && !!E.rango), 'aria-label': 'Elegir fechas',
    onclick: () => hojaFechas(() => { marcar(fechas); alCambiar('RANGO'); }) }, ic.calendario());
  raiz.append(fechas);
  return raiz;
}

/** Hoja de abajo para elegir desde y hasta qué día ver la rentabilidad. */
function hojaFechas(alAplicar) {
  const n = E.t.length - 1;
  const min = fechaIso(E.t[0]), max = fechaIso(E.t[n]);
  const fin = E.t[n];
  const r = E.rango || { desde: calcularVentana(E.t, '1A').desde, hasta: fin };
  const desde = el('input', { type: 'date', class: 'campo-fecha', min, max, value: fechaIso(Math.max(r.desde, E.t[0])) });
  const hasta = el('input', { type: 'date', class: 'campo-fecha', min, max, value: fechaIso(Math.min(r.hasta, fin)) });
  const año = new Date(fin).getUTCFullYear(), mes = new Date(fin).getUTCMonth();
  const atajo = (texto, d, h) => el('button', { type: 'button', class: 'atajo-m', onclick: () => { desde.value = fechaIso(d); hasta.value = fechaIso(h); } }, texto);
  const nombreMes = m => new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, m, 15));
  const cerrar = () => { fondo.classList.add('saliendo'); setTimeout(() => fondo.remove(), 200); };
  const error = el('p', { class: 'error-bloqueo', role: 'alert' });
  const fondo = el('div', { class: 'hoja-m-fondo', onclick: e => { if (e.target === fondo) cerrar(); } },
    el('div', { class: 'hoja-m', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Elegir fechas' },
      el('div', { class: 'asa', 'aria-hidden': 'true' }),
      el('h2', {}, 'Elegir fechas'),
      el('div', { class: 'campos-fecha' },
        el('label', {}, el('span', {}, 'Desde el cierre del'), desde),
        el('label', {}, el('span', {}, 'Hasta el cierre del'), hasta)),
      el('div', { class: 'atajos-m' },
        atajo(`Este mes`, Date.UTC(año, mes, 0), fin),
        atajo(`${nombreMes((mes + 11) % 12)}`, Date.UTC(año, mes - 1, 0), Date.UTC(año, mes, 0)),
        atajo('Este año', Date.UTC(año - 1, 11, 31), fin),
        atajo(String(año - 1), Date.UTC(año - 2, 11, 31), Date.UTC(año - 1, 11, 31)),
        atajo(String(año - 2), Date.UTC(año - 3, 11, 31), Date.UTC(año - 2, 11, 31))),
      error,
      el('button', { class: 'boton-grande', type: 'button', onclick: () => {
        const d = deIso(desde.value), h = deIso(hasta.value);
        if (!(d < h)) { error.textContent = 'La primera fecha tiene que ser anterior a la segunda.'; return; }
        E.rango = { desde: d, hasta: h };
        guardarLocal('m_rango', E.rango);
        cerrar();
        alAplicar();
      } }, 'Ver este periodo'),
      el('button', { class: 'boton-texto-m', type: 'button', onclick: cerrar }, 'Cancelar')));
  document.body.append(fondo);
}

// con pasos pequeños (1 día, 1 semana) hacen falta decimales para no repetir «+0 %»
const formatoEjeBase = (v, paso = 1) => {
  const r = v - 100;
  const dec = paso >= 1 ? 0 : paso >= 0.1 ? 1 : 2;
  const t = Math.abs(r).toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  return `${r > 0.00001 ? '+' : r < -0.00001 ? '−' : ''}${t} %`;
};
const formatoEjeEuros = v => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} M€`
  : Math.abs(v) >= 1000 ? `${Math.round(v / 1000).toLocaleString('es-ES')} mil` : `${Math.round(v)} €`);

function vistaCartera(id) {
  const c = E.carteras.find(x => x.id === id);
  if (!c) { history.replaceState(null, '', '#'); vistaInicio(); return; }
  const R = realDe(c);
  const p = serieDe(c);
  Object.assign(E, { activa: c.id, nombreCartera: c.nombre, esReal: !!R, real: R, pCartera: p, movs: c.movimientos || [] });

  const b = barra({ atras: { texto: 'Carteras', padre: {} }, titulo: c.nombre, derecha: botonRecargar() });
  const pant = pantalla();
  const titulo = el('h1', { class: 'titulo-grande' }, c.nombre);
  pant.append(titulo);
  b.vigilar(titulo);
  if (!p || !E.t.length) {
    pant.append(vacio('Esta cartera aún no tiene movimientos', 'Añádelos en la app del PC y aparecerán aquí al publicar.'));
    return;
  }
  const n = E.t.length - 1;
  let refId = leerLocal(`m_ref:${c.id}`, c.referencia || '');
  if (refId && !E.porId.get(refId)?.p) refId = '';
  let modo = R ? leerLocal('m_modo', 'rentabilidad') : 'rentabilidad';

  // ── Arriba: cifra, gráfico y periodo ──
  const zonaHero = el('div', { class: 'hero-m' });
  const zonaGrafico = el('div', { class: 'grafico-m' });
  const zonaStats = el('dl', { class: 'stats-m' });
  const zonaAporta = el('div');
  const controles = el('div', { class: 'controles-m' });
  pant.append(zonaHero, zonaGrafico, chipsPeriodo(E.periodo, idp => { E.periodo = idp; guardarLocal('m_periodo', idp); pintarPeriodo(); }), controles, zonaStats);

  function pintarControles() {
    vaciar(controles);
    if (R) controles.append(segmentado([{ id: 'rentabilidad', texto: 'Rentabilidad' }, { id: 'valor', texto: 'Valor' }], modo,
      m => { modo = m; guardarLocal('m_modo', m); pintarPeriodo(); pintarControles(); }, { pequeno: true, etiqueta: 'Qué dibujar' }));
    if (modo === 'rentabilidad') {
      const sel = el('select', { class: 'selector-ref', 'aria-label': 'Comparar con',
        onchange: e => { refId = e.target.value; guardarLocal(`m_ref:${c.id}`, refId); pintarPeriodo(); } },
      el('option', { value: '' }, 'Sin comparar'),
      ...E.activos.filter(a => a.p).map(a => el('option', { value: a.id, selected: a.id === refId }, a.nombre)));
      controles.append(el('label', { class: 'comparar-m' },
        el('span', { class: 'clave-linea', style: { background: css('--texto-3') } }), sel));
    } else {
      controles.append(el('span', { class: 'leyenda-m' }, el('span', { class: 'clave-linea discontinua' }), 'Dinero invertido'));
    }
  }

  function pintarPeriodo() {
    limpiezas.filter(f => f.grafico).forEach(f => f());
    const v = ventanaDe(E.periodo, R);
    const ex = extremos(p, v);
    const m = metricas(p, E.t, v, E.rf);
    const g = R && ex ? gananciaPeriodo(R, ex.b, ex.f) : null;
    vaciar(zonaGrafico); vaciar(zonaStats); vaciar(zonaAporta);
    if (!ex) { vaciar(zonaHero).append(vacio('Sin datos en este periodo', 'Prueba con uno más largo.')); return; }

    const idx = [];
    for (let i = ex.b; i <= ex.f; i++) if (p[i] > 0 && (modo !== 'valor' || R.valor[i] >= 0)) idx.push(i);
    const ts = idx.map(i => E.t[i]);
    const ref = refId ? E.porId.get(refId) : null;
    let baseRef = NaN;
    if (ref) for (let i = ex.b; i >= 0; i--) if (ref.p[i] > 0) { baseRef = ref.p[i]; break; }
    // en 1 día, un fondo de referencia sin el valor de hoy daría un 0 % que no es verdad
    if (ref && v.id === '1D' && !(ref.p[ex.f] > 0)) baseRef = NaN;
    const refEn = i => { if (!(baseRef > 0)) return NaN; for (let k = i; k >= 0; k--) if (ref.p[k] > 0) return 100 * ref.p[k] / baseRef; return NaN; };

    const colorCartera = css('--cartera');
    const series = modo === 'valor'
      ? [{ t: ts, y: idx.map(i => R.valor[i]), color: colorCartera, ancho: 2.2, area: true },
        { t: ts, y: idx.map(i => Math.max(R.neto[i], 0)), color: css('--texto-3'), ancho: 1.5, discontinua: true }]
      : [{ t: ts, y: idx.map(i => 100 * p[i] / p[ex.b]), color: colorCartera, ancho: 2.2, area: true },
        ...(ref && baseRef > 0 ? [{ t: ts, y: idx.map(refEn), color: css('--texto-3'), ancho: 1.5 }] : [])];

    const heroEn = k => {
      const i = k == null ? ex.f : idx[k];
      const r = p[i] / p[ex.b] - 1;
      const etiqueta = k == null ? textoPeriodo(v) : `hasta el ${fecha(E.t[i])}`;
      const rr = ref && baseRef > 0 ? refEn(i) / 100 - 1 : null;
      if (R) {
        const gi = gananciaPeriodo(R, ex.b, i).ganancia;
        poner(vaciar(zonaHero),
          el('div', { class: 'hero-valor num' }, dinero(R.valor[i], 'EUR')),
          el('div', { class: `hero-variacion num ${signo(gi)}` }, `${conSigno(gi)} · ${pct(r)} `, el('span', { class: 'apagado' }, etiqueta)),
          modo === 'valor'
            ? el('div', { class: 'hero-ref num' }, `Invertido neto ${dinero(Math.max(R.neto[i], 0), 'EUR')}`)
            : ok(rr) ? el('div', { class: 'hero-ref num' }, `${ref.nombre}: `, el('span', { class: signo(rr) }, pct(rr))) : null);
      } else {
        poner(vaciar(zonaHero),
          el('div', { class: `hero-valor num ${signo(r)}` }, pct(r)),
          el('div', { class: 'hero-variacion' }, el('span', { class: 'apagado' }, `${etiqueta}, con pesos fijos`)),
          ok(rr) ? el('div', { class: 'hero-ref num' }, `${ref.nombre}: `, el('span', { class: signo(rr) }, pct(rr))) : null);
      }
    };
    heroEn(null);
    const gr = graficoTactil(zonaGrafico, { series, base: modo === 'valor' ? null : 100,
      formatoEje: modo === 'valor' ? formatoEjeEuros : formatoEjeBase, alMover: heroEn, alto: 220 });
    const fin = () => gr.destruir(); fin.grafico = true;
    limpiezas.push(fin);

    const stat = (t, valor, cls = '') => el('div', {}, el('dt', {}, t), el('dd', { class: `num ${cls}` }, valor));
    const rEnd = p[ex.f] / p[ex.b] - 1;
    const rRef = ref && baseRef > 0 ? refEn(ex.f) / 100 - 1 : null;
    const dias = (E.t[ex.f] - E.t[ex.b]) / DIA;
    const anualRef = ok(rRef) && dias >= 360 && rRef > -1 ? Math.pow(1 + rRef, 365.25 / dias) - 1 : null;
    const dif = ok(rRef) ? (rEnd - rRef) * 100 : null;
    poner(zonaStats,
      stat('Rentabilidad', pct(m.rent), signo(m.rent)),
      R ? stat('Ganancia', g ? conSigno(g.ganancia) : ND, g ? signo(g.ganancia) : '') : stat('Mejor día', pct(m.mejor), 'sube'),
      stat('Anualizada', ok(m.anual) ? pct(m.anual) : 'menos de 1 año', ok(m.anual) ? signo(m.anual) : 'apagado'),
      ...(ok(rRef) ? [
        stat('Referencia', pct(rRef), signo(rRef)),
        stat('Diferencia', `${dif > 0 ? '+' : dif < 0 ? '−' : ''}${Math.abs(dif).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pp`, signo(dif)),
        stat('Ref. anualizada', ok(anualRef) ? pct(anualRef) : 'menos de 1 año', ok(anualRef) ? signo(anualRef) : 'apagado'),
      ] : []),
      stat('Volatilidad', pctSin(m.vol)),
      stat('Máxima caída', pct(m.mdd), ok(m.mdd) && m.mdd < 0 ? 'baja' : ''),
      stat('Sharpe', num(m.sharpe)));

    if (R) pintarAportacion(g);
  }

  function pintarAportacion(g) {
    const aport = (g?.porActivo || []).filter(x => Math.abs(x.ganancia) > 0.5).sort((a, b) => b.ganancia - a.ganancia);
    if (!aport.length) { zonaAporta.append(el('p', { class: 'nota-m' }, 'Sin cambios en este periodo.')); return; }
    const max = Math.max(...aport.map(x => Math.abs(x.ganancia)));
    zonaAporta.append(grupo(...aport.map(x => el('button', { class: 'fila-aporta', type: 'button', onclick: () => x.p.a && ir({ v: 'activo', a: x.p.id, c: c.id }) },
      el('div', { class: 'fila-aporta-texto' }, el('span', {}, x.p.a?.nombre || x.p.id), el('b', { class: `num ${signo(x.ganancia)}` }, conSigno(x.ganancia))),
      el('div', { class: 'pista-aporta' }, el('i', { class: x.ganancia >= 0 ? 'pos' : 'neg', style: { width: `${50 * Math.abs(x.ganancia) / max}%`, background: x.p.a?.color || css('--texto-3') } }))))));
  }

  pintarControles();
  pintarPeriodo();

  if (R) {
    const { lista, total, efectivo, pesoEfectivo } = posiciones(R, n);
    const costes = costesHasta(E.movs, n, E.t, E.porId);
    const abiertas = lista.filter(x => x.tit > 0).sort((a, b) => b.valor - a.valor);

    // ── Posiciones ──
    const filas = abiertas.map(x => {
      const k = costes.get(x.id) || { coste: 0, titulos: 0 };
      const gan = x.valor - k.coste;
      return el('button', { class: 'fila-pos', type: 'button', onclick: () => x.a && ir({ v: 'activo', a: x.id, c: c.id }) },
        el('span', { class: 'punto-cat', style: { background: x.a?.color || css('--texto-3') } }),
        el('div', { class: 'fila-pos-texto' },
          el('div', { class: 'fila-pos-nombre' }, x.a?.nombre || x.id),
          el('div', { class: 'fila-pos-sub num' }, `${pctSin(x.peso)} · ${fmtTit.format(x.tit)} tít.`)),
        el('div', { class: 'fila-pos-cifras' },
          el('div', { class: 'num' }, dinero(x.valor, 'EUR')),
          el('div', { class: `num ${signo(gan)}` }, k.coste > 0 ? `${conSigno(gan)} · ${pct(gan / k.coste, 1)}` : ND)));
    });
    if (R.caja) {
      filas.push(el('div', { class: 'fila-pos' },
        el('span', { class: 'punto-cat', style: { background: css('--texto-3') } }),
        el('div', { class: 'fila-pos-texto' }, el('div', { class: 'fila-pos-nombre' }, 'Efectivo'), el('div', { class: 'fila-pos-sub num' }, pctSin(pesoEfectivo))),
        el('div', { class: 'fila-pos-cifras' }, el('div', { class: 'num' }, dinero(efectivo, 'EUR', 2)))));
    }
    const costeTotal = abiertas.reduce((s, x) => s + (costes.get(x.id)?.coste || 0), 0);
    const ganTotal = total - efectivo - costeTotal;
    filas.push(el('div', { class: 'fila-pos total' },
      el('div', { class: 'fila-pos-texto' }, el('div', { class: 'fila-pos-nombre' }, 'Total'),
        el('div', { class: 'fila-pos-sub' }, `${abiertas.length} posiciones, precios del ${fecha(E.t[n])}`)),
      el('div', { class: 'fila-pos-cifras' }, el('div', { class: 'num' }, dinero(total, 'EUR')),
        el('div', { class: `num ${signo(ganTotal)}` }, costeTotal > 0 ? `${conSigno(ganTotal)} · ${pct(ganTotal / costeTotal, 1)}` : ''))));
    pant.append(seccion('Posiciones', grupo(...filas),
      el('p', { class: 'nota-m' }, 'La ganancia de cada fondo es frente a lo que costó (precio medio).')));

    // ── Reparto ──
    let modoReparto = leerLocal('reparto_modo', 'categoria');
    const zonaDonut = el('div', { class: 'donut-reparto' });
    const pintarDonut = () => {
      vaciar(zonaDonut);
      const partes = modoReparto === 'categoria'
        ? [...CATS.map(cat => ({ nombre: cat, valor: abiertas.filter(x => x.a?.categoria === cat).reduce((s, x) => s + x.valor, 0), color: colorCat(cat) })),
          { nombre: 'Efectivo', valor: efectivo, color: css('--texto-3') }].filter(x => x.valor > 0.5)
        : [...abiertas.map(x => ({ nombre: x.a?.nombre || x.id, valor: x.valor, color: x.a?.color || css('--texto-3') })),
          ...(efectivo > 0.5 ? [{ nombre: 'Efectivo', valor: efectivo, color: css('--texto-3') }] : [])];
      const div = el('div', { class: 'donut' });
      zonaDonut.append(div, el('div', { class: 'leyenda-donut' }, ...partes.map(x => el('div', { class: 'fila-leyenda' },
        el('span', { class: 'clave-caja', style: { background: x.color } }), el('span', { class: 'n' }, x.nombre),
        el('b', {}, pctSin(x.valor / total))))));
      requestAnimationFrame(() => G.donut(div, partes, { centro: dinero(total, 'EUR'), sub: `${abiertas.length} posiciones`, formato: v => dinero(v, 'EUR') }));
    };
    pant.append(seccion('Reparto',
      el('div', { class: 'tarjeta-seccion' },
        el('div', { class: 'cabecera-seccion' }, segmentado([{ id: 'categoria', texto: 'Por categoría' }, { id: 'activo', texto: 'Por activo' }], modoReparto,
          x => { modoReparto = x; guardarLocal('reparto_modo', x); pintarDonut(); }, { pequeno: true, etiqueta: 'Reparto por' })),
        zonaDonut)));
    pintarDonut();

    pant.append(seccion('Qué ha aportado cada activo', el('p', { class: 'nota-m arriba' }, 'Ganancia en euros en el periodo elegido arriba.'), zonaAporta));

    // ── Ratios, rentabilidad y meses ──
    analisis(pant, p, c.referencia);

    // ── Costes y exposición ──
    pant.append(seccion('Costes y exposición', panelCostesExposicion(E, ctx, abiertas.map(x => ({ id: x.id, valor: x.valor })), efectivo)));

    // ── Ya cobrado ──
    const realizadas = [...costes.entries()].filter(([, x]) => Math.abs(x.realizado) > 0.005 || x.dividendos > 0);
    if (realizadas.length) {
      pant.append(seccion('Ganancias ya cobradas', grupo(...realizadas.map(([ida, x]) => el('div', { class: 'fila-simple' },
        el('span', {}, E.porId.get(ida)?.nombre || ida),
        el('span', { class: 'fila-simple-dcha' },
          el('b', { class: `num ${signo(x.realizado + x.dividendos)}` }, conSigno(x.realizado + x.dividendos, 2)),
          el('small', { class: 'num' }, [x.realizado ? `ventas ${conSigno(x.realizado, 2)}` : '', x.dividendos ? `dividendos ${dinero(x.dividendos, 'EUR', 2)}` : ''].filter(Boolean).join(' · ')))))),
      ));
    }

    // ── Movimientos ──
    pant.append(seccion('Últimos movimientos', listaMovimientos(E.movs, { limite: 12 })));
  } else {
    // cartera modelo: los pesos
    const pesos = Object.entries(c.pesos || {}).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
    const t = pesos.reduce((s, [, w]) => s + w, 0) || 1;
    const v = ventanaDe(E.periodo, null);
    pant.append(seccion('Activos', grupo(...pesos.map(([ida, w]) => {
      const a = E.porId.get(ida);
      const r = a?.p ? metricas(a.p, E.t, v, E.rf).rent : null;
      return el('button', { class: 'fila-pos', type: 'button', onclick: () => a && ir({ v: 'activo', a: ida, c: c.id }) },
        el('span', { class: 'punto-cat', style: { background: a?.color || css('--texto-3') } }),
        el('div', { class: 'fila-pos-texto' }, el('div', { class: 'fila-pos-nombre' }, a?.nombre || ida), el('div', { class: 'fila-pos-sub' }, a?.categoria || '')),
        el('div', { class: 'fila-pos-cifras' }, el('div', { class: 'num' }, pctSin(w / t)), el('div', { class: `num ${signo(r)}` }, pct(r, 1))));
    }))));
    analisis(pant, p, c.referencia);
    pant.append(seccion('Costes y exposición', panelCostesExposicion(E, ctx, pesos.map(([ida, w]) => ({ id: ida, valor: 10000 * w / t })), 0, { porCada: 10000 })));
  }
}

function analisis(pant, p, referencia) {
  pant.append(seccion('Ratios y rentabilidad', bloqueAnalisis(E, p, { refPorDefecto: referencia })));
  const ref = referencia && E.porId.get(referencia)?.p ? E.porId.get(referencia) : null;
  const cal = tablaCalendario(E, p, ref);
  if (cal) {
    cal.classList.add('desliza');
    alFinal(cal);
    pant.append(seccion('Rentabilidad por meses', cal,
      el('p', { class: 'nota-m' }, ref ? `Desliza para ver los primeros meses del año. La última columna es ${ref.nombre}.` : 'Desliza para ver los primeros meses del año.')));
  }
}

// el calendario se abre por el final: los últimos meses, el total del año y la referencia
function alFinal(div) {
  const ir = () => { div.scrollLeft = div.scrollWidth; };
  requestAnimationFrame(() => requestAnimationFrame(ir));
}

const NOMBRE_TIPO = { compra: 'Compra', venta: 'Venta', dividendo: 'Dividendo', split: 'Split', ingreso: 'Ingreso', retirada: 'Retirada', interes: 'Interés', ajuste: 'Saldo' };

function listaMovimientos(movs, { limite = 12, activo = null } = {}) {
  const todos = movs.filter(m => !activo || m.activo === activo).slice().sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
  if (!todos.length) return el('p', { class: 'nota-m' }, 'Sin movimientos.');
  const caja = grupo();
  let mostrados = 0;
  const fila = m => {
    const a = m.activo ? E.porId.get(m.activo) : null;
    const importe = m.tipo === 'split' ? `${m.nuevas}×${m.antiguas}` : m.tipo === 'ajuste' ? dinero(m.importe, 'EUR', 2) : dinero(m.importe, 'EUR', 2);
    return el('div', { class: 'fila-mov' },
      el('div', { class: 'fila-mov-texto' },
        el('div', { class: 'fila-mov-nombre' }, a?.nombre || (m.tipo === 'ajuste' ? 'Saldo del banco' : NOMBRE_TIPO[m.tipo] || m.tipo)),
        el('div', { class: 'fila-mov-sub' }, el('span', { class: `pastilla-tipo ${m.tipo}` }, NOMBRE_TIPO[m.tipo] || m.tipo),
          ` ${fecha(Date.parse(m.fecha))}`, m.titulos ? ` · ${fmtTit.format(m.titulos)} tít.` : '')),
      el('div', { class: 'num fila-mov-importe' }, importe));
  };
  const mas = el('button', { class: 'fila-mas', type: 'button' });
  const pintarMas = () => {
    const siguientes = todos.slice(mostrados, mostrados + limite);
    siguientes.forEach(m => caja.insertBefore(fila(m), mas.parentNode === caja ? mas : null));
    mostrados += siguientes.length;
    if (mostrados < todos.length) { mas.textContent = `Ver más (${todos.length - mostrados})`; if (mas.parentNode !== caja) caja.append(mas); }
    else mas.remove();
  };
  mas.onclick = pintarMas;
  pintarMas();
  return caja;
}

// ── Un activo ──────────────────────────────────────────────────────────────

function vistaActivo(id, cid) {
  const a = E.porId.get(id);
  const c = cid ? E.carteras.find(x => x.id === cid) : null;
  const atras = c ? { texto: c.nombre, padre: { v: 'cartera', c: c.id } } : { texto: 'Carteras', padre: {} };
  if (!a) { volver(atras.padre); return; }
  const b = barra({ atras, titulo: a.nombre, derecha: botonRecargar() });
  const pant = pantalla();
  const titulo = el('h1', { class: 'titulo-grande largo' }, a.nombre);
  pant.append(titulo, el('div', { class: 'meta-activo' },
    a.categoria ? el('span', {}, el('span', { class: 'punto-cat', style: { background: colorCat(a.categoria) } }), a.categoria) : null,
    el('span', {}, a.tipo === 'stock' ? 'Acción' : 'Fondo'),
    a.isin ? el('span', {}, a.isin) : null,
    a.tipo !== 'stock' && a.ficha?.ter > 0 ? el('span', {}, `TER ${a.ficha.ter.toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`) : null));
  b.vigilar(titulo);
  if (!a.p) { pant.append(vacio('Sin precios', a.error ? `Morningstar respondió: ${a.error}` : 'Todavía no se han descargado.')); return; }

  const zonaHero = el('div', { class: 'hero-m' });
  const zonaGrafico = el('div', { class: 'grafico-m' });
  const zonaLeyenda = el('div', { class: 'leyenda-movs-m' });
  if (entradasYSalidas(E, id).length) zonaHero.classList.add('con-movs');   // sitio para la compra bajo el dedo, sin saltos
  pant.append(zonaHero, zonaGrafico, zonaLeyenda, chipsPeriodo(E.periodoActivo, idp => { E.periodoActivo = idp; guardarLocal('m_periodo_activo', idp); pintarPeriodo(); }));
  const moneda = (a.moneda || 'EUR').toUpperCase();
  const precio = v => (moneda.length === 3 && moneda !== 'GBX' ? dinero(v, moneda, 2) : `${num(v)} ${moneda}`);
  // compras y ventas de este activo en cada cartera; tocando el nombre se ocultan o se ven
  const movsTodas = entradasYSalidas(E, id);
  let ocultas = new Set(leerLocal('m_marcas_ocultas', []));
  let ultimoPrecio = NaN;
  for (let k = a.p.length - 1; k >= 0; k--) if (a.p[k] > 0) { ultimoPrecio = a.p[k]; break; }
  // dos líneas fijas, para que nada salte mientras se desliza el dedo
  const lineasMov = (m, mas) => {
    const desde = ultimoPrecio / a.p[m.i] - 1;
    return [
      el('div', { class: 'hero-mov' },
        el('i', { class: m.tipo === 'venta' ? 'aro' : '', style: m.tipo === 'venta' ? { borderColor: m.color } : { background: m.color } }),
        el('span', {}, el('b', {}, m.cartera.nombre), ` ${m.tipo === 'venta' ? 'vendió' : 'compró'} `,
          m.importe ? dinero(m.importe, 'EUR') : `${fmtTit.format(m.titulos)} tít.`, el('span', { class: 'apagado' }, ` el ${fecha(m.t)}`))),
      el('div', { class: 'hero-ref num' }, el('b', { class: signo(desde) }, pct(desde)), ` ${m.tipo === 'venta' ? 'desde la venta' : 'desde entonces'}`,
        mas ? ` · y ${mas} más por aquí` : ''),
    ];
  };
  function pintarLeyenda() {
    vaciar(zonaLeyenda);
    if (!movsTodas.length) return;
    const porCartera = new Map();
    for (const m of movsTodas) {
      const x = porCartera.get(m.cartera.id) || { c: m.cartera, color: m.color, n: 0 };
      x.n++; porCartera.set(m.cartera.id, x);
    }
    zonaLeyenda.append(...[...porCartera.values()].map(x => el('button', { type: 'button', class: 'chip-cartera', 'aria-pressed': String(!ocultas.has(x.c.id)),
      onclick: () => { if (ocultas.has(x.c.id)) ocultas.delete(x.c.id); else ocultas.add(x.c.id); guardarLocal('m_marcas_ocultas', [...ocultas]); pintarPeriodo(); } },
    el('i', { style: { background: x.color } }), x.c.nombre)),
    el('span', { class: 'clave-movs' }, el('i', {}), 'compra', el('i', { class: 'aro' }), 'venta'));
  }

  function pintarPeriodo() {
    limpiezas.filter(f => f.grafico).forEach(f => f());
    vaciar(zonaGrafico);
    const v = ventanaDe(E.periodoActivo, null);
    const ex = extremos(a.p, v);
    if (!ex) { vaciar(zonaHero).append(vacio('Sin datos en este periodo', 'Prueba con uno más largo.')); return; }
    const m = metricas(a.p, E.t, v, E.rf);
    const idx = [];
    for (let i = ex.b; i <= ex.f; i++) if (a.p[i] > 0) idx.push(i);
    const color = m.rent >= 0 ? css('--sube-marca') : css('--baja-marca');
    const marcas = movsTodas.filter(x => !ocultas.has(x.cartera.id));
    const heroEn = (k, bajoDedo = []) => {
      const i = k == null ? ex.f : idx[k];
      const r = a.p[i] / a.p[ex.b] - 1;
      poner(vaciar(zonaHero),
        el('div', { class: `hero-valor num ${signo(r)}` }, pct(r)),
        el('div', { class: 'hero-variacion num' }, `${precio(a.p[i])} `,
          el('span', { class: 'apagado' }, k == null ? textoPeriodo(v) : `el ${fecha(E.t[i])}`)),
        bajoDedo.length ? lineasMov(bajoDedo[0], bajoDedo.length - 1)
          : k == null ? [
            ok(m.anual) ? el('div', { class: 'hero-ref num' }, `${pct(m.anual)} al año · volatilidad ${pctSin(m.vol)}`) : null,
            marcas.length ? el('div', { class: 'hero-ref' }, 'Desliza por los puntos para ver cada compra y venta') : null] : null);
    };
    heroEn(null);
    pintarLeyenda();
    const gr = graficoTactil(zonaGrafico, { series: [{ t: idx.map(i => E.t[i]), y: idx.map(i => 100 * a.p[i] / a.p[ex.b]), color, ancho: 2.2, area: true }],
      base: 100, formatoEje: formatoEjeBase, alMover: heroEn, alto: 210, marcas });
    const fin = () => gr.destruir(); fin.grafico = true;
    limpiezas.push(fin);
  }
  pintarPeriodo();

  // lo que tienes de este activo en la cartera de la que vienes
  const R = c ? realDe(c) : null;
  if (R) {
    const n = E.t.length - 1;
    const x = posiciones(R, n).lista.find(y => y.id === id);
    const k = costesHasta(c.movimientos, n, E.t, E.porId).get(id);
    if (x && x.tit > 0 && k) {
      const gan = x.valor - k.coste;
      const fila = (t, v, cls = '') => el('div', { class: 'fila-simple' }, el('span', {}, t), el('b', { class: `num ${cls}` }, v));
      pant.append(seccion(`En ${c.nombre}`, grupo(
        fila('Valor', dinero(x.valor, 'EUR', 2)),
        fila('Títulos', fmtTit.format(x.tit)),
        fila('Precio medio', k.titulos > 0 ? dinero(k.coste / k.titulos, 'EUR', 4) : ND),
        fila('Ganancia', `${conSigno(gan, 2)} · ${k.coste > 0 ? pct(gan / k.coste, 1) : ND}`, signo(gan)),
        k.dividendos > 0 ? fila('Dividendos cobrados', dinero(k.dividendos, 'EUR', 2)) : null,
        fila('Peso en la cartera', pctSin(x.peso)))));
    }
  }

  pant.append(seccion('Ratios y rentabilidad', bloqueAnalisis(E, a.p, { refPorDefecto: c?.referencia, mismo: id })));
  const cal = tablaCalendario(E, a.p, null);
  if (cal) { cal.classList.add('desliza'); alFinal(cal); pant.append(seccion('Rentabilidad por meses', cal, el('p', { class: 'nota-m' }, 'Desliza para ver los primeros meses del año.'))); }
  if (a.ficha && a.tipo !== 'stock') {
    pant.append(seccion('Costes y composición', panelCostesExposicion(E, ctx, [{ id, valor: 10000 }], 0, { porCada: 10000 })));
  }
  if (c?.movimientos?.some(m => m.activo === id)) pant.append(seccion(`Movimientos en ${c.nombre}`, listaMovimientos(c.movimientos, { activo: id, limite: 8 })));
}

// ── Calendario: lo ganado cada día ─────────────────────────────────────────

let mesCal = null;   // { año, mes } que se está viendo (vuelve al actual al entrar desde la portada)

function vistaCalendario() {
  const b = barra({ atras: { texto: 'Carteras', padre: {} }, titulo: 'Calendario', derecha: botonRecargar() });
  const pant = pantalla();
  const titulo = el('h1', { class: 'titulo-grande' }, 'Calendario');
  pant.append(titulo);
  b.vigilar(titulo);
  const todas = E.carteras.map(c => ({ c, color: colorCartera(E, c), d: diasDe(realDe(c), E.t) })).filter(x => x.d);
  if (!todas.length) {
    pant.append(vacio('Ninguna cartera tiene movimientos', 'El calendario cuenta lo que gana cada cartera con sus compras y ventas. Añádelas en la app del PC.'));
    return;
  }
  let sel = leerLocal('m_cal_cartera', todas[0].c.id);
  if (sel !== 'todas' && !todas.some(x => x.c.id === sel)) sel = todas[0].c.id;

  const chips = el('div', { class: 'chips-cal', role: 'group', 'aria-label': 'Cartera' });
  const zonaMes = el('div', { class: 'cal-m' });
  const zonaLista = el('div');
  pant.append(chips, zonaMes, zonaLista);

  function pintarChips() {
    const chip = (id, texto, color) => el('button', { type: 'button', class: 'chip-cartera', 'aria-pressed': String(sel === id),
      onclick: () => { sel = id; guardarLocal('m_cal_cartera', id); pintarChips(); pintarMes(); } },
    color ? el('i', { style: { background: color } }) : null, texto);
    chips.replaceChildren(...(todas.length > 1 ? [chip('todas', 'Todas')] : []), ...todas.map(x => chip(x.c.id, x.c.nombre, x.color)));
  }

  const clave = m => m.año * 12 + m.mes;
  function pintarMes() {
    const lista = sel === 'todas' ? todas : todas.filter(x => x.c.id === sel);
    const [primero, ultimo] = mesesPosibles(lista, E.t);
    if (!mesCal || clave(mesCal) > clave(ultimo) || clave(mesCal) < clave(primero)) mesCal = { ...ultimo };
    const M = mesDe(lista, E.t, mesCal.año, mesCal.mes);
    const T = M.total;
    const irMes = d => {
      const k = clave(mesCal) + d;
      if (k < clave(primero) || k > clave(ultimo)) return;
      mesCal = { año: Math.floor(k / 12), mes: k % 12 };
      pintarMes();
    };
    const flecha = (d, icono, texto) => el('button', { class: 'boton-icono', type: 'button', 'aria-label': texto,
      disabled: clave(mesCal) + d < clave(primero) || clave(mesCal) + d > clave(ultimo), onclick: () => irMes(d) }, icono);
    const s = T ? signoDia(T.g, T.r) : '';
    const rejilla = rejillaMes(M, { alElegir: x => hojaDia(x, lista) });
    // deslizar a los lados para cambiar de mes (lejos del borde, que es para volver)
    let toque = null;
    rejilla.addEventListener('touchstart', e => { const t = e.touches[0]; toque = t.clientX > 30 ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
    rejilla.addEventListener('touchend', e => {
      if (!toque) return;
      const t = e.changedTouches[0], dx = t.clientX - toque.x, dy = t.clientY - toque.y;
      toque = null;
      if (Math.abs(dx) > 60 && Math.abs(dy) < 45) irMes(dx < 0 ? 1 : -1);
    }, { passive: true });
    const hayPend = M.semanas.some(w => w.celdas.some(c => c.dato?.pend.length));
    zonaMes.replaceChildren(
      el('div', { class: 'cal-m-cab' },
        flecha(-1, ic.atras(), 'Mes anterior'),
        el('h2', {}, nombreMes(M.año, M.mes)),
        flecha(1, ic.siguiente(), 'Mes siguiente')),
      el('div', { class: 'cal-m-total' },
        el('div', { class: `cal-m-cifra num ${s}` }, T ? euros(T.g, { mil: false }) : '0 €'),
        el('div', { class: 'cal-m-sub num' }, T ? el('b', { class: s }, pctD(T.r)) : null, ` en ${soloMes(M.mes)}`,
          T ? el('span', { class: 'apagado' }, ` · ${T.positivos} de ${T.n} ${T.n === 1 ? 'día' : 'días'} en positivo`) : null)),
      rejilla,
      hayPend ? el('p', { class: 'nota-m cal-m-nota' }, el('i', { class: 'cal-pend' }),
        el('span', {}, 'Falta el valor liquidativo de algún fondo. Mientras, cuenta con su último valor; cuando llegue, lo que haya ganado se sumará a ese día.')) : null);

    // ── Día a día ──
    const dias = M.dias.slice().reverse();
    if (!dias.length) { zonaLista.replaceChildren(); return; }
    const fila = x => {
      const sx = signoDia(x.g, x.r);
      return el('button', { class: 'fila-dia', type: 'button', onclick: () => hojaDia(x, lista) },
        el('div', { class: 'fila-dia-texto' },
          el('div', { class: 'fila-dia-fecha' }, diaCorto(x.t), x.pend.length ? el('i', { class: 'cal-pend', title: 'Falta algún fondo' }) : null),
          x.por.length > 1 ? el('div', { class: 'fila-dia-por num' }, ...x.por.map(y => el('span', {}, el('i', { style: { background: y.color } }), euros(y.g, { simbolo: false })))) : null),
        el('div', { class: 'fila-dia-cifras num' }, el('b', { class: sx }, euros(x.g, { mil: false })), el('span', { class: sx }, pctD(x.r))));
    };
    zonaLista.replaceChildren(seccion('Día a día', grupo(...dias.map(fila)),
      sel === 'todas' ? el('p', { class: 'nota-m' }, 'Debajo de cada día, lo que ganó o perdió cada cartera, en euros.') : null));
  }

  pintarChips();
  pintarMes();
}

/** Hoja de abajo con el detalle de un día: cada cartera y lo que lo ha movido. */
function hojaDia(x, lista) {
  const cerrar = () => { fondo.classList.add('saliendo'); setTimeout(() => fondo.remove(), 200); };
  const s = signoDia(x.g, x.r);
  const sumando = x.por.length > 1;
  const cuerpo = el('div', { class: 'hoja-dia-cuerpo' });
  cuerpo.append(el('div', { class: 'hoja-dia-cifra' },
    el('div', { class: `cal-m-cifra num ${s}` }, euros(x.g, { mil: false })),
    el('div', { class: 'cal-m-sub num' }, el('b', { class: s }, pctD(x.r)), sumando ? ` sumando ${x.por.length} carteras` : ' ese día')));
  if (x.pend.length) {
    cuerpo.append(el('p', { class: 'aviso-pend' }, el('i', { class: 'cal-pend' }),
      el('span', {}, `Aún falta el valor de este día de ${x.pend.length === 1 ? x.pend[0] : `${x.pend.length} fondos`}. Cuando llegue, lo que haya${x.pend.length === 1 ? '' : 'n'} ganado se sumará aquí.`)));
  }
  if (sumando) {
    cuerpo.append(el('h3', {}, 'Por cartera'), grupo(...x.por.map(y => el('div', { class: 'fila-pos' },
      el('span', { class: 'punto-cat', style: { background: y.color } }),
      el('div', { class: 'fila-pos-texto' }, el('div', { class: 'fila-pos-nombre' }, y.c.nombre), el('div', { class: 'fila-pos-sub num' }, `Vale ${dinero(y.valor, 'EUR')}`)),
      el('div', { class: 'fila-pos-cifras' }, el('div', { class: `num ${signoDia(y.g, y.r)}` }, euros(y.g, { mil: false })),
        el('div', { class: `num ${signoDia(y.g, y.r)}` }, pctD(y.r)))))));
  }
  const { filas, resto } = aportaciones(lista, x.i);
  if (filas.length || resto) {
    const max = Math.max(...filas.map(f => Math.abs(f.g)), Math.abs(resto), 1);
    const caja = grupo();
    const cid = lista.length === 1 ? lista[0].c.id : null;
    const filaA = (nombre, g, color, id, pendiente) => {
      const quieto = pendiente && Math.abs(g) < 0.5;
      return el(id ? 'button' : 'div', { class: 'fila-aporta', type: id ? 'button' : null,
        onclick: id ? () => { fondo.remove(); ir({ v: 'activo', a: id, c: cid }); } : null },
      el('div', { class: 'fila-aporta-texto' }, el('span', {}, nombre),
        el('b', { class: `num ${quieto ? 'apagado' : signoDia(g, null)}` }, quieto ? 'pendiente' : euros(g, { mil: false }))),
      el('div', { class: 'pista-aporta' }, quieto ? null : el('i', { class: g >= 0 ? 'pos' : 'neg', style: { width: `${50 * Math.abs(g) / max}%`, background: color } })));
    };
    const CABEN = 8;
    const pintarA = todas => {
      caja.replaceChildren(...(todas ? filas : filas.slice(0, CABEN)).map(f => filaA(f.nombre, f.g, f.a?.color || css('--texto-3'), f.a ? f.id : null, f.pendiente)),
        ...(resto ? [filaA('Efectivo e intereses', resto, css('--texto-3'), null, false)] : []));
      if (!todas && filas.length > CABEN) caja.append(el('button', { class: 'fila-mas', type: 'button', onclick: () => pintarA(true) }, `Ver ${filas.length - CABEN} más`));
    };
    pintarA(false);
    cuerpo.append(el('h3', {}, 'Qué lo ha movido'), caja);
  }
  const fondo = el('div', { class: 'hoja-m-fondo', onclick: e => { if (e.target === fondo) cerrar(); } },
    el('div', { class: 'hoja-m hoja-dia', role: 'dialog', 'aria-modal': 'true', 'aria-label': diaLargo(x.t) },
      el('div', { class: 'asa', 'aria-hidden': 'true' }),
      el('h2', {}, diaLargo(x.t)),
      cuerpo,
      el('button', { class: 'boton-texto-m', type: 'button', onclick: cerrar }, 'Cerrar')));
  document.body.append(fondo);
}

// ── Ajustes ────────────────────────────────────────────────────────────────

function vistaAjustes() {
  const b = barra({ atras: { texto: 'Carteras', padre: {} }, titulo: 'Ajustes' });
  const pant = pantalla();
  const titulo = el('h1', { class: 'titulo-grande' }, 'Ajustes');
  pant.append(titulo);
  b.vigilar(titulo);
  const fila = (t, ...dcha) => el('div', { class: 'fila-simple' }, el('span', {}, t), el('span', { class: 'fila-simple-dcha' }, ...dcha));
  const comprobar = el('button', { class: 'fila-accion', type: 'button', onclick: async () => {
    comprobar.disabled = true; comprobar.textContent = 'Comprobando…';
    await actualizarAhora();
    comprobar.disabled = false; comprobar.textContent = 'Buscar datos nuevos';
  } }, 'Buscar datos nuevos');
  const directo = !P.vivo ? el('span', { class: 'apagado' }, 'Sin activar')
    : E.vivo?.aplicadas ? el('b', {}, `${E.vivo.abierto ? 'En directo' : 'Al cierre'}, ${horaCorta(E.vivo.hora)}`)
    : el('span', { class: 'apagado' }, 'Activadas');
  pant.append(seccion('Datos', grupo(
    fila('Acciones', directo),
    fila('Fondos', el('b', {}, fechaFondos() ? fecha(fechaFondos()) : ND)),
    fila('Publicado desde el PC', el('b', {}, cuando(P.publicado) || ND)),
    fila('Carteras', el('b', {}, String(E.carteras.length))),
    comprobar),
  el('p', { class: 'nota-m' }, P.vivo
    ? 'Las acciones van con el precio del momento (Yahoo Finance, con el retraso de cada bolsa) y se renuevan cada minuto con la bolsa abierta. Los fondos tienen un solo valor al día: llega cada hora en cuanto Morningstar lo publica, aunque el PC esté apagado.'
    : 'Para ver las acciones con el precio del momento, actívalo en la app del PC: Ajustes, iPhone, Cotizaciones en directo. Los fondos llegan cada hora en cuanto Morningstar los publica, aunque el PC esté apagado.')));

  const tema = leerLocal('apariencia', 'auto');
  pant.append(seccion('Apariencia', el('div', { class: 'tarjeta-seccion relleno' },
    segmentado([{ id: 'auto', texto: 'Automática' }, { id: 'clara', texto: 'Clara' }, { id: 'oscura', texto: 'Oscura' }], tema, t => {
      guardarLocal('apariencia', t);
      if (t === 'auto') delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = t === 'clara' ? 'light' : 'dark';
      colorBarraEstado();
      colorear(); pintar({ mismoScroll: true });
    }, { etiqueta: 'Apariencia' }))));

  const recordar = el('input', { type: 'checkbox', class: 'interruptor', checked: leerLocal('m_recordar', true), onchange: async e => {
    guardarLocal('m_recordar', e.target.checked);
    if (e.target.checked) { if (llaveSesion && infoActual) await K.guardarLlave(llaveSesion, infoActual); }
    else await K.olvidarLlave();
    aviso(e.target.checked ? 'Se abrirá sin pedir la contraseña' : 'Pedirá la contraseña cada vez que abras la app');
  } });
  pant.append(seccion('Seguridad', grupo(
    el('label', { class: 'fila-simple' }, el('span', {}, 'Recordar la contraseña'), recordar),
    el('button', { class: 'fila-accion peligro', type: 'button', onclick: async () => {
      await K.olvidarLlave(); llaveSesion = null; P = null; E.t = []; firmaPrecios = '';
      history.replaceState(null, '', '#');
      vaciar(app); arrancar();
    } }, 'Bloquear ahora')),
  el('p', { class: 'nota-m' }, 'Todo viaja y se guarda cifrado. Sin tu contraseña nadie puede ver tus carteras, ni siquiera GitHub.')));

  pant.append(seccion('Acerca de', grupo(
    fila('Versión', el('span', { class: 'apagado' }, P.version || '1')),
    fila('Modo', el('span', { class: 'apagado' }, 'Solo lectura'))),
  el('p', { class: 'nota-m' }, 'Para añadir movimientos o cambiar carteras usa la app del PC: aquí verás los cambios en cuanto los publique.')));
}

arrancar();

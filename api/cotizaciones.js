// Cotizaciones en directo para la app del iPhone. La escribe la app del PC al publicar.
// Vercel la sirve en /api/cotizaciones?s=NXT.MC,MSFT&fx=USD,GBP
// Solo pide precios públicos a Yahoo Finance: no sabe nada de tus carteras.
const ORIGEN = 'https://marcginer2003-cmyk.github.io';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const valido = s => /^[A-Za-z0-9.^=\-]{1,24}$/.test(s);

async function grafico(simbolo) {
  for (const host of ['query1', 'query2']) {
    try {
      const r = await fetch(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(simbolo)}?range=1d&interval=5m`,
        { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (!r.ok) continue;
      const j = await r.json();
      const res = j && j.chart && j.chart.result && j.chart.result[0];
      if (res && res.meta && res.meta.regularMarketPrice != null) return res;
    } catch (e) { /* se prueba el otro servidor */ }
  }
  return null;
}

// lo mismo que resumir() en vivo.py
function resumir(res) {
  const m = res.meta;
  const hora = m.regularMarketTime || 0;
  const reg = m.currentTradingPeriod && m.currentTradingPeriod.regular;
  const ahora = Date.now() / 1000;
  return {
    precio: m.regularMarketPrice,
    anterior: m.chartPreviousClose != null ? m.chartPreviousClose : m.previousClose,
    moneda: m.currency,
    hora,
    fecha: new Date((hora + (m.gmtoffset || 0)) * 1000).toISOString().slice(0, 10),
    abierto: !!(reg && ahora >= reg.start && ahora <= reg.end),
  };
}

module.exports = async (req, res) => {
  const origen = req.headers.origin || '';
  if (origen === ORIGEN || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origen)) {
    res.setHeader('Access-Control-Allow-Origin', origen);
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
  const url = new URL(req.url, 'http://localhost');
  const lista = clave => [...new Set((url.searchParams.get(clave) || '').split(',').map(x => x.trim()))];
  const simbolos = lista('s').filter(valido).slice(0, 40);
  const fx = lista('fx').filter(m => /^[A-Z]{3}$/.test(m) && m !== 'EUR').slice(0, 10);
  const todos = [...simbolos, ...fx.map(m => `EUR${m}=X`)];
  const respuestas = await Promise.all(todos.map(s => grafico(s).catch(() => null)));
  const cotizaciones = {}, divisas = {}, errores = [];
  todos.forEach((s, k) => {
    const r = respuestas[k];
    if (!r) { errores.push(s); return; }
    const q = resumir(r);
    if (s.endsWith('=X')) divisas[s.slice(3, 6)] = q.precio; else cotizaciones[s] = q;
  });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');
  res.end(JSON.stringify({ t: Date.now(), cotizaciones, divisas, errores }));
};

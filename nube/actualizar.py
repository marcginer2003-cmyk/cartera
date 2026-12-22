"""
Actualiza los precios de la versión móvil. Lo lanza GitHub Actions dos veces
cada día laborable y cada vez que la app del PC lo pide.

1. Abre datos/lista.bin con la clave de datos (el secreto CARTERA_CLAVE).
2. Descarga de Morningstar lo que falta de cada activo desde su último dato
   (o todo el historial si es nuevo) y los tipos de cambio del BCE.
3. Vuelve a cifrar solo los años que han cambiado y los sube al repositorio.

No ve tus carteras: esas van en privado.bin, que solo abre tu contraseña.
"""
import base64
import datetime as dt
import glob
import json
import os
import subprocess
import sys
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

import pandas as pd

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import comun as C  # noqa: E402

RAIZ = os.path.dirname(AQUI)
DATOS = os.path.join(RAIZ, "datos")
SOLAPE_DIAS = 7
EN_PARALELO = 4


def resumen(texto):
    """Lo que se ve en la página del run de GitHub."""
    print(texto)
    ruta = os.environ.get("GITHUB_STEP_SUMMARY")
    if ruta:
        with open(ruta, "a", encoding="utf-8") as f:
            f.write(texto + "\n\n")


def ahora_utc():
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


def leer(ruta):
    with open(ruta, "rb") as f:
        return f.read()


def trozos_actuales(clave):
    out = {}
    for ruta in sorted(glob.glob(os.path.join(DATOS, "p", "*.bin"))):
        año = os.path.splitext(os.path.basename(ruta))[0]
        out[año] = C.descifrar(leer(ruta), clave, f"p/{año}")
    return out


def moneda_base(m):
    m = (m or "EUR").upper()
    return {"GBX": "GBP", "GBP": "GBP", "ZAC": "ZAR", "ILA": "ILS"}.get(m, m)


# ── Morningstar ──────────────────────────────────────────────────────────────

def sesion_morningstar(ms):
    """Una sesión para todo (abre un Chrome oculto una vez) y un token de
    gráficos compartido, como en la app del PC."""
    if not hasattr(ms, "MorningstarSession"):
        return None
    sesion = ms.MorningstarSession()
    original = getattr(sesion, "token_chart", None)
    if callable(original):
        candado, guardado = threading.Lock(), {"token": None, "t": 0.0}

        def token_chart(*a, **kw):
            with candado:
                if guardado["token"] and time.time() - guardado["t"] < 600:
                    return guardado["token"]
                ultimo = None
                for intento in range(4):
                    try:
                        guardado["token"], guardado["t"] = original(*a, **kw), time.time()
                        return guardado["token"]
                    except ValueError as e:
                        ultimo = e
                        time.sleep(2 + 3 * intento)
                raise ultimo
        sesion.token_chart = token_chart
    return sesion


def descargar_uno(ms, sesion, activo, desde, hasta, serie):
    kw = {"session": sesion} if sesion is not None else {}
    if activo.get("tipo") == "stock":
        datos = ms.Stock(activo["id"], **kw).historical(desde, hasta)
        campo = "close"
    else:
        datos = ms.Funds(activo["id"], **kw).nav(desde, hasta)
        campo = serie if serie in ("nav", "totalReturn") else "nav"
    if not datos:
        return pd.Series(dtype=float)
    df = pd.DataFrame(datos)
    if "date" not in df or campo not in df:
        raise ValueError(f"Morningstar no ha devuelto «{campo}»")
    s = pd.Series(pd.to_numeric(df[campo], errors="coerce").values, index=pd.to_datetime(df["date"]))
    s = s[~s.index.duplicated(keep="last")].dropna()
    return s[s > 0]


def descargar_precios(lista, precios):
    activos = lista.get("activos", [])
    inicio = pd.Timestamp(lista.get("fecha_inicio") or "2018-01-01").to_pydatetime()
    hoy = ahora_utc()
    pendientes = []
    for a in activos:
        desde = inicio
        if not precios.empty and a["id"] in precios.columns:
            u = precios[a["id"]].last_valid_index()
            if u is not None:
                salto = C.salto_reciente(precios[a["id"]])   # un split a medio ajustar: todo otra vez
                if u.date() >= hoy.date() and not salto:
                    continue
                desde = inicio if salto else max(inicio, (u - pd.Timedelta(days=SOLAPE_DIAS)).to_pydatetime())
        pendientes.append((a, desde))
    if not pendientes:
        return {}, {}, 0

    import mstarpy as ms
    sesion = sesion_morningstar(ms)
    nuevos, errores = {}, {}
    with ThreadPoolExecutor(max_workers=EN_PARALELO) as pool:
        futuros = {pool.submit(descargar_uno, ms, sesion, a, desde, hoy, lista.get("serie_fondos", "nav")): a
                   for a, desde in pendientes}
        for fut in as_completed(futuros):
            a = futuros[fut]
            try:
                s = fut.result()
                if s.empty:
                    errores[a["id"]] = "sin datos"
                else:
                    nuevos[a["id"]] = s
            except Exception as e:   # noqa: BLE001
                errores[a["id"]] = f"{type(e).__name__}: {str(e).strip()[:160]}"
    return nuevos, errores, len(pendientes)


# ── Tipos de cambio ─────────────────────────────────────────────────────────

def _leer_url(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Cartera/1.2"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def _bce(moneda, desde):
    import csv
    import io
    url = (f"https://data-api.ecb.europa.eu/service/data/EXR/D.{moneda}.EUR.SP00.A"
           f"?format=csvdata&startPeriod={desde}")
    filas = list(csv.reader(io.StringIO(_leer_url(url))))
    cab = filas[0]
    i_f, i_v = cab.index("TIME_PERIOD"), cab.index("OBS_VALUE")
    return pd.Series({f[i_f]: float(f[i_v]) for f in filas[1:] if len(f) > i_v and f[i_v]}, dtype=float)


def descargar_divisas(lista, divisas):
    monedas = sorted({moneda_base(a.get("moneda")) for a in lista.get("activos", [])} - {"EUR"})
    if not monedas:
        return pd.DataFrame()
    columnas = {}
    for m in monedas:
        desde = lista.get("fecha_inicio") or "2018-01-01"
        if not divisas.empty and m in divisas.columns and divisas[m].last_valid_index() is not None:
            desde = (divisas[m].last_valid_index() - pd.Timedelta(days=SOLAPE_DIAS)).strftime("%Y-%m-%d")
        try:
            columnas[m] = _bce(m, desde)
        except Exception as e:   # noqa: BLE001
            print(f"BCE sin {m}: {e}")
            try:
                datos = json.loads(_leer_url(f"https://api.frankfurter.app/{desde}..?from=EUR&to={m}")).get("rates", {})
                columnas[m] = pd.Series({k: v.get(m) for k, v in datos.items()}, dtype=float)
            except Exception as e2:   # noqa: BLE001
                print(f"Tampoco hay {m} en Frankfurter: {e2}")
    if not columnas:
        return pd.DataFrame()
    df = pd.DataFrame(columnas)
    df.index = pd.to_datetime(df.index)
    return df.sort_index()


# ── Escribir y subir ────────────────────────────────────────────────────────

def escribir(clave, nuevos_p, nuevos_x):
    actuales = trozos_actuales(clave)
    precios, divisas = C.juntar(list(actuales.values()))
    nuevos_p = nuevos_p.copy()
    for k in [k for k in nuevos_p.columns if k in precios.columns]:
        antes, ahora, factor = C.encajar(precios[k], nuevos_p[k])   # que un split no deje dos escalas
        if factor != 1.0:
            print(f"Split: {k}, precios anteriores × {factor:g}")
        precios[k], nuevos_p[k] = antes.reindex(precios.index), ahora.reindex(nuevos_p.index)
    precios = C.mezclar(nuevos_p, precios)
    divisas = C.mezclar(nuevos_x, divisas)
    cambiados = []
    os.makedirs(os.path.join(DATOS, "p"), exist_ok=True)
    for año, trozo in C.trozos(precios, divisas).items():
        if año in actuales and C.texto(actuales[año]) == C.texto(trozo):
            continue
        with open(os.path.join(DATOS, "p", f"{año}.bin"), "wb") as f:
            f.write(C.cifrar(trozo, clave, f"p/{año}"))
        cambiados.append(año)
    return cambiados, precios


def git(*args, check=True):
    return subprocess.run(["git", *args], cwd=RAIZ, check=check, capture_output=True, text=True)


def subir(mensaje):
    git("add", "-A", "datos/p")
    git("-c", "user.name=github-actions[bot]",
        "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
        "commit", "-q", "-m", mensaje)
    r = git("push", "-q", check=False)
    if r.returncode != 0:
        print("El push ha fallado (seguramente el PC acaba de publicar):", r.stderr.strip()[-300:])
    return r.returncode == 0


def main():
    clave_b64 = os.environ.get("CARTERA_CLAVE", "").strip()
    ruta_lista = os.path.join(DATOS, "lista.bin")
    if not clave_b64 or not os.path.exists(ruta_lista):
        resumen("Todavía no hay nada que actualizar: falta publicar desde la app del PC.")
        return 0
    clave = base64.b64decode(clave_b64)
    lista = C.descifrar(leer(ruta_lista), clave, "lista")

    precios, divisas = C.juntar(list(trozos_actuales(clave).values()))
    nuevos, errores, pedidos = descargar_precios(lista, precios)
    nuevos_p = pd.DataFrame(nuevos) if nuevos else pd.DataFrame()
    try:
        nuevos_x = descargar_divisas(lista, divisas)
    except Exception as e:   # noqa: BLE001
        print("Tipos de cambio:", e)
        nuevos_x = pd.DataFrame()

    hoy = ahora_utc().strftime("%Y-%m-%d %H:%M UTC")
    for intento in range(4):
        cambiados, todos = escribir(clave, nuevos_p, nuevos_x)
        if not cambiados:
            break
        ultimo = todos.index.max().strftime("%Y-%m-%d") if not todos.empty else "?"
        if subir(f"Precios {hoy}: {len(nuevos)} activos, hasta el {ultimo}"):
            break
        git("fetch", "-q", "origin", "main")
        git("reset", "-q", "--hard", "origin/main")
    else:
        resumen("No se ha podido subir tras varios intentos.")
        return 1

    lineas = [f"**{len(nuevos)} de {pedidos} activos actualizados** ({len(lista.get('activos', []))} en la lista)."]
    if not pedidos:
        lineas = ["Todo estaba al día."]
    if errores:
        lineas.append(f"{len(errores)} con error:")
        lineas += [f"- `{k}`: {v}" for k, v in sorted(errores.items())]
    resumen("\n".join(lineas))
    # si no ha llegado nada de nada, que el run salga en rojo para verlo en el PC
    return 1 if pedidos and not nuevos else 0


if __name__ == "__main__":
    sys.exit(main())

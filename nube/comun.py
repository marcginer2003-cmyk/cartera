"""
Piezas comunes de la versión móvil. Las usan la app del PC al publicar y el
script que actualiza los precios cada día en GitHub.

Todo lo que se sube va cifrado con AES-256-GCM:

  datos/privado.bin   CRT1 | sal (16) | iteraciones (4) | iv (12) | cifrado
                      clave = PBKDF2-SHA256 de tu contraseña. Carteras, movimientos,
                      nombres de los activos y la clave de datos.
  datos/lista.bin     CRT2 | iv (12) | cifrado      códigos de los activos a descargar
  datos/p/AAAA.bin    CRT2 | iv (12) | cifrado      precios y tipos de cambio de ese año
                      clave de datos: 32 bytes al azar. La tiene la nube (como secreto
                      de GitHub) para poder actualizar precios, pero no sirve para
                      abrir las carteras.

Dentro siempre hay JSON comprimido con gzip. El nombre del archivo va como dato
autenticado: un archivo no se puede hacer pasar por otro.
"""
import gzip
import hashlib
import json
import math
import os
import struct

ITERACIONES = 600_000
MAGIA_PRIVADO = b"CRT1"
MAGIA_DATOS = b"CRT2"


# ─────────────────────────────────────────────────────────────────────────────
# Cifrado
# ─────────────────────────────────────────────────────────────────────────────

def _aes(clave):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    return AESGCM(clave)


def derivar(contrasena, sal, iteraciones=ITERACIONES):
    return hashlib.pbkdf2_hmac("sha256", contrasena.encode("utf-8"), sal, iteraciones, 32)


def texto(obj):
    """JSON canónico: dos objetos iguales dan los mismos bytes."""
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True, allow_nan=False).encode("utf-8")


def _comprimir(obj):
    return gzip.compress(texto(obj), compresslevel=9, mtime=0)


def _descomprimir(datos):
    return json.loads(gzip.decompress(datos).decode("utf-8"))


def cifrar_privado(obj, clave, sal, iteraciones=ITERACIONES):
    iv = os.urandom(12)
    cabecera = MAGIA_PRIVADO + sal + struct.pack(">I", iteraciones)
    return cabecera + iv + _aes(clave).encrypt(iv, _comprimir(obj), b"privado")


def cabecera_privado(datos):
    """(sal, iteraciones) de un privado.bin, sin descifrarlo."""
    if datos[:4] != MAGIA_PRIVADO:
        raise ValueError("No es un archivo de la app")
    return datos[4:20], struct.unpack(">I", datos[20:24])[0]


def descifrar_privado(datos, clave):
    cabecera_privado(datos)
    iv, cifrado = datos[24:36], datos[36:]
    return _descomprimir(_aes(clave).decrypt(iv, cifrado, b"privado"))


def cifrar(obj, clave, nombre):
    iv = os.urandom(12)
    return MAGIA_DATOS + iv + _aes(clave).encrypt(iv, _comprimir(obj), nombre.encode())


def descifrar(datos, clave, nombre):
    if datos[:4] != MAGIA_DATOS:
        raise ValueError(f"{nombre}: no es un archivo de la app")
    return _descomprimir(_aes(clave).decrypt(datos[4:16], datos[16:], nombre.encode()))


def sha_blob(datos):
    """El identificador que Git da a un archivo con este contenido."""
    return hashlib.sha1(b"blob %d\0" % len(datos) + datos).hexdigest()


# ─────────────────────────────────────────────────────────────────────────────
# Precios por años
# ─────────────────────────────────────────────────────────────────────────────

def _r(v):
    if v is None:
        return None
    v = float(v)
    if not math.isfinite(v) or v <= 0:
        return None
    return float(f"{v:.7g}")


def _marco(df):
    """{"f": fechas, "s": {columna: valores}} sin columnas vacías."""
    df = df.dropna(how="all", axis=1).dropna(how="all", axis=0)
    return {
        "f": [d.strftime("%Y-%m-%d") for d in df.index],
        "s": {str(c): [_r(v) for v in df[c].tolist()] for c in df.columns},
    }


def trozos(precios, divisas):
    """Un trozo por año: {"2026": {"p": {...}, "x": {...}}}."""
    import pandas as pd
    años = set()
    for df in (precios, divisas):
        if df is not None and not df.empty:
            años |= set(df.index.year)
    out = {}
    for a in sorted(años):
        p = precios[precios.index.year == a] if precios is not None and not precios.empty else pd.DataFrame()
        x = divisas[divisas.index.year == a] if divisas is not None and not divisas.empty else pd.DataFrame()
        trozo = {"p": _marco(p), "x": _marco(x)}
        if trozo["p"]["f"] or trozo["x"]["f"]:
            out[str(a)] = trozo
    return out


def _a_marco(m):
    import pandas as pd
    if not m or not m.get("f"):
        return pd.DataFrame()
    idx = pd.to_datetime(m["f"])
    df = pd.DataFrame({k: pd.to_numeric(pd.Series(v, dtype="float64"), errors="coerce").values
                       for k, v in m.get("s", {}).items()}, index=idx)
    df.index.name = "fecha"
    return df


def juntar(lista):
    """De varios trozos a (precios, divisas) en DataFrames."""
    import pandas as pd
    ps = [_a_marco(t.get("p")) for t in lista]
    xs = [_a_marco(t.get("x")) for t in lista]
    ps = [d for d in ps if not d.empty]
    xs = [d for d in xs if not d.empty]
    precios = pd.concat(ps).sort_index() if ps else pd.DataFrame()
    divisas = pd.concat(xs).sort_index() if xs else pd.DataFrame()
    for df in (precios, divisas):
        if not df.empty:
            df.drop(df.index[df.index.duplicated(keep="last")], inplace=True)
    return precios, divisas


def mezclar(preferido, otro):
    """Lo de «preferido» manda; «otro» rellena fechas y huecos."""
    if preferido is None or preferido.empty:
        return otro
    if otro is None or otro.empty:
        return preferido
    return preferido.combine_first(otro).sort_index()


# ─────────────────────────────────────────────────────────────────────────────
# Caja sellada de libsodium, para guardar la clave de datos como secreto de
# GitHub (GitHub solo acepta secretos cifrados así). X25519 de «cryptography»
# y XSalsa20-Poly1305 escrito aquí: el mensaje es de 44 bytes.
# ─────────────────────────────────────────────────────────────────────────────

_M = 0xFFFFFFFF
_SIGMA = struct.unpack("<4I", b"expand 32-byte k")


def _rotl(v, c):
    return ((v << c) & _M) | (v >> (32 - c))


def _rondas(x):
    def q(a, b, c, d):
        x[b] ^= _rotl((x[a] + x[d]) & _M, 7)
        x[c] ^= _rotl((x[b] + x[a]) & _M, 9)
        x[d] ^= _rotl((x[c] + x[b]) & _M, 13)
        x[a] ^= _rotl((x[d] + x[c]) & _M, 18)
    for _ in range(10):
        q(0, 4, 8, 12); q(5, 9, 13, 1); q(10, 14, 2, 6); q(15, 3, 7, 11)
        q(0, 1, 2, 3); q(5, 6, 7, 4); q(10, 11, 8, 9); q(15, 12, 13, 14)


def _estado(clave, entrada16):
    k = struct.unpack("<8I", clave)
    n = struct.unpack("<4I", entrada16)
    return [_SIGMA[0], k[0], k[1], k[2], k[3], _SIGMA[1], n[0], n[1],
            n[2], n[3], _SIGMA[2], k[4], k[5], k[6], k[7], _SIGMA[3]]


def _hsalsa20(clave, n16):
    x = _estado(clave, n16)
    _rondas(x)
    return struct.pack("<8I", x[0], x[5], x[10], x[15], x[6], x[7], x[8], x[9])


def _salsa20(clave, n8, largo):
    salida = bytearray()
    contador = 0
    while len(salida) < largo:
        inicial = _estado(clave, n8 + struct.pack("<Q", contador))
        x = list(inicial)
        _rondas(x)
        salida += struct.pack("<16I", *((a + b) & _M for a, b in zip(x, inicial)))
        contador += 1
    return bytes(salida[:largo])


def _poly1305(msg, clave):
    r = int.from_bytes(clave[:16], "little") & 0x0FFFFFFC0FFFFFFC0FFFFFFC0FFFFFFF
    s = int.from_bytes(clave[16:32], "little")
    p = (1 << 130) - 5
    acc = 0
    for i in range(0, len(msg), 16):
        acc = (acc + int.from_bytes(msg[i:i + 16] + b"\x01", "little")) * r % p
    return ((acc + s) & ((1 << 128) - 1)).to_bytes(16, "little")


def caja_sellada(mensaje, clave_publica):
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
    efimera = X25519PrivateKey.generate()
    epk = efimera.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    compartido = efimera.exchange(X25519PublicKey.from_public_bytes(clave_publica))
    k = _hsalsa20(compartido, b"\0" * 16)
    nonce = hashlib.blake2b(epk + clave_publica, digest_size=24).digest()
    sub = _hsalsa20(k, nonce[:16])
    flujo = _salsa20(sub, nonce[16:], 32 + len(mensaje))
    cifrado = bytes(a ^ b for a, b in zip(mensaje, flujo[32:]))
    return epk + _poly1305(cifrado, flujo[:32]) + cifrado


# ─────────────────────────────────────────────────────────────────────────────
# Splits y contrasplits: precios guardados y recién descargados en la misma escala
# ─────────────────────────────────────────────────────────────────────────────

def _redondo(f):
    """10,04 → 10; 0,0998 → 1/10; 1,5 → 3/2. Si no se parece a una proporción normal, tal cual."""
    for a, b in ((f, False), (1 / f, True)):
        for den in (1, 2, 3, 4):
            n = round(a * den)
            if n > den and abs(a * den / n - 1) < 0.02:
                return den / n if b else n / den
    return f


def encajar(previa, nueva):
    """
    Tras un split o contrasplit, el proveedor cambia la escala de los precios, y a veces solo la
    de los últimos días. Se nota porque un MISMO día vale, por ejemplo, 10 veces más que antes
    (OHLA, diciembre de 2026). Devuelve (previa, nueva, factor) con las dos en la escala de hoy.

    - Si los dos últimos días en común han cambiado igual, todo lo guardado se multiplica por eso.
    - Si más atrás la proporción cambia de golpe, tiene razón la serie que en ese punto no salta.
    """
    import numpy as np
    previa, nueva = previa.dropna(), nueva.dropna()
    previa, nueva = previa[previa > 0].sort_index(), nueva[nueva > 0].sort_index()
    dias = previa.index.intersection(nueva.index)
    if len(dias) < 2:
        return previa, nueva, 1.0
    r = (nueva[dias] / previa[dias]).to_numpy(dtype=float)
    factor = 1.0
    if abs(math.log(r[-1])) > math.log(1.15):
        if abs(math.log(r[-1] / r[-2])) > math.log(1.05):
            return previa, nueva, 1.0    # solo cuadra un día: será un dato malo, no se toca nada
        factor = _redondo(float(np.median(r[-2:])))
        previa = previa * factor
    for _ in range(12):
        r = np.log((nueva[dias] / previa[dias]).to_numpy(dtype=float))
        cortes = np.flatnonzero(np.abs(np.diff(r)) > math.log(1.4))
        if not len(cortes):
            break
        c = int(cortes[-1])              # hasta este día la escala es otra
        k = _redondo(float(np.exp(r[c] - r[c + 1])))
        salto_n = abs(math.log(nueva[dias[c + 1]] / nueva[dias[c]]))
        salto_p = abs(math.log(previa[dias[c + 1]] / previa[dias[c]]))
        if salto_n < salto_p:            # salta lo guardado: se pasa a la escala de lo nuevo
            previa = previa.where(previa.index > dias[c], previa * k)
            factor = k if factor == 1.0 else factor
        else:                            # salta lo descargado: se deja como lo que ya había
            nueva = nueva.where(nueva.index > dias[c], nueva / k)
    return previa, nueva, factor


def salto_reciente(s, dias=40, veces=2.5):
    """¿El precio se ha multiplicado o dividido por más de 2,5 de un día a otro hace poco?
    Casi siempre es un split a medio ajustar: conviene volver a pedir el historial entero."""
    import numpy as np
    s = s.dropna()
    s = s[s > 0]
    if len(s) < 2:
        return False
    d = np.abs(np.diff(np.log(s.to_numpy(dtype=float))))
    recientes = s.index[1:] >= s.index[-1] - np.timedelta64(dias, "D")
    return bool((d[recientes] > math.log(veces)).any())

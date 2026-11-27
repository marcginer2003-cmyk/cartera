// Descifrado en el iPhone con WebCrypto. Los mismos formatos que nube/comun.py.
const te = new TextEncoder();

const magia = u => String.fromCharCode(u[0], u[1], u[2], u[3]);

/** Sal e iteraciones de privado.bin (no son secretas). */
export function infoPrivado(buf) {
  const u = new Uint8Array(buf);
  if (u.length < 52 || magia(u) !== 'CRT1') throw new Error('Los datos publicados no tienen el formato esperado.');
  return { sal: u.slice(4, 20), iter: new DataView(buf, 20, 4).getUint32(0, false) };
}

/** Clave de la contraseña (no se puede exportar: ni siquiera esta página puede leerla). */
export async function derivar(contrasena, sal, iter) {
  const base = await crypto.subtle.importKey('raw', te.encode(contrasena), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}

async function descomprimir(bytes) {
  const flujo = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(flujo).text());
}

export async function abrirPrivado(buf, llave) {
  const u = new Uint8Array(buf);
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(24, 36), additionalData: te.encode('privado') }, llave, u.slice(36));
  return descomprimir(claro);
}

export async function claveDatos(b64) {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
}

export async function abrir(buf, llave, nombre) {
  const u = new Uint8Array(buf);
  if (magia(u) !== 'CRT2') throw new Error(`${nombre}: formato desconocido`);
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(4, 16), additionalData: te.encode(nombre) }, llave, u.slice(16));
  return descomprimir(claro);
}

export const soportado = () => !!(window.crypto?.subtle && window.DecompressionStream && window.indexedDB);

// ── La clave recordada en este iPhone (IndexedDB guarda la CryptoKey sin exponerla) ──

function db() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open('cartera', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('llaves');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}

async function operar(modo, fn) {
  const d = await db();
  return new Promise((ok, mal) => {
    const tx = d.transaction('llaves', modo);
    const r = fn(tx.objectStore('llaves'));
    tx.oncomplete = () => { d.close(); ok(r?.result); };
    tx.onerror = () => { d.close(); mal(tx.error); };
  });
}

const igual = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);

export async function llaveGuardada({ sal, iter }) {
  try {
    const x = await operar('readonly', s => s.get('principal'));
    if (x?.llave && x.iter === iter && igual(Array.from(sal), x.sal)) return x.llave;
    return x?.llave ? 'cambiada' : null;
  } catch (e) { return null; }
}

export async function guardarLlave(llave, { sal, iter }) {
  try { await operar('readwrite', s => s.put({ llave, sal: Array.from(sal), iter }, 'principal')); return true; } catch (e) { return false; }
}

export async function olvidarLlave() {
  try { await operar('readwrite', s => s.delete('principal')); } catch (e) { /* nada guardado */ }
}

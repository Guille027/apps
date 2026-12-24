// Cuentas y bibliotecas, en archivos dentro de la carpeta de datos (sin base de datos aparte).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
const Mezcla = require('./mezcla');

const DIR = process.env.SURCO_DATOS || path.join(process.env.HOME || '.', '.surco');
fs.mkdirSync(path.join(DIR, 'bibliotecas'), { recursive: true, mode: 0o700 });

const leer = (f, d) => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return d; throw new Error('No se puede leer ' + f + ': ' + e.message); }   // nunca se pisa un archivo dañado
};
function escribir(f, o) {
  const t = f + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  const fd = fs.openSync(t, 'w', 0o600);
  try { fs.writeSync(fd, JSON.stringify(o)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(t, f);
}

const F = path.join(DIR, 'cuentas.json');
const C = { secreto: crypto.randomBytes(32).toString('hex'), usuarios: {}, invitaciones: {}, sesiones: {}, ...leer(F, {}) };
const guardar = () => escribir(F, C);
if (!fs.existsSync(F)) guardar();

const h = s => crypto.createHash('sha256').update(s).digest('hex');
const clave = u => String(u || '').trim().toLowerCase();
const error = (codigo, texto) => Object.assign(new Error(texto), { codigo });

async function cifrar(pass) {
  const sal = crypto.randomBytes(16);
  return sal.toString('hex') + ':' + (await scrypt(pass, sal, 32)).toString('hex');
}
async function comprueba(pass, guardada) {
  const [sal, k] = (guardada || '00:' + '0'.repeat(64)).split(':');
  const x = await scrypt(String(pass || ''), Buffer.from(sal, 'hex'), 32);
  return crypto.timingSafeEqual(x, Buffer.from(k, 'hex')) && !!guardada;
}

function invitar(usos = 1, dias = 14, admin = false, de = null) {
  const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const cod = Array.from({ length: 10 }, () => ABC[crypto.randomInt(ABC.length)]).join('');
  C.invitaciones[cod] = { usos, caduca: Date.now() + dias * 864e5, admin, ...(de ? { de } : {}) };
  guardar();
  return cod.slice(0, 5) + '-' + cod.slice(5);
}

function sesion(u) {
  const t = crypto.randomBytes(32).toString('base64url');
  C.sesiones[h(t)] = { u, creada: Date.now(), vista: Date.now() };
  const mias = Object.entries(C.sesiones).filter(([, s]) => s.u === u).sort((a, b) => b[1].vista - a[1].vista);
  for (const [k] of mias.slice(12)) delete C.sesiones[k];
  guardar();
  return t;
}

const creando = new Set();
async function registrar(nombre, pass, cod) {
  nombre = String(nombre || '').trim();
  const u = clave(nombre);
  if (!/^[a-z0-9ñáéíóúü._-]{2,24}$/.test(u)) throw error(400, 'El nombre debe tener de 2 a 24 letras o números, sin espacios');
  if (String(pass || '').length < 8) throw error(400, 'La contraseña debe tener al menos 8 caracteres');
  if (String(pass).length > 200) throw error(400, 'La contraseña es demasiado larga');
  cod = String(cod || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const val = () => { const i = Object.hasOwn(C.invitaciones, cod) && C.invitaciones[cod]; return i && i.usos > 0 && i.caduca > Date.now() ? i : null; };
  if (!val()) throw error(403, 'Esa invitación no vale o ya se ha usado');
  if (Object.hasOwn(C.usuarios, u) || creando.has(u)) throw error(409, 'Ese nombre ya está cogido');
  creando.add(u);
  try {
    const p = await cifrar(pass);
    const i = val(); if (!i) throw error(403, 'Esa invitación no vale o ya se ha usado');
    if (--i.usos <= 0) delete C.invitaciones[cod];
    C.usuarios[u] = { nombre, pass: p, admin: !!i.admin, creado: Date.now() };
    if (i.de && Object.hasOwn(C.usuarios, i.de)) social().une(u, i.de);   // quien invita y quien entra ya son amigos
    return { token: sesion(u), nombre, admin: !!i.admin };
  } finally { creando.delete(u); }
}

async function entrar(nombre, pass) {
  const u = clave(nombre), c = Object.hasOwn(C.usuarios, u) ? C.usuarios[u] : null;
  if (!await comprueba(pass, c && c.pass)) throw error(401, 'Nombre o contraseña incorrectos');
  return { token: sesion(u), nombre: c.nombre, admin: !!c.admin };
}

function quien(token) {
  const k = h(String(token || '')), s = Object.hasOwn(C.sesiones, k) ? C.sesiones[k] : null;
  if (!s || !C.usuarios[s.u]) return null;
  if (Date.now() - s.vista > 864e5) { s.vista = Date.now(); guardar(); }
  return { id: s.u, ...C.usuarios[s.u] };
}
function salir(token) { delete C.sesiones[h(String(token || ''))]; guardar(); }

async function cambiarPass(u, nueva) {
  u = clave(u);
  if (!Object.hasOwn(C.usuarios, u)) throw error(404, 'No existe ese usuario');
  if (String(nueva || '').length < 8) throw error(400, 'La contraseña debe tener al menos 8 caracteres');
  C.usuarios[u].pass = await cifrar(nueva);
  for (const [k, s] of Object.entries(C.sesiones)) if (s.u === u) delete C.sesiones[k];
  guardar();
}
function borrar(u) {
  u = clave(u);
  if (!Object.hasOwn(C.usuarios, u)) throw error(404, 'No existe ese usuario');
  delete C.usuarios[u];
  for (const [k, s] of Object.entries(C.sesiones)) if (s.u === u) delete C.sesiones[k];
  guardar();
  bibs.delete(u);
  try { fs.unlinkSync(fBib(u)); } catch {}
  social().borrar(u); juntos().borrar(u);
}
const social = () => require('./social'), juntos = () => require('./juntos');
const existe = u => Object.hasOwn(C.usuarios, u), nombreDe = u => existe(u) ? C.usuarios[u].nombre : u;
const usuarios = () => Object.entries(C.usuarios).map(([id, c]) => ({ id, nombre: c.nombre, admin: !!c.admin, creado: c.creado, visto: Math.max(0, ...Object.values(C.sesiones).filter(s => s.u === id).map(s => s.vista)) }));

const esSecreto = x => { const a = Buffer.from(h(String(x))), b = Buffer.from(h(C.secreto)); return crypto.timingSafeEqual(a, b); };

// pase para el audio: <audio> no puede mandar la sesión, así que va en la dirección y caduca
function pase(u, dur = 36 * 3600e3) {
  const c = Buffer.from(u).toString('base64url') + '.' + (Date.now() + dur).toString(36);
  return c + '.' + crypto.createHmac('sha256', C.secreto).update(c).digest('base64url').slice(0, 32);
}
function validaPase(p) {
  const [a, b, f] = String(p || '').split('.');
  if (!a || !b || !f) return false;
  const e = crypto.createHmac('sha256', C.secreto).update(a + '.' + b).digest('base64url').slice(0, 32);
  if (f.length !== e.length || !crypto.timingSafeEqual(Buffer.from(f), Buffer.from(e))) return false;
  return parseInt(b, 36) > Date.now() && Object.hasOwn(C.usuarios, Buffer.from(a, 'base64url').toString());
}

// ---------- bibliotecas: cada cambio lleva un número (rev) para mandar solo lo nuevo
const bibs = new Map();
const fBib = u => path.join(DIR, 'bibliotecas', Buffer.from(u).toString('hex') + '.json');
function bib(u) {
  if (!bibs.has(u)) bibs.set(u, leer(fBib(u), { id: crypto.randomBytes(6).toString('hex'), rev: 0, st: Mezcla.vacio(), n: { songs: {}, lists: {} } }));
  return bibs.get(u);
}
function sincronizar(u, cambios, desde, bibId) {
  const b = bib(u);
  const ch = Mezcla.mezclar(b.st, cambios);
  if (ch) {
    b.rev++;
    b.n.hist = b.n.hist || {};
    for (const t of ['songs', 'lists', 'hist']) for (const id of Object.keys(ch[t])) b.n[t][id] = b.rev;
    escribir(fBib(u), b);
  }
  if (bibId !== b.id) desde = 0;   // otra biblioteca (p. ej. tras restaurar una copia): se manda entera
  const out = Mezcla.vacio();
  for (const t of ['songs', 'lists', 'hist']) for (const [id, x] of Object.entries(b.st[t] || {})) if (((b.n[t] || {})[id] || 0) > desde) out[t][id] = x;
  out.plays = b.st.plays; out.recent = b.st.recent;
  return { id: b.id, rev: b.rev, cambios: out };
}

function copia() {
  const o = { surcoCopia: 1, fecha: new Date().toISOString(), cuentas: { ...C, sesiones: {} }, bibliotecas: {} };
  for (const u of Object.keys(C.usuarios)) o.bibliotecas[u] = bib(u);
  o.social = social().copia(); o.juntos = juntos().copia();
  return o;
}
function restaurar(o) {
  if (!o || o.surcoCopia !== 1 || !o.cuentas || !o.cuentas.usuarios) throw error(400, 'No es una copia de Surco');
  for (const [u, b] of Object.entries(o.bibliotecas || {})) escribir(fBib(u), { ...b, id: crypto.randomBytes(6).toString('hex') });
  escribir(F, { ...o.cuentas, sesiones: {} });
  social().restaurar(o.social); juntos().restaurar(o.juntos);
}

module.exports = { DIR, esSecreto, secreto: () => C.secreto, leer, escribir, error, invitar, registrar, entrar, quien, salir, cambiarPass, borrar, usuarios, existe, nombreDe, pase, validaPase, sincronizar, copia, restaurar, bib };

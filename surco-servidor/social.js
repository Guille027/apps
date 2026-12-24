// Amigos, lo que está escuchando cada uno y mensajes. Todo queda en la carpeta de datos del servidor.
const fs = require('fs'), path = require('path');
const D = require('./datos');
const F = path.join(D.DIR, 'social.json'), DM = path.join(D.DIR, 'mensajes');
fs.mkdirSync(DM, { recursive: true, mode: 0o700 });
const nuevo = () => ({ am: {}, sol: {}, perfil: {}, leido: {} });
let S = { ...nuevo(), ...D.leer(F, {}) };
let gT = null;
const guardaYa = () => { clearTimeout(gT); gT = null; D.escribir(F, S); };
const guarda = () => { gT = gT || setTimeout(guardaYa, 3000); };
process.on('exit', () => { if (gT) try { guardaYa(); } catch {} });

const tiene = (o, k) => !!o && Object.hasOwn(o, k);
const de = (o, k) => tiene(o, k) ? o[k] : (o[k] = {});
const txt = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n);
/** Solo se guarda lo que hace falta de una canción, y limpio */
function cancion(s) {
  if (!s || typeof s !== 'object') return null;
  const o = { song: txt(s.song, 160), artist: txt(s.artist, 160) }; if (!o.song) return null;
  if (/^https:\/\/[^\s'"<>()\\]{4,400}$/.test(s.cover || '')) o.cover = s.cover;
  if (/^[\w-]{11}$/.test(s.video || '')) o.video = s.video;
  if (+s.secs > 0 && +s.secs < 1e5) o.secs = Math.round(+s.secs);
  return o;
}
const amigos = (a, b) => tiene(S.am, a) && tiene(S.am[a], b);
const exige = (a, b) => { if (!amigos(a, b)) throw D.error(403, 'Solo entre amigos'); };
function une(a, b) { if (a === b) return; de(S.am, a)[b] = Date.now(); de(S.am, b)[a] = Date.now(); for (const [x, y] of [[a, b], [b, a]]) if (tiene(S.sol, x)) delete S.sol[x][y]; guardaYa(); }

function pedir(yo, nombre) {
  const u = String(nombre || '').trim().toLowerCase().replace(/^@/, '');
  if (!D.existe(u)) throw D.error(404, 'No hay nadie con ese nombre en este servidor');
  if (u === yo) throw D.error(400, 'Ese eres tú');
  if (amigos(yo, u)) throw D.error(400, 'Ya sois amigos');
  if (tiene(S.sol, yo) && tiene(S.sol[yo], u)) { une(yo, u); return { amigos: true }; }   // te lo había pedido
  de(S.sol, u)[yo] = Date.now(); guardaYa(); return { pedido: true };
}
function aceptar(yo, u) { if (!tiene(S.sol, yo) || !tiene(S.sol[yo], u) || !D.existe(u)) throw D.error(404, 'Esa petición ya no está'); une(yo, u); }
function quitar(yo, u) { for (const [a, b] of [[yo, u], [u, yo]]) { if (tiene(S.am, a)) delete S.am[a][b]; if (tiene(S.sol, a)) delete S.sol[a][b]; } guardaYa(); }

const comparte = u => !(tiene(S.perfil, u) && S.perfil[u].oculto);
const RATO = 12 * 60000;
function ficha(u) {
  const p = tiene(S.perfil, u) ? S.perfil[u] : {}, o = { id: u, nombre: D.nombreDe(u), foto: p.foto || null };
  if (comparte(u)) { o.ult = (p.ult || []).slice(0, 12); if (o.ult[0]) o.suena = !!p.suena && Date.now() - o.ult[0].t < RATO; }
  return o;
}
function todo(yo) {
  const am = Object.keys(S.am[yo] || {}).filter(D.existe).map(u => ({ ...ficha(u), ...resumen(yo, u) }));
  const corto = u => ({ id: u, nombre: D.nombreDe(u), foto: (S.perfil[u] || {}).foto || null });
  return {
    amigos: am, tePiden: Object.keys(S.sol[yo] || {}).filter(D.existe).map(corto),
    pides: Object.keys(S.sol).filter(u => D.existe(u) && tiene(S.sol[u], yo)).map(corto),
    comparte: comparte(yo), foto: (S.perfil[yo] || {}).foto || null,
  };
}
function ajustes(yo, b) {
  const p = de(S.perfil, yo);
  if (typeof b.comparte === 'boolean') { p.oculto = !b.comparte; if (p.oculto) { p.ult = []; p.suena = false; } }
  if (b.foto === null) delete p.foto;
  else if (typeof b.foto === 'string') { if (b.foto.length > 40000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.foto)) throw D.error(400, 'Esa foto no vale'); p.foto = b.foto; }
  guardaYa();
}
function ahora(yo, b) {
  if (!comparte(yo)) return;
  const p = de(S.perfil, yo), s = cancion(b.s); p.suena = !!b.suena;
  if (s) { const k = x => (x.artist + '|' + x.song).toLowerCase(); p.ult = [{ ...s, t: Date.now() }, ...(p.ult || []).filter(x => k(x) !== k(s))].slice(0, 12); }
  guarda();
}

// ---------- mensajes: un archivo por pareja
const par = (a, b) => [a, b].sort(), fMen = (a, b) => path.join(DM, par(a, b).map(x => Buffer.from(x).toString('hex')).join('-') + '.json');
const men = new Map();
function charla(a, b) { const f = fMen(a, b); if (!men.has(f)) { if (men.size > 200) men.clear(); men.set(f, D.leer(f, [])); } return men.get(f); }
function resumen(yo, u) {
  const c = charla(yo, u), v = (S.leido[yo] || {})[u] || 0, x = c[c.length - 1];
  return { sinLeer: c.filter(m => m.d !== yo && m.t > v).length, ultimo: x ? { mio: x.d === yo, t: x.t, x: x.x || (x.l ? 'Lista «' + x.l.n + '»' : x.s ? '«' + x.s.song + '»' : '') } : null };
}
function lee(yo, u, desde) { exige(yo, u); const c = charla(yo, u); if (c.length) { const t = c[c.length - 1].t, l = de(S.leido, yo); if ((l[u] || 0) < t) { l[u] = t; guarda(); } } return { mensajes: c.filter(m => m.t > desde).map(({ d, ...m }) => ({ ...m, mio: d === yo })) }; }
function manda(yo, u, b) {
  exige(yo, u);
  const c = charla(yo, u), m = { d: yo, t: Math.max(Date.now(), (c.length ? c[c.length - 1].t : 0) + 1) };
  if (b.x) m.x = txt(b.x, 1000);
  if (b.s) m.s = cancion(b.s) || undefined;
  if (b.l && Array.isArray(b.l.c)) { const cs = b.l.c.slice(0, 500).map(cancion).filter(Boolean); if (cs.length) m.l = { n: txt(b.l.n, 120) || 'Lista', c: cs }; }
  if (!m.x && !m.s && !m.l) throw D.error(400, 'El mensaje está vacío');
  c.push(m); if (c.length > 400) c.splice(0, c.length - 400);
  D.escribir(fMen(yo, u), c); de(S.leido, yo)[u] = m.t; guarda();
  const { d, ...r } = m; return { ...r, mio: true };
}

function borrar(u) {
  for (const t of ['am', 'sol', 'leido']) { delete S[t][u]; for (const o of Object.values(S[t])) delete o[u]; }
  delete S.perfil[u]; guardaYa();
  const h = Buffer.from(u).toString('hex'); for (const f of fs.readdirSync(DM)) if (f.replace('.json', '').split('-').includes(h)) fs.unlinkSync(path.join(DM, f));
  men.clear();
}
const copia = () => ({ S, mensajes: Object.fromEntries(fs.readdirSync(DM).filter(f => /^[0-9a-f]+-[0-9a-f]+\.json$/.test(f)).map(f => [f, D.leer(path.join(DM, f), [])])) });
function restaurar(o) { if (!o || !o.S) return; S = { ...nuevo(), ...o.S }; guardaYa(); men.clear(); for (const [f, c] of Object.entries(o.mensajes || {})) if (/^[0-9a-f]+-[0-9a-f]+\.json$/.test(f)) D.escribir(path.join(DM, f), c); }

async function rutas(p, post, q, yo, cuerpo, frena) {
  if (p === '/api/amigos' && !post) return todo(yo);
  if (p === '/api/mensajes' && !post) return lee(yo, String(q.get('con') || ''), +q.get('desde') || 0);
  if (!post) return null;
  if (p === '/api/amigos/pedir') { frena('am:' + yo, 20, 10 * 60000); return pedir(yo, (await cuerpo(2000)).nombre); }
  if (p === '/api/amigos/aceptar') { aceptar(yo, String((await cuerpo(2000)).id)); return { ok: true }; }
  if (p === '/api/amigos/quitar') { quitar(yo, String((await cuerpo(2000)).id)); return { ok: true }; }
  if (p === '/api/amigos/ajustes') { ajustes(yo, await cuerpo(60000)); return { ok: true }; }
  if (p === '/api/amigos/ahora') { ahora(yo, await cuerpo(5000)); return { ok: true }; }
  if (p === '/api/mensajes') { frena('me:' + yo, 60, 60000); const b = await cuerpo(500000); return manda(yo, String(b.con || ''), b); }
  return null;
}
const foto = u => (S.perfil[u] || {}).foto || null;
module.exports = { rutas, une, borrar, copia, restaurar, cancion, txt, amigos, foto };

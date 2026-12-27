// Cosas entre amigos: listas entre varios, fusiones (mezcla de los gustos de cada uno) y jams (todos oyen y mandan en la misma cola).
const crypto = require('crypto'), path = require('path');
const D = require('./datos'), social = require('./social'), yt = require('./yt'), audio = require('./audio');
const { cancion, txt } = social;
const F = path.join(D.DIR, 'juntos.json');
const nuevo = () => ({ listas: {}, fusiones: {} });
let S = { ...nuevo(), ...D.leer(F, {}) };
const guarda = () => D.escribir(F, S);
const rid = () => crypto.randomBytes(6).toString('hex');
const tiene = (o, k) => !!o && Object.hasOwn(o, k);
const nk = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim();
const clave = s => nk(s.artist) + '|' + nk(s.song);
const quien = u => ({ id: u, nombre: D.nombreDe(u), foto: social.foto(u) });
const artista = a => String(a || '').split(/\s*(?:,|&| x | feat\.? | ft\.? )\s*/i)[0].trim();

// ============================================================ listas entre varios
// miembros: { quién: cuándo entró }, con 0 si aún no ha dicho que sí
const LMAX = 2000;
const dentro = (l, u) => tiene(l.miembros, u) && l.miembros[u] > 0;
function laLista(id, yo) { const l = tiene(S.listas, id) ? S.listas[id] : null; if (!l || !dentro(l, yo)) throw D.error(404, 'Esa lista ya no se comparte contigo'); return l; }
const verLista = l => ({ id: l.id, v: l.v, nombre: l.nombre, desc: l.desc || '', cover: l.cover || null, de: l.de, miembros: Object.keys(l.miembros).filter(u => l.miembros[u]).map(quien), esperan: Object.keys(l.miembros).filter(u => !l.miembros[u]).map(quien), canciones: l.canciones });
const portada = c => c === null || /^https:\/\/[^\s'"<>()\\]{4,400}$/.test(c || '') || /^arte:\d{1,2}\.\d{1,2}$/.test(c || '') || (typeof c === 'string' && c.length < 120000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(c));
function mete(l, cs, yo) { const ya = new Set(l.canciones.map(c => c.k)); let n = 0; for (const x of (Array.isArray(cs) ? cs : []).slice(0, LMAX)) { const c = cancion(x); if (!c || l.canciones.length >= LMAX) continue; const k = clave(c); if (ya.has(k)) continue; ya.add(k); l.canciones.push({ ...c, k, de: yo, t: Date.now() }); n++; } return n; }
/** Solo se puede invitar a quien ya es tu amigo */
function invitados(yo, ids, l) { for (const u of (Array.isArray(ids) ? ids : []).slice(0, 30).map(String)) if (social.amigos(yo, u) && D.existe(u) && !tiene(l.miembros, u) && Object.keys(l.miembros).length < 30) l.miembros[u] = 0; }
function listaNueva(yo, b) {
  if (Object.values(S.listas).filter(l => l.de === yo).length >= 100) throw D.error(400, 'Ya compartes demasiadas listas');
  const l = { id: rid(), v: 1, nombre: txt(b.nombre, 120) || 'Lista entre varios', desc: txt(b.desc, 200), cover: portada(b.cover ?? null) ? b.cover ?? null : null, de: yo, creada: Date.now(), miembros: { [yo]: Date.now() }, canciones: [] };
  mete(l, b.canciones, yo); invitados(yo, b.con, l); S.listas[l.id] = l; guarda(); return verLista(l);
}
/** Cambios de golpe: lo que se añade, lo que se quita, el orden y los datos. Devuelve cómo queda para todos */
function listaCambia(yo, b) {
  const l = laLista(String(b.id), yo); let n = mete(l, b.mas, yo);
  if (Array.isArray(b.quita)) { const q = new Set(b.quita.map(String)); const antes = l.canciones.length; l.canciones = l.canciones.filter(c => !q.has(c.k)); n += antes - l.canciones.length; }
  if (Array.isArray(b.orden)) { const p = new Map(b.orden.map((k, i) => [String(k), i])); l.canciones = l.canciones.map((c, i) => [p.has(c.k) ? p.get(c.k) : 1e6 + i, c]).sort((x, y) => x[0] - y[0]).map(x => x[1]); n++; }
  if (typeof b.nombre === 'string' && txt(b.nombre, 120)) { l.nombre = txt(b.nombre, 120); n++; }
  if (typeof b.desc === 'string') { l.desc = txt(b.desc, 200); n++; }
  if (b.cover !== undefined && portada(b.cover)) { l.cover = b.cover; n++; }
  if (Array.isArray(b.con)) { invitados(yo, b.con, l); n++; }
  if (b.fuera && l.de === yo && b.fuera !== yo) { delete l.miembros[String(b.fuera)]; n++; }
  if (n) { l.v++; guarda(); } return verLista(l);
}
/** Quien la hizo la deja de compartir para todos; los demás, solo se salen */
function listaSal(yo, id) { const l = tiene(S.listas, id) ? S.listas[id] : null; if (!l || !tiene(l.miembros, yo)) return; if (l.de === yo) delete S.listas[id]; else { delete l.miembros[yo]; l.v++; } guarda(); }

// ============================================================ fusiones
const DIA = 864e5, hoy = () => { const d = new Date(); return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate(); };
/** Lo que le gusta a cada uno, sacado de su biblioteca: canciones con su peso y artistas con su parte */
function gustos(u) {
  const st = D.bib(u).st, plays = {}, ult = st.recent || {}, fav = new Set(((st.lists.fav || {}).ids) || []), en = new Map();
  for (const m of Object.values(st.plays || {})) for (const [i, n] of Object.entries(m)) plays[i] = (plays[i] || 0) + n;
  for (const l of Object.values(st.lists)) if (!l.del) for (const i of l.ids || []) en.set(i, (en.get(i) || 0) + 1);
  const cs = new Map(), as = new Map(); let total = 0;
  for (const [i, s] of Object.entries(st.songs)) {
    if (s.del || !s.song) continue; const c = cancion(s); if (!c) continue;
    const viejo = ult[i] ? (Date.now() - ult[i]) / DIA : 200, w = Math.log2(1 + (plays[i] || 0)) * (0.45 + 0.55 * Math.pow(0.5, viejo / 45)) + (fav.has(i) ? 1.2 : 0) + (en.get(i) || 0) * 0.15 + 0.1;
    const k = clave(c); if (!cs.has(k) || cs.get(k).w < w) cs.set(k, { c, w }); const a = nk(artista(c.artist)); if (a) { as.set(a, { w: ((as.get(a) || {}).w || 0) + w, n: artista(c.artist) }); total += w; }
  }
  for (const a of as.values()) a.p = a.w / (total || 1);
  return { cs, as };
}
function azar(sem) { let x = 0; for (const c of String(sem)) x = (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
/** Cuánto se parecen dos gustos, de 0 a 100, y en qué artistas coinciden */
function parecido(a, b) { let s = 0; const comun = []; for (const [k, x] of a.as) if (b.as.has(k)) { const m = Math.min(x.p, b.as.get(k).p); s += m; comun.push([x.n, m]); } return { n: Math.round(100 * Math.pow(Math.min(1, s), 0.45)), comun: comun.sort((x, y) => y[1] - x[1]).slice(0, 5).map(x => x[0]) }; }
function hazFusion(f) {
  const us = Object.keys(f.miembros).filter(u => f.miembros[u] && D.existe(u)); if (us.length < 2) return;
  const g = us.map(gustos), r = azar(f.id + hoy()), N = 50, usadas = new Map(), por = new Map(), out = [];
  const pon = (k, c, de) => { if (out.length >= N || usadas.has(k)) return false; const a = nk(artista(c.artist)); if ((por.get(a) || 0) >= 4) return false; usadas.set(k, 1); por.set(a, (por.get(a) || 0) + 1); out.push({ ...c, de }); return true; };
  // las que ya escuchan dos o más; cuantos más coincidan, antes
  const comunes = new Map(); g.forEach((x, i) => { for (const [k, { c, w }] of x.cs) { const e = comunes.get(k) || { c, w: 0, de: [] }; e.w += w; e.de.push(us[i]); comunes.set(k, e); } });
  const co = [...comunes].filter(([, e]) => e.de.length > 1).sort((x, y) => (y[1].de.length - x[1].de.length) * 3 + y[1].w - x[1].w + (r() - 0.5) * 1.5).slice(0, 22); for (const [k, e] of co) pon(k, e.c, e.de);
  // y las mejores de cada uno, por turnos; primero de artistas que también conocen los demás
  const colas = g.map((x, i) => [...x.cs].map(([k, { c, w }]) => { const a = nk(artista(c.artist)), otros = g.filter((y, j) => j !== i && y.as.has(a)).length; return [k, c, w * (1 + 0.7 * otros) * (0.7 + 0.6 * r())]; }).sort((p, q) => q[2] - p[2]));
  for (let v = 0; v < 400 && out.length < N; v++) { const i = v % us.length, c = colas[i].shift(); if (c && !pon(c[0], c[1], [us[i]])) v--; if (colas.every(x => !x.length)) break; }
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  const ps = []; for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) ps.push([us[i], us[j], parecido(g[i], g[j])]);
  f.canciones = out; f.hecha = hoy(); f.mirada = Date.now(); f.tam = tamano(f); f.une = co[0] ? co[0][1].c : null; f.parejas = ps.map(([a, b, x]) => ({ a, b, n: x.n, comun: x.comun })); f.n = Math.round(ps.reduce((s, x) => s + x[2].n, 0) / ps.length); f.v = (f.v || 0) + 1;
}
const fDentro = (f, u) => tiene(f.miembros, u) && f.miembros[u] > 0;
function verFusion(f) { return { id: f.id, de: f.de, v: f.v || 0, miembros: Object.keys(f.miembros).filter(u => f.miembros[u]).map(quien), esperan: Object.keys(f.miembros).filter(u => !f.miembros[u]).map(quien), hecha: f.hecha || 0, n: f.n || 0, une: f.une || null, parejas: f.parejas || [], canciones: f.canciones || [] }; }
/** Cuántas canciones tiene cada uno: si alguien acaba de llegar y se trae las suyas, la fusión no puede esperar a mañana */
const tamano = f => Object.keys(f.miembros).filter(u => f.miembros[u]).reduce((s, u) => s + Object.values(D.bib(u).st.songs || {}).filter(x => !x.del).length, 0);
function alDia(f) {
  if (Object.values(f.miembros).filter(Boolean).length < 2) return false;
  if (f.hecha === hoy()) { if (Date.now() - (f.mirada || 0) < 10 * 60000) return false; f.mirada = Date.now(); const n = tamano(f), a = f.tam || 0; if (Math.abs(n - a) < Math.max(12, a * 0.25)) return false; }
  hazFusion(f); return true;
}
function fusionNueva(yo, ids) {
  const con = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(u => u !== yo && social.amigos(yo, u) && D.existe(u)).slice(0, 9); if (!con.length) throw D.error(400, 'Elige al menos a un amigo');
  const igual = Object.values(S.fusiones).find(f => { const m = Object.keys(f.miembros); return m.length === con.length + 1 && m.includes(yo) && con.every(u => m.includes(u)); }); if (igual) return verFusion(igual);
  const f = { id: rid(), de: yo, creada: Date.now(), miembros: { [yo]: Date.now(), ...Object.fromEntries(con.map(u => [u, 0])) } }; S.fusiones[f.id] = f; guarda(); return verFusion(f);
}

// ============================================================ jams: en memoria, mientras duren
const jams = new Map(), HUECO = 1800;   // lo que se deja para que todos carguen antes de empezar
const miJam = u => [...jams.values()].find(j => tiene(j.gente, u));
const ABC = 'ACDEFGHJKLMNPQRTUVWXY3479';   // sin letras y números que se confundan (S y 5, B y 8, O y 0…)
const cambia = j => { j.v++; j.t = Date.now(); const e = j.esperan; j.esperan = []; e.forEach(f => f()); };
const donde = (j, t = Date.now()) => j.suena && !j.prepara ? Math.max(0, j.p0 + (t - j.t0) / 1000) : j.p0;
const verJam = (j, yo) => ({ id: j.id, v: j.v, de: j.de, codigo: j.codigo, solo: j.solo, manda: j.de === yo || !j.solo, gente: Object.entries(j.gente).map(([u, g]) => ({ ...quien(u), oye: g.oye })), cola: j.cola.map(({ listos, ...c }) => c), pos: j.pos, suena: j.suena, prepara: j.prepara, p0: j.p0, t0: j.t0, ahora: Date.now() });
/** Se busca el mismo vídeo para todos y se deja preparado; hasta entonces no arranca nadie */
async function prepara(j) {
  const c = j.cola[j.pos]; clearTimeout(j.fin); if (!c) { j.suena = false; j.prepara = false; return cambia(j); }
  j.prepara = true; j.agotada = false; j.p0 = 0; cambia(j);
  const listo = async x => { if (!x.video) x.video = await yt.find(x.song, x.artist, x.secs); if (!x.video) throw new Error('no está'); await audio.archivo(x.video, true); x.hecha = true; };
  if (c.video && c.hecha && todosListos(j, c)) return arranca(j, c, 350);   // la tienen ya en el móvil: casi sin hueco entre una y otra
  try { await Promise.race([listo(c), new Promise((_, n) => setTimeout(() => n(new Error('tarda')), 45000))]); }
  catch { if (jams.get(j.id) !== j || j.cola[j.pos] !== c) return; c.mal = true; if (j.pos + 1 < j.cola.length) { j.pos++; return prepara(j); } j.suena = false; j.prepara = false; return cambia(j); }
  if (jams.get(j.id) !== j || j.cola[j.pos] !== c) return;
  // cada móvil se la baja entera y avisa; se arranca cuando la tienen todos los que la oyen (o, si alguno va muy lento, sin esperarle más)
  cambia(j);
  if (esperados(j).length) { const t = Date.now(); while (!todosListos(j, c) && Date.now() - t < 9000) { await new Promise(r => { const x = setTimeout(r, 1000); (j.avisan = j.avisan || []).push(() => { clearTimeout(x); r(); }); }); if (jams.get(j.id) !== j || j.cola[j.pos] !== c) return; } arranca(j, c, 900); }
  else arranca(j, c, HUECO);
}
const despierta = v => { const x = v.avisan || []; v.avisan = []; x.forEach(f => f()); };
/** Los que están oyendo con una versión que avisa cuando tiene la canción */
const esperados = j => Object.entries(j.gente).filter(([, g]) => g.oye && g.avisa && Date.now() - g.t < 45000).map(([u]) => u);
const todosListos = (j, c) => { const q = esperados(j); return q.length > 0 && q.every(u => c.listos?.has(u)); };
function arranca(j, c, hueco) {
  clearTimeout(j.fin); j.prepara = false; j.p0 = 0; j.t0 = Date.now() + hueco; if (c.secs && j.suena) j.fin = setTimeout(() => acaba(j, c.i), (c.secs + 12) * 1000 + hueco); cambia(j);
  for (const x of j.cola.slice(j.pos + 1, j.pos + 3)) (async () => { const tenia = x.video; if (!x.video) x.video = await yt.find(x.song, x.artist, x.secs); if (!x.video) return; await audio.archivo(x.video, true); x.hecha = true; if (!tenia && jams.get(j.id) === j) cambia(j); })().catch(() => {});
}
function acaba(j, i) { const c = j.cola[j.pos]; if (jams.get(j.id) !== j || !c || c.i !== i) return; if (j.pos + 1 < j.cola.length) { j.pos++; prepara(j); } else { j.suena = false; j.p0 = 0; j.agotada = true; clearTimeout(j.fin); cambia(j); } }
let nc = 0;
const aCola = (cs, yo) => (Array.isArray(cs) ? cs : []).slice(0, 300).map(cancion).filter(Boolean).map(c => ({ ...c, i: ++nc, de: yo }));
function jamNueva(yo, b) {
  const v = miJam(yo); if (v) sale(v, yo);
  const j = { id: rid(), v: 1, de: yo, codigo: Array.from({ length: 5 }, () => ABC[crypto.randomInt(ABC.length)]).join(''), solo: false, gente: { [yo]: { t: Date.now(), oye: true, avisa: !!b.avisa } }, cola: aCola(b.canciones, yo), pos: 0, suena: true, prepara: false, p0: 0, t0: Date.now(), esperan: [], t: Date.now(), inv: new Set((Array.isArray(b.con) ? b.con : []).map(String).filter(u => social.amigos(yo, u))) };
  jams.set(j.id, j); prepara(j); return verJam(j, yo);
}
function sale(j, u) { delete j.gente[u]; const q = Object.keys(j.gente); if (!q.length || j.de === u) { jams.delete(j.id); clearTimeout(j.fin); j.acabada = true; } cambia(j); }
function jamEntra(yo, b) {
  const j = b.codigo ? [...jams.values()].find(x => x.codigo === String(b.codigo).toUpperCase().replace(/[^A-Z0-9]/g, '')) : jams.get(String(b.id)); if (!j) throw D.error(404, 'Esa jam ya no está');
  if (!b.codigo && !j.inv.has(yo) && !social.amigos(yo, j.de) && !tiene(j.gente, yo)) throw D.error(403, 'Hace falta el código para entrar');
  if (!tiene(j.gente, yo) && Object.keys(j.gente).length >= 32) throw D.error(400, 'La jam está llena');
  const v = miJam(yo); if (v && v !== j) sale(v, yo); j.gente[yo] = { t: Date.now(), oye: b.oye !== false, avisa: !!b.avisa }; cambia(j); return verJam(j, yo);
}
function jamOrden(yo, b) {
  const j = jams.get(String(b.id)); if (!j || !tiene(j.gente, yo)) throw D.error(404, 'Esa jam ya ha terminado');
  const jefe = j.de === yo, puede = jefe || !j.solo, a = b.a; j.gente[yo].t = Date.now();
  if (a === 'sal') { sale(j, yo); return { fuera: true }; }
  if (a === 'mete') {
    const cs = aCola(b.canciones, yo); if (!cs.length) return verJam(j, yo);
    if (j.agotada || !j.cola[j.pos]) { j.cola.push(...cs); j.pos = j.cola.length - cs.length; j.suena = true; prepara(j); }   // se había acabado: sigue con lo nuevo
    else { if (b.ya) j.cola.splice(j.pos + 1, 0, ...cs); else j.cola.push(...cs); cambia(j); }
    return verJam(j, yo);
  }
  if (a === 'oye') { j.gente[yo].oye = !!b.oye; cambia(j); return verJam(j, yo); }
  if (a === 'listo') { const c = j.cola.find(c => c.i === +b.i); if (c) { (c.listos = c.listos || new Set()).add(yo); despierta(j); } return { ok: true }; }
  if (a === 'acaba') { acaba(j, +b.i); return verJam(j, yo); }
  if (a === 'quita') { const k = j.cola.findIndex(c => c.i === +b.i); if (k < 0 || k === j.pos) return verJam(j, yo); if (!puede && j.cola[k].de !== yo) throw D.error(403, 'Ahora mismo solo manda quien ha empezado la jam'); j.cola.splice(k, 1); if (k < j.pos) j.pos--; cambia(j); return verJam(j, yo); }
  if (!puede) throw D.error(403, 'Ahora mismo solo manda quien ha empezado la jam');
  if (a === 'pausa') { j.p0 = donde(j); j.suena = false; clearTimeout(j.fin); }
  else if (a === 'sigue') { if (!j.suena) { j.suena = true; if (j.agotada || !j.cola[j.pos]?.video) { prepara(j); return verJam(j, yo); } j.t0 = Date.now() + 500; } }
  else if (a === 'salta') { j.p0 = Math.max(0, +b.p || 0); j.t0 = Date.now() + 600; clearTimeout(j.fin); }
  else if (a === 'pasa') { const n = j.pos + (b.n < 0 ? -1 : 1); if (n < 0 || n >= j.cola.length) { if (b.n < 0) { j.p0 = 0; j.t0 = Date.now() + 600; } else return verJam(j, yo); } else { j.pos = n; j.suena = true; prepara(j); return verJam(j, yo); } }
  else if (a === 'pon') { const k = j.cola.findIndex(c => c.i === +b.i); if (k < 0) return verJam(j, yo); j.pos = k; j.suena = true; prepara(j); return verJam(j, yo); }
  else if (a === 'cambia') { const cs = aCola(b.canciones, yo); if (!cs.length) return verJam(j, yo); j.cola = cs; j.pos = Math.max(0, Math.min(cs.length - 1, +b.pos || 0)); j.suena = true; prepara(j); return verJam(j, yo); }
  else if (a === 'mueve') { const x = j.cola.findIndex(c => c.i === +b.i); if (x > j.pos) { const [c] = j.cola.splice(x, 1); j.cola.splice(Math.max(j.pos + 1, Math.min(j.cola.length, j.pos + 1 + (+b.hasta || 0))), 0, c); } }
  else if (a === 'vacia') j.cola.length = j.pos + 1;
  else if (a === 'solo' && jefe) j.solo = !!b.solo;
  else if (a === 'echa' && jefe && b.u !== yo) { delete j.gente[String(b.u)]; j.inv.delete(String(b.u)); j.echados = [...(j.echados || []), String(b.u)]; }
  cambia(j); return verJam(j, yo);
}
/** Espera (hasta 25 s) a que cambie algo */
async function jamMira(yo, id, v) {
  const j = jams.get(id); if (!j || !tiene(j.gente, yo)) return { fuera: true }; j.gente[yo].t = Date.now();
  if (j.v <= v) await new Promise(r => { const t = setTimeout(r, 25000); j.esperan.push(() => { clearTimeout(t); r(); }); });
  if (jams.get(id) !== j || !tiene(j.gente, yo)) return { fuera: true }; j.gente[yo].t = Date.now(); return verJam(j, yo);
}
setInterval(() => { const n = Date.now(); for (const j of jams.values()) for (const [u, g] of Object.entries(j.gente)) if (n - g.t > (u === j.de ? 15 : 4) * 60000) sale(j, u); }, 30000).unref();

// ============================================================
/** Todo lo tuyo entre amigos. De las listas solo va entero lo que haya cambiado desde lo que ya tiene el móvil */
function todo(yo, tengo) {
  const t = tengo && typeof tengo === 'object' ? tengo : {}; let toca = false;
  const ls = Object.values(S.listas), fs = Object.values(S.fusiones); for (const f of fs) if (fDentro(f, yo)) toca = alDia(f) || toca; if (toca) guarda();
  const j = miJam(yo);
  return {
    listas: ls.filter(l => dentro(l, yo)).map(l => t[l.id] === l.v ? { id: l.id, v: l.v } : verLista(l)), fusiones: fs.filter(f => fDentro(f, yo)).map(verFusion), jam: j ? j.id : null,
    invitan: [...ls.filter(l => l.miembros[yo] === 0).map(l => ({ t: 'lista', id: l.id, nombre: l.nombre, n: l.canciones.length, de: quien(l.de) })), ...fs.filter(f => f.miembros[yo] === 0).map(f => ({ t: 'fusion', id: f.id, de: quien(f.de), n: Object.keys(f.miembros).length })),
      ...[...jams.values()].filter(x => !tiene(x.gente, yo) && !(x.echados || []).includes(yo) && (x.inv.has(yo) || social.amigos(yo, x.de))).map(x => ({ t: 'jam', id: x.id, de: quien(x.de), n: Object.keys(x.gente).length, cancion: x.cola[x.pos] ? { song: x.cola[x.pos].song, artist: x.cola[x.pos].artist, cover: x.cola[x.pos].cover } : null, invitado: x.inv.has(yo) }))],
  };
}
function responde(yo, b) {
  const o = tiene(S.listas, b.id) ? S.listas[b.id] : tiene(S.fusiones, b.id) ? S.fusiones[b.id] : null; if (!o || o.miembros[yo] !== 0) throw D.error(404, 'Esa invitación ya no está');
  if (b.si) { o.miembros[yo] = Date.now(); o.v = (o.v || 0) + 1; if (!o.nombre) hazFusion(o); } else { delete o.miembros[yo]; if (!o.nombre && Object.keys(o.miembros).length < 2) delete S.fusiones[o.id]; }
  guarda(); return { ok: true };
}
function fusionSal(yo, id) { const f = tiene(S.fusiones, id) ? S.fusiones[id] : null; if (!f || !tiene(f.miembros, yo)) return; delete f.miembros[yo]; if (Object.values(f.miembros).filter(Boolean).length < 2 && !Object.values(f.miembros).includes(0) || f.de === yo && Object.keys(f.miembros).length < 2) delete S.fusiones[id]; else { if (f.de === yo) f.de = Object.keys(f.miembros)[0]; f.hecha = 0; alDia(f); } guarda(); }

async function rutas(p, post, q, yo, cuerpo, frena) {
  if (p === '/api/jam' && !post) return jamMira(yo, String(q.get('id') || ''), +q.get('v') || 0);
  if (!post) return null;
  if (p === '/api/juntos') return todo(yo, (await cuerpo(20000)).tengo);
  if (p === '/api/juntos/responde') return responde(yo, await cuerpo(2000));
  if (p === '/api/juntos/lista') { frena('ju:' + yo, 40, 10 * 60000); return listaNueva(yo, await cuerpo(1500000)); }
  if (p === '/api/juntos/cambia') { frena('jc:' + yo, 200, 10 * 60000); return listaCambia(yo, await cuerpo(1500000)); }
  if (p === '/api/juntos/sal') { const b = await cuerpo(2000); listaSal(yo, String(b.id)); fusionSal(yo, String(b.id)); return { ok: true }; }
  if (p === '/api/juntos/fusion') { frena('fu:' + yo, 20, 10 * 60000); return fusionNueva(yo, (await cuerpo(5000)).con); }
  if (p === '/api/jam/nueva') { frena('ja:' + yo, 20, 10 * 60000); return jamNueva(yo, await cuerpo(400000)); }
  if (p === '/api/jam/entra') { frena('je:' + yo, 20, 10 * 60000); return jamEntra(yo, await cuerpo(2000)); }
  if (p === '/api/jam/orden') return jamOrden(yo, await cuerpo(400000));
  return null;
}
/** Al borrar una cuenta: sus listas se quedan para los demás, a nombre de otro */
function borrar(u) {
  for (const t of ['listas', 'fusiones']) for (const [id, o] of Object.entries(S[t])) { if (!tiene(o.miembros, u)) continue; delete o.miembros[u]; const q = Object.keys(o.miembros).filter(x => o.miembros[x]); if (!q.length || (t === 'fusiones' && Object.keys(o.miembros).length < 2)) { delete S[t][id]; continue; } if (o.de === u) o.de = q[0]; o.v = (o.v || 0) + 1; if (t === 'fusiones') o.hecha = 0; }
  const j = miJam(u); if (j) sale(j, u); guarda();
}
const copia = () => S;
function restaurar(o) { if (o && typeof o === 'object') { S = { ...nuevo(), ...o }; guarda(); } }
module.exports = { rutas, borrar, copia, restaurar };

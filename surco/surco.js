// Lo que en el PC hace el proceso principal, aquí en el móvil: biblioteca, archivos guardados, cuenta y servidor.
'use strict';
const surco = (() => {
  const VERSION = '2.19.1';
  const ls = { get(k, d) { try { const v = localStorage.getItem('surco.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { v == null ? localStorage.removeItem('surco.' + k) : localStorage.setItem('surco.' + k, JSON.stringify(v)); } catch {} } };
  const rid = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
  const oye = {};
  const on = (c, f) => { (oye[c] = oye[c] || new Set()).add(f); return () => oye[c].delete(f); };
  const di = (c, ...a) => (oye[c] || []).forEach(f => f(...a));
  const nk = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim();
  const skey = (a, s) => nk(a) + '|' + nk(s);

  // ---------- base de datos del navegador
  let dbP = null;
  function db() {
    return dbP || (dbP = new Promise((res, rej) => {
      const r = indexedDB.open('surco', 2);
      r.onupgradeneeded = () => { for (const n of ['kv', 'audio', 'cache']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
      r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { try { r.result.close(); } catch {} dbP = null; }; res(r.result); };
      r.onerror = () => { dbP = null; rej(r.error); };
    }));
  }
  async function tx(st, modo, f) {
    for (let i = 0; ; i++) {
      try {
        const lim = modo === 'readonly' ? 8000 : 20000, d = await Promise.race([db(), new Promise((_, x) => setTimeout(() => x(new Error('almacén')), lim))]);   // tras horas en segundo plano iOS puede no contestar nunca
        return await new Promise((res, rej) => { setTimeout(() => rej(new Error('almacén')), lim); const t = d.transaction(st, modo); const q = f(t.objectStore(st)); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error || new Error('almacén')); });
      } catch (e) { dbP = null; if (i || e.name === 'QuotaExceededError') throw e; }   // iOS a veces cierra la base al volver a la app
    }
  }
  const kvGet = k => tx('kv', 'readonly', s => s.get(k)), kvSet = (k, v) => tx('kv', 'readwrite', s => s.put(v, k));

  // ---------- estado
  let S = null, FILES = new Set();
  const dev = ls.get('disp') || (() => { const d = 'd' + rid(5); ls.set('disp', d); return d; })();
  const nuevo = () => ({ st: Mezcla.vacio(), dirty: {}, id: null, rev: 0, recs: {} });
  let yo = ls.get('yo', null);   // {nombre, token, admin}
  const kEstado = () => 'estado:' + (yo ? yo.nombre.toLowerCase() : '');

  let gT = null, gP = Promise.resolve();
  // si no paran de llegar cambios (portadas que se van encontrando, una lista que se importa…) se guarda igualmente cada poco
  let gD = 0; const guarda = () => { gD = gD || Date.now() + 2000; clearTimeout(gT); gT = setTimeout(() => { gD = 0; guardaYa(); }, Math.max(0, Math.min(250, gD - Date.now()))); };
  const guardaYa = () => { clearTimeout(gT); const k = kEstado(), v = S; gP = gP.then(() => kvSet(k, v)).catch(e => console.error('No se pudo guardar', e)); return gP; };
  async function abre() {
    S = { ...nuevo(), ...(await kvGet(kEstado()) || {}) };
    FILES = new Set(await tx('audio', 'readonly', s => s.getAllKeys()));
    S.st.hist = S.st.hist || {};
    if (!S.st.lists.fav) S.st.lists.fav = { name: 'Favoritas', ids: [], u: 1 };
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && S) guardaYa(); });

  function toca(t, id, x) { const v = S.st[t][id]; S.st[t][id] = { ...(v || {}), ...x, u: Math.max(Date.now(), ((v && v.u) || 0) + 1) }; S.dirty[t + ':' + id] = 1; guarda(); sincLuego(); if (t === 'lists' && S.st.lists[id].sh && !pintando) juntaLuego(S.st.lists[id].sh); }
  const vivos = t => Object.entries(S.st[t]).filter(([, x]) => !x.del);
  const song = id => { const x = S.st.songs[id]; return x && !x.del ? x : null; };
  const lista = n => { const e = vivos('lists').find(([, l]) => l.name === n); return e ? { id: e[0], ...e[1] } : null; };
  const cambia = () => di('lib:changed');

  function lib() {
    const ls_ = vivos('lists').map(([id, l]) => ({ id, name: l.name, album: !!l.album, cover: l.cover || null, desc: l.desc || '', folder: l.folder || null, c: l.c || 0, u: l.u, ids: [...new Set(l.ids || [])].filter(song), junta: l.sh ? juntaDe(l.sh) : null }));
    const de = new Map(); for (const l of ls_) for (const i of l.ids) if (!de.has(i)) de.set(i, l.name);
    const items = vivos('songs').map(([id, s]) => { const f = FILES.has(id); return { id, song: s.song || '¿?', artist: s.artist || '', cover: s.cover || null, secs: s.secs || 0, added: s.added || 0, video: s.video || null, vr: s.vr || 0, list: de.get(id) || null, local: f, cloud: !f, path: f ? id : null }; });
    const plays = {}; for (const m of Object.values(S.st.plays)) for (const [i, n] of Object.entries(m)) plays[i] = (plays[i] || 0) + n;
    const recent = Object.entries(S.st.recent).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    return { items, lists: ls_, loose: items.filter(i => !de.has(i.id)).map(i => i.id), plays, recent, recentT: S.st.recent, recs: S.recs };
  }

  const limpio = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  function listCreate(n, album) {
    n = limpio(n) || 'Sin título';
    if (!lista(n)) { toca('lists', 'l' + rid(6), { name: n, ids: [], c: Date.now(), ...(album ? { album: true } : {}) }); cambia(); }
    return n;
  }
  function listAdd(n, ids) { listCreate(n); const l = lista(n); toca('lists', l.id, { ids: [...new Set([...l.ids, ...ids])] }); cambia(); return true; }
  function listRemove(n, id) { const l = lista(n); if (l) toca('lists', l.id, { ids: l.ids.filter(x => x !== id) }); cambia(); return true; }
  function listRename(a, b) { b = limpio(b); const l = lista(a); if (!l || !b || (a !== b && lista(b))) return a; toca('lists', l.id, { name: b }); if (S.recs[a]) { S.recs[b] = S.recs[a]; delete S.recs[a]; } cambia(); return b; }
  /** Portada, descripción, carpeta, álbum u orden de una lista */
  function listSet(n, x) { const l = lista(n); if (l) { toca('lists', l.id, x); cambia(); } }
  function listDelete(n, borraTodo) {
    const l = lista(n); if (!l || l.id === 'fav') return false;
    if (l.sh) { const g = S.juntas && S.juntas[l.sh]; if (g) delete S.juntas[l.sh]; pide('/api/juntos/sal', { id: l.sh }).catch(() => {}); }
    toca('lists', l.id, { del: true, ids: [], sh: null }); delete S.recs[n];
    const usadas = new Set(vivos('lists').flatMap(([, x]) => x.ids || []));
    for (const i of l.ids) if (song(i) && !usadas.has(i)) { if (borraTodo) songDelete(i); else if (!FILES.has(i)) borraSong(i); }   // las descargadas se quedan en «sin lista»
    cambia(); return true;
  }
  const borraSong = id => { S.st.songs[id] = {}; toca('songs', id, { del: true }); };
  async function songDelete(id) {
    for (const [lid, l] of vivos('lists')) if ((l.ids || []).includes(id)) toca('lists', lid, { ids: l.ids.filter(x => x !== id) });
    borraSong(id); await fileDelete(id); return true;
  }
  async function fileDelete(id) { await tx('audio', 'readwrite', s => s.delete(id)); FILES.delete(id); cambia(); }

  /** La canción con ese nombre, o una nueva. Devuelve su id */
  function asegura(o) {
    const k = skey(o.artist, o.song);
    const e = vivos('songs').find(([, s]) => skey(s.artist, s.song) === k);
    if (e) return e[0];
    const id = 's' + rid(8);
    toca('songs', id, { song: limpio(o.song), artist: limpio(o.artist), cover: o.cover || null, video: o.video || null, secs: Math.round(o.secs || 0), added: Date.now() });
    return id;
  }
  function cloudAdd(o, n) { const id = asegura(o); const l = lista(n); if (l && l.ids.includes(id)) return false; listAdd(n, [id]); return true; }
  const metaSet = (id, m) => { if (song(id)) toca('songs', id, m); };
  function playLog(id, antes) {
    if (!song(id)) return;
    const m = S.st.plays[dev] = S.st.plays[dev] || {}; m[id] = (m[id] || 0) + 1;
    S.st.recent[id] = Date.now();
    const h = hist(), e = h.t[id] = h.t[id] || [0, 0, 0, 0, Array(24).fill(0), 0], t = Date.now();
    e[0]++; e[1] = t; e[3] = e[3] || t; e[4][new Date().getHours()]++;
    (h.d[dia()] = h.d[dia()] || [0, 0])[0]++;
    if (antes && antes !== id && song(antes)) { const k = antes + '>' + id; h.x[k] = (h.x[k] || 0) + 1; }
    histToca();
  }
  // historial de este móvil: horas, días, saltos y qué suena después de qué
  const dia = (d = new Date()) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  const hist = () => S.st.hist[dev] = S.st.hist[dev] || { v: 0, t: {}, d: {}, x: {} };
  function histToca() { const h = hist(); h.v = Math.max(Date.now(), h.v + 1); S.histNuevo = 1; guarda(); sincLuego(20000); }
  // lo que oyes sin guardarlo y las listas de la semana van dentro del historial: así llegan solas a tus otros aparatos
  let oV = 0, oMemo = null;
  function apuntaOida(k, s) {
    const h = hist(), l = h.o = h.o || [], i = l.findIndex(x => x.k === k), e = i < 0 ? { k, song: limpio(s.song), artist: limpio(s.artist), n: 0 } : l.splice(i, 1)[0];
    e.cover = s.cover || e.cover || null; e.secs = Math.round(s.secs || e.secs || 0); e.n++; e.t = Date.now(); delete e.r; l.unshift(e); if (l.length > 300) l.length = 300; oV++; histToca();
  }
  /** Canciones de antes de que esto se apuntara: [{k, song, artist, cover, secs, n, t, r}]. Lo que ya esté no se toca */
  function oyeAntes(xs) { const h = hist(), l = h.o = h.o || [], ya = new Set(l.map(x => x.k)), n = xs.filter(x => !ya.has(x.k) && ya.add(x.k)); if (!n.length) return; h.o = [...l, ...n].sort((a, b) => b.t - a.t).slice(0, 300); oV++; histToca(); }
  /** Las de todos tus aparatos, la más reciente delante */
  function oidas() {
    if (oMemo && oMemo.S === S && oMemo.v === oV) return oMemo.l; const m = new Map();
    for (const h of Object.values(S.st.hist)) for (const x of h.o || []) { const e = m.get(x.k); if (!e) m.set(x.k, { ...x, id: 'o:' + x.k, oida: 1 }); else { e.n += x.n; e.t = Math.max(e.t, x.t); e.cover = e.cover || x.cover; e.secs = e.secs || x.secs; if (!x.r) delete e.r; } }
    oMemo = { S, v: oV, l: [...m.values()].sort((a, b) => b.t - a.t) }; return oMemo.l;
  }
  /** «No me gusta»: por canción, vale lo último que dijeras en cualquiera de tus aparatos */
  function noGusta(k, s, on) { const h = hist(), m = h.m = h.m || {}; m[k] = { song: limpio(s.song), artist: limpio(s.artist), cover: s.cover || null, secs: Math.round(s.secs || 0), t: Date.now(), on: on ? 1 : 0 }; const ks = Object.keys(m); if (ks.length > 600) delete m[ks.sort((a, b) => m[a].t - m[b].t)[0]]; oV++; histToca(); }
  let mMemo = null;
  function noGustan() {
    if (mMemo && mMemo.S === S && mMemo.v === oV) return mMemo.m; const m = new Map();
    for (const h of Object.values(S.st.hist)) for (const [k, x] of Object.entries(h.m || {})) if (!m.has(k) || m.get(k).t < x.t) m.set(k, x);
    mMemo = { S, v: oV, m: new Map([...m].filter(([, x]) => x.on).sort((a, b) => b[1].t - a[1].t)) }; return mMemo.m;
  }
  function semanaPon(k, x) { const h = hist(); (h.w = h.w || {})[k] = { ...x, ts: Date.now() }; oV++; histToca(); }
  function semanaDe(k, vale = () => true) { let b = null; for (const h of Object.values(S.st.hist)) { const x = h.w && h.w[k]; if (x && vale(x) && (!b || x.ts > b.ts)) b = x; } return b; }
  function oido(id, ms, salto) {
    if (!song(id) || !(ms > 0 || salto)) return;
    const h = hist(), e = h.t[id] = h.t[id] || [0, 0, 0, 0, Array(24).fill(0), 0];
    if (ms > 0 && ms < 6 * 3600e3) { e[5] += Math.round(ms); (h.d[dia()] = h.d[dia()] || [0, 0])[1] += Math.round(ms); }
    if (salto) e[2]++;
    histToca();
  }
  /** Historial de todos tus móviles sumado */
  function historial() {
    const o = { t: {}, d: {}, x: {} };
    for (const h of Object.values(S.st.hist)) {
      for (const [i, a] of Object.entries(h.t || {})) { if (!song(i)) continue; const e = o.t[i] = o.t[i] || [0, 0, 0, 0, Array(24).fill(0), 0]; e[0] += a[0]; e[1] = Math.max(e[1], a[1]); e[2] += a[2]; e[3] = e[3] && a[3] ? Math.min(e[3], a[3]) : e[3] || a[3]; (a[4] || []).forEach((n, k) => { e[4][k] += n; }); e[5] += a[5] || 0; }
      for (const [k, a] of Object.entries(h.d || {})) { const e = o.d[k] = o.d[k] || [0, 0]; e[0] += a[0]; e[1] += a[1]; }
      for (const [k, n] of Object.entries(h.x || {})) o.x[k] = (o.x[k] || 0) + n;
    }
    return o;
  }

  // ---------- servidor
  // en la APK, buscar y traer la música lo hace el propio móvil; el servidor solo hace falta para la cuenta y los amigos
  const LOCAL = !!window.SURCO_APK;
  async function mio(ruta, ms = 40000) { const r = await conTiempo(ruta, ms), j = await r.json().catch(() => null); if (!r.ok) throw new Fallo((j && j.error) || 'No se ha podido', r.status); return j; }
  const srv = { base: null, via: null, pase: null, paseT: 0, buscando: null, t: 0 };
  const manual = () => ls.get('servidor', '');
  const conTiempo = (u, ms, o = {}) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(u, { ...o, signal: c.signal }).finally(() => clearTimeout(t)); };
  let hayServidor = !!manual() || !!ls.get('dominio', null);
  async function candidatos() {
    const puesta = manual() ? [[manual(), 'manual', 0]] : [];
    let c = ls.get('dominio', null);
    try { const n = await (await conTiempo('servidor.json', 6000)).json(); if (n.dominio) { c = n; ls.set('dominio', n); } } catch {}
    if (!c || !c.dominio) return puesta;
    hayServidor = true;
    const dom = c.dominio + '.duckdns.org';
    // la dirección del túnel de reserva va apuntada en el dominio
    const tun = (async () => {
      const lee = u => conTiempo(u, 6000, { headers: { accept: 'application/dns-json' } }).then(r => r.json()).then(j => { const t = (j.Answer || []).map(a => String(a.data).replace(/"/g, '')).find(x => /^t=https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(x)); if (!t) throw 0; return t.slice(2); });
      return Promise.any([lee(`https://dns.google/resolve?name=${dom}&type=TXT`), lee(`https://cloudflare-dns.com/dns-query?name=${dom}&type=TXT`)]);
    })();
    tun.catch(() => {});
    return [...puesta, [`https://${dom}:${c.puerto || 8443}`, 'directa', 0], [tun, 'túnel', 900]];
  }
  function conecta() {
    if (srv.buscando) return srv.buscando;
    return srv.buscando = (async () => {
      try {
        const cs = await candidatos(), u = ls.get('ult', null); if (u && hayServidor && !cs.some(c => c[0] === u[0])) cs.unshift([u[0], u[1], 0]);   // la última que fue bien, lo primero
        if (!cs.length) { srv.base = null; return false; }
        const [b, via] = await Promise.any(cs.map(async ([b, via, ms]) => { await new Promise(r => setTimeout(r, ms)); b = await b; const j = await (await conTiempo(b + '/api/hola', 7000)).json(); if (j.surco !== 1) throw 0; srv.sabe = j.sabe || []; if (j.t) srv.reloj = j.t - Date.now(); return [b, via]; }));
        srv.base = b; srv.via = via; srv.t = Date.now(); ls.set('ult', [b, via]);
        if (yo) { try { await refresca(); sincLuego(300); } catch {} }
        return true;
      } catch { srv.base = null; return false; }
      finally { srv.buscando = null; di('conexion'); }
    })();
  }
  /** Con mala cobertura una pregunta puede perderse: solo se da por caído si falla dos veces seguidas */
  let mirando = null;
  function sigueAhi() {
    return mirando || (mirando = (async () => { const b = srv.base; if (!b) return false; for (const ms of [6000, 9000]) { try { const j = await (await conTiempo(b + '/api/hola', ms)).json(); if (j.surco === 1) return true; } catch {} await new Promise(r => setTimeout(r, 700)); if (srv.base !== b) return !!srv.base; } cae(); return false; })().finally(() => { mirando = null; }));
  }
  /** Caído: se busca otra vez solo, cada vez más espaciado, hasta que vuelva */
  let vuelve = null;
  function cae() {
    srv.base = null; di('conexion'); if (vuelve || !yo) return; let k = 0;
    const otra = () => { vuelve = setTimeout(async () => { if (srv.base || (!document.hidden || k < 6) && navigator.onLine !== false && await conecta()) { vuelve = null; return; } k++; otra(); }, Math.min(20000, 800 * 2 ** k)); }; otra();
  }
  class Fallo extends Error { constructor(t, c) { super(t); this.codigo = c; } }
  async function pide(ruta, cuerpo, ms = 30000, reintento = true) {
    if (!srv.base && !await conecta()) throw new Fallo(hayServidor ? 'No se puede conectar con el servidor' : 'Todavía no hay servidor', 0);
    let r;
    try { r = await conTiempo(srv.base + ruta, ms, { method: cuerpo ? 'POST' : 'GET', headers: { ...(yo ? { Authorization: 'Bearer ' + yo.token } : {}), ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }); }
    catch (e) {
      if (e.name === 'AbortError') { sigueAhi(); throw new Fallo('El servidor tarda demasiado', 0); }
      if (reintento && await sigueAhi() || reintento && await conecta()) return pide(ruta, cuerpo, ms, false); throw new Fallo('No se puede conectar con el servidor', 0);
    }
    let j = null; try { j = await r.json(); } catch {}
    if (r.ok) return j;
    if (r.status === 401 && yo && !/entrar|registrar/.test(ruta)) di('sesion');
    throw new Fallo((j && j.error) || 'Fallo del servidor', r.status);
  }
  async function refresca() { const j = await pide('/api/yo'); srv.pase = j.pase; srv.paseT = Date.now(); if (yo && yo.admin !== j.admin) { yo.admin = j.admin; ls.set('yo', yo); } }
  const conectado = () => LOCAL ? navigator.onLine : !!(srv.base && yo && srv.pase);
  async function listo() { if (LOCAL) return navigator.onLine; if (!yo) return false; if (!srv.base) await conecta(); if (srv.base && (!srv.pase || Date.now() - srv.paseT > 12 * 3600e3)) { try { await refresca(); } catch {} } return conectado(); }
  const audioUrl = v => LOCAL ? `${location.origin}/api/audio/${v}?l=1` : `${srv.base}/api/audio/${v}?k=${srv.pase}`;
  addEventListener('online', () => conecta()); addEventListener('offline', () => cae());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (!srv.base || Date.now() - srv.t > 600000)) conecta(); else if (!document.hidden) sincLuego(500); });
  setInterval(() => { if (!srv.base && yo && !document.hidden && navigator.onLine) conecta(); }, 45000);

  async function entra(datos, nueva) {
    const j = await pide(nueva ? '/api/registrar' : '/api/entrar', datos);
    // lo que tuvieras sin cuenta se pasa a la cuenta
    let previo = null;
    if (!yo) { await guardaYa(); if (vivos('songs').length || vivos('lists').length > 1) previo = S; }
    else await guardaYa();
    yo = { nombre: j.nombre, token: j.token, admin: j.admin }; ls.set('yo', yo); ls.set('solo', null); ls.set('inv', null);
    srv.pase = null;
    await abre();
    if (previo) {
      const ch = Mezcla.mezclar(S.st, previo.st);
      if (ch) for (const t of ['songs', 'lists']) for (const id of Object.keys(ch[t])) S.dirty[t + ':' + id] = 1;
      await guardaYa(); await kvSet('estado:', nuevo());
    }
    await refresca().catch(() => {}); sincLuego(100); cambia();
  }
  async function sal() { try { await sinc(); } catch {} pide('/api/salir', {}).catch(() => {}); await guardaYa(); if (yo) olvidaCuenta(yo.nombre); yo = null; ls.set('yo', null); srv.pase = null; }

  let sT = null, sinP = null;
  let sD = 0; function sincLuego(ms = 4000) { if (!yo) return; sD = sD || Date.now() + 15000; clearTimeout(sT); sT = setTimeout(() => { sD = 0; sinc().catch(() => {}); }, Math.max(0, Math.min(ms, sD - Date.now()))); }
  function sinc() { return sinP || (sinP = sinc_().finally(() => { sinP = null; })); }
  async function sinc_() {
    if (!yo || !srv.base) return;
    const mio = S, ch = Mezcla.vacio(), env = {};
    for (const k of Object.keys(mio.dirty)) { const i = k.indexOf(':'), t = k.slice(0, i), id = k.slice(i + 1), x = mio.st[t][id]; if (x) { ch[t][id] = x; env[k] = x.u; } }
    ch.plays = { [dev]: mio.st.plays[dev] || {} }; ch.recent = mio.st.recent;
    const hv = mio.histNuevo && mio.st.hist[dev] ? mio.st.hist[dev].v : 0; if (hv) ch.hist = { [dev]: mio.st.hist[dev] };
    const ot = mio.otroHist, ov = ot && mio.st.hist[ot] ? mio.st.hist[ot].v : 0; if (ov) { ch.hist[ot] = mio.st.hist[ot]; ch.plays[ot] = mio.st.plays[ot] || {}; }
    const j = await pide('/api/sinc', { id: mio.id, desde: mio.rev, cambios: ch }, 120000);
    if (mio !== S) return;
    if (mio.id && mio.id !== j.id) for (const t of ['songs', 'lists']) for (const id of Object.keys(mio.st[t])) (mio.dirty[t + ':' + id] = 1, mio.histNuevo = 1, mio.otroHist = mio.st.hist.spotify ? 'spotify' : null);   // el servidor empezó de cero o se restauró: se le manda todo
    else for (const [k, u] of Object.entries(env)) { const i = k.indexOf(':'); if (mio.st[k.slice(0, i)][k.slice(i + 1)].u === u) delete mio.dirty[k]; }
    if (hv && mio.id === j.id && mio.st.hist[dev].v === hv) mio.histNuevo = 0;
    if (ov && mio.id === j.id && mio.st.hist[ot].v === ov) mio.otroHist = null;
    mio.id = j.id; mio.rev = j.rev;
    const nue = Mezcla.mezclar(mio.st, j.cambios);
    if (nue && nue.hist && Object.keys(nue.hist).length) oV++;
    guarda(); ls.set('sinc', Date.now());
    if (nue && (Object.keys(nue.songs).length || Object.keys(nue.lists).length)) { fundeListas(); cambia(); }
    if (Object.keys(mio.dirty).length) sincLuego(1500);
  }
  /** Dos móviles pueden haber creado la misma lista sin conexión: se juntan en una */
  function fundeListas() {
    const por = {};
    for (const [id, l] of vivos('lists').sort((a, b) => a[0] === 'fav' ? -1 : b[0] === 'fav' ? 1 : a[0] < b[0] ? -1 : 1)) {
      if (!por[l.name]) { por[l.name] = id; continue; }
      toca('lists', por[l.name], { ids: [...new Set([...S.st.lists[por[l.name]].ids, ...l.ids])] }); toca('lists', id, { del: true, ids: [] });
    }
  }

  // ---------- listas entre varios
  // Cada una es una lista normal con «sh», su número en el servidor. En S.juntas queda cómo estaba la última vez que se habló con él:
  // comparando con eso se sabe qué has cambiado tú (también sin conexión) y solo se manda eso.
  let pintando = false; const jT_ = {};
  const juntaDe = sh => { const g = (S.juntas || {})[sh]; return g ? { id: sh, de: g.de, miembros: g.miembros, esperan: g.esperan, quien: g.quien } : { id: sh, miembros: [], esperan: [], quien: {} }; };
  const locales = () => vivos('lists').filter(([, l]) => l.sh);
  function juntaLuego(sh, ms = 900) { clearTimeout(jT_[sh]); jT_[sh] = setTimeout(() => juntaSube(sh).catch(() => {}), ms); }
  /** Lo que has cambiado tú desde la última vez, o null */
  function juntaMia(sh) {
    const g = (S.juntas || {})[sh], e = locales().find(([, l]) => l.sh === sh); if (!g || !e) return null;
    const l = e[1], ids = [...new Set(l.ids || [])].filter(song), inv = new Map(g.orden.map(k => [g.m[k], k])), o = {};
    const mas = ids.filter(i => !inv.has(i)); if (mas.length) o.mas = mas.map(i => { const s = song(i); return { song: s.song, artist: s.artist, cover: /^https:/.test(s.cover || '') ? s.cover : null, video: s.video || null, secs: s.secs || 0 }; });
    const quita = g.orden.filter(k => !ids.includes(g.m[k])); if (quita.length) o.quita = quita;
    const ks = ids.filter(i => inv.has(i)).map(i => inv.get(i)); if (ks.join('\n') !== g.orden.filter(k => !quita.includes(k)).join('\n')) o.orden = ks;
    if (l.name !== g.local) o.nombre = l.name; if ((l.desc || '') !== (g.desc || '')) o.desc = l.desc || ''; if ((l.cover || null) !== (g.cover || null)) o.cover = l.cover || null;
    return Object.keys(o).length ? o : null;
  }
  async function juntaSube(sh) { const o = juntaMia(sh); if (!o || !yo || !srv.base) return; juntaPinta(await pide('/api/juntos/cambia', { id: sh, ...o }, 60000)); }
  /** Deja la lista de aquí como la del servidor */
  function juntaPinta(r) {
    S.juntas = S.juntas || {}; const g = S.juntas[r.id] || { m: {}, orden: [] }, e = locales().find(([, l]) => l.sh === r.id); let lid = e && e[0];
    const nuevas = r.canciones.filter(c => !g.m[c.k] && yo && c.de !== yo.nombre.toLowerCase());
    pintando = true;
    try {
      const m = {}, quien = {}, por = new Map(vivos('songs').map(([id, s]) => [skey(s.artist, s.song), id]));
      for (const c of r.canciones) {
        let id = g.m[c.k] && song(g.m[c.k]) ? g.m[c.k] : por.get(skey(c.artist, c.song));
        if (!id) { id = 's' + rid(8); toca('songs', id, { song: limpio(c.song), artist: limpio(c.artist), cover: c.cover || null, video: c.video || null, secs: c.secs || 0, added: c.t || Date.now(), j: 1 }); por.set(skey(c.artist, c.song), id); }
        m[c.k] = id; quien[id] = c.de;
      }
      const ids = [...new Set(r.canciones.map(c => m[c.k]))], fuera = lid ? (S.st.lists[lid].ids || []).filter(i => !ids.includes(i)) : [];
      let n = limpio(r.nombre) || 'Lista entre varios'; for (let i = 2, b = n; lista(n) && lista(n).id !== lid; i++) n = `${b} (${i})`;
      if (!lid) lid = 'l' + rid(6);
      const l = S.st.lists[lid] || {}, x = { name: n, ids, desc: r.desc || '', cover: r.cover || null, sh: r.id, c: l.c || Date.now() };
      if (['name', 'desc', 'cover', 'sh'].some(k => (l[k] || null) !== (x[k] || null)) || (l.ids || []).join() !== ids.join()) toca('lists', lid, x);
      // las que solo estaban por esta lista se van con ella
      const usadas = new Set(vivos('lists').flatMap(([, y]) => y.ids || [])); for (const i of fuera) if (song(i) && song(i).j && !usadas.has(i) && !FILES.has(i)) borraSong(i);
      S.juntas[r.id] = { v: r.v, m, orden: r.canciones.map(c => c.k), local: n, desc: r.desc || '', cover: r.cover || null, de: r.de, miembros: r.miembros, esperan: r.esperan, quien };
    } finally { pintando = false; }
    guarda(); cambia(); return { nombre: S.juntas[r.id].local, nuevas: g.v ? nuevas : [] };
  }
  /** Se pregunta qué hay de nuevo entre amigos. Devuelve lo que no son listas, y las canciones que han añadido otros */
  async function juntos() {
    for (const [, l] of locales()) if (juntaMia(l.sh)) await juntaSube(l.sh).catch(() => {});
    const g = S.juntas || {}, mio = S, j = await pide('/api/juntos', { tengo: Object.fromEntries(Object.entries(g).map(([k, x]) => [k, x.v])) }, 30000); if (mio !== S) return null;
    const nov = [], de = new Set(j.listas.map(l => l.id));
    for (const l of j.listas) if (l.canciones) { const r = juntaPinta(l); if (r.nuevas.length) nov.push([r.nombre, r.nuevas]); }
    const solas = []; for (const [id, l] of locales()) if (!de.has(l.sh)) { pintando = true; toca('lists', id, { sh: null }); pintando = false; delete g[l.sh]; solas.push(l.name); }
    if (solas.length) { guarda(); cambia(); }
    return { ...j, nov, solas };
  }
  /** Convierte una lista tuya en una lista entre varios (o invita a más gente a la que ya lo es) */
  async function juntaHaz(n, con) {
    const l = lista(n); if (!l) return;
    if (l.sh) return juntaPinta(await pide('/api/juntos/cambia', { id: l.sh, con }));
    const cs = (l.ids || []).filter(song).map(i => { const s = song(i); return { song: s.song, artist: s.artist, cover: /^https:/.test(s.cover || '') ? s.cover : null, video: s.video || null, secs: s.secs || 0 }; });
    const r = await pide('/api/juntos/lista', { nombre: l.name, desc: l.desc || '', cover: l.cover || null, canciones: cs, con }, 60000);
    pintando = true; toca('lists', l.id, { sh: r.id }); pintando = false; juntaPinta(r);
  }
  const juntaFuera = (sh, u) => pide('/api/juntos/cambia', { id: sh, fuera: u }).then(juntaPinta);
  /** Se deja de compartir (o te sales) y te quedas una copia */
  async function juntaSuelta(n) { const l = lista(n); if (!l || !l.sh) return; await pide('/api/juntos/sal', { id: l.sh }); pintando = true; toca('lists', l.id, { sh: null }); pintando = false; delete (S.juntas || {})[l.sh]; guarda(); cambia(); }

  // ---------- Deezer y letras
  let jN = 0;
  function jsonp(ruta) {   // sin servidor: Deezer solo deja preguntar así desde una web
    return new Promise(res => {
      const n = 'surcoDz' + (++jN), s = document.createElement('script');
      const fin = o => { clearTimeout(t); delete window[n]; s.remove(); res(o); }, t = setTimeout(() => { window[n] = () => {}; s.remove(); res(null); }, 10000);
      window[n] = fin; s.onerror = () => fin(null);
      s.src = 'https://api.deezer.com/' + ruta + (ruta.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + n; document.head.append(s);
    });
  }
  async function json(url) {
    const d = 'https://api.deezer.com/';
    if (url.startsWith(d)) {
      if (!navigator.onLine) return null;
      if (LOCAL) { try { return await mio('/api/deezer?r=' + encodeURIComponent(url.slice(d.length)), 12000); } catch { return jsonp(url.slice(d.length)); } }
      if (yo && srv.base) { try { return await pide('/api/deezer?r=' + encodeURIComponent(url.slice(d.length)), null, 12000); } catch {} }
      return jsonp(url.slice(d.length));
    }
    try { const r = await conTiempo(url, 12000); return r.ok ? await r.json() : null; } catch { return null; }
  }

  // ---------- YouTube (a través del servidor)
  const q = encodeURIComponent;
  const yt = f => async (...a) => { if (!yo && !LOCAL) return null; try { return await f(...a); } catch { return null; } };
  /** ¿Qué canción es? Solo viaja la huella, nunca lo grabado */
  async function reconoce(h, ms) {
    if (LOCAL) return mio(`/api/reconoce?c=${q(h)}&s=${ms}`, 15000);
    if (!await listo()) throw new Fallo('Sin conexión con el servidor', 0); if (!(srv.sabe || []).includes('reconoce')) { try { srv.sabe = (await (await conTiempo(srv.base + '/api/hola', 7000)).json()).sabe || []; } catch {} if (!(srv.sabe || []).includes('reconoce')) throw Object.assign(new Fallo('El servidor es antiguo', 0), { viejo: 1 }); }
    return pide('/api/reconoce', { h, ms }, 15000);
  }
  const pideYt = (ruta, ms = 30000) => LOCAL ? mio(ruta, ms) : pide(ruta, null, ms);
  const ytFind = yt(async (t, a, s) => (await pideYt(`/api/yt/encontrar?t=${q(t)}&a=${q(a || '')}&s=${Math.round(s || 0)}`)).id);
  const versiones = (t, a, s) => pideYt(`/api/yt/versiones?t=${q(t)}&a=${q(a || '')}&s=${Math.round(s || 0)}`);
  const ytAlt = yt(async (o, no) => (await pideYt(`/api/yt/otra?q=${q((o.artist + ' ' + o.song).trim())}&no=${q(no)}&t=${q(o.song)}&a=${q(o.artist || '')}&s=${Math.round(o.secs || 0)}`, 45000)).id);
  const ytSearch = async s => (await yt(() => pideYt('/api/yt/buscar?q=' + q(s)))()) || [];

  /** Todo lo que hace falta para empezar a oír una canción, en una sola pregunta: { id, hls } */
  const abrir = (o, hls) => LOCAL ? mio(`/api/yt/abrir?v=${q(o.video || '')}&t=${q(o.song)}&a=${q(o.artist || '')}&s=${Math.round(o.secs || 0)}`) : vigilada(pide(`/api/yt/abrir?hls=${hls ? 1 : 0}&v=${q(o.video || '')}&t=${q(o.song)}&a=${q(o.artist || '')}&s=${Math.round(o.secs || 0)}`, null, 80000));
  /** ¿Sigue ahí el servidor? */
  async function vive() { if (LOCAL) return navigator.onLine; if (!srv.base) return conecta(); return await sigueAhi() || conecta(); }
  /** Una respuesta que puede tardar: cada poco se comprueba que el servidor no se haya apagado, para no esperar en balde */
  function vigilada(p) {
    let fin = false; p.finally(() => { fin = true; }).catch(() => {});
    return Promise.race([p, (async () => { for (;;) { await new Promise(r => setTimeout(r, 5000)); if (fin || !srv.base) return p; if (!await sigueAhi()) { if (fin) return p; throw new Fallo('El servidor no responde', 0); } } })()]);
  }
  /** Las que se ven en pantalla: el servidor las busca (y las va bajando si audio). Devuelve sus vídeos */
  const calentar = async (os, audio) => LOCAL ? (await mio(`/api/yt/calentar?audio=${audio ? 1 : 0}&c=${q(JSON.stringify(os.map(o => [o.video || '', o.song, o.artist || '', Math.round(o.secs || 0), o.r ? 1 : 0])))}`, 30000)).ids : (await pide('/api/yt/calentar', { audio, canciones: os.map(o => ({ v: o.video || undefined, t: o.song, a: o.artist, s: Math.round(o.secs || 0) || undefined, r: o.r ? 1 : undefined })) }, 30000)).ids;
  const hlsUrl = v => `${srv.base}/api/hls/${v}.m3u8?k=${srv.pase}`;

  // ---------- caché: lo que ya ha sonado (o está a punto) se queda un tiempo para que arranque al instante
  const TOPE = 500e6; let idx = null;
  const cIdx = () => idx || (idx = ls.get('cache', {}));
  const enCache = v => !!cIdx()[v];
  async function cacheLee(v) {
    if (!enCache(v)) return null;
    let x = null; try { x = await tx('cache', 'readonly', s => s.get(v)); } catch {}
    if (!x) { delete cIdx()[v]; ls.set('cache', idx); return null; }
    cIdx()[v][1] = Date.now(); ls.set('cache', idx);
    return new Blob([x], { type: 'audio/mp4' });
  }
  async function cacheGuarda(v, b) {
    try {
      const d = await b.arrayBuffer(); if (d.byteLength > 40e6) return;
      await tx('cache', 'readwrite', s => s.put(d, v)); cIdx()[v] = [d.byteLength, Date.now()];
      let n = Object.values(idx).reduce((a, x) => a + x[0], 0);
      for (const [k, x] of Object.entries(idx).sort((a, b) => a[1][1] - b[1][1])) { if (n <= TOPE) break; if (k === v) continue; delete idx[k]; n -= x[0]; await tx('cache', 'readwrite', s => s.delete(k)); }
      ls.set('cache', idx);
    } catch {}
  }
  async function cacheVacia() { idx = {}; ls.set('cache', null); try { await tx('cache', 'readwrite', s => s.clear()); } catch {} }
  const cacheBytes = () => Object.values(cIdx()).reduce((a, x) => a + x[0], 0);

  /** Baja un audio entero. Si se corta o se queda parado, sigue por donde iba en vez de empezar otra vez */
  async function trae(dir, prog) {
    const tr = []; let n = 0, total = 0, fallos = 0;
    for (;;) {
      const c = new AbortController(); let t = setTimeout(() => c.abort(), 25000);
      try {
        const r = await fetch(dir(), { signal: c.signal, ...(n ? { headers: { Range: `bytes=${n}-` } } : {}) });
        if (!r.ok) { let x = ''; try { x = (await r.json()).error; } catch {} throw Object.assign(new Error(x || 'No se pudo descargar'), { no: r.status < 500 && r.status !== 401 }); }
        if (n && r.status !== 206) { tr.length = 0; n = 0; }
        total = n + (+r.headers.get('content-length') || 0); const rd = r.body.getReader();
        for (;;) { clearTimeout(t); t = setTimeout(() => c.abort(), 12000); const { done, value } = await rd.read(); if (done) break; tr.push(value); n += value.length; if (prog && total) prog(n / total); }
        if (total && n < total) throw new Error('Se cortó la descarga'); return new Blob(tr, { type: 'audio/mp4' });
      } catch (e) { if (e.no || ++fallos > 4) throw e; await new Promise(r => setTimeout(r, 500 * fallos)); if (!LOCAL && !await listo()) throw new Error('Sin conexión con el servidor'); }
      finally { clearTimeout(t); }
    }
  }
  /** Canción entera desde el servidor */
  async function baja(video, prog, kbps) {
    if (!await listo()) throw new Error('Sin conexión con el servidor');
    return trae(() => audioUrl(video) + (kbps ? '&c=' + kbps : ''), prog);
  }

  // ---------- descargas
  const jobs = new Map(); const cola = []; let activas = 0, jT = 0;
  const avisa = ya => { if (!ya && Date.now() - jT < 300) return; jT = Date.now(); di('dl:jobs', [...jobs.values()]); };
  function download(o) {
    let id = o.cloudId;
    if (!id) { id = asegura(o); if (o.list) listAdd(o.list, [id]); cambia(); }
    if (FILES.has(id) || jobs.has(id)) return id;
    jobs.set(id, { key: id, title: (o.artist ? o.artist + ' - ' : '') + o.song, p: 0, status: 'En cola' });
    cola.push(id); avisa(true); sigue(); return id;
  }
  async function sigue() {
    if (activas >= 2 || !cola.length) return;
    activas++; const id = cola.shift(), j = jobs.get(id); let ms = 2500;
    try {
      const s = song(id); if (!s) throw new Error('Ya no está');
      j.status = 'Buscando…'; avisa(true);
      if (!s.video) { const v = await ytFind(s.song, s.artist, s.secs); if (!v) throw new Error(conectado() ? 'No está en YouTube' : 'Sin conexión con el servidor'); toca('songs', id, { video: v }); }
      j.status = 'Descargando…'; avisa(true);
      const b = await baja(song(id).video, p => { j.p = p; avisa(); }, [0, 96, 64][(ls.get('cfg', {}).calidad) || 0]);
      if (!song(id)) throw new Error('Ya no está');
      const datos = await b.arrayBuffer();   // los datos sueltos se guardan mejor que un Blob en Safari
      await tx('audio', 'readwrite', st => st.put({ d: datos, type: 'audio/mp4' }, id)); FILES.add(id);
      j.status = 'Hecho'; j.p = 1; cambia();
    } catch (e) { di('dl:fallo', j.title); j.status = 'Error: ' + (e.name === 'QuotaExceededError' ? 'no queda espacio en el móvil' : e.message || e); ms = 9000; }
    avisa(true); activas--; setTimeout(() => { jobs.delete(id); avisa(true); }, ms); sigue();
  }

  // ---------- tus archivos
  const TIPOS = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav' };
  async function addFiles(files, prog) {
    let n = 0, mal = 0, i = 0;
    for (const f of files) {
      prog && prog(++i, files.length);
      const ext = f.name.split('.').pop().toLowerCase();
      if (!TIPOS[ext]) { mal++; continue; }
      const base = f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').normalize('NFC'), d = base.indexOf(' - ');
      const o = d > 0 ? { artist: base.slice(0, d).trim(), song: base.slice(d + 3).trim() } : { artist: '', song: base.trim() };
      try { const datos = await f.arrayBuffer(); const id = asegura(o); await tx('audio', 'readwrite', s => s.put({ d: datos, type: TIPOS[ext] }, id)); FILES.add(id); n++; }
      catch (e) { if (e.name === 'QuotaExceededError') { cambia(); throw new Error(`No queda espacio (${n} añadidas)`); } mal++; }
    }
    cambia(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return { n, mal };
  }
  const blob = async id => { const x = await tx('audio', 'readonly', s => s.get(id)); return x ? new Blob([x.d], { type: x.type }) : null; };
  async function espacio() { let u = 0; try { u = (await navigator.storage.estimate()).usage || 0; } catch {} return { canciones: vivos('songs').filter(([i]) => FILES.has(i)).length, bytes: u }; }

  // ---------- exportar / importar (mismo archivo que iPhone, Android y PC)
  function dataExport() {
    const L = lib(), songs = {}, k = {}; let n = 0;
    const by = new Map(L.items.map(i => [i.id, i]));
    const key = id => { if (k[id]) return k[id]; const s = by.get(id); if (!s) return null; k[id] = 's' + (++n); songs[k[id]] = { song: s.song, artist: s.artist, ...(s.video ? { video: s.video } : {}), ...(s.cover ? { cover: s.cover } : {}), ...(s.secs ? { secs: Math.round(s.secs) } : {}) }; return k[id]; };
    const lists = L.lists.map(l => ({ name: l.name, album: l.album, songs: l.ids.map(key).filter(Boolean) })), t = {};
    const H = historial(), x = {};
    for (const [id, c] of Object.entries(L.plays)) { const y = key(id), h = H.t[id]; if (y) t[y] = h ? [Math.max(c, h[0]), h[1], h[2], h[3], h[4], h[5]] : [c, S.st.recent[id] || 0, 0, 0, new Array(24).fill(0), 0]; }
    for (const [p, n] of Object.entries(H.x)) { const [a, b] = p.split('>').map(i => k[i]); if (a && b) x[a + '>' + b] = n; }
    return { surco: 1, from: 'web', date: new Date().toISOString(), songs, lists, history: { t, x, d: H.d } };
  }
  function dataImport(o, clave) {
    if (!o || !(o.surco >= 1)) throw new Error('No es un archivo de datos de Surco');
    const mias = new Map(vivos('songs').map(([id, s]) => [skey(s.artist, s.song), id])), map = {}; let added = 0, placed = 0, nl = 0;
    const songs = o.songs || {};
    const pon = (sk, crea) => {
      if (map[sk]) return map[sk]; const s = songs[sk]; if (!s || !s.song) return null;
      const k = skey(s.artist, s.song); let id = mias.get(k);
      if (!id) { if (!crea) return null; id = 's' + rid(8); mias.set(k, id); added++; toca('songs', id, { song: limpio(s.song), artist: limpio(s.artist), video: /^[\w-]{11}$/.test(s.video || '') ? s.video : null, cover: /^https:/.test(s.cover || '') ? s.cover : s.video ? `https://i.ytimg.com/vi/${s.video}/hqdefault.jpg` : null, secs: +s.secs || 0, added: Date.now() }); }
      return map[sk] = id;
    };
    for (const l of o.lists || []) {
      const n = limpio(l.name); if (!n) continue; nl++;
      if (!lista(n)) toca('lists', 'l' + rid(6), { name: n, ids: [], ...(l.album ? { album: true } : {}) });
      const x = lista(n), ids = new Set(x.ids), antes = ids.size;
      for (const sk of l.songs || []) { const id = pon(sk, true); if (id) ids.add(id); }
      placed += ids.size - antes; toca('lists', x.id, { ids: [...ids] });
    }
    // lo de Spotify lleva su propia clave y se sustituye entero: repetir la importación no suma dos veces
    const m = clave ? {} : S.st.plays[dev] = S.st.plays[dev] || {};
    for (const [sk, a] of Object.entries((o.history && o.history.t) || {})) { const id = pon(sk, true); if (!id || !Array.isArray(a)) continue; if (a[0] > 0) m[id] = (m[id] || 0) + a[0]; if (a[1] > 0) S.st.recent[id] = Math.max(S.st.recent[id] || 0, a[1] < 1e11 ? a[1] * 1000 : a[1]); }
    // horas, días y combinaciones del historial importado
    const H = o.history || {}, h = clave ? { v: (S.st.hist[clave] || {}).v || 0, t: {}, d: {}, x: {} } : hist(), num = v => (+v > 0 ? +v : 0);
    for (const [sk, a] of Object.entries(H.t || {})) { const id = map[sk]; if (!id || !Array.isArray(a)) continue; const e = h.t[id] = h.t[id] || [0, 0, 0, 0, Array(24).fill(0), 0]; e[0] += num(a[0]); e[1] = Math.max(e[1], num(a[1])); e[2] += num(a[2]); e[3] = e[3] && num(a[3]) ? Math.min(e[3], num(a[3])) : e[3] || num(a[3]); (Array.isArray(a[4]) ? a[4] : []).slice(0, 24).forEach((n, i) => { e[4][i] += num(n); }); e[5] += num(a[5]); }
    for (const [k, a] of Object.entries(H.d || {})) if (/^\d{8}$/.test(k) && Array.isArray(a)) { const e = h.d[k] = h.d[k] || [0, 0]; e[0] += num(a[0]); e[1] += num(a[1]); }
    for (const [p, n] of Object.entries(H.x || {}).sort((a, b) => b[1] - a[1]).slice(0, 3000)) { const [a, b] = p.split('>').map(x => map[x]); if (a && b) h.x[a + '>' + b] = (h.x[a + '>' + b] || 0) + num(n); }
    const suma = x => Object.values(x || {}).reduce((a, b) => a + b, 0);
    if (clave && suma(m) >= Math.max(1, suma(S.st.plays[clave]))) { S.st.plays[clave] = m; S.st.hist[clave] = h; S.otroHist = clave; }   // nunca se cambia un historial largo por uno más corto
    h.v = Math.max(Date.now(), h.v + 1); if (!clave) S.histNuevo = 1;
    guarda(); sincLuego(500); cambia();
    return { lists: nl, placed, added };
  }

  // ---------- varias cuentas en el mismo móvil
  const otras = () => ls.get('cuentas', []).filter(c => !yo || c.nombre !== yo.nombre);
  const guardaCuenta = () => { if (yo) ls.set('cuentas', [yo, ...otras()].slice(0, 5)); };
  async function cambiaCuenta(c) { guardaCuenta(); await guardaYa(); ls.set('yo', c); ls.set('solo', null); location.reload(); }
  async function otraCuenta() { guardaCuenta(); await guardaYa(); ls.set('yo', null); ls.set('solo', null); location.reload(); }
  const olvidaCuenta = n => ls.set('cuentas', ls.get('cuentas', []).filter(c => c.nombre !== n));

  return {
    ls, limpio, listSet, apuntaOida, oyeAntes, oidas, noGusta, noGustan, oVer: () => oV, semanaPon, semanaDe, oido, historial, dia, abrir, calentar, hlsUrl, enCache, cacheLee, cacheGuarda, cacheVacia, cacheBytes, otras, cambiaCuenta, otraCuenta,
    enLinea: () => !!srv.base, buscando: () => !!srv.buscando, vive, trae, djUrl: id => `${srv.base}/api/dj/audio/${id}.m4a?k=${srv.pase}`, kvGet, kvSet, juntos, juntaHaz, juntaFuera, juntaSuelta, hayJuntas: () => locales().length > 0, versiones, reconoce, sabe: x => (LOCAL && (x === 'versiones' || x === 'reconoce')) || (srv.sabe || []).includes(x), local: LOCAL, spotify: u => pideYt('/api/spotify?u=' + q(u)),
    VERSION, on, abre, lib: async () => lib(), listCreate, listAdd, listRemove, listRename, listDelete, songDelete, fileDelete, cloudAdd,
    cloudSetVideo: (id, v) => metaSet(id, { video: v }), metaSet, playLog, recsSet: (n, r) => { S.recs[n] = r; guarda(); },
    download, jobs: () => [...jobs.values()], ytSearch, ytFind, ytAlt, json, baja, blob, audioUrl, listo, conectado, addFiles, espacio, dataExport, dataImport,
    cfgGet: () => ({ saveMode: 'cloud', ...ls.get('cfg', {}) }), cfgSet: o => ls.set('cfg', { ...ls.get('cfg', {}), ...o }),
    invitacion: () => ls.get('inv', ''), setInvitacion: c => ls.set('inv', c),
    yo: () => yo, solo: () => ls.get('solo', false), setSolo: v => ls.set('solo', v), entra, sal, pide, conecta, sinc,
    srv: () => ({ base: srv.base, via: srv.via, hay: hayServidor, manual: manual(), sinc: ls.get('sinc', 0) }),
    setServidor: u => { u = String(u || '').trim().replace(/\/+$/, ''); const d = /^(?:https?:\/\/)?([a-z0-9-]{1,63})\.duckdns\.org(?::(\d+))?$/i.exec(u) || /^([a-z0-9-]{2,63})$/i.exec(u); if (d) { ls.set('ult', null); ls.set('dominio', { dominio: d[1].toLowerCase(), puerto: +d[2] || 8443 }); ls.set('servidor', null); hayServidor = true; srv.base = null; return Promise.resolve(srv.buscando).then(() => { srv.base = null; return conecta(); }); } ls.set('ult', null); if (u && !/^https:\/\/[^/]+$/.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u)) throw new Error('Tiene que empezar por https://'); ls.set('servidor', u || null); hayServidor = !!u; srv.base = null; return Promise.resolve(srv.buscando).then(() => { srv.base = null; return conecta(); }); },
  };
})();

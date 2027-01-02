// Surco web — biblioteca, reproductor, filas de canciones y navegación.
'use strict';
let LIB = { items: [], lists: [], loose: [], plays: {}, recent: [], recentT: {}, recs: {} };
let BY = new Map();
let CFG = { saveMode: 'cloud' };

// ============================================================ biblioteca
async function reload() {
  LIB = await surco.lib();
  BY = new Map(LIB.items.map(i => [i.id, i]));
  repinta(); pintaAvatar(); if (P.cur) pintaFav();
  fillCovers();
}
const DE_BIB = ['home', 'library', 'list', 'loose', 'all', 'descargadas', 'carpeta', 'mix', 'perfil', 'stats'];
/** Vuelve a pintar la página si enseña tu biblioteca (y no estás escribiendo en ella) */
function repinta() { const a = document.activeElement; if (router.cur && DE_BIB.includes(router.cur.page) && !(a && a.tagName === 'INPUT' && $('#view').contains(a))) router.render(true); }
const listOf = name => LIB.lists.find(l => l.name === name);
const isFav = id => (listOf('Favoritas')?.ids || []).includes(id);
const itemsOf = ids => ids.map(i => BY.get(i)).filter(Boolean);
/** Lo que has puesto aunque no lo tengas guardado: así el descubrimiento de la semana no repite */
const Oidas = {
  l: null, get v() { return this.l = this.l || surco.ls.get('oidas', []); }, k: s => norm(Lyrics.cleanArtist(s.artist) || s.artist) + '|' + norm(sinCola(s.song)),
  pon(s) { const k = this.k(s), v = this.v, i = v.indexOf(k); if (i >= 0) v.splice(i, 1); v.push(k); if (v.length > 4000) v.splice(0, v.length - 4000); surco.ls.set('oidas', v); if (!mia(s)) surco.apuntaOida(k, s); },
  // y las que no están guardadas, enteras: quien solo escucha también tiene su DJ, sus mixes y sus listas de la semana
  get ver() { return surco.oVer(); }, get canciones() { return surco.oidas(); },
  /** Una vez por cuenta y aparato: lo que se escuchó antes de que se apuntara. Queda rastro en la cola, en el audio guardado y en los vídeos ya buscados */
  async rescata() {
    const id = surco.yo()?.nombre || '', hecho = 'rescatado' + id; if (surco.ls.get(hecho)) return;
    const pon = l => surco.oyeAntes(l.filter(s => s.song && s.artist && !mia(s)).map(s => ({ k: this.k(s), song: s.song, artist: s.artist, cover: s.cover || null, secs: Math.round(s.secs || 0), n: s.n || 1, t: s.t || Date.now() - 30 * 864e5, ...(s.r ? { r: 1 } : {}) })));
    pon(surco.ls.get('escuchas', [])); const c = surco.ls.get('cola', null); if (c?.q) pon(c.q.slice(0, c.pos + 1).filter(q => q.temp).map((q, i) => ({ ...q, n: 1, t: Date.now() - (c.pos - i + 1) * 24e4 })));
    if (!navigator.onLine) return;
    const oro = surco.ls.get('cache', {}) || {}, ks = Object.keys(VID).reverse().map(k => ({ k, t: oro[VID[k]]?.[1] || 0 })), nueva = x => { const [a, t] = x.k.split('|'); return a && t && !mia({ artist: a, song: t }); };
    const con = ks.filter(x => x.t && nueva(x)).sort((a, b) => b.t - a.t).slice(0, 150), sin = gusto().length < 60 ? ks.filter(x => !x.t && nueva(x)).slice(0, 80) : [], todas = [...con, ...sin]; let fallos = 0;
    for (let i = 0; i < todas.length; i += 20) pon((await cada(todas.slice(i, i + 20), async x => {
      const [a, t] = x.k.split('|'), r = await dz(`search?limit=8&q=${encodeURIComponent(a + ' ' + t)}`); if (!r?.data) { fallos++; return null; }
      const d = r.data.find(d => [d.title, d.title_short].some(y => norm(y) === t) && (norm(d.artist?.name) === a || a.startsWith(norm(d.artist?.name) + ' '))); return d && { ...dzSong(d), t: x.t || 0, r: !x.t };
    }, 3)).filter(Boolean));
    if (fallos < 5) { surco.ls.set(hecho, 1); surco.ls.set('escuchas', null); }
  },
  /** Al abrir: primero lo que traigan tus otros aparatos y lo de antes, y luego ya se hacen las listas */
  junta() { return this.jP = this.jP || (async () => { const v = this.ver; await Promise.race([surco.listo().then(ok => ok && surco.sinc()).catch(() => {}), sleep(9000)]); await this.rescata().catch(() => {}); if (this.ver !== v && router.cur.page === 'home') router.render(true); })(); },
};
/** ¿Se te puede recomendar? No, si has dicho que no te gusta, o si has dicho que no a tres del mismo artista y no tienes nada suyo guardado */
function gusta(s) {
  const m = surco.noGustan(); if (!m.size) return true; let c = gusta.c;
  if (!c || c.m !== m || c.lib !== LIB) { const n = new Map(); for (const x of m.values()) { const a = norm(Lyrics.cleanArtist(x.artist)); n.set(a, (n.get(a) || 0) + 1); } const tengo = new Set(LIB.items.map(i => norm(Lyrics.cleanArtist(i.artist)))); c = gusta.c = { m, lib: LIB, as: new Set([...n].filter(([a, k]) => k > 2 && !tengo.has(a)).map(x => x[0])) }; }
  return !m.has(Oidas.k(s)) && !c.as.has(norm(Lyrics.cleanArtist(s.artist)));
}
/** Dice que no te gusta (o lo retira): deja de sonar y no se te vuelve a proponer */
function diNoGusta(s, on = !surco.noGustan().has(Oidas.k(s))) {
  toque(); const k = Oidas.k(s), it = s.id && BY.get(s.id) || mia(s), fav = on && it && isFav(it.id), suena = P.cur && !P.cur.voz && Oidas.k(P.cur) === k;
  surco.noGusta(k, s, on); if (fav) { surco.listRemove('Favoritas', it.id); reload(); }
  if (on && !P.jam) {   // tampoco se queda esperando en la cola, salvo dentro de una mezcla ya hecha del DJ
    if (!DJ.on) { P.order = P.order.filter((i, p) => p <= P.pos || Oidas.k(P.queue[i]) !== k); P.radioPool = P.radioPool.filter(gusta); }
    if (suena) { if (P.pos + 1 < P.order.length || P.radio) { const r = P.repeat; if (r === 2) P.repeat = 0; next(); P.repeat = r; } else if (!audio.paused) audio.pause(); } renderQueue(); guardaCola();
  }
  toast(on ? 'No te la volveré a proponer' : 'Quitada de «No me gusta»', on ? () => { surco.noGusta(k, s, false); if (fav) { surco.listAdd('Favoritas', [it.id]); reload(); } if (P.cur) pintaFav(); toast('Como si nada'); if (['home', 'mix', 'novedades', 'nogustan'].includes(router.cur.page)) router.render(true); } : null);
  if (P.cur) pintaFav(); if (['home', 'mix', 'novedades', 'nogustan'].includes(router.cur.page)) router.render(true);
}
/** Tu gusto: lo guardado más lo que has puesto sin guardar, menos lo que has dicho que no */
function gusto() { const c = gusto.c, l = Oidas.canciones; if (c && c.lib === LIB && c.l === l && c.ver === Oidas.ver) return c.v; let v = l.length ? [...LIB.items, ...l.filter(s => !mia(s))] : LIB.items; if (surco.noGustan().size) v = v.filter(gusta); gusto.c = { lib: LIB, l, ver: Oidas.ver, v }; return v; }
/** De dónde tiran el DJ, los mixes y las más escuchadas: con pocas guardadas, también de lo que solo has oído */
const fondo = () => LIB.items.length < 30 ? gusto() : surco.noGustan().size ? LIB.items.filter(gusta) : LIB.items;
const deGusto = i => i.oida ? { s: i } : { it: i };
const mia = s => LIB.items.find(x => norm(x.song) === norm(s.song) && Lyrics.same(x.artist, s.artist));

// ---------- portadas que faltan o ya no cargan: se buscan poco a poco en varios sitios
let coverBusy = false; const rotas = new Set();
async function buscaPortada(it) {
  const a = Lyrics.cleanArtist(it.artist), t = Lyrics.cleanTitle(it.song) || it.song, va = (x, y) => Lyrics.same(Lyrics.cleanTitle(x), t) && (!a || Lyrics.same(y, a));
  for (const q of [`${a} ${t}`, a && `artist:"${a}" track:"${t}"`, `${it.artist} ${it.song}`]) {
    if (!q) continue; const d = await dz(`search?limit=10&q=${encodeURIComponent(q.trim())}`);
    const x = (d?.data || []).find(x => x.album?.cover_medium && va(x.title_short || x.title, x.artist?.name)); if (x) return { cover: x.album.cover_medium, secs: x.duration };
  }
  if (it.video && !rotas.has(`https://i.ytimg.com/vi/${it.video}/hqdefault.jpg`)) return { cover: `https://i.ytimg.com/vi/${it.video}/hqdefault.jpg` };
  return null;
}
async function fillCovers() {
  if (coverBusy) { fillCovers.otra = true; return; } coverBusy = true; fillCovers.otra = false;
  try {
    await arreglaDiscos();
    const falta = i => !i.cover || rotas.has(i.cover), todo = LIB.items.filter(i => (falta(i) || esYt(i.cover)) && !fillCovers.vistas.has(i.id)).sort((a, b) => falta(b) - falta(a)).slice(0, 40);
    let n = 0; const todo2 = [...todo];
    const uno = async it => {
      if (!navigator.onLine) return;
      fillCovers.vistas.add(it.id);
      const r = await buscaPortada(it);
      if (r && r.cover !== it.cover && !rotas.has(r.cover)) {
        it.cover = r.cover; n++; await surco.metaSet(it.id, { cover: r.cover, secs: it.secs || r.secs || 0 });
        for (const q of P.queue) if (q.id === it.id) q.cover = r.cover;
        if (P.cur && P.cur.id === it.id) updateNow();
      }
      if (n && n % 6 === 0) { n = 0; repinta(); }
      await sleep(150);
    };
    await Promise.all([0, 1, 2].map(async () => { while (todo2.length) await uno(todo2.shift()); }));
    if (n) repinta();
    if (todo.length === 40) { clearTimeout(fillCovers.t); fillCovers.t = setTimeout(fillCovers, 4000); }
  } finally { coverBusy = false; if (fillCovers.otra && navigator.onLine) { clearTimeout(fillCovers.t); fillCovers.t = setTimeout(fillCovers, 800); } }   // lo que haya llegado mientras tanto
}
fillCovers.vistas = new Set();
/** Cada disco, con su portada y con las canciones en el orden en que salieron. Se mira una vez y se repite si le añades canciones */
async function arreglaDiscos() {
  const vistos = surco.ls.get('discoOk', {}), firma = l => [...l.ids].sort().join().length + ':' + l.ids.length, cola = LIB.lists.filter(l => l.album && l.ids.length && vistos[l.name] !== firma(l));
  let n = 0; const tit = s => norm(Lyrics.cleanTitle(s) || s), alb = s => norm(String(s).replace(/\s*[([][^)\]]*(deluxe|remaster|edition|edición|expanded|bonus|anniversary|version)[^)\]]*[)\]]/gi, ''));
  const uno = async l => {
    if (!navigator.onLine) return; const its = itemsOf(l.ids), a = deQuien(l), va = a === 'Varios artistas' ? '' : a;
    const casa = ts => { const libres = new Map(its.map(i => [i.id, tit(i.song)])), out = []; for (const t of ts) { const x = tit(t.title), y = tit(t.title_short || t.title); for (const f of [k => k === x || k === y, k => k.length > 3 && (x.includes(k) || k.includes(y) && y.length > 3)]) { const h = [...libres].find(([, k]) => f(k)); if (h) { out.push(h[0]); libres.delete(h[0]); break; } } } return out; };
    let cand = [], fallo = false; const pide = async p => { const r = await dz(p); if (!r || r.error) fallo = true; return r?.data || []; };
    cand = (await pide(`search/album?limit=15&q=${encodeURIComponent(`${va} ${l.name}`.trim())}`)).filter(x => alb(x.title) === alb(l.name) || (its.length > 1 && Lyrics.same(x.title, l.name) && (!va || Lyrics.same(x.artist?.name, va))));
    if (!cand.length) for (const it of its.slice(0, 2)) for (const x of await pide(`search?limit=10&q=${encodeURIComponent(`${Lyrics.cleanArtist(it.artist)} ${it.song}`)}`)) if (x.album && Lyrics.same(x.artist?.name, Lyrics.cleanArtist(it.artist)) && Lyrics.same(x.album.title, l.name)) cand.push(x.album);
    const pts = x => (alb(x.title) === alb(l.name) ? 2 : 0) + (va && Lyrics.same(x.artist?.name, va) ? 2 : 0) + (x.nb_tracks >= its.length ? 1 : 0);
    cand = [...new Map(cand.map(x => [x.id, x])).values()].sort((x, y) => pts(y) - pts(x)).slice(0, 3); let mejor = null;
    for (const x of cand) { const o = casa((await pide(`album/${x.id}/tracks?limit=200`)).sort((p, q) => (p.disk_number || 1) - (q.disk_number || 1) || p.track_position - q.track_position)); if (!mejor || o.length > mejor.o.length) mejor = { x, o }; if (o.length === its.length) break; }
    const ahora = listOf(l.name); if (!ahora || firma(ahora) !== firma(l)) return;
    if (mejor && mejor.o.length >= Math.max(1, its.length / 2)) {
      const ids = [...mejor.o, ...ahora.ids.filter(i => !mejor.o.includes(i))], c = {};
      if (ids.join() !== ahora.ids.join()) c.ids = ids; if (mejor.x.cover_medium && (!ahora.cover || rotas.has(ahora.cover))) c.cover = mejor.x.cover_medium;
      if (mejor.x.cover_medium) for (const i of mejor.o) { const it = BY.get(i); if (it && (!it.cover || rotas.has(it.cover))) { it.cover = mejor.x.cover_medium; await surco.metaSet(i, { cover: it.cover }); } }
      if (Object.keys(c).length) { surco.listSet(l.name, c); Object.assign(ahora, c); if (++n % 6 === 0) repinta(); }
    } else if (fallo) return;   // no ha contestado: otro día
    vistos[l.name] = firma(l); surco.ls.set('discoOk', vistos);
  };
  await Promise.all([0, 1, 2].map(async () => { while (cola.length) await uno(cola.shift()).catch(() => {}); }));
  if (n) repinta();
}
document.addEventListener('error', e => { const u = e.target.tagName === 'IMG' && (e.target.getAttribute('src') || '').replace(/[?&]r=1$/, ''); if (!u || !navigator.onLine || rotas.has(u)) return; rotas.add(u); if (LIB.items.some(i => i.cover === u)) { clearTimeout(fillCovers.r); fillCovers.r = setTimeout(fillCovers, 1500); } }, true);

// ============================================================ Deezer
/** Deezer deja unas 50 preguntas cada 5 segundos: si dice que son demasiadas, se espera y se repite */
const dz = async (path, n = 0) => { const r = await surco.json('https://api.deezer.com/' + path); if (r?.error?.code === 4 && n < 4) { await sleep(1500 + n * 1500); return dz(path, n + 1); } return r; };
const dzSong = o => ({ song: o.title_short || o.title, artist: o.artist?.name || '', artistId: o.artist?.id, cover: o.album?.cover_medium || o.album?.cover || null, secs: o.duration || 0, rank: o.rank || 0, dz: o.id, album: o.album?.title, albumId: o.album?.id });

const Similar = {
  ids: new Map(),
  async artistId(artist, title) {
    const a = Lyrics.cleanArtist(artist), t = Lyrics.cleanTitle(title);
    const k = norm(a) + '|' + norm(t);
    if (this.ids.has(k)) return this.ids.get(k);
    let id = 0;
    if (t) {
      const r = await dz(`search?limit=8&q=${encodeURIComponent((a + ' ' + t).trim())}`);
      const hit = (r?.data || []).find(x => Lyrics.same(x.artist?.name, a));
      if (hit) id = hit.artist.id; else if (!a && r?.data?.[0]) id = r.data[0].artist.id;
    }
    if (!id && a) {
      const r = await dz(`search/artist?limit=8&q=${encodeURIComponent(a)}`);
      const ex = (r?.data || []).filter(x => norm(x.name) === norm(a)).sort((x, y) => (y.nb_fan || 0) - (x.nb_fan || 0))[0];
      id = ex ? ex.id : ((r?.data?.[0] && Lyrics.same(r.data[0].name, a)) ? r.data[0].id : 0);
    }
    if (id) this.ids.set(k, id);
    return id;
  },
  async radio(id, limit) {
    if (!id) return [];
    let d = await dz(`artist/${id}/radio?limit=${limit}`);
    if (!d?.data?.length) d = await dz(`artist/${id}/top?limit=${Math.min(limit, 20)}`);
    return (d?.data || []).map(dzSong).filter(gusta);
  },
};

// ============================================================ reproductor
const audio = new Audio();
audio.preload = 'auto';
const P = {
  queue: [], order: [], pos: -1, shuffle: false, repeat: 0, label: '', source: null, ir: null,
  radio: false, radioSeen: new Set(), radioPool: [], radioBusy: false, radioWaiting: false,
  tries: 0, logged: false, loadingKey: null, dir: 0, nota: '', tinte: null,
  tramo: null,   // en el modo DJ, un solo audio lleva varias canciones mezcladas: cuál es y por cuál va
  jam: null,   // con una jam en marcha, los mandos van a todos (juntos.js)
  get cur() { return this.pos >= 0 ? this.queue[this.order[this.pos]] : null; },
};
const marcaYa = () => P.tramo && P.cur && P.puesta === P.cur.key ? P.tramo.set.marcas[P.tramo.i] : null;
/** Segundo de la canción que suena (no del audio, que en una mezcla del DJ lleva varias) y dónde acaba */
const tAhora = () => { const m = marcaYa(); return m ? Math.max(0, m.off + audio.currentTime - m.t) : audio.currentTime; };
const durAudio = () => { const m = marcaYa(); return m ? m.fin : audio.duration; };
const qFromItem = it => ({ key: it.id, id: it.id, song: it.song, artist: it.artist, cover: it.cover, path: it.path || null, video: it.video || null, vr: it.vr, secs: it.secs || 0, cloud: !!it.cloud });
const qFromSong = s => ({ key: 'dz:' + norm(s.artist) + '|' + norm(s.song) + ':' + Math.random().toString(36).slice(2, 7), song: s.song, artist: s.artist, cover: s.cover, video: s.video || null, secs: s.secs || 0, temp: true, artistId: s.artistId });
const qDe = r => r.it ? qFromItem(r.it) : qFromSong(r.s);

function play(list, start = 0, label = '', source = null, opts = {}) {
  if (!list.length) return;
  if (P.jam && P.jam.pon(list, start, label)) return;
  P.queue = list.slice(); P.order = list.map((_, i) => i);
  P.shuffle = !!opts.shuffle; P.dir = 1;
  if (P.shuffle) { P.order = shuffled(P.order, start); P.pos = 0; } else P.pos = start;
  P.label = label; P.source = source; P.ir = router.cur && source ? { page: router.cur.page, arg: router.cur.arg } : null; fallos = 0;
  P.radio = !!opts.radio; P.radioSeen = new Set(); P.radioPool = []; P.radioWaiting = false;
  load(true); paintModes(); renderQueue();
}
function shuffled(order, first) {
  const rest = order.filter(i => i !== first);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return first != null && first >= 0 ? [first, ...rest] : rest;
}

/** iOS solo deja sonar solo a un reproductor que ya haya arrancado con un toque: se «estrena» con un silencio */
const SILENCIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
/** Un ruido que no se oye, en bucle: con el móvil bloqueado mantiene despierta la app mientras llega la siguiente canción */
const Espera = {
  url: null,
  pon() {
    if (!this.url) { const n = 8000 * 12, b = new DataView(new ArrayBuffer(44 + n * 2)), t = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); t(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, n * 2, true); for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, i % 2, true); this.url = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' })); }
    if (audio.src !== this.url) { audio.loop = true; audio.src = this.url; } audio.play().catch(() => {});
  },
};
const callado = () => audio.src === SILENCIO || (!!Espera.url && audio.src === Espera.url);
audio.addEventListener('loadstart', () => { audio.loop = !!Espera.url && audio.src === Espera.url; });
let estrenado = false;
document.addEventListener('click', () => { if (estrenado) return; estrenado = true; if (!audio.src) { audio.src = SILENCIO; audio.play().catch(() => {}); } }, true);

/** La canción siguiente se deja entera en memoria: con la pantalla bloqueada iOS duerme la web en cuanto
 *  hay silencio, así que al acabar una hay que poder arrancar la otra al instante, sin pedir nada a nadie. */
const Lista = {
  key: null, url: null, vieja: null, haciendo: null, desde: 0, set: null, mas: new Map(),   // mas: las dos o tres de después, también enteras
  pon(key, blob, set = null) { this.set = set; if (this.url && this.url !== audio.src) URL.revokeObjectURL(this.url); this.key = key; this.url = URL.createObjectURL(blob); },
  usa(q, set = null) { if ((!set && this.key !== q.key) || !this.url || this.set !== set) return null; const u = this.url; this.key = this.url = null; this.suena(u); return u; },
  suena(u) { const v = this.vieja; this.vieja = u; if (v && v !== u) setTimeout(() => URL.revokeObjectURL(v), 5000); },
};
/** Lo que suena manda: bajar cosas por si acaso espera a que la canción de ahora vaya sobrada */
const holgada = () => { if (cargando) return false; if (audio.paused || !audio.src || !/^https?:/.test(audio.src)) return true; const b = audio.buffered, t = audio.currentTime; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.5 && b.end(i) >= Math.min(t + 25, (audio.duration || 1e9) - 1)) return true; return seguida > 5; };   // Safari no siempre dice cuánto lleva guardado: si lleva un rato sin pararse, vale
let seguida = 0;
async function aHueco(vale = () => true) { for (let k = 0; k < 240; k++) { if (!vale()) return false; if (holgada()) return true; await sleep(500); } return vale(); }
/** Copia entera de lo que está sonando desde el servidor: si la conexión falla a mitad, se sigue desde ella sin parar */
const Copia = {
  key: null, blob: null, haciendo: null,
  async haz() {
    const q = P.cur; if (!q || q.voz || P.tramo || P.jam || CFG.ahorro || !/^https?:/.test(audio.src) || P.puesta !== q.key || !q.video || this.key === q.key || this.haciendo === q.key) return; this.haciendo = q.key;
    try { if (!await aHueco(() => P.puesta === q.key)) return; const b = await surco.baja(q.video); if (P.puesta === q.key) { this.key = q.key; this.blob = b; } if (!q.path && !surco.enCache(q.video)) surco.cacheGuarda(q.video, b); } catch {} finally { if (this.haciendo === q.key) this.haciendo = null; }
  },
  /** Se ha quedado parada: con la copia, al momento; si no, se vuelve a pedir desde el mismo segundo */
  rescata(duro) {
    const q = P.cur; if (!q || P.jam || q.voz || P.puesta !== q.key || !/^https?:/.test(audio.src)) return false; const t = audio.currentTime;
    if (P.tramo) { if (!duro) return false; const T = P.tramo; abreTramo(q, T.set, T.i, Math.max(t, T.en), true, true); return true; }
    if (this.key === q.key) { const u = URL.createObjectURL(this.blob); Lista.suena(u); P.sigue = t; P.modo = 'Copia'; audio.src = u; audio.play().catch(() => {}); return true; }
    if (!duro || !q.video || !surco.conectado()) return false; P.sigue = t; P.modo = 'Del servidor'; audio.src = surco.audioUrl(q.video) + '&r=' + Date.now() % 1e5; audio.play().catch(() => {}); return true;
  },
};
/** Cada poco se mira si avanza de verdad (el navegador no siempre avisa de que se ha parado) */
const Pulso = { t: 0, key: null, quieta: 0, n: 0, antes: 0 };
setInterval(() => {
  const p = Pulso, ya = Date.now(), d = Math.min(1500, ya - p.antes) / 1000, t = audio.currentTime; p.antes = ya;
  // por si el aviso de «se ha acabado» se pierde (pasa con el móvil bloqueado): se mira aquí también
  if (audio.ended && P.cur && P.puesta === P.cur.key && !P.jam) { if (p.fin !== P.puesta) { p.fin = P.puesta; p.finT = ya; } else if (p.finT && ya - p.finT > 1200) { p.finT = 0; next(true); } } else p.fin = null;
  if (audio.paused || !P.cur || P.puesta !== P.cur.key || p.key !== P.puesta) { p.key = P.puesta; p.t = t; p.quieta = p.n = seguida = 0; return; }
  if (t !== p.t) { p.t = t; seguida += d; if (p.quieta) { p.quieta = 0; if (seguida > 3) p.n = 0; } return; }
  p.quieta += d; seguida = 0; if (t < 0.5) return;   // aún no ha arrancado: de eso se ocupa vigila()
  if (p.quieta > 1.1 && !p.n && Copia.key === p.key) { p.n = 1; Copia.rescata(false); } else if (p.quieta > 5 && p.n < 4) { p.n++; p.quieta = 0; Copia.rescata(true); }
}, 300);
const claveDe = q => norm(q.artist) + '|' + norm(q.song);
/** Todos los artistas de cada canción. Deezer solo los dice preguntando una a una: se miran las que se ven y se quedan apuntadas */
const Autores = {
  va: 0, cola: [], vistas: new Set(),
  mira(ss) { if (!navigator.onLine) return; for (const s of ss) { if (!s || !s.artist || !s.song || s.voz || /,/.test(s.artist)) continue; const k = claveDe(s); if (k in ARTS || this.vistas.has(k)) continue; this.vistas.add(k); this.cola.push([k, s]); } while (this.va < 3 && this.cola.length) this.una(); },
  async una() {
    const [k, s] = this.cola.pop(); this.va++;
    try {
      let id = s.dz; if (!id) { const t = Lyrics.cleanTitle(s.song) || s.song, a = Lyrics.cleanArtist(s.artist) || s.artist, d = await dz('search?limit=8&q=' + encodeURIComponent(a + ' ' + t)); if (!d?.data) throw 0; id = d.data.find(x => norm(x.title_short || x.title) === norm(t) && norm(x.artist?.name) === norm(a))?.id || d.data.find(x => Lyrics.same(x.title_short || x.title, t) && Lyrics.same(x.artist?.name, a))?.id; }
      let v = 0; if (id) { const x = await dz('track/' + id); if (!x?.contributors) throw 0; const n = [...new Set(x.contributors.map(c => c.name))].filter(y => norm(y) !== norm(s.artist)); if (n.length) v = [s.artist, ...n.slice(0, 7)].join(', '); }
      ARTS[k] = v; clearTimeout(this.g); this.g = setTimeout(() => { const l = Object.keys(ARTS); for (const x of l.slice(0, Math.max(0, l.length - 4000))) delete ARTS[x]; surco.ls.set('arts', ARTS); }, 2000);
      if (v) { for (const f of $$('.tr[data-i]')) { const d = filaDe(f), y = d && (d.r.s || d.r.it); if (y && claveDe(y) === k) f.outerHTML = fila(d.r, d.i, d.ctx); } const c = $('[data-topso] [data-k]'); if (c && c.dataset.k === k) c.textContent = 'Canción de ' + v; if (P.cur && claveDe(P.cur) === k) updateNow(); }
    } catch { this.vistas.delete(k); }
    this.va--; if (this.cola.length) setTimeout(() => this.mira([]), 60);
  },
};
const VID = surco.ls.get('vids', {});   // canción → vídeo ya encontrado
/** Desde el servidor 1.8 se comprueba que cada vídeo sea la versión normal; los apuntados antes se repasan una vez */
function sabeVer() { if (!surco.sabe('versiones')) return false; if (!sabeVer.ya) { sabeVer.ya = 1; if (surco.ls.get('vidsV', 0) < 2) { for (const k in VID) delete VID[k]; surco.ls.set('vids', {}); surco.ls.set('vidsV', 2); } } return true; }
const porRepasar = q => !!q && !!q.video && !q.voz && !q.vr && sabeVer() && !BY.get(q.id)?.vr && VID[claveDe(q)] !== q.video;
async function repasa(q) { const v = q.video, [x] = await surco.calentar([{ ...q, r: 1 }], false); if (x && q.video === v) { if (x !== v && P.puesta === q.key) return apuntaVideo({ ...q }, x);   /* ya está sonando: la buena, para la próxima */ if (x !== v) { abiertas.delete(claveDe(q)); if (q.path) q.path = null; } apuntaVideo(q, x); } }
/** Lo descargado era otra versión: se quita y se baja la buena */
async function rebaja(it) { try { await surco.fileDelete(it.id); await surco.download({ song: it.song, artist: it.artist, cover: it.cover, video: it.video, secs: it.secs, list: it.list, cloudId: it.id }); } catch {} }
function apuntaVideo(q, v) {
  q.video = v; if (!v) return;
  if (sabeVer()) q.vr = 1;
  if (q.id) { const it = BY.get(q.id); if (it && (it.video !== v || (q.vr && !it.vr))) { const otra = it.video && it.video !== v; it.video = v; it.vr = q.vr || it.vr || 0; surco.metaSet(q.id, { video: v, ...(it.vr ? { vr: it.vr } : {}) }); if (otra && it.path) rebaja(it); } }
  const k = claveDe(q); if (VID[k] === v) return; VID[k] = v; const ks = Object.keys(VID); if (ks.length > 2000) for (const x of ks.slice(0, 500)) delete VID[x];
  clearTimeout(apuntaVideo.t); apuntaVideo.t = setTimeout(() => surco.ls.set('vids', VID), 1500);
}
const videoSabido = q => q.video || (q.video = VID[claveDe(q)] || null);
async function videoDe(q) { if (!videoSabido(q)) apuntaVideo(q, await surco.ytFind(q.song, q.artist, q.secs)); return q.video; }
const HLS = !!audio.canPlayType('application/vnd.apple.mpegurl') && !/Chrome|Android/.test(navigator.userAgent);

// Abrir una canción cuesta una pregunta al servidor: se hace ya al poner el dedo, y el toque la aprovecha
const abiertas = new Map();
function abre(q) {
  const k = claveDe(q); let a = abiertas.get(k);
  if (!a || Date.now() - a.t > 90000) {
    a = { t: Date.now(), p: surco.abrir({ ...q, video: videoSabido(q) }, HLS).then(r => { if (r && r.id) apuntaVideo(q, r.id); return r; }) };
    a.p.catch(() => abiertas.delete(k)); abiertas.set(k, a);
    if (abiertas.size > 30) abiertas.delete(abiertas.keys().next().value);
  }
  return a.p.then(r => { if (r && r.id) apuntaVideo(q, r.id); return r; });
}
const TIEMPOS = [];   // cuánto han tardado en sonar las últimas (Ajustes → Velocidad)
async function srcFor(q) {
  P.modo = null;
  if (q.voz || q.dj) { const u = await DJ.audio(q).catch(() => null); if (u) { P.modo = 'DJ'; return u; } if (q.voz) return null; }
  if (porRepasar(q) && surco.conectado()) await Promise.race([repasa(q).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
  if (q.path) { const b = await surco.blob(q.path).catch(() => null); if (b) { P.modo = 'Guardada'; const u = URL.createObjectURL(b); Lista.suena(u); return u; } }
  const v = videoSabido(q);
  if (v) { const b = await surco.cacheLee(v); if (b) { P.modo = 'Precargada'; const u = URL.createObjectURL(b); Lista.suena(u); return u; } }
  if (!await surco.listo()) return null;
  const r = await abre(q).catch(() => null);
  if (!r) { if (!surco.conectado()) return null; P.modo = 'Descarga'; return await videoDe(q) ? surco.audioUrl(q.video) : null; }
  if (!r.id) return null;
  P.modo = r.hls ? 'Al vuelo' : 'Del servidor';
  return r.hls ? surco.hlsUrl(r.id) : surco.audioUrl(r.id);
}

/** Lo que hay en pantalla se va dejando listo: el servidor busca y baja, y las primeras ya se traen al móvil */
const Cal = { hechas: new Map(), t: 0, n: 0 };
async function calienta(qs, traer = 3) {
  if (CFG.ahorro || !surco.conectado()) return;
  const ya = Date.now(), lista = qs.filter(q => q && (porRepasar(q) || (!q.path && !(videoSabido(q) && surco.enCache(q.video)))) && !(ya - (Cal.hechas.get(claveDe(q)) || 0) < 20 * 60000)).slice(0, 8);
  if (!lista.length) return;
  lista.forEach(q => Cal.hechas.set(claveDe(q), ya)); if (Cal.hechas.size > 600) Cal.hechas.clear();
  const n = ++Cal.n;
  try {
    const ids = await surco.calentar(lista.map(q => porRepasar(q) ? { ...q, r: 1 } : q), true);
    lista.forEach((q, i) => { if (ids[i]) apuntaVideo(q, ids[i]); });
    for (const q of lista.slice(0, traer)) {
      if (!await aHueco(() => n === Cal.n)) return;   // ya estás mirando otra cosa
      if (q.video && !q.path && !surco.enCache(q.video)) { try { await surco.cacheGuarda(q.video, await surco.baja(q.video)); } catch {} }
    }
  } catch { lista.forEach(q => Cal.hechas.delete(claveDe(q))); }
}
const qDeFila = e => { const t = e.dataset.i != null && filaDe(e); if (t) return qSolo(t.r); return e.dataset.it && BY.has(e.dataset.it) ? qFromItem(BY.get(e.dataset.it)) : e._q ? e._q() : null; };
const qSolo = r => r.it ? qFromItem(r.it) : { song: r.s.song, artist: r.s.artist, video: r.s.video || null, secs: r.s.secs || 0 };
/** Filas que se ven ahora mismo */
function calientaVista() {
  clearTimeout(Cal.t);
  Cal.t = setTimeout(() => {
    const v = $('#view'), h = v.getBoundingClientRect(); if (!$('#now').classList.contains('off')) return;
    const ven = $$('.tr[data-i], [data-it]', v).filter(e => { const b = e.getBoundingClientRect(); return b.bottom > h.top && b.top < h.bottom && b.left < h.right; });
    Autores.mira(ven.map(e => { const d = e.dataset.it ? null : filaDe(e); return d ? d.r.s || d.r.it : BY.get(e.dataset.it); }).concat($('[data-topso]') ? [elMejor.cancion] : [])); calienta(ven.map(qDeFila));
  }, 500);
}
// al poner el dedo (antes de que levantes) ya se va pidiendo
document.addEventListener('pointerdown', e => {
  const f = e.target.closest('.tr[data-i], [data-it]'); if (!f || e.target.closest('button[data-a]') || !surco.conectado()) return;
  const q = qDeFila(f); if (q && !q.path && !porRepasar(q) && !(videoSabido(q) && surco.enCache(q.video))) abre(q).catch(() => {});
}, { passive: true });
/** Poco a poco, se apunta qué vídeo es cada canción guardada (así solo queda pedir el audio) */
async function buscaVideos() {
  if (CFG.ahorro || document.hidden || !surco.conectado() || (buscaVideos.n = (buscaVideos.n || 0)) > 25) return;
  const f = LIB.items.filter(i => i.cloud && !videoSabido(i) && !buscaVideos.no.has(i.id)).slice(0, 8); if (!f.length) return;
  buscaVideos.n++;
  try { const ids = await surco.calentar(f, false); f.forEach((it, i) => { if (ids[i]) apuntaVideo({ ...it, id: it.id, video: null }, ids[i]); else buscaVideos.no.add(it.id); }); } catch {}
}
buscaVideos.no = new Set(); setInterval(buscaVideos, 12000);
/** Lo que más pones se va dejando preparado en el servidor, poco a poco y solo con la app abierta: así arranca al momento */
setInterval(async () => {
  if (CFG.ahorro || surco.local || document.hidden || !surco.conectado() || !holgada()) return; const d = new Date().toDateString(), h = surco.ls.get('templa', { d, n: 0 }); if (h.d !== d) { h.d = d; h.n = 0; } if (h.n >= 80) return;
  const l = [...LIB.items].filter(i => i.cloud && !i.local).sort((a, b) => plays(b) - plays(a)).slice(h.n, h.n + 4); if (!l.length) return; h.n += 4; surco.ls.set('templa', h); try { const ids = await surco.calentar(l, true); l.forEach((it, i) => { if (ids[i]) apuntaVideo(qFromItem(it), ids[i]); }); } catch {}
}, 45000);

let fallos = 0;
async function load(autoplay) {
  const q = P.cur; if (!q) return;
  cierraEscucha(); P.t0 = performance.now(); guardaCola();
  P.tries = 0; P.logged = false; nota('');
  const key = q.key; P.loadingKey = key; const st = DJ.tanda(q); if (st) return ponTramo(q, st, autoplay); P.tramo = null;
  const ya = Lista.usa(q); P.puesta = null;   // qué canción tiene puesta de verdad el reproductor
  if (ya) { P.modo = 'Precargada'; P.puesta = key; audio.src = ya; if (autoplay) audio.play().catch(() => {}); }   // sin esperar a nada
  else { if (autoplay && document.hidden) Espera.pon(); else audio.pause(); setPlayIcon('loading'); vigila(key); }
  updateNow(); autoArm(); radioTopUp(); DJ.sigue();
  if (!ya) {
    const src = await srcFor(q);
    if (P.loadingKey !== key) return;
    if (!src) {
      const con = surco.conectado(); if (q.voz) return siguienteTrasFallo();
      if (!con) return sinServidor();
      toast(`No se ha encontrado «${q.song}»`); return siguienteTrasFallo();
    }
    P.puesta = key; audio.src = src;
    if (autoplay) audio.play().catch(e => { if (e.name === 'NotAllowedError') setPlayIcon(); });
    // si el arranque rápido se atasca, se pide el archivo normal
    if (P.modo === 'Al vuelo') setTimeout(() => { if (P.puesta === key && P.t0 && P.modo === 'Al vuelo' && audio.currentTime < 0.1 && cargando) { P.modo = 'Del servidor'; audio.src = surco.audioUrl(q.video); audio.play().catch(() => {}); } }, 7000);
  }
  warmNext();
}
/** Una canción que va dentro de una mezcla del DJ: si ya suena esa mezcla se salta dentro de ella; si no, se pone */
function ponTramo(q, { set, i }, autoplay) {
  const m = set.marcas[i], ya = P.tramo && P.tramo.set === set && P.tramo.suena === audio.src, sigue = i && P.dir === 1 && P.puesta === set.marcas[i - 1].k, en = sigue ? m.salto ?? m.limpio : i ? m.limpio : 0; P.puesta = q.key; P.modo = 'Mezcla';   // al pasar a mano se va a la transición, no se la salta
  if (ya) { const t = audio.currentTime; P.tramo.i = i; if (!sigue || t < en || t > m.t) audio.currentTime = sigue && t > m.t ? m.limpio : en; if (autoplay) audio.play().catch(() => {}); }
  else { setPlayIcon('loading'); vigila(q.key); abreTramo(q, set, i, en, autoplay); }
  updateNow(); DJ.sigue(); warmNext();
}
function abreTramo(q, set, i, en, suena, url) {
  P.sigue = en; audio.src = (!url && Lista.usa(q, set)) || set.url; const T = P.tramo = { set, i, suena: audio.src, en }; if (suena) audio.play().catch(e => { if (e.name === 'NotAllowedError') setPlayIcon(); });
  if (T.suena !== set.url) setTimeout(() => { if (P.tramo === T && suena && !audio.paused && audio.src === T.suena && audio.currentTime < en + 0.05) abreTramo(q, set, i, en, true, true); }, 2500);   // si la copia bajada no arranca, directa del servidor
}
/** Mientras suena una mezcla: cuando ya manda la siguiente, pasa a ser la de ahora sin tocar el audio */
function sigueTramo() {
  const T = P.tramo, m = marcaYa(), n = m && T.set.marcas[T.i + 1]; if (!n) return; const t = audio.currentTime, va = P.repeat !== 2 && P.queue[P.order[P.pos + 1]]?.key === n.k;
  if (!va) { if (t >= m.sale) next(true); return; }   // has cambiado la cola: se sale antes de que entre la otra
  if (t < n.t) { if (t >= m.sale + 0.5 && n.t - t > 1) nota(`Entra «${partes(P.queue[P.order[P.pos + 1]]).t}»`); return; }
  cierraEscucha(); P.pos++; T.i++; P.dir = 1; P.puesta = P.loadingKey = n.k; P.logged = false; P.tries = 0; P.nota = ''; $('#nowN').textContent = ''; updateNow(); posicion(); renderQueue(); guardaCola(); DJ.sigue(); warmNext();
}
/** La primera canción empieza sola para no hacerte esperar; cuando le toca enlazar con la segunda, se sigue ya desde la mezcla */
function entraTramo() {
  const q = P.cur; if (!q || P.repeat || P.puesta !== q.key || audio.paused || (P.tramo && P.tramo.i < P.tramo.set.marcas.length - 1)) return; const st = DJ.puentes.get(q.key) || (P.tramo ? null : DJ.tanda(q)); if (!st || st.set.malo || P.tramo?.set === st.set) return; const { set, i } = st, m = set.marcas[i], n = set.marcas[i + 1];
  if (!n || P.queue[P.order[P.pos + 1]]?.key !== n.k) return; const s = m.t + tAhora() - m.off, tengo = Lista.set === set; if (s < Math.min(m.sale, n.t - 4) - (tengo ? 8 : 2) || s < 0.5 || s > n.t - 1 || (!tengo && !surco.conectado())) return;
  P.modo = 'Mezcla'; abreTramo(q, set, i, s + 0.12, true); warmNext();
}
/** Mientras tarda se dice qué está pasando; y si no arranca, no se queda dando vueltas para siempre */
function vigila(key) {
  clearInterval(vigila.t); vigila.dicho = false; const t0 = Date.now(), a = audio.currentTime;
  vigila.t = setInterval(async () => {
    if (P.loadingKey !== key || !cargando || (audio.currentTime > a + 0.3 && !callado())) { clearInterval(vigila.t); return nota(''); }
    const s = (Date.now() - t0) / 1000;
    if (s > 1.6 && s < 32) nota(!surco.local && !surco.enLinea() ? 'Conectando con el servidor…' : P.puesta === key ? 'Cargando…' : 'Buscando el audio…');
    if (s > 9 && P.modo === 'Al vuelo' && P.puesta === key && P.cur.video && audio.currentTime < 0.3) { P.modo = 'Del servidor'; audio.src = surco.audioUrl(P.cur.video); audio.play().catch(() => {}); }
    if (s > 32 && !vigila.dicho) { vigila.dicho = true; nota('Probando otra versión…'); } if (s > 75) { clearInterval(vigila.t); if (!await surco.vive()) return sinServidor(); if (P.loadingKey !== key || !cargando) return; toast(`«${P.cur.song}» no arranca. Paso a la siguiente`); siguienteTrasFallo(); }
  }, 400);
}
/** Lo que pasa ahora mismo con la canción, a la vista en el reproductor y en la miniatura */
function nota(t) { if (P.nota === t) return; P.nota = t; const s = $('#np small'); if (s && P.cur) s.textContent = t || partes(P.cur).a || 'Desconocido'; updateTime(); }
function sinServidor() {
  const s = surco.local ? 'Sin conexión. Suenan solo las descargadas' : !surco.yo() ? 'Entra en tu cuenta para escuchar sin descargar' : !surco.srv().hay ? 'Para escuchar sin descargar hace falta el servidor' : 'El servidor no responde. Suenan solo las descargadas';
  toast(s); siguienteTrasFallo(); if (audio.paused) nota(surco.local ? 'Sin conexión' : surco.srv().hay ? 'El servidor no responde' : 'Hace falta el servidor');
}
/** Pasa a la siguiente que se pueda oír; si ninguna se puede, se para */
function siguienteTrasFallo() {
  if (P.jam) return;
  const con = surco.conectado();
  if (++fallos > 8 && con) { fallos = 0; return para(); }
  for (let k = P.pos + 1; k < P.order.length; k++) if (con || P.queue[P.order[k]].path || Lista.mas.has(P.queue[P.order[k]].key) || (videoSabido(P.queue[P.order[k]]) && surco.enCache(P.queue[P.order[k]].video))) { P.pos = k; P.dir = 1; load(true); return renderQueue(); }
  if (!con && !surco.local && callado()) return insiste(); para();
}
/** Bloqueado y sin servidor: se sigue intentando un buen rato en vez de rendirse, y en cuanto vuelve, sigue la música */
async function insiste() {
  const q = P.cur, k = P.loadingKey = q.key, t0 = Date.now(); clearInterval(vigila.t); setPlayIcon('loading'); nota('Esperando al servidor…');
  for (let n = 0; Date.now() - t0 < 20 * 60000; n++) { await sleep(Math.min(15000, 3000 + n * 2000)); if (P.loadingKey !== k || P.cur !== q) return; if (await surco.listo() || await surco.conecta() && await surco.listo()) { if (P.loadingKey === k) load(true); return; } }
  if (P.loadingKey === k) para();
}
function para() { P.loadingKey = null; P.radioWaiting = false; nota(''); clearInterval(vigila.t); audio.pause(); setPlayIcon(); updateTime(); renderQueue(); }

const siguiente = () => P.repeat === 2 ? null : P.queue[P.order[P.pos + 1]] || (P.repeat === 1 ? P.queue[P.order[0]] : null);
async function warmNext() {
  if (P.jam) return; let n = siguiente(); if (P.tramo && P.repeat !== 2) { let k = P.pos + 1; const q = () => P.queue[P.order[k]]; while (q() && DJ.tanda(q())?.set === P.tramo.set) { Lyrics.fetch(q().artist, q().song, q().secs).catch(() => {}); k++; } n = q(); }
  if (!n || (Lista.key === n.key && Lista.set === (DJ.tanda(n)?.set || null)) || (Lista.haciendo === n.key && Date.now() - Lista.desde < 60000)) return;
  Lista.haciendo = n.key; const mia_ = Lista.desde = Date.now(), vale = () => Lista.haciendo === n.key && Lista.desde === mia_;   // si se queda colgada, al minuto se empieza otra vez
  if (!n.voz) Lyrics.fetch(n.artist, n.song, n.secs).catch(() => {});   // la letra también se deja lista
  const st = DJ.tanda(n);
  try {
    if (st) { if (!surco.ls.get('djcopia', true) || !await aHueco(vale)) return; const x = await surco.trae(() => surco.djUrl(st.set.id)); if (vale()) Lista.pon(n.key, x, st.set); return; }
    const dj = n.voz || n.dj ? await DJ.audio(n).catch(() => null) : null; if (dj) { const x = await surco.trae(() => dj); if (vale()) Lista.pon(n.key, x); return; }
    if (porRepasar(n) && surco.conectado()) await repasa(n).catch(() => {});
    let b = Lista.mas.get(n.key) || (n.path ? await surco.blob(n.path).catch(() => null) : null);
    if (!b && videoSabido(n)) b = await surco.cacheLee(n.video);
    if (!b) {
      if (!await surco.listo() || !await videoDe(n) || !await aHueco(vale)) return;
      try { b = await surco.baja(n.video); }
      catch (e) {   // esa versión no va: se busca otra ahora, que todavía hay tiempo
        if (!surco.conectado()) throw e;
        const alt = await surco.ytAlt(n, n.video); if (!alt) throw e;
        apuntaVideo(n, alt); b = await surco.baja(alt);
      }
    }
    if (vale()) Lista.pon(n.key, b);
    if (!n.path && n.video && !surco.enCache(n.video)) surco.cacheGuarda(n.video, b);
    if (vale()) masAdelante();
  } catch {} finally { if (vale()) { Lista.haciendo = null; if (!st && DJ.tanda(n)) warmNext(); } }
}

/** Las dos de después se dejan también en el móvil: así un corte de internet, o darle varias veces a siguiente, no se nota */
/** Las tres de después también se dejan enteras en memoria */
async function masAdelante() {
  if (P.repeat === 2 || P.jam || (masAdelante.va && Date.now() - masAdelante.va < 180000)) return; const yo = masAdelante.va = Date.now(), T = CFG.ahorro ? 3 : 4;
  const cerca = new Set(P.order.slice(P.pos, P.pos + 5).map(i => P.queue[i].key)); for (const k of Lista.mas.keys()) if (!cerca.has(k)) Lista.mas.delete(k);
  try {
    for (let k = 2; k < T; k++) {
      const q = P.queue[P.order[P.pos + k]], p = P.pos; if (!q || q.voz || Lista.mas.has(q.key) || DJ.tanda(q)) continue; if (porRepasar(q)) await repasa(q).catch(() => {});
      let b = q.path ? await surco.blob(q.path).catch(() => null) : null; if (!b && videoSabido(q)) b = await surco.cacheLee(q.video);
      if (!b) { if (!await surco.listo() || !await videoDe(q) || !await aHueco(() => P.pos === p)) break; b = await surco.baja(q.video); surco.cacheGuarda(q.video, b); }
      if (masAdelante.va !== yo) return; if (b && b.size < 25e6) Lista.mas.set(q.key, b);
    }
  } catch {} finally { if (masAdelante.va === yo) masAdelante.va = 0; }
}
/** Si la que toca aún no está lista y otra de las siguientes sí, pasa delante: mejor eso que un silencio, que con el móvil bloqueado lo para todo */
function adelanta() {
  const n = P.queue[P.order[P.pos + 1]]; if (!n || P.jam || P.source === 'dj' || n.voz || Lista.key === n.key || Lista.mas.has(n.key)) { if (n && Lista.key !== n.key && Lista.mas.has(n.key) && !DJ.tanda(n)) Lista.pon(n.key, Lista.mas.get(n.key)); return; }
  if (!document.hidden) return; for (let k = P.pos + 2; k < Math.min(P.order.length, P.pos + 6); k++) { const q = P.queue[P.order[k]]; if (Lista.mas.has(q.key)) { P.order.splice(P.pos + 1, 0, ...P.order.splice(k, 1)); Lista.pon(q.key, Lista.mas.get(q.key)); return; } }
}
function next(auto) {
  if (!P.queue.length) return;
  if (P.jam && P.jam.pasa(1, auto)) return;
  P.dir = 1;
  if (!auto && P.cur && P.puesta === P.cur.key && !P.logged && audio.currentTime > 2) { P.salta = true; DJ.saltos++; }
  if (auto && P.repeat === 2) { audio.currentTime = marcaYa()?.limpio || 0; audio.play(); return; }
  if (auto) adelanta();
  if (P.pos + 1 < P.order.length) { P.pos++; load(true); }
  else if (P.radio && P.repeat !== 1) { P.radioWaiting = Date.now(); P.puesta = null; P.sigue = 0; if (document.hidden) Espera.pon(); setPlayIcon('loading'); nota('Buscando otra parecida…'); radioTopUp(); }   // ya no hay canción puesta: el silencio de espera no se enseña como si lo fuera
  else if (P.repeat === 1 || !auto) { P.pos = 0; load(true); }
  else para();
  renderQueue();
}
function prev(ya) {
  if (!P.queue.length || (P.jam && P.jam.pasa(-1))) return;
  const m = marcaYa(); if ((ya !== true && audio.currentTime - (m ? m.limpio : 0) > 3) || P.pos === 0) { audio.currentTime = m ? m.limpio : 0; return updateTime(); }
  P.dir = -1; P.pos--; load(true); renderQueue();
}
function toggle() {
  if (!P.cur || (P.jam && P.jam.pausa())) return;
  if (P.puesta !== P.cur.key) { if (cargando) return para(); fallos = 0; return load(true); }
  if (audio.paused) audio.play().catch(() => {}); else audio.pause();
}
function seek(t) { if (!isFinite(t) || (P.jam && P.jam.salta(t))) return; const m = marcaYa(); audio.currentTime = m ? Math.max(m.t, Math.min(m.sale, m.t + t - m.off)) : t; updateTime(); }
const duracion = () => P.cur && P.puesta === P.cur.key && !callado() && !(P.jam && !P.jam.oye) && isFinite(audio.duration) && audio.duration > 0 ? durAudio() : P.cur?.secs || 0;

audio.addEventListener('play', () => { if (!callado()) setPlayIcon(); });
audio.addEventListener('pause', () => { if (!callado()) setPlayIcon(); });
audio.addEventListener('playing', () => {
  if (callado()) return;
  fallos = 0; setPlayIcon(); posicion(); nota(''); Copia.haz();
  if (P.t0 && P.cur) { TIEMPOS.unshift([P.cur.song, P.modo || '', Math.round(performance.now() - P.t0)]); TIEMPOS.length = Math.min(TIEMPOS.length, 12); P.t0 = 0; }
});
audio.addEventListener('seeked', () => posicion());
audio.addEventListener('waiting', () => { if (callado() || audio.paused) return; setPlayIcon('loading'); vigila(P.loadingKey); });
audio.addEventListener('ended', () => { if (P.cur && P.puesta === P.cur.key) next(true); });
audio.addEventListener('loadedmetadata', () => {
  if (P.sigue && P.cur && P.puesta === P.cur.key) { if (P.sigue < audio.duration - 5) audio.currentTime = P.sigue; } P.sigue = 0;
  const q = P.cur; if (P.tramo) return;
  if (q && P.puesta === q.key && isFinite(audio.duration) && audio.duration > 1 && !q.secs) { q.secs = audio.duration; if (q.id) surco.metaSet(q.id, { secs: Math.round(audio.duration) }); }
});
/** Al dejar una canción se apunta cuánto se ha oído y si se ha saltado */
const Esc = { id: null, ms: 0, t: null, antes: null, cuando: 0 };
const idDe = q => q.id || (q.enBib === undefined ? (q.enBib = mia(q)?.id || null) : q.enBib);
function cierraEscucha() { if (Esc.id && (Esc.ms > 1000 || P.salta)) surco.oido(Esc.id, Esc.ms, P.salta); P.salta = false; Esc.id = null; Esc.ms = 0; Esc.t = null; }
document.addEventListener('visibilitychange', () => { if (document.hidden && Esc.ms > 5000) { surco.oido(Esc.id, Esc.ms); Esc.ms = 0; } guardaCola(); });
audio.addEventListener('timeupdate', () => {
  if (P.cur && P.puesta === P.cur.key && !audio.paused) {
    const t = audio.currentTime, d = t - (Esc.t ?? t); if (Esc.id !== idDe(P.cur)) { Esc.id = idDe(P.cur); Esc.ms = 0; } else if (d > 0 && d < 3) Esc.ms += d * 1000; Esc.t = t;
  }
  if (cargando && !audio.paused && !callado() && audio.readyState > 2) setPlayIcon();
  if (P.source === 'dj') { if (P.tramo) sigueTramo(); entraTramo(); } else if (P.tramo) sigueTramo(); updateTime(); DJ.subtitula();
  const q = P.cur;
  if (q && !q.voz && !P.logged && P.puesta === q.key && audio.currentTime - (marcaYa()?.t || 0) > 30) { P.logged = true; Oidas.pon(q); surco.playLog(idDe(q) || q.key, Date.now() - Esc.cuando < 20 * 60000 ? Esc.antes : null); Esc.antes = idDe(q); Esc.cuando = Date.now();  }
  if (P.cur && !Lista.key && (!Lista.haciendo || Date.now() - Lista.desde > 60000) && Math.floor(audio.currentTime) % 6 === 5) warmNext();
});
audio.addEventListener('error', async () => {
  const q = P.cur; if (!q || !audio.src || callado() || !audio.getAttribute('src')) return;
  if (P.jam) { const k = P.jam.k; return void setTimeout(() => { if (P.jam && P.jam.k === k) P.jam.repon(); }, 400); }
  if (P.tramo && P.tramo.suena !== P.tramo.set.url) { const T = P.tramo; return abreTramo(q, T.set, T.i, Math.max(audio.currentTime, T.en), true, true); }
  if (P.tramo) { P.tramo.set.malo = true; P.tramo = null; P.sigue = 0; return load(true); }
  if (Copia.key === q.key && P.modo !== 'Copia' && Copia.rescata(false)) return;
  if (q.voz) return next(true); if (q.djOk) { q.dj = q.djOk = q.djP = null; P.tries--; }
  const key = q.key, t = audio.currentTime;
  P.tries++;
  if (q.path || P.tries > 3) { toast(`No se ha podido poner «${q.song}»`); return siguienteTrasFallo(); }
  setPlayIcon('loading'); vigila(key);
  abiertas.delete(claveDe(q));
  if (!surco.conectado() || !await surco.listo()) { await surco.conecta(); }
  else if (P.modo !== 'Al vuelo') { const alt = await surco.ytAlt(q, q.video); if (alt) apuntaVideo(q, alt); }
  if (P.loadingKey !== key) return;
  if (!await surco.listo()) return sinServidor();
  if (!q.video) return siguienteTrasFallo();
  P.modo = 'Del servidor'; audio.src = surco.audioUrl(q.video) + '&r=' + P.tries;
  audio.play().then(() => { if (t > 1) audio.currentTime = t; }).catch(() => {});
});
/** Barra de tiempo de la pantalla bloqueada */
function posicion() { try { if (isFinite(audio.duration) && audio.duration > 0) navigator.mediaSession.setPositionState({ duration: durAudio(), position: Math.min(tAhora(), durAudio()), playbackRate: 1 }); } catch {} }

let cargando = false;
function setPlayIcon(state) {
  cargando = state === 'loading';
  const mudo = P.jam && !P.jam.oye, e = cargando ? 'carga' : (mudo ? !P.jam.s.suena : audio.paused) ? 'play' : 'pause';
  $('#bPlay').dataset.e = $('#mPlay').dataset.e = $('#npPlay').dataset.e = e;
  if (raiz.classList.contains('suena') !== (e === 'pause')) { raiz.classList.toggle('suena', e === 'pause'); marcaSuena(); }
  updateTime(); pintaMandos();
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = audio.paused && !cargando ? 'paused' : 'playing';
}

const artistas1 = a => String(a || '').split(/\s*(?:,|&| x | feat\.? | ft\.? )\s*/).filter(Boolean);
function updateNow() {
  const q = P.cur;
  raiz.classList.toggle('sonando', !!q); if (!q) return;
  Autores.mira([q]); const { t: ti, a: ar } = partes(q);
  $('#np').innerHTML = `<span class="anillo" id="anillo">${disquito(q.cover, q.song, true)}</span><span><b class="una">${esc(ti)}</b><small class="una">${esc(P.nota || ar || 'Desconocido')}</small></span>`;
  pintaFav(); Ahora.disco(q);
  const key = q.key; (q.voz ? Promise.resolve(null) : tinteDe(q.cover, q.song)).then(t => { if (q.voz && P.cur?.key === key) { P.tinte = null; tine($('#now'), null); tine($('#mini'), null); } if (!P.cur || P.cur.key !== key || !t) return; P.tinte = t; tine($('#now'), t); tine($('#mini'), t); if (hojaOn) tine(hojaOn, tinteAqui()); pintaTinte(); });
  const nt = $('#nowTitle'); nt.textContent = ti; nt.classList.toggle('largo', ti.length > 26);
  $('#nowArtist').textContent = ar || 'Desconocido';
  $('#nowFrom').textContent = P.label || 'Surco'; DJ.pinta(); DJ.subtitula();
  document.title = ti + (ar ? ', ' + ar : '');
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: ti, artist: ar, album: P.label, artwork: q.cover ? [{ src: q.cover.replace(/\/250x250-/, '/500x500-'), sizes: '500x500' }] : [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] });
  marcaSuena(); Now.songChanged(); corre($('#np b'));
}
/** Un título que no cabe se desliza al rato, y vuelve */
function corre(e) {
  if (!e || !e.animate || quieto.matches) return; const d = e.scrollWidth - e.clientWidth; e._va?.cancel(); e.classList.toggle('larga', d > 4); if (d < 5) return;
  const T = 6600 + d * 66, x = `translateX(${-d - 14}px)`; let s = e.firstElementChild; if (!s) { s = document.createElement('span'); s.textContent = e.textContent; e.replaceChildren(s); }
  e._va = s.animate([{ transform: 'none', offset: 0 }, { transform: 'none', offset: 3500 / T }, { transform: x, offset: (3500 + d * 33) / T }, { transform: x, offset: (5000 + d * 33) / T }, { transform: 'none', offset: 1 }], { duration: T, iterations: 3 });
}
function pintaFav() {
  const q = P.cur, f = $('#npFav'), ya = q.id ? BY.get(q.id) : mia(q), fav = !!ya && isFav(ya.id), antes = f.classList.contains('on');
  f.innerHTML = ic('heart', fav); f.classList.toggle('on', fav); f.setAttribute('aria-label', fav ? 'Quitar de Favoritas' : 'Añadir a Favoritas');
  if (fav && !antes && pintaFav.k === q.key) f.firstChild.classList.add('salta'); pintaFav.k = q.key;
  const no = surco.noGustan().has(Oidas.k(q)), h = $('#npNo'); h.classList.toggle('on', no); h.classList.toggle('hidden', !!P.jam || !!q.voz); h.setAttribute('aria-label', no ? 'Quitar de «No me gusta»' : 'No me gusta');
  const g = $('#npAdd'); g.innerHTML = ic('guardar'); g.classList.toggle('hidden', !!ya);
}
/** Marca la fila de lo que suena */
const esLaQueSuena = r => { const q = P.cur; if (!q) return false; return r.it ? q.id === r.it.id : q.song === r.s.song && q.artist === r.s.artist; };
function marcaSuena() {
  $$('.tr[data-i]').forEach(f => { const t = filaDe(f); if (t) f.classList.toggle('playing', esLaQueSuena(t.r)); });
  for (const b of $$('[data-suena], [data-ponal]')) { const si = !!P.cur && raiz.classList.contains('suena') && P.source === (b.dataset.suena != null ? 'list:' + b.dataset.suena : 'album:' + b.dataset.ponal); if (b.classList.contains('sono') !== si) { b.classList.toggle('sono', si); b.innerHTML = si ? ONDAS + ic('pause') : ic('play'); } }
}

let arrastra = false;
function updateTime() {
  if (arrastra || Disco.cogida) return;
  const q = P.cur, puesta = q && P.puesta === q.key && !callado(), d = duracion(), mudo = P.jam && !P.jam.oye, t = mudo ? Math.max(0, P.jam.donde())  : puesta ? tAhora() : P.sigue || 0, f = d > 0 ? Math.min(1, t / d) : 0;
  $('#tNow').textContent = fmt(t); $('#tDur').textContent = d ? '-' + fmt(Math.max(0, d - t)) : '';
  $('#nowN').textContent = P.nota; $('#anillo')?.style.setProperty('--f', f.toFixed(4));
  $('#seek .fl').style.transform = `scaleX(${f.toFixed(4)})`; $('#seek .kn').style.left = (f * 100).toFixed(2) + '%';
  Disco.estado({ on: mudo ? P.jam.s.suena : !audio.paused && !cargando, f, hay: !!q });
}

/** Los botones de la pantalla bloqueada, los cascos y el coche. El iPhone a veces los olvida (se quedan en gris) cuando la música lleva un rato parada o cambia de dueño: se vuelven a dar de alta en cada canción */
const MANDOS = [['play', () => { if (P.cur && P.puesta !== P.cur.key) load(true); else if (P.jam) toggle(); else audio.play().catch(() => {}); }], ['pause', () => P.jam ? toggle() : callado() ? para() : audio.pause()], ['nexttrack', () => next(false)], ['previoustrack', prev], ['seekto', d => seek(d.seekTime)]];
const ponMandos = (ms = MANDOS) => { if ('mediaSession' in navigator) for (const [a, f] of ms) { try { navigator.mediaSession.setActionHandler(a, f); } catch {} } };
/** Quitar y poner: si solo se repite lo mismo, iOS cree que no ha cambiado nada */
const refrescaMandos = () => { if (!('mediaSession' in navigator) || audio.paused) return; const ms = MANDOS.filter(m => /track$/.test(m[0])); ponMandos(ms.map(m => [m[0], null])); setTimeout(() => ponMandos(), 40); };
let mandosT = 0; ponMandos();
audio.addEventListener('playing', () => { ponMandos(); clearTimeout(mandosT); mandosT = setTimeout(refrescaMandos, 1500); });
document.addEventListener('visibilitychange', () => { ponMandos(); if (!document.hidden) setTimeout(refrescaMandos, 300); });
document.addEventListener('keydown', e => {
  if (e.target.closest('input, textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  else if (e.ctrlKey && e.key === 'ArrowRight') next(false);
  else if (e.ctrlKey && e.key === 'ArrowLeft') prev();
});

// ---------- al acabar la última, canciones parecidas (de la radio de Deezer de sus artistas)
async function radioTopUp() {
  if (!P.radio || P.radioBusy || P.jam || P.pos < P.order.length - 2) return;   // con dos por delante, para que nunca pille a medias
  const q = P.queue[P.order[P.order.length - 1]] || P.cur; if (!q) return; const otra = () => { clearTimeout(P.radioT); P.radioT = setTimeout(radioTopUp, 6000); };
  P.radioBusy = true; const cola = P.queue;
  try {
    P.radioSeen.add(norm(q.song));
    const nuevas = l => l.filter(s => !P.radioSeen.has(norm(s.song))); let ok = nuevas(P.radioPool);
    if (!ok.length) {
      // de artistas muy pequeños no hay parecidos: se tira de lo que sonó antes en la cola, luego de los que más pones y, si no, de tu música
      const vistos = new Set(), semillas = [q, ...P.order.slice(0, -1).reverse().map(i => P.queue[i]).filter(x => !x.voz).slice(0, 12), ...barajar(artistas(true).slice(0, 15), Math.random).map(a => ({ artist: a.n, song: a.its[0]?.song || '' }))].filter(x => { const k = norm(Lyrics.cleanArtist(x.artist)); return !vistos.has(k) && vistos.add(k); }).slice(0, 7);
      for (const x of semillas) { P.radioPool = await Similar.radio(await Similar.artistId(x.artist, x.song), 50).catch(() => []); if (P.queue !== cola || !P.radio) return void setTimeout(radioTopUp, 50); if ((ok = nuevas(P.radioPool)).length) break; }
      if (!ok.length) ok = P.radioPool = nuevas(barajar(fondo(), Math.random).map(i => i.oida ? i : { ...i, secs: i.secs || i.dur || 0 }));
    }
    const s = ok.slice(0, 12)[Math.floor(Math.random() * Math.min(12, ok.length))];
    if (!s) { if (P.radioWaiting && Date.now() - P.radioWaiting > 60000) return para(); return otra(); }
    P.radioPool = P.radioPool.filter(x => x !== s);
    P.radioSeen.add(norm(s.song));
    P.queue.push(s.id && BY.has(s.id) ? qFromItem(BY.get(s.id)) : qFromSong(s)); P.order.push(P.queue.length - 1);
    renderQueue();
    if (P.radioWaiting) { P.radioWaiting = false; P.pos++; load(true); }
    else warmNext();
  } catch { otra(); } finally { P.radioBusy = false; }
}
/** Al llegar a la última de una lista (sin «repetir»): luego vendrán parecidas a las de esa lista */
async function autoArm() {
  if (P.radio || P.jam || P.source === 'dj' || P.repeat !== 0 || !P.order.length || P.pos < P.order.length - 2) return;
  P.radio = true; P.radioWaiting = false;
  P.radioSeen = new Set(P.queue.map(q => norm(q.song)));
  P.radioBusy = true;
  try {
    const count = new Map(), sample = new Map();
    for (const q of P.queue) {
      const a = Lyrics.cleanArtist(q.artist), k = norm(a);
      if (k.length < 2) continue;
      count.set(k, (count.get(k) || 0) + 1); if (!sample.has(k)) sample.set(k, [a, q.song]);
    }
    const keys = [...count.entries()].sort((x, y) => y[1] - x[1]).map(x => x[0]);
    const pick = keys.slice(0, 4).concat(keys.slice(4).sort(() => Math.random() - .5).slice(0, 2));
    let pool = [];
    for (const k of pick) { const [a, s] = sample.get(k); pool.push(...await Similar.radio(await Similar.artistId(a, s), 25)); }
    P.radioPool = pool.sort(() => Math.random() - .5);
  } finally { P.radioBusy = false; }
  radioTopUp();
}
/** Desde el buscador: suena solo esa y, al acabar, canciones parecidas */
function playRadio(s) { play([qFromSong(s)], 0, 'Parecidas a ' + s.song, null, { radio: true }); }

// la cola se guarda para seguir donde estabas al volver a abrir
function guardaCola() {
  if (!P.cur || P.jam) return;
  const d = Math.max(0, P.pos - 20), o = P.order.slice(d, d + 200).filter((i, k) => !P.queue[i].voz || d + k === P.pos); if (P.cur.voz) return;
  surco.ls.set('cola', { q: o.map(i => { const { song, artist, cover, video, secs, id, temp } = P.queue[i]; return { song, artist, cover, video, secs, id, temp }; }), pos: P.pos - d, t: P.puesta === P.cur.key ? tAhora() : P.sigue || 0, label: P.label, source: P.source, ir: P.ir, radio: P.radio, repeat: P.repeat });
}
function recuperaCola() {
  const c = surco.ls.get('cola', null); if (!c || !c.q || !c.q[c.pos]) return;
  P.queue = c.q.map(x => x.id && BY.has(x.id) ? qFromItem(BY.get(x.id)) : { ...qFromSong(x) }); P.order = P.queue.map((_, i) => i);
  P.pos = c.pos; P.label = c.label; P.source = c.source; P.ir = c.ir || null; P.radio = !!c.radio; P.repeat = c.repeat || 0; P.sigue = c.t || 0;
  updateNow(); updateTime(); paintModes(); if (P.cur) calienta([P.cur], 1);
}
setInterval(() => { if (!audio.paused) guardaCola(); }, 15000);

/** Al final de la cola (en aleatorio, repartidas) */
function addCola(qs) {
  if (P.jam && P.jam.mete(qs)) return;
  if (!P.queue.length) return play(qs, 0, 'Tu cola');
  for (const q of qs) { P.queue.push(q); P.order.splice(P.shuffle ? P.pos + 1 + Math.floor(Math.random() * (P.order.length - P.pos)) : P.order.length, 0, P.queue.length - 1); }
  renderQueue(); warmNext();
}
function addNext(q) {
  if (P.jam && P.jam.mete([q], true)) return;
  if (!P.queue.length) return play([q], 0, 'Surco');
  P.queue.push(q); P.order.splice(P.pos + 1, 0, P.queue.length - 1); renderQueue(); warmNext();
}
function playList(name, shuffle) {
  const l = listOf(name); if (!l || !l.ids.length) return toast('Está vacía');
  const qs = itemsOf(l.ids).map(qFromItem);
  play(qs, shuffle ? Math.floor(Math.random() * qs.length) : 0, name, 'list:' + name, { shuffle }); P.ir = { page: 'list', arg: name };
}

// ============================================================ guardar y descargar
async function saveSong(s, list) {
  const go = async l => {
    const o = { song: s.song, artist: s.artist, cover: s.cover, video: s.video || null, secs: s.secs || 0, list: l };
    if (CFG.saveMode !== 'download') { const ok = await surco.cloudAdd(o, l); toast(ok ? `Guardada en ${l}` : `Ya estaba en ${l}`); await reload(); }
    else { surco.download(o); toast(`Descargando «${s.song}» en ${l}`); }
  };
  if (list) await go(list); else pickList(`Guardar «${s.song}»`, go);
}
function downloadCloud(it) {
  surco.download({ song: it.song, artist: it.artist, cover: it.cover, video: it.video, secs: it.secs, list: it.list, cloudId: it.id });
  toast(`Descargando «${it.song}»`);
}
/** Elegir lista (con «Nueva lista») */
function pickList(titulo, done, ids = []) {
  const ls = LIB.lists.filter(l => l.name !== 'Favoritas'), fav = listOf('Favoritas') || { name: 'Favoritas', ids: [] }, ya = l => ids.length && ids.every(i => l.ids.includes(i));
  modal(`<h3>${esc(titulo)}</h3><div class="opts"><button class="fila" data-new="1">${cuadro('plus')}<span class="txt"><b>Nueva lista</b></span></button>
    ${[fav, ...ordena(ls)].map(l => `<button class="fila" data-l="${esc(l.name)}">${lcv(l)}<span class="txt"><b>${esc(l.name)}</b><small>${l.album ? 'Disco, ' : ''}${nc(l.ids.length)}</small></span>${ya(l) ? '<svg class="i si"><use href="#i-check"/></svg>' : ''}</button>`).join('')}</div>`, m => {
    $('.opts', m).onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.new) ask('Nueva lista', '', async n => { const name = await surco.listCreate(n); await reload(); done(name); }, { pista: 'Ponle un nombre', si: 'Crear' });
      else { closeModal(); done(b.dataset.l); }
    };
  });
}
/** En qué listas está una canción: se marcan y se quitan al momento */
function enListas(it) {
  const ls = () => [listOf('Favoritas') || { name: 'Favoritas', ids: [] }, ...ordena(LIB.lists.filter(l => l.name !== 'Favoritas' && !l.album))];
  const fila = l => { const si = l.ids.includes(it.id); return `<button class="fila ${si ? 'si' : ''}" data-l="${esc(l.name)}" aria-pressed="${si}">${lcv(l)}<span class="txt"><b>${esc(l.name)}</b><small>${nc(l.ids.length)}</small></span><span class="marca" style="margin:0">${ic('check')}</span></button>`; };
  modal(`<h3>Guardada en</h3><div class="opts"><button class="fila" data-new="1">${cuadro('plus')}<span class="txt"><b>Nueva lista</b></span></button>${orden(ls(), l => l.ids.includes(it.id) ? 1 : 0).map(fila).join('')}</div><button class="bt pri ancho" id="lHe">Hecho</button>`, m => {
    el('lHe', closeModal);
    $('.opts', m).onclick = async e => {
      const b = e.target.closest('button'); if (!b) return; toque();
      if (b.dataset.new) return ask('Nueva lista', '', async n => { const l = await surco.listCreate(n); await surco.listAdd(l, [it.id]); await reload(); toast(`Guardada en ${l}`); }, { pista: 'Ponle un nombre', si: 'Crear' });
      const n = b.dataset.l, si = !b.classList.contains('si'); b.classList.toggle('si', si); b.setAttribute('aria-pressed', si); si ? await surco.listAdd(n, [it.id]) : await surco.listRemove(n, it.id); await reload();
    };
  });
}
async function alternaFav(q) {
  toque(); let it = q.id ? BY.get(q.id) : mia(q); if (!(it && isFav(it.id)) && surco.noGustan().has(Oidas.k(q))) surco.noGusta(Oidas.k(q), q, false);
  if (!it) { await surco.cloudAdd({ song: q.song, artist: q.artist, cover: q.cover, video: q.video, secs: q.secs }, 'Favoritas'); toast('En Favoritas'); return reload(); }
  if (isFav(it.id)) surco.listRemove('Favoritas', it.id); else surco.listAdd('Favoritas', [it.id]);
  await reload();
}
let JOBS = [];
surco.on('dl:jobs', j => { JOBS = j; if (router.cur?.page === 'downloads' && $('#dJ')) $('#dJ').innerHTML = trabajos(); pintaAvatar(); });
let rT = null;
surco.on('lib:changed', () => { clearTimeout(rT); rT = setTimeout(reload, 120); });

// ============================================================ filas de canciones
/** Tabla de canciones. rows: [{ it } (de tu biblioteca) | { s } (de internet)].
 *  ctx: play(i), list (si está en una lista tuya), sel y elige (seleccionando), puesto (numeradas), veces, quien */
const TT = new Map(); let ttN = 0;
const TOPE = 80;   // las listas largas se van pintando según bajas
function trackTable(rows, ctx) {
  const uid = 'tt' + (++ttN), antes = TT.get(uid);
  const t = { rows, ctx, n: Math.min(rows.length, Math.max(TOPE, router.quieta && antes ? antes.n : 0)) }; ctx.rows = rows; TT.set(uid, t);
  return { uid, html: `<div class="tracks ${ctx.num ? 'corta' : ''}" id="${uid}">${rows.slice(0, t.n).map((r, i) => fila(r, i, ctx)).join('')}</div>` };
}
function fila(r, i, ctx) {
  const it = r.it, s = r.s || it, ya = !it && !ctx.boton && mia(s), { t, a } = partes(s);
  return `<div class="tr ${esLaQueSuena(r) ? 'playing' : ''} ${ctx.sel ? 'elige ' + (ctx.sel.has(it.id) ? 'si' : '') : ''}" data-i="${i}"${it ? ` data-id="${esc(it.id)}"` : ''}>${ctx.sel ? `<span class="marca">${ic('check')}</span>` : ''}${ctx.puesto || ctx.num ? `<span class="puesto">${i + (ctx.desde || 1)}</span>` : ''}
    <button class="tt">${ctx.num ? '' : cover(s.cover, s.song, '', '<span class="ondas"><i></i><i></i><i></i></span>')}<span class="txt"><b>${esc(t)}</b>${ctx.num && norm(a) === norm(ctx.num) && !s.secs ? '' : `<small>${r.nueva ? '<span class="nva">Nueva</span>' : ''}${it && it.local ? ic('bajada') : ''}<span>${ctx.num && norm(a) === norm(ctx.num) ? fmt(s.secs) : esc((ctx.album && s.album) || a || 'Desconocido')}</span></small>`}</span></button>
    ${r.quien ? r.quien : ''}${ctx.veces ? `<span class="veces">${mil(ctx.veces(r))}</span>` : ''}${ctx.num || ctx.album ? '' : `<span class="pcD">${esc(s.album && s.album !== ctx.album ? s.album : '')}</span>`}<span class="acts">${ctx.boton ? `<button class="ib" data-a="boton" aria-label="${ctx.boton.t}">${ic(ctx.boton.i)}</button>` : (it && !ctx.marca) || ctx.sinMas ? '' : ya || it ? `<button class="ib ya" data-a="save" aria-label="Ya la tienes. Ver en qué listas">${ic('tengo')}</button>` : `<button class="ib" data-a="save" aria-label="Guardar">${ic('guardar')}</button>`}<button class="ib" data-a="more" aria-label="Más opciones">${ic('more')}</button></span>${s.secs && !ctx.num ? `<span class="pcT">${fmt(s.secs)}</span>` : ''}</div>`;
}
const filaDe = f => { const c = f.closest('.tracks'), t = c && TT.get(c.id); return t && t.rows[+f.dataset.i] ? { ...t, i: +f.dataset.i, r: t.rows[+f.dataset.i] } : null; };
/** Al acercarse al final se pintan más */
function masFilas() { const lim = $('#view').getBoundingClientRect().bottom + 1400; for (const c of $$('#view .tracks')) { const t = TT.get(c.id); if (t && t.n < t.rows.length && c.getBoundingClientRect().bottom < lim) { const d = t.n; t.n = Math.min(t.rows.length, d + 160); c.insertAdjacentHTML('beforeend', t.rows.slice(d, t.n).map((r, i) => fila(r, d + i, t.ctx)).join('')); } } }
let largo = 0;   // cuándo se ha mantenido pulsado algo (para que al soltar no cuente como toque)
document.addEventListener('click', e => {
  const f = e.target.closest('.tr[data-i]'), t = f && filaDe(f); if (!t || Date.now() - largo < 700) return;
  const { r, ctx, i } = t, a = e.target.closest('[data-a]')?.dataset.a;
  if (a === 'save') { const ya = r.it || mia(r.s); return ya ? enListas(ya) : saveSong(r.s); } if (a === 'more') return songMenu(e, r, ctx); if (a === 'boton') return ctx.boton.f(r, i);
  if (ctx.sel) return ctx.elige(r.it, f);
  if (!r.it) busco('s', r.s);
  if (esLaQueSuena(r) && P.puesta === P.cur?.key) return openNow(true);
  ctx.play(i);
});
// mantener pulsada una canción: elegir varias (en tus listas) o sus opciones; hacia la derecha: a la cola
(() => {
  const v = $('#view'); let g = null, tl = 0;
  const fuera = () => { clearTimeout(tl); if (g && g.on) { const { f, d, dx } = g; f.style.transition = 'transform .3s var(--suave)'; f.style.transform = ''; const b = d; setTimeout(() => { b.remove(); f.style.transition = ''; }, 280); if (dx > 76) { const t = filaDe(f); if (t) { addCola([qDe(t.r)]); toast('Añadida a la cola'); } } } g = null; };
  v.addEventListener('touchstart', e => {
    const f = e.target.closest('.tr[data-i]'), t = f && filaDe(f); if (!t || t.ctx.sel || e.touches.length > 1 || e.target.closest('.acts')) return;
    const p = e.touches[0]; g = { f, x: p.clientX, y: p.clientY, on: false, dx: 0 }; clearTimeout(tl);
    tl = setTimeout(() => { if (!g || g.on) return; g = null; largo = Date.now(); toque(); t.ctx.onLong ? t.ctx.onLong(t.r.it, t.i) : songMenu(e, t.r, t.ctx); }, 460);
  }, { passive: true });
  v.addEventListener('touchmove', e => {
    if (!g) return clearTimeout(tl); const p = e.touches[0], dx = p.clientX - g.x, dy = Math.abs(p.clientY - g.y);
    if (!g.on) { if (Math.abs(dx) > 6 || dy > 6) clearTimeout(tl); if (dy > 12 || dx < -12 || g.x < 26) { g = null; return; } if (dx < 14 || dx < dy * 2) return; g.on = true; g.d = document.createElement('span'); g.d.className = 'desliza'; g.d.innerHTML = ic('cola'); g.f.append(g.d); }
    if (e.cancelable) e.preventDefault(); const antes = g.dx > 76; g.dx = Math.max(0, dx - 14); if (g.dx > 76) g.dx = 76 + (g.dx - 76) * 0.25; if (g.dx > 76 !== antes) toque();
    g.f.style.transform = `translateX(${g.dx}px)`; g.d.style.cssText = `width:${g.dx + 20}px;left:${-g.dx - 20}px;opacity:${Math.min(1, g.dx / 60)}`;
  }, { passive: false });
  for (const x of ['touchend', 'touchcancel']) v.addEventListener(x, fuera);
})();

const cabDe = s => { const { t, a } = partes(s); return { cv: cover(s.cover, s.song), t, s: a || 'Desconocido' }; };
function songMenu(e, r, ctx = {}) {
  const it = r.it || (r.s && mia(r.s)), s = r.s || it, q = () => it ? qFromItem(it) : qFromSong(s), fav = it && isFav(it.id), propia = ctx.list && listOf(ctx.list);
  menu(e, [
    { label: fav ? 'Quitar de Favoritas' : 'Añadir a Favoritas', icon: 'heart', lleno: fav, run: () => alternaFav(it ? qFromItem(it) : s) },
    { label: 'Añadir a una lista', icon: 'alista', run: () => it ? enListas(it) : saveSong(s) },
    { label: surco.noGustan().has(Oidas.k(s)) ? 'Quitar de «No me gusta»' : 'No me gusta', nota: surco.noGustan().has(Oidas.k(s)) ? 'Podrá volver a salirte' : 'No te la vuelvo a proponer', icon: 'nogusta', run: () => diNoGusta(s) },
    ...(ctx.sinCola ? [] : [{ label: 'Poner a continuación', icon: 'next', run: () => { addNext(q()); toast('Sonará a continuación'); } }, { label: 'Añadir a la cola', icon: 'cola', run: () => { addCola([q()]); toast('Añadida a la cola'); } }]),
    { label: 'Poner su radio', nota: 'Suena y siguen otras parecidas', icon: 'radio', run: () => playRadio({ song: s.song, artist: s.artist, cover: s.cover, video: it?.video || s.video }) },
    { label: 'Enviar a un amigo', icon: 'avion', run: () => mandaCancion({ ...s, video: it?.video || s.video }) },
    '-',
    ctx.extra,
    { label: 'Ver el artista', icon: 'persona', run: () => { const l = artistas1(partes(s).a), va = n => { cierraTodo(); router.go('artistName', n); }; if (l.length > 1) setTimeout(() => menu(null, l.map(n => ({ label: n, icon: 'persona', run: () => va(n) })), 'Ver el artista'), 260); else va(l[0] || s.artist); } },
    { label: 'Ver el disco', icon: 'disco', run: () => verDisco(s) },
    surco.sabe('versiones') && { label: 'No es esta versión', nota: 'Elige otra de YouTube', icon: 'search', run: () => eligeVersion(q()) },
    it && it.cloud && { label: 'Descargar', nota: 'Para oírla sin internet', icon: 'down', run: () => downloadCloud(it) },
    it && it.path && { label: 'Quitar la descarga', icon: 'sinbajar', run: () => confirmBox('¿Quitar la descarga?', 'La canción sigue en tus listas, pero para oírla hará falta internet. Si era un archivo tuyo, se buscará en YouTube.', 'Quitar', async () => { await surco.fileDelete(it.id); reload(); }) },
    propia && { label: 'Mover a otra lista', icon: 'folder', run: () => pickList('Mover a otra lista', async l => { if (l === ctx.list) return; await surco.listAdd(l, [it.id]); await surco.listRemove(ctx.list, it.id); toast(`Movida a ${l}`); reload(); }) },
    propia && { label: 'Quitar de esta lista', icon: 'x', run: async () => { const antes = [...propia.ids]; await surco.listRemove(ctx.list, it.id); toast(`Quitada de ${ctx.list}`, () => { surco.listSet(ctx.list, { ids: antes }); reload(); }); reload(); } },
    ...(r.it ? ['-', { label: 'Quitar de tu biblioteca', icon: 'trash', rojo: true, run: () => confirmBox(`¿Quitar «${s.song}»?`, 'Sale de todas tus listas y se borra su descarga.', 'Quitar', async () => { await surco.songDelete(it.id); reload(); }) }] : []),
  ], cabDe(s));
}
/** Elegir a mano qué grabación de YouTube es la buena */
function eligeVersion(q) {
  videoSabido(q);
  modal(`<h3>Elige la versión</h3><p class="apagado">${esc(q.song)}${q.artist ? ', de ' + esc(q.artist) : ''}. La que elijas se queda guardada.</p><div class="opts" id="vL"><p class="apagado">Buscando…</p></div>`, async m => {
    const c = $('#vL', m); let l = null; try { l = await surco.versiones(q.song, q.artist, q.secs); } catch {}
    if (!c.isConnected) return; if (!l?.length) { c.innerHTML = `<p class="apagado">${l ? 'No he encontrado otras' : 'No se ha podido buscar. Prueba otra vez'}</p>`; return; }
    c.innerHTML = l.map((v, i) => `<button class="fila red ${v.id === q.video ? 'si' : ''}" data-i="${i}">${cover(`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, v.titulo)}<span class="txt"><b>${esc(v.titulo)}</b><small>${esc([v.secs ? fmt(v.secs) : '', v.oficial ? 'Oficial' : '', String(v.canal || '').replace(/^(Vídeo|Canción) • /, '').split(' • ')[0]].filter(Boolean).join(', '))}</small></span>${v.id === q.video ? `<span class="marca" style="margin:0">${ic('check')}</span>` : ''}</button>`).join('');
    c.onclick = async e => {
      const b = e.target.closest('[data-i]'); if (!b) return; const v = l[+b.dataset.i]; toque(); closeModal(); abiertas.delete(claveDe(q)); q.path = null; if (v.secs) q.secs = v.secs;
      if (q.id && v.secs) surco.metaSet(q.id, { secs: v.secs }); for (const x of P.queue) if (claveDe(x) === claveDe(q)) { x.video = v.id; x.vr = 1; x.path = null; } apuntaVideo(q, v.id);
      toast('Versión cambiada'); if (P.cur && claveDe(P.cur) === claveDe(q)) load(true); else play([q], 0, 'Surco');
    };
  });
}
async function verDisco(s) {
  let id = s.albumId;
  if (!id) { const a = Lyrics.cleanArtist(s.artist), t = Lyrics.cleanTitle(s.song) || s.song, d = await dz(`search?limit=10&q=${encodeURIComponent((a + ' ' + t).trim())}`); id = (d?.data || []).find(x => Lyrics.same(x.title_short || x.title, t) && Lyrics.same(x.artist?.name, a))?.album?.id; }
  if (!id) return toast('No encuentro su disco'); cierraTodo(); router.go('album', id);
}
/** Quita lo que haya por encima de la página */
function cierraTodo() { cierraHoja(); closeModal(); cierraLado(); openNow(false); }

// ============================================================ navegación
const RAICES = ['home', 'search', 'library', 'amigos'];
const PESTANA = { searchQ: 'search', reconoce: 'search', genero: 'search', dzlist: 'search', como: 'search', descubrir: 'search', list: 'library', loose: 'library', all: 'library', descargadas: 'library', carpeta: 'library', mia: 'library', editar: 'library', spotify: 'library', spotifyTodo: 'library', amigo: 'amigos', chat: 'amigos', listaDe: 'amigos', fusion: 'amigos' };
const Pages = {};
const router = {
  stack: [], idx: -1, cur: null, quieta: false, tinte: null,
  go(page, arg) { if (this.cur) this.cur.y = $('#view').scrollTop; this.stack = this.stack.slice(0, this.idx + 1); this.stack.push({ page, arg }); this.idx = this.stack.length - 1; history[this.idx ? 'pushState' : 'replaceState']({ i: this.idx }, ''); this.show(RAICES.includes(page) || this.idx === 0 ? 'cambia' : 'entra'); },
  back() { if (this.idx > 0) { this.mov = 'sale'; history.back(); } },
  show(mov) {
    this.cur = this.stack[this.idx]; const p = this.cur.page;
    $('#back').classList.toggle('hidden', RAICES.includes(p));
    this.tab = RAICES.includes(p) ? p : PESTANA[p] || this.tab;
    $$('.nav').forEach(n => { const on = n.dataset.go === this.tab; n.classList.toggle('on', on); on ? n.setAttribute('aria-current', 'page') : n.removeAttribute('aria-current'); });
    $('#searchBox').classList.toggle('hidden', p !== 'searchQ');
    cierraSel(); this.render(false, mov);
  },
  async render(quieta, mov) {
    const { page, arg } = this.cur, token = this.token = {};
    this.quieta = !!quieta; ttN = 0;
    try {
      const p = (Pages[page] || Pages.home)(arg, token);
      if (p instanceof Promise && !quieta) { const h = HUESO[page]; if (h) this.pinta({ html: h, falta: true }, false, mov), mov = null; }
      ttN = p instanceof Promise ? 100 : ttN; const out = await p; if (token !== this.token) return;
      if (out) this.pinta(out, quieta, mov);
    } catch (e) { console.error(e); if (token === this.token) this.pinta({ html: vacio('fallo', 'Algo ha fallado', esc(e.message || e), '<button class="bt sec" id="otraVez">Probar otra vez</button>'), bind: () => el('otraVez', () => this.render()) }, false); }
    if (!quieta && this.cur.y && token === this.token) { $('#view').scrollTop = this.cur.y; ponTitulo(); }
    calientaVista();
  },
  /** Pone una página en pantalla. Con «quieta» solo cambia lo que sea distinto */
  pinta(out, quieta, mov) {
    const v = $('#view'), t = document.createElement('div'), y = v.scrollTop; t.innerHTML = out.html;
    v.onclick = v.ontouchstart = v.ontouchmove = v.ontouchend = null; $('#chF')?.remove();
    if (quieta) morfa(v, t); else v.replaceChildren(...t.childNodes);
    cabecera(out); raiz.classList.toggle('raizP', !!$('.barra', v)); raiz.classList.toggle('conCampo', !!out.campo || !!out.foto); raiz.classList.toggle('conFoto', !!out.foto); raiz.classList.toggle('conArte', !!$('.partida', v)); raiz.classList.toggle('conLado', !!$('.campo.lado, .campo.red', v)); v.classList.toggle('enInicio', router.cur.page === 'home'); this.tinte = null;
    const k = this.token, pon = x => { if (k === this.token) { this.tinte = x; pintaTinte(); } };
    if (out.tinte instanceof Promise) { let ya = false; out.tinte.then(x => { ya = true; pon(x); }); if (!quieta) setTimeout(() => { if (!ya && k === this.token) pintaTinte(); }, 300); } else pon(out.tinte || null);
    out.bind && out.bind(v); ponSeg(v);
    v.scrollTop = quieta ? y : 0; masFilas(); ponTitulo(); marcaSuena();
    if (mov && !quieto.matches && v.animate) { const x = { entra: 28, sale: -28 }[mov] || 0; v.animate([{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: 'none' }], { duration: x ? 280 : 170, easing: 'cubic-bezier(.2,.85,.25,1)' }); }
  },
};
/** El color de la página: el suyo si lo tiene y, si no, el del disco que suena */
function pintaTinte() { tine(document.body, router.tinte); }

/** En las páginas de dentro la cabecera es fija, y el título aparece al pasar de largo el de la página */
function cabecera(out) {
  const c = $('#cab'), h = $('#view h1'), t = document.createElement('div');
  t.innerHTML = `${out.cab || `<b class="tit rotulo">${esc(out.titulo || h?.textContent || '')}</b>`}${out.der || /id="aPlay"/.test(out.html) ? `<span class="derecha">${/id="aPlay"/.test(out.html) ? `<button class="redondo tp" id="tPlay" aria-label="Reproducir" data-e="play">${pp()}</button>` : ''}${out.der || ''}</span>` : ''}`;
  if (c.innerHTML !== t.innerHTML) c.replaceChildren(...t.childNodes); cabecera.h = h && !out.titulo ? h : null;
  raiz.classList.toggle('chateando', router.cur.page === 'chat');
}
function ponTitulo() { const lim = $('#top').getBoundingClientRect().bottom || 100, pasada = !cabecera.h || !cabecera.h.isConnected || cabecera.h.getBoundingClientRect().bottom < lim + 6; $('#cab .tit')?.classList.toggle('on', pasada); raiz.classList.toggle('pasada', pasada); raiz.classList.toggle('arriba0', $('#view').scrollTop < 6); }
$('#back').onclick = () => router.back();
/** Atrás: si hay algo por encima (una hoja, el reproductor…), se quita eso y no se cambia de página */
addEventListener('popstate', e => {
  const mov = router.mov; router.mov = null;
  if (hojaOn || hayModal() || $('#lado').classList.contains('on') || !$('#now').classList.contains('off')) { if (hojaOn) cierraHoja(); else if (hayModal()) closeModal(); else if ($('#lado').classList.contains('on')) cierraLado(); else openNow(false); return history.pushState({ i: router.idx }, ''); }
  if (e.state && router.stack[e.state.i]) { if (router.cur) router.cur.y = $('#view').scrollTop; router.idx = e.state.i; router.show(e.hasUAVisualTransition ? null : mov); }
});
$('#nav').onclick = e => {
  const b = e.target.closest('.nav'); if (!b) return; toque();
  if (router.cur.page !== b.dataset.go) { router.stack[router.idx + 1] = null; router.go(b.dataset.go); } else $('#view').scrollTo({ top: 0, behavior: 'smooth' });
};
$('#view').addEventListener('scroll', () => { ponTitulo(); masFilas(); calientaVista(); }, { passive: true });
const HUESO = {
  searchQ: huesos.filas(7), artist: `<div class="foto1"></div><div style="height:26px"></div>${huesos.filas(5)}`,
  album: `<div class="campo"><i class="hueso" style="display:block;width:min(41vw,160px);aspect-ratio:1"></i><i class="hueso l" style="display:block;width:70%;height:34px;margin-top:24px"></i></div>${huesos.filas(5)}`,
}; HUESO.artistName = HUESO.artist; HUESO.dzlist = HUESO.album;

// ============================================================ buscador
let qT = null;
$('#q').addEventListener('input', () => {
  clearTimeout(qT); const v = $('#q').value.trim(); $('#qx').classList.toggle('hidden', !v); $('#qOye').classList.toggle('hidden', !!v);
  qT = setTimeout(() => { if (router.cur.page !== 'searchQ') return; router.cur.arg = v; router.render(true); $('#view').scrollTop = 0; if (v) { clearTimeout(busco.t); busco.t = setTimeout(() => busco('q', { song: v }), 1800); } }, v ? 260 : 0);
});
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
$('#qOye').onclick = e => { e.preventDefault(); $('#q').blur(); Oreja.abre(); };
$('#qx').onclick = e => { e.preventDefault(); $('#q').value = ''; $('#q').dispatchEvent(new Event('input')); $('#q').focus(); };

const enMiMusica = q => { const n = norm(q), ps = n.split(' '); return n ? LIB.items.filter(i => { const x = norm(i.song + ' ' + i.artist); return x.includes(n) || ps.every(w => x.includes(w)); }) : []; };
const fichaAlbum = (x, sub) => `<button class="ficha" data-al="${x.id}">${cover(x.cover_medium, x.title)}<b>${esc(x.title)}</b><small>${esc(sub)}</small></button>`;
const fichaArtista = (n, pic, sub = '') => `<button class="ficha red" data-ar="${esc(n)}">${cover(pic, n)}<b>${esc(n)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
const bloque = (t, html, { ir = '', b = '', sub = '' } = {}) => `<section class="bl"><header><div><h2>${t}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${ir ? `<button class="mas1" data-go="${ir}">Ver todo${ic('right')}</button>` : b.replace('<button ', '<button class="mas1" ').replace('</button>', ic('right') + '</button>')}</header>${html}</section>`;
const tira = (h, cls = '') => `<div class="tira ${cls}">${h}</div>`;

let verDe = 0;   // Todo, Canciones, Discos, Artistas
// ---------- qué sale arriba: compiten artista, disco y canción por el nombre y por lo conocidos que son
const FANS = new Map();   // disco → fans
const sinArt = t => t.replace(/^(the|el|la|los|las|a|un|una) (?=.)/, '');
/** Una letra de más, de menos o cambiada */
function casiIgual(a, b) { if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2)); }
/** De 0 a 1,1: cuánto se parece a lo escrito. A medio escribir cuenta casi como entero; si además pones el artista, manda */
function parecido(nq, nombre, de = '') {
  nq = sinArt(nq); const n = sinArt(norm(nombre)), a = norm(de); if (!n || !nq) return 0; if (n === nq) return 1;
  const corto = sinArt(norm(sinCola(nombre))); if (corto && corto === nq) return 0.99; if (n.startsWith(nq)) return 0.86 + 0.12 * nq.length / (corto || n).length; if (corto && nq.startsWith(corto) && nq.length - corto.length < 3) return 0.95;
  const w = nq.split(' '), en = t => w.filter(x => (' ' + t).includes(' ' + x)).length;
  if (a && w.length > 1 && en(n) && en(a) && w.every(x => (' ' + n + ' ' + a).includes(' ' + x)) && en(corto || n) >= Math.min(w.length - 1, (corto || n).split(' ').length)) return 1.1;
  return w.every(x => (' ' + n).includes(' ' + x)) ? 0.55 : casiIgual(nq, corto || n) ? 0.75 : 0;
}
/** «Abbey Road (Remastered 2009)» → «Abbey Road» */
const sinCola = t => String(t || '').replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+-\s+.*(remaster|deluxe|edition|edici|version|mix|anniversary|aniversario|bonus).*$/i, '').trim() || String(t || '');
/** Un disco solo una vez: el normal antes que la reedición o la edición de lujo */
function sinRepes(albums, nq) {
  if (/deluxe|remaster|mix|edition|edicion|anniversary|live/.test(nq)) return albums;
  const m = new Map(), feo = a => /deluxe|mix|anniversary|aniversario|live|edition|edici|expanded|instrumental|karaoke/i.test(a.title.slice(sinCola(a.title).length)) ? 2 : sinCola(a.title) !== a.title ? 1 : 0;
  for (const a of albums) { const k = norm(sinCola(a.title)) + '|' + (a.artist?.id || ''), y = m.get(k); if (!y) m.set(k, a); else if (feo(a) < feo(y)) m.set(k, a); }
  return [...m.values()];
}
async function elMejor(q, nq, songs, artists, albums) {
  const mios = new Set(artistas().map(a => norm(a.n))), c = [], L = Math.log10, pon = (t, x, m, fama, art) => { if (m && (fama > 0.3 || m > 1)) c.push({ t, x, k: t + (x.id || x.song + '|' + x.artist), n: m + fama * 1.3 + (mios.has(norm(art)) ? 0.12 : 0) }); };
  for (const a of artists) pon('ar', a, parecido(nq, a.name), Math.min(1, L((a.nb_fan || 0) + 1) / 7), a.name);
  for (const s of songs) pon('so', s, parecido(nq, s.song, s.artist), Math.min(1, (s.rank || 0) / 1e6) * 0.92, s.artist);
  // de los discos solo se sabe si son conocidos preguntando uno a uno: se pregunta por los cinco que más pintan
  const ds = albums.map(a => [a, parecido(nq, a.title, a.artist?.name)]).filter(x => x[1]).map((x, i) => [...x, x[1] - i * 0.03]).sort((x, y) => y[2] - x[2]).slice(0, 5);   // Deezer ya los trae más o menos por conocidos
  await Promise.race([Promise.all(ds.map(async ([a]) => { if (!FANS.has(a.id)) { const f = (await dz('album/' + a.id).catch(() => null))?.fans; if (f != null) FANS.set(a.id, f); } })), sleep(1200)]);
  for (const [a, m] of ds) pon('al', a, m, Math.min(1, L((FANS.get(a.id) || 0) + 1) / 6.2) * (a.record_type === 'single' ? 0.85 : 1), a.artist?.name);
  c.sort((x, y) => y.n - x.n); let g = c[0] || null;
  // mientras escribes, lo de arriba no va saltando: solo cambia si lo nuevo gana con claridad
  const an = elMejor.antes; if (g && an && nq !== an.q && nq.startsWith(an.q)) { const y = c.find(x => x.k === an.k); if (y && g.n - y.n < 0.08) g = y; }
  elMejor.cancion = g?.t === 'so' ? g.x : null; elMejor.antes = g && { q: nq, k: g.k }; const p = new Map(c.map(x => [x.x, x.n])); return { g, p };
}
Pages.searchQ = async (q, token) => {
  if ($('#q').value.trim() !== q) $('#q').value = q; $('#qx').classList.toggle('hidden', !q); $('#qOye').classList.toggle('hidden', !!q);
  if (!q) { verDe = 0; return recientesBusqueda(); }
  const enc = encodeURIComponent(q), nq = norm(q), mios = enMiMusica(q), listas = LIB.lists.filter(l => norm(l.name).includes(nq)), yt = surco.ytSearch(q);
  // ¿es un género? Entonces manda el género, y lo que se llame así va debajo. Se espera un poco por si se sigue escribiendo
  let gx = navigator.onLine && Genero.entiende(q), gr = null; const gp = gx && sleep(300).then(() => token === router.token ? Genero.trae(gx) : null).catch(() => null);
  const [tr, ar, al] = await Promise.all([dz(`search?limit=40&q=${enc}`), dz(`search/artist?limit=20&q=${enc}`), dz(`search/album?limit=30&q=${enc}`)]);
  if (token !== router.token) return null;
  const songs = (tr?.data || []).map(dzSong), artists = ar?.data || [], albums = (al?.data || []).filter(a => a.record_type !== 'single' || norm(a.title) !== norm(songs[0]?.song || ''));
  const { g: top, p: puntos } = await elMejor(q, nq, songs, artists, albums); if (token !== router.token) return null;
  const topA = top?.t === 'ar' ? top.x : null, otrosA = artists.filter(a => a !== topA).sort((x, y) => (puntos.get(y) || 0) - (puntos.get(x) || 0)), discos = sinRepes(albums, nq).filter(a => !(top?.t === 'al' && norm(sinCola(a.title)) === norm(sinCola(top.x.title)) && a.artist?.id === top.x.artist?.id)); let ys = null;
  const filaA = a => `<button class="fila red" data-ar="${esc(a.name)}">${cover(a.picture_medium, a.name)}<span class="txt"><b>${esc(a.name)}</b>${a.nb_fan ? `<small>${gente(a.nb_fan)} fans</small>` : ''}</span></button>`, filaD = a => `<button class="fila" data-al="${a.id}">${cover(a.cover_medium, a.title)}<span class="txt"><b>${esc(a.title)}</b><small>${!a.record_type || a.record_type === 'album' ? '' : 'Sencillo, '}${esc(a.artist?.name || '')}</small></span></button>`;
  /** La búsqueda de un género */
  const deGenero = () => {
    const toca = i => play(gr.songs.map(s => qFromSong(s)), i, gx.nom, 'gen:' + gx.k), filas = n => trackTable(gr.songs.slice(0, n).map(s => { const y = mia(s); return y ? { it: y } : { s }; }), { play: toca }).html;
    if (gr && verDe === 1) return filas(100); if (gr && verDe === 2) return gr.albums.map(filaD).join(''); if (gr && verDe === 3) return gr.artists.map(filaA).join('');
    const famoso = topA && norm(topA.name) === nq && topA.nb_fan > 3e5 ? filaA(topA) : '';   // si además hay un artista muy conocido que se llama así
    let h = famoso + `<button class="fila mejor" data-genero="1">${cartelDe(gx.nom)}<span class="txt"><b class="rotulo">${esc(gx.nom)}</b><small>${gr ? 'Género, ' + nc(gr.songs.length) : 'Buscando lo más conocido…'}</small></span>${gr ? ic('right') : ''}</button>` + (listas.length ? bloque('En tu biblioteca', listas.slice(0, 2).map(filaLista).join('')) : '');
    if (gr) h += bloque('Canciones', filas(6), { b: '<button data-ver="1">Ver todas</button>' }) + (gr.albums.length ? bloque('Discos', tira(gr.albums.slice(0, 12).map(a => fichaAlbum({ ...a, title: sinCola(a.title) }, a.artist.name)).join('')), { b: '<button data-ver="2">Ver todos</button>' }) : '') + (gr.artists.length ? bloque('Artistas', tira(gr.artists.slice(0, 12).map(a => fichaArtista(a.name, a.picture_medium)).join(''), 'chica'), { b: '<button data-ver="3">Ver todos</button>' }) : '');
    const rows = (mios.length ? mios.slice(0, 2).map(it => ({ it })) : []).concat(songs.filter(s => !mia(s)).slice(0, mios.length ? 2 : 4).map(s => ({ s })));
    return h + (gr && rows.length ? bloque('Con ese nombre', trackTable(rows, { play: i => playRadio(rows[i].s || rows[i].it) }).html) : '');
  };
  const monta = () => {
    ttN = 100; let h = `<div class="filtros">${['Todo', 'Canciones', 'Discos', 'Artistas'].map((t, i) => `<button data-ver="${i}" class="${verDe === i ? 'on' : ''}" aria-pressed="${verDe === i}">${t}</button>`).join('')}</div>`; if (gx) return h + deGenero(); const sin = h.length;
    const deYt = n => { const r = (ys || []).slice(0, n).map(v => ({ s: { song: v.song, artist: v.artist, cover: v.thumb, video: v.id, secs: v.secs } })); return r.length ? bloque('Más versiones', trackTable(r, { play: i => playRadio(r[i].s) }).html, { sub: 'Directos, remezclas y lo que no está en los discos' }) : ''; };
    const mio = (n, m) => { const rows = mios.slice(0, n).map(it => ({ it })); return rows.length || (m && listas.length) ? bloque('En tu biblioteca', (m ? listas.slice(0, 2).map(filaLista).join('') : '') + (rows.length ? trackTable(rows, { play: i => play(mios.map(qFromItem), i, 'Tu biblioteca') }).html : ''), mios.length > n ? { b: '<button data-mias="1">Ver todas</button>' } : {}) : ''; };
    if (verDe === 3) h += [...(topA ? [topA] : []), ...otrosA].map(filaA).join('');
    else if (verDe === 2) h += albums.map(filaD).join('');
    else if (verDe === 1) { const rows = songs.map(s => ({ s })); h += mio(20) + (rows.length ? bloque('En internet', trackTable(rows, { play: i => playRadio(rows[i].s) }).html) : '') + deYt(20); }
    else {
      const x = top?.x; if (x) h += top.t === 'ar' ? `<button class="fila red mejor" data-ar="${esc(x.name)}">${cover(x.picture_medium, x.name)}<span class="txt"><b class="rotulo">${esc(x.name)}</b><small>Artista, ${gente(x.nb_fan || 0)} fans</small></span>${ic('right')}</button>`
        : top.t === 'al' ? `<button class="fila mejor" data-al="${x.id}">${cover(x.cover_medium, x.title)}<span class="txt"><b class="rotulo">${esc(sinCola(x.title))}</b><small>${x.record_type === 'single' ? 'Sencillo' : 'Disco'} de ${esc(x.artist?.name || '')}</small></span>${ic('right')}</button>`
        : `<button class="fila mejor" data-topso="1">${cover(x.cover, x.song)}<span class="txt"><b class="rotulo">${esc(x.song)}</b><small data-k="${esc(claveDe(x))}">Canción de ${esc(partes(x).a)}</small></span>${ic('play')}</button>`;
      h += mio(2, true); const ya = new Set(mios.slice(0, 2).map(i => norm(i.song))), rows = songs.filter(s => s !== (top?.t === 'so' && top.x) && !ya.has(norm(s.song)) && !(mios.length && mia(s))).slice(0, 6).map(s => ({ s })), so = !rows.length ? '' : bloque(mios.length ? 'Más canciones' : 'Canciones', trackTable(rows, { play: i => playRadio(rows[i].s) }).html, songs.length > 6 ? { b: '<button data-ver="1">Ver todas</button>' } : {});
      const di = !discos.length ? '' : bloque(top?.t === 'al' ? 'Más discos' : 'Discos', tira(discos.slice(0, 10).map(a => fichaAlbum(a, a.artist?.name || '')).join('')), { b: '<button data-ver="2">Ver todos</button>' });
      h += top?.t === 'al' ? di + so : so + di;
      if (otrosA.length) h += bloque(topA ? 'Más artistas' : 'Artistas', tira(otrosA.slice(0, 9).map(a => fichaArtista(a.name, a.picture_medium)).join(''), 'chica')); h += deYt(8);
    }
    return h.length > sin ? h : h + (navigator.onLine ? vacio(q, 'Nada con ese nombre', 'Prueba con otras palabras o con el nombre del artista.') : vacio('sinred', 'Sin internet', 'Puedes buscar en lo que ya tienes guardado.'));
  };
  const enlaza = v => { bindCards(v); const o = v.onclick; v.onclick = e => { const b = e.target.closest('[data-ver]'); if (e.target.closest('[data-mias]')) { busca = { n: 'mia', t: q }; return router.go('mia'); } if (e.target.closest('[data-genero]')) { toque(); return gr && router.go('genero', gx.nom); } if (e.target.closest('[data-topso]')) { toque(); return playRadio(top.x); } if (!b) return o(e); toque(); verDe = +b.dataset.ver; router.pinta({ html: monta(), bind: enlaza }, true); v.scrollTop = 0; }; };
  gp && gp.then(r => { if (token !== router.token) return; if (r && r.songs.length > 9) gr = r; else gx = null; router.pinta({ html: monta(), bind: enlaza }, true); });
  yt.then(r => { if (gx) { ys = r; return; } if (r && r.length) { ys = r; if (token === router.token) router.pinta({ html: monta(), bind: enlaza }, true); } });
  return { html: monta(), bind: enlaza };
};

// ---------- Artista
/** El artista de Deezer con ese nombre (si hay varios iguales, el más conocido) */
async function artistaDz(n) { const l = (await dz(`search/artist?limit=8&q=${encodeURIComponent(n)}`))?.data || []; return l.filter(x => norm(x.name) === norm(n)).sort((x, y) => (y.nb_fan || 0) - (x.nb_fan || 0))[0] || l[0]; }
/** Caras de tus artistas: se buscan una vez y se quedan guardadas */
const CARAS = surco.ls.get('caras', {});
async function buscaCaras(ns) {
  if (buscaCaras.va || !navigator.onLine) return; buscaCaras.va = true; let n = 0;
  try { for (const x of ns.filter(x => !(norm(x) in CARAS)).slice(0, 40)) { const a = await artistaDz(x), u = a && norm(a.name) === norm(x) && a.picture_medium; CARAS[norm(x)] = u && !/artist\/\//.test(u) ? u : 0; if (++n % 8 === 0) { surco.ls.set('caras', CARAS); repinta(); } await sleep(60); } if (n) { surco.ls.set('caras', CARAS); repinta(); } } finally { buscaCaras.va = false; }
}
Pages.artistName = async name => {
  const a = await artistaDz(name);
  if (a) { if (router.cur.page === 'artistName') Object.assign(router.cur, { page: 'artist', arg: a.id }); return Pages.artist(a.id); }
  // sin internet: al menos lo que tengas suyo
  const its = LIB.items.filter(i => Lyrics.same(Lyrics.cleanArtist(i.artist), name)), rows = its.map(it => ({ it }));
  return its.length ? { campo: true, tinte: tinteDe(its[0].cover, name), html: `<div class="campo red">${cover(its.find(i => i.cover)?.cover, name)}<h1>${esc(name)}</h1><p class="datos">${nc(its.length)} en tu biblioteca</p></div>${trackTable(rows, { play: i => play(its.map(qFromItem), i, name) }).html}`, bind: bindCards } : { html: vacio(name, `No encuentro a ${name}`, navigator.onLine ? '' : 'Ahora mismo no hay internet.') };
};
async function artistPool(id) {
  const [top, albums] = await Promise.all([dz(`artist/${id}/top?limit=50`), dz(`artist/${id}/albums?limit=30`)]);
  const out = (top?.data || []).map(dzSong), seen = new Set(out.map(s => norm(s.song)));
  for (const al of (albums?.data || []).slice(0, 8)) {
    const t = await dz(`album/${al.id}/tracks?limit=40`);
    for (const x of t?.data || []) { const s = { ...dzSong(x), cover: al.cover_medium }; if (!seen.has(norm(s.song))) { seen.add(norm(s.song)); out.push(s); } }
    if (out.length >= 80) break;
  }
  return out.slice(0, 80);
}
Pages.artist = async id => {
  const [a, top, albums, rel] = await Promise.all([dz(`artist/${id}`), dz(`artist/${id}/top?limit=10`), dz(`artist/${id}/albums?limit=50`), dz(`artist/${id}/related?limit=12`)]);
  if (!a || a.error) return { html: vacio('artista', 'No se ha podido cargar', 'Comprueba la conexión y vuelve a entrar.') };
  busco('ar', { song: a.name, cover: a.picture_medium, id: a.id });
  const songs = (top?.data || []).map(dzSong), als = albums?.data || [], full = als.filter(x => x.record_type === 'album'), singles = als.filter(x => x.record_type !== 'album'), ano = x => String(x.release_date || '').slice(0, 4), src = 'artist:' + id;
  const mine = LIB.items.filter(i => Lyrics.same(Lyrics.cleanArtist(i.artist), a.name)), rows = songs.slice(0, 5).map(s => ({ s })), nuevo = [...als].sort((x, y) => String(y.release_date).localeCompare(String(x.release_date)))[0], foto = a.picture_big || a.picture_medium;
  const an1 = anchoV(), tira1 = reparte(a.name, an1 - 72, an1 > 560 ? 92 : 66, 2), x1 = document.createElement('canvas').getContext('2d'); x1.font = `840 ${tira1.s}px SurcoE`;
  const ancho1 = an1 - 36 - Math.max(...tira1.l.map(l => x1.measureText(l).width)) < 124;   // si al lado del nombre solo cabe un retal de foto, la franja va entera
  let html = `<div class="foto1">${cover(a.picture_xl || foto, a.name)}</div><div class="campo artista"><h1 class="${ancho1 ? 'entera' : ''}" aria-label="${esc(a.name)}" style="font-size:${tira1.s}px">${tira1.l.map(x => `<span>${esc(x)}</span>`).join('')}</h1><p class="datos">${gente(a.nb_fan || 0)} fans${mine.length ? `, ${nc(mine.length)} en tu biblioteca` : ''}</p>${mandos([['arRad', 'radio', 'Radio', false, true]])}</div>`;
  if (rows.length) html += bloque('Lo más escuchado', trackTable(rows, { puesto: true, album: true, play: i => play(songs.map(qFromSong), i, a.name, src) }).html);
  if (nuevo) html += bloque('Lo último', `<button class="grande" data-al="${nuevo.id}">${conDisco(cover(nuevo.cover_medium, nuevo.title))}<span class="txt"><b class="rotulo">${esc(nuevo.title)}</b><small>${nuevo.record_type === 'album' ? 'Disco' : 'Sencillo'} de ${ano(nuevo)}</small></span></button>`);
  if (mine.length) { const m = mine.slice(0, 4).map(it => ({ it })); html += bloque('En tu biblioteca', trackTable(m, { play: i => play(mine.map(qFromItem), i, a.name) }).html, mine.length > 4 ? { b: `<button id="arMias">Las ${mine.length}</button>` } : {}); }
  if (full.length) html += bloque('Discos', full.length > 2 ? estante('ar' + id, full.slice(0, 16).map(x => deDeezer(x, ano(x)))) : tira(full.map(x => fichaAlbum(x, ano(x))).join('')));
  if (singles.length) html += bloque('Sencillos', tira(singles.slice(0, 20).map(x => fichaAlbum(x, ano(x))).join(''), 'chica'));
  if (rel?.data?.length) html += bloque('También te pueden gustar', tira(rel.data.map(x => fichaArtista(x.name, x.picture_medium)).join(''), 'chica'));
  const parecidos = async () => { const p = await Similar.radio(id, 50); if (p.length) play(p.map(qFromSong), 0, 'Parecidos a ' + a.name, null, { radio: true }); };
  return { html, foto: true, der: `<button class="ib" id="arMas" aria-label="Más opciones">${ic('more')}</button>`, tinte: tinteDe(foto, a.name), bind: v => {
    bindCards(v); tineLomos(v); el('arMias', () => { busca = { n: 'mia', t: a.name }; router.go('mia'); }); el('arRad', () => { toast('Poniendo artistas parecidos…'); parecidos(); });
    bindMandos(async () => { toast(`Preparando a ${a.name}…`); return (await artistPool(id)).map(qFromSong); }, a.name, src, () => songs.map(qFromSong));
    el('arMas', e => menu(e, [{ label: 'Buscar discos parecidos', icon: 'disco', run: () => { como.q = a.name; como.r = null; router.go('como', a.name); } }, { label: 'Compartir', icon: 'share', run: () => compartir(a.name, `https://www.deezer.com/artist/${id}`) }], { cv: cover(a.picture_medium, a.name, 'red'), t: a.name }));
  } };
};
function compartir(t, url) { navigator.share ? navigator.share({ title: t, text: t, url }).catch(() => {}) : navigator.clipboard.writeText(`${t} ${url}`).then(() => toast('Enlace copiado')); }

Pages.album = async id => {
  const al = await dz(`album/${id}`);
  if (!al || al.error) return { html: vacio('disco', 'No se ha podido cargar', 'Comprueba la conexión y vuelve a entrar.') };
  const songs = (al.tracks?.data || []).map(x => ({ ...dzSong(x), cover: al.cover_medium, albumId: id })), src = 'album:' + id, qs = () => songs.map(qFromSong), ya = listOf(surco.limpio(al.title))?.album, ano = String(al.release_date || '').slice(0, 4), cv = al.cover_big || al.cover_medium;
  busco('al', { song: al.title, artist: al.artist?.name, cover: al.cover_medium, id: al.id });
  const guarda = async baja => { const n = await surco.listCreate(al.title, true); for (const s of songs) baja ? surco.download({ ...s, list: n }) : surco.cloudAdd(s, n); surco.listSet(n, { cover: al.cover_medium }); await reload(); toast(baja ? 'Descargando el disco' : 'Disco guardado en tu biblioteca'); router.render(true); };
  const total = cSecs(songs);
  return { campo: true, tinte: tinteDe(cv, al.title), der: `<button class="ib" id="alMas" aria-label="Más opciones">${ic('more')}</button>`, html: `<div class="campo">${conDisco(cover(cv, al.title), Arte.etiqueta(al.title, al.artist?.name))}<h1 class="${al.title.length > 22 ? 'largo' : ''}">${esc(al.title)}</h1><p class="datos"><button data-ar="${esc(al.artist?.name)}"><b>${esc(al.artist?.name)}</b></button><br>${{ album: 'Disco', ep: 'EP' }[al.record_type] || 'Sencillo'} de ${ano}${total ? ', ' + larga(total) : ''}</p>${mandos([['alSave', ya ? 'guardada' : 'guardar', ya ? 'Guardado en tu biblioteca' : 'Guardar', ya], ['alDl', 'down', 'Descargar']])}</div>${trackTable(songs.map(s => ({ s })), { num: al.artist?.name || '-', play: i => play(qs(), i, al.title, src) }).html}`,
    bind: v => {
      bindCards(v); bindMandos(qs, al.title, src); el('alSave', () => { toque(); ya ? router.go('list', surco.limpio(al.title)) : guarda(false); }); el('alDl', () => guarda(true));
      el('alMas', e => menu(e, [{ label: 'Añadir a la cola', icon: 'cola', run: () => { addCola(qs()); toast('Disco añadido a la cola'); } }, { label: 'Añadir a una lista', icon: 'alista', run: () => pickList(`Añadir ${al.title}`, async l => { for (const s of songs) surco.cloudAdd(s, l); await reload(); toast(`${nc(songs.length)} en ${l}`); }) }, { label: 'Ver el artista', icon: 'persona', run: () => router.go('artistName', al.artist?.name) }, { label: 'Enviar a un amigo', icon: 'avion', run: () => eligeAmigo(a => mandaSueltas(a, al.title, songs)) }, { label: 'Compartir', icon: 'share', run: () => compartir(`${al.title}, de ${al.artist?.name}`, `https://www.deezer.com/album/${id}`) }], { cv: cover(al.cover_medium, al.title), t: al.title, s: al.artist?.name }));
    } };
};
/** Lo que se hace con una página de música: reproducirla y, en redondo, lo demás ([id, icono, qué hace, marcado]) */
const mandos = (mas = []) => `<div class="mandos"><button class="bt pri" id="aPlay" data-e="play">${pp()}<span>Reproducir</span></button><i></i>${[['aShuf', 'shuffle', 'Aleatorio'], ...mas].map(([id, i, t, on, largo]) => `<button class="cir ${on ? 'on' : ''} ${largo ? 'conT' : ''}" id="${id}" aria-label="${t}">${ic(i)}${largo ? `<span>${t}</span>` : ''}</button>`).join('')}</div>`;
let mandosDe = null;
function bindMandos(qs, label, src, qsPlay) {
  mandosDe = src;
  el('aPlay', async () => { if (P.source === src && P.cur) return toggle(); const q = await (qsPlay || qs)(); if (!q.length) return toast('Está vacía'); play(q, 0, label, src); }); el('tPlay', () => $('#aPlay')?.click());
  el('aShuf', async () => { const q = await qs(); if (!q.length) return toast('Está vacía'); play(q, Math.floor(Math.random() * q.length), label, src, { shuffle: true }); });
  pintaMandos();
}
function pintaMandos() { const b = $('#aPlay'); if (!b) return; const s = P.source === mandosDe && P.cur, on = s && (!audio.paused || cargando); $('#view .campo')?.classList.toggle('girando', !!on && !cargando); b.dataset.e = on ? 'pause' : 'play'; const t = $('#tPlay'); if (t) t.dataset.e = b.dataset.e; b.lastElementChild.textContent = on ? 'Pausa' : s ? 'Seguir' : 'Reproducir'; }

// ============================================================ archivos
const mb = b => b > 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.round(b / 1e6) + ' MB';
function eligeMusica() { const i = $('#fMusica'); i.value = ''; i.click(); }
function eligeDatos() { const i = $('#fDatos'); i.value = ''; i.click(); }
$('#fMusica').onchange = async e => {
  const fs = [...e.target.files]; if (!fs.length) return;
  try {
    const r = await surco.addFiles(fs, (i, n) => toast(`Guardando ${i} de ${n}…`));
    await reload(); toast(`${nc(r.n)} ${r.n === 1 ? 'añadida' : 'añadidas'}${r.mal ? `. ${r.mal} no se podían leer` : ''}`);
  } catch (x) { toast(x.message); }
};
$('#fDatos').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const r = surco.dataImport(JSON.parse(await f.text())); await reload();
    cuenta('Datos importados', `${r.lists} ${r.lists === 1 ? 'lista' : 'listas'} y ${nc(r.added)} ${r.added === 1 ? 'nueva' : 'nuevas'}.${surco.local || surco.srv().hay ? '' : ' Para oír las que no tengas en archivo hará falta el servidor.'}`);
  } catch (x) { toast(x instanceof SyntaxError ? 'Ese archivo no se puede leer' : x.message); }
};
async function comparte(nombre, o) {
  const f = new File([JSON.stringify(o)], nombre, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

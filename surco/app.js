// Surco para el móvil (web) — interfaz. Sale de la de PC (surco-pc/renderer/app.js).
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, f) => `<svg class="i${f ? ' f' : ''}"><use href="#i-${n}"/></svg>`;
const norm = Lyrics.norm;
const fmt = s => { if (!isFinite(s) || s <= 0) return '0:00'; s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const larga = s => { s = Math.round(s / 60); return s < 60 ? s + ' min' : Math.floor(s / 60) + ' h' + (s % 60 ? ' ' + (s % 60) + ' min' : ''); };
const nc = n => n + (n === 1 ? ' canción' : ' canciones');
const sleep = ms => new Promise(r => setTimeout(r, ms));

let LIB = { items: [], lists: [], loose: [], plays: {}, recent: [], recs: {} };
let BY = new Map();
let CFG = { saveMode: 'cloud' };

// ============================================================ utilidades de interfaz

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); }

function cover(url, label, cls = '') {
  const l = esc((label || '?').trim().charAt(0).toUpperCase());
  return url ? `<div class="cv ${cls}" style="background-image:url('${esc(url)}')"></div>` : `<div class="cv ${cls}">${l}</div>`;
}
function mosaic(urls, label, cls = '') {
  const u = urls.filter(Boolean);
  if (u.length >= 4) return `<div class="cv mosaic ${cls}">${u.slice(0, 4).map(x => `<i style="background-image:url('${esc(x)}')"></i>`).join('')}</div>`;
  return cover(u[0], label, cls);
}

/** Portada de una lista o álbum: la tuya, el corazón de Favoritas o las de sus canciones */
function lcv(l, cls = '') {
  if (l.cover) return cover(l.cover, l.name, cls);
  if (l.name === 'Favoritas') return `<div class="cv fav ${cls}">${ic('heart', true)}</div>`;
  return mosaic(l.ids.slice(0, 40).map(i => BY.get(i)?.cover).filter((c, i, a) => c && a.indexOf(c) === i), l.name, cls);
}
/** Color de una portada, oscurecido para poder escribir encima */
const tonos = new Map();
function tono(url) {
  if (!url) return Promise.resolve(null);
  if (!tonos.has(url)) tonos.set(url, new Promise(res => {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.onerror = () => res(null);
    im.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 14; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 14, 14);
        const d = x.getImageData(0, 0, 14, 14).data; let R = 0, G = 0, B = 0, W = 0;
        for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), w = 0.05 + (mx ? (mx - mn) / mx : 0) * (mx / 255); R += d[i] * w; G += d[i + 1] * w; B += d[i + 2] * w; W += w; }
        R /= W; G /= W; B /= W; const l = (0.3 * R + 0.59 * G + 0.11 * B) || 1, k = Math.min(1.1, 58 / l);
        res(`rgb(${[R, G, B].map(v => Math.round(Math.min(150, v * k))).join(',')})`);
      } catch { res(null); }
    };
    im.src = url;
  }));
  return tonos.get(url);
}

function menu(ev, items, cab) {
  ev.preventDefault(); ev.stopPropagation();
  const m = $('#menu');
  m.innerHTML = (cab ? `<div class="mcab">${cab}</div>` : '') + items.map((it, i) => it === '-' ? '<hr>' : `<button data-i="${i}">${it.icon ? ic(it.icon) : ''}<span${it.rojo ? ' class="rojo"' : ''}>${esc(it.label)}${it.nota ? `<small>${esc(it.nota)}</small>` : ''}</span>${it.on ? ic('check') : ''}</button>`).join('');
  m.classList.remove('hidden');
  $('#velo').classList.remove('hidden');
  m.onclick = e => { const b = e.target.closest('button'); if (!b) return; cierraMenu(); items[+b.dataset.i].run(e); };
}
function cierraMenu() { $('#menu').classList.add('hidden'); $('#velo').classList.add('hidden'); }
$('#velo').onclick = cierraMenu;
document.addEventListener('keydown', e => { if (e.key === 'Escape') { cierraMenu(); closeModal(); } });

function modal(html, onMount) {
  const m = $('#modal');
  m.innerHTML = `<div class="box">${html}</div>`;
  m.classList.remove('hidden');
  m.onclick = e => { if (e.target === m) closeModal(); };
  onMount && onMount(m);
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; }

function ask(title, value, ok) {
  modal(`<h3>${esc(title)}</h3><input class="f" id="askIn" value="${esc(value || '')}" spellcheck="false"><div class="row2"><button class="pill" id="askNo">Cancelar</button><button class="pill fill" id="askOk">Aceptar</button></div>`, m => {
    const i = $('#askIn', m); i.focus(); i.select();
    const go = () => { const v = i.value.trim(); if (v) { closeModal(); ok(v); } };
    $('#askOk', m).onclick = go; $('#askNo', m).onclick = closeModal;
    i.onkeydown = e => { if (e.key === 'Enter') go(); };
  });
}

function confirmBox(title, text, okLabel, ok) {
  modal(`<h3>${esc(title)}</h3><div class="muted">${esc(text)}</div><div class="row2"><button class="pill" id="cNo">Cancelar</button><button class="pill fill" id="cOk">${esc(okLabel)}</button></div>`, m => {
    $('#cOk', m).onclick = () => { closeModal(); ok(); }; $('#cNo', m).onclick = closeModal;
  });
}

/** Elegir lista (con «Nueva lista») */
function pickList(title, done) {
  const lists = LIB.lists.filter(l => l.name !== 'Favoritas');
  modal(`<h3>${esc(title)}</h3><div class="opts">
    <button data-new="1">${cover(null, '+')}<span>Nueva lista</span></button>
    <button data-l="Favoritas">${cover(null, '♥')}<span>Favoritas</span></button>
    ${lists.map(l => `<button data-l="${esc(l.name)}">${lcv(l)}<span>${esc(l.name)}<small>${l.album ? 'Álbum · ' : ''}${nc(l.ids.length)}</small></span></button>`).join('')}
  </div>`, m => {
    $('.opts', m).onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.new) ask('Nombre de la lista', '', async n => { const name = await surco.listCreate(n); await reload(); done(name); });
      else { closeModal(); done(b.dataset.l); }
    };
  });
}

// ============================================================ biblioteca

async function reload() {
  LIB = await surco.lib();
  BY = new Map(LIB.items.map(i => [i.id, i]));
  repinta(); pintaAvatar();
  fillCovers();
}

const DE_BIB = ['home', 'library', 'list', 'loose', 'all', 'artistas', 'descargadas', 'carpeta', 'mix', 'perfil', 'stats'];
/** Vuelve a pintar la página si enseña tu biblioteca (y no estás escribiendo en ella) */
function repinta() { const a = document.activeElement; if (router.cur && DE_BIB.includes(router.cur.page) && !(a && a.tagName === 'INPUT' && $('#view').contains(a))) router.render(true); }
const listOf = name => LIB.lists.find(l => l.name === name);
const isFav = id => (listOf('Favoritas')?.ids || []).includes(id);
const itemsOf = ids => ids.map(i => BY.get(i)).filter(Boolean);


// portadas que faltan (archivos propios): se buscan en Deezer poco a poco
let coverBusy = false;
async function fillCovers() {
  if (coverBusy) return; coverBusy = true;
  try {
    const todo = LIB.items.filter(i => !i.cover && !fillCovers.tried.has(i.id)).slice(0, 40);
    for (const it of todo) {
      if (!navigator.onLine) return;
      fillCovers.tried.add(it.id);
      const d = await surco.json(`https://api.deezer.com/search?limit=1&q=${encodeURIComponent((it.artist + ' ' + it.song).trim())}`);
      const t = d && d.data && d.data[0];
      if (t && t.album && t.album.cover_medium && (Lyrics.same(t.title_short || t.title, it.song))) {
        it.cover = t.album.cover_medium;
        await surco.metaSet(it.id, { cover: it.cover, secs: it.secs || t.duration || 0 });
        for (const q of P.queue) if (q.id === it.id) q.cover = it.cover;
        if (P.cur && P.cur.id === it.id) updateNow();
      }
      if (fillCovers.tried.size % 6 === 0) repinta();
      await sleep(150);
    }
    if (todo.length) repinta();
    if (todo.length === 40) { clearTimeout(fillCovers.t); fillCovers.t = setTimeout(fillCovers, 4000); }   // quedan más
  } finally { coverBusy = false; }
}
fillCovers.tried = new Set();

// ============================================================ Deezer

const dz = (path) => surco.json('https://api.deezer.com/' + path);
function dzSong(o) {
  return { song: o.title_short || o.title, artist: o.artist?.name || '', artistId: o.artist?.id, cover: o.album?.cover_medium || o.album?.cover || null, secs: o.duration || 0, album: o.album?.title, albumId: o.album?.id };
}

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
    return (d?.data || []).map(dzSong);
  },
};

// ============================================================ reproductor

const audio = new Audio();
audio.preload = 'auto';
const P = {
  queue: [], order: [], pos: -1, shuffle: false, repeat: 0, label: '', source: null,
  radio: false, radioSeen: new Set(), radioPool: [], radioBusy: false, radioWaiting: false,
  tries: 0, logged: false, loadingKey: null,
  get cur() { return this.pos >= 0 ? this.queue[this.order[this.pos]] : null; },
};

/** Canción para la cola a partir de un elemento de la biblioteca o de un resultado */
function qFromItem(it) {
  return { key: it.id, id: it.id, song: it.song, artist: it.artist, cover: it.cover, path: it.path || null, video: it.video || null, secs: it.secs || 0, cloud: !!it.cloud };
}
function qFromSong(s) {
  return { key: 'dz:' + norm(s.artist) + '|' + norm(s.song) + ':' + Math.random().toString(36).slice(2, 7), song: s.song, artist: s.artist, cover: s.cover, video: s.video || null, secs: s.secs || 0, temp: true, artistId: s.artistId };
}

function play(list, start = 0, label = '', source = null, opts = {}) {
  if (!list.length) return;
  P.queue = list.slice();
  P.order = list.map((_, i) => i);
  P.shuffle = !!opts.shuffle;
  if (P.shuffle) { P.order = shuffled(P.order, start); P.pos = 0; } else P.pos = start;
  P.label = label; P.source = source; fallos = 0;
  P.radio = !!opts.radio; P.radioSeen = new Set(); P.radioPool = []; P.radioWaiting = false;
  load(true);
  renderQueue();
}
function shuffled(order, first) {
  const rest = order.filter(i => i !== first);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return first != null && first >= 0 ? [first, ...rest] : rest;
}

/** iOS solo deja sonar solo a un reproductor que ya haya arrancado con un toque: se «estrena» con un silencio */
const SILENCIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
let estrenado = false;
document.addEventListener('click', () => { if (estrenado) return; estrenado = true; if (!audio.src) { audio.src = SILENCIO; audio.play().catch(() => {}); } }, true);

/** La canción siguiente se deja entera en memoria: con la pantalla bloqueada iOS duerme la web en cuanto
 *  hay silencio, así que al acabar una hay que poder arrancar la otra al instante, sin pedir nada a nadie. */
const Lista = {
  key: null, url: null, vieja: null, haciendo: null,
  pon(key, blob) { if (this.url && this.url !== audio.src) URL.revokeObjectURL(this.url); this.key = key; this.url = URL.createObjectURL(blob); },
  usa(q) { if (this.key !== q.key || !this.url) return null; const u = this.url; this.key = this.url = null; this.suena(u); return u; },
  suena(u) { const v = this.vieja; this.vieja = u; if (v && v !== u) setTimeout(() => URL.revokeObjectURL(v), 5000); },
};
const claveDe = q => norm(q.artist) + '|' + norm(q.song);
const VID = surco.ls.get('vids', {});   // canción → vídeo ya encontrado
function apuntaVideo(q, v) {
  q.video = v; if (!v) return;
  if (q.id) { const it = BY.get(q.id); if (it && it.video !== v) { it.video = v; surco.cloudSetVideo(q.id, v); } }
  const k = claveDe(q); if (VID[k] === v) return; VID[k] = v; const ks = Object.keys(VID); if (ks.length > 2000) for (const x of ks.slice(0, 500)) delete VID[x];
  clearTimeout(apuntaVideo.t); apuntaVideo.t = setTimeout(() => surco.ls.set('vids', VID), 1500);
}
const videoSabido = q => q.video || (q.video = VID[claveDe(q)] || null);
async function videoDe(q) { if (!videoSabido(q)) apuntaVideo(q, await surco.ytFind(q.song, q.artist)); return q.video; }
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
const TIEMPOS = [];   // cuánto han tardado en sonar las últimas (Configuración → Velocidad)
async function srcFor(q) {
  P.modo = null;
  if (q.path) { const b = await surco.blob(q.path).catch(() => null); if (b) { P.modo = 'Guardada'; const u = URL.createObjectURL(b); Lista.suena(u); return u; } }
  const v = videoSabido(q);
  if (v) { const b = await surco.cacheLee(v); if (b) { P.modo = 'Precargada'; const u = URL.createObjectURL(b); Lista.suena(u); return u; } }
  if (!await surco.listo()) return null;
  const r = await abre(q).catch(() => null);
  if (!r) { P.modo = 'Descarga'; return await videoDe(q) ? surco.audioUrl(q.video) : null; }
  if (!r.id) return null;
  P.modo = r.hls ? 'Al vuelo' : 'Del servidor';
  return r.hls ? surco.hlsUrl(r.id) : surco.audioUrl(r.id);
}

/** Lo que hay en pantalla se va dejando listo: el servidor busca y baja, y las primeras ya se traen al móvil */
const Cal = { hechas: new Map(), t: 0, n: 0 };
async function calienta(qs, traer = 3) {
  if (CFG.ahorro || !surco.conectado()) return;
  const ya = Date.now(), lista = qs.filter(q => q && !q.path && !(videoSabido(q) && surco.enCache(q.video)) && !(ya - (Cal.hechas.get(claveDe(q)) || 0) < 20 * 60000)).slice(0, 8);
  if (!lista.length) return;
  lista.forEach(q => Cal.hechas.set(claveDe(q), ya)); if (Cal.hechas.size > 600) Cal.hechas.clear();
  const n = ++Cal.n;
  try {
    const ids = await surco.calentar(lista, true);
    lista.forEach((q, i) => { if (ids[i]) apuntaVideo(q, ids[i]); });
    for (const q of lista.slice(0, traer)) {
      if (n !== Cal.n) return;   // ya estás mirando otra cosa
      if (q.video && !surco.enCache(q.video)) { try { await surco.cacheGuarda(q.video, await surco.baja(q.video)); } catch {} }
    }
  } catch { lista.forEach(q => Cal.hechas.delete(claveDe(q))); }
}
/** Filas que se ven ahora mismo */
function calientaVista() {
  clearTimeout(Cal.t);
  Cal.t = setTimeout(() => {
    const v = $('#view'), h = v.getBoundingClientRect(); if (!$('#now').classList.contains('off')) return;
    calienta($$('.tr[data-i], [data-it]', v).filter(e => { const b = e.getBoundingClientRect(); return b.bottom > h.top && b.top < h.bottom && b.left < h.right; }).map(e => e._q ? e._q() : e.dataset.it && BY.has(e.dataset.it) ? qFromItem(BY.get(e.dataset.it)) : null));
  }, 500);
}
// al poner el dedo (antes de que levantes) ya se va pidiendo
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('.tr[data-i], [data-it]'); if (!el || e.target.closest('button[data-a]') || !surco.conectado()) return;
  const q = el._q ? el._q() : el.dataset.it && BY.has(el.dataset.it) ? qFromItem(BY.get(el.dataset.it)) : null;
  if (q && !q.path && !(videoSabido(q) && surco.enCache(q.video))) abre(q).catch(() => {});
}, { passive: true });
/** Poco a poco, se apunta qué vídeo es cada canción guardada (así solo queda pedir el audio) */
async function buscaVideos() {
  if (CFG.ahorro || document.hidden || !surco.conectado() || (buscaVideos.n = (buscaVideos.n || 0)) > 25) return;
  const f = LIB.items.filter(i => i.cloud && !videoSabido(i) && !buscaVideos.no.has(i.id)).slice(0, 8); if (!f.length) return;
  buscaVideos.n++;
  try { const ids = await surco.calentar(f, false); f.forEach((it, i) => { if (ids[i]) apuntaVideo({ ...it, id: it.id, video: null }, ids[i]); else buscaVideos.no.add(it.id); }); } catch {}
}
buscaVideos.no = new Set(); setInterval(buscaVideos, 12000);

let fallos = 0;
async function load(autoplay) {
  const q = P.cur; if (!q) return;
  cierraEscucha(); P.t0 = performance.now(); guardaCola();
  P.tries = 0; P.logged = false;
  const key = q.key; P.loadingKey = key;
  const ya = Lista.usa(q);
  const deLista = !!ya; P.puesta = null;   // qué canción tiene puesta de verdad el reproductor
  if (deLista) P.modo = 'Precargada';
  if (ya) { P.puesta = key; audio.src = ya; if (autoplay) audio.play().catch(() => {}); }   // sin esperar a nada
  else { audio.pause(); setPlayIcon('loading'); }
  updateNow(); autoArm(); radioTopUp();
  if (!ya) {
    const src = await srcFor(q);
    if (P.loadingKey !== key) return;
    if (!src) {
      const con = surco.conectado();
      toast(con ? 'No se encontró «' + q.song + '» en YouTube' : !surco.srv().hay ? 'Para escuchar sin descargar hace falta el servidor' : 'Sin conexión: solo suenan las descargadas');
      return siguienteTrasFallo();
    }
    P.puesta = key; audio.src = src;
    if (autoplay) audio.play().catch(e => { if (e.name === 'NotAllowedError') setPlayIcon(); });
    // si el arranque rápido se atasca, se pide el archivo normal
    if (P.modo === 'Al vuelo') setTimeout(() => { if (P.puesta === key && P.t0 && P.modo === 'Al vuelo' && audio.currentTime < 0.1 && cargando) { P.modo = 'Del servidor'; audio.src = surco.audioUrl(q.video); audio.play().catch(() => {}); } }, 7000);
  }
  warmNext();
}
/** Pasa a la siguiente que se pueda oír; si ninguna se puede, se para */
function siguienteTrasFallo() {
  const con = surco.conectado();
  if (++fallos > 8 && con) { fallos = 0; return para(); }
  for (let k = P.pos + 1; k < P.order.length; k++) if (con || P.queue[P.order[k]].path) { P.pos = k; load(true); return renderQueue(); }
  para();
}
function para() { audio.pause(); setPlayIcon(); updateTime(); renderQueue(); }

async function warmNext() {
  const n = P.repeat === 2 ? null : P.queue[P.order[P.pos + 1]] || (P.repeat === 1 ? P.queue[P.order[0]] : null);
  if (!n || Lista.key === n.key || Lista.haciendo === n.key) return;
  Lista.haciendo = n.key;
  try {
    let b = n.path ? await surco.blob(n.path) : null;
    if (!b && videoSabido(n)) b = await surco.cacheLee(n.video);
    if (!b) {
      if (!await surco.listo() || !await videoDe(n)) return;
      try { b = await surco.baja(n.video); }
      catch (e) {   // esa versión no va: se busca otra ahora, que todavía hay tiempo
        if (!surco.conectado()) throw e;
        const alt = await surco.ytAlt((n.artist + ' ' + n.song).trim(), n.video); if (!alt) throw e;
        apuntaVideo(n, alt); b = await surco.baja(alt);
      }
    }
    if (Lista.haciendo === n.key) Lista.pon(n.key, b);
    if (!n.path && n.video && !surco.enCache(n.video)) surco.cacheGuarda(n.video, b);
  } catch {} finally { if (Lista.haciendo === n.key) Lista.haciendo = null; }
}

function next(auto) {
  if (!P.queue.length) return;
  if (!auto && P.cur && P.puesta === P.cur.key && !P.logged && audio.currentTime > 2) P.salta = true;
  if (auto && P.repeat === 2) { audio.currentTime = 0; audio.play(); return; }
  if (P.pos + 1 < P.order.length) { P.pos++; load(true); }
  else if (P.radio && P.repeat !== 1) { P.radioWaiting = true; radioTopUp(); }
  else if (P.repeat === 1 || !auto) { P.pos = 0; load(true); }
  else para();
  renderQueue();
}
function prev() {
  if (audio.currentTime > 3 || P.pos === 0) { audio.currentTime = 0; return; }
  P.pos--; load(true); renderQueue();
}
function toggle() { if (!P.cur) return; if (P.puesta !== P.cur.key) { fallos = 0; return load(true); } if (audio.paused) audio.play(); else audio.pause(); }
function seek(t) { if (isFinite(t)) audio.currentTime = t; }

audio.addEventListener('play', () => setPlayIcon());
audio.addEventListener('pause', () => setPlayIcon());
audio.addEventListener('playing', () => {
  if (audio.src === SILENCIO) return;
  fallos = 0; setPlayIcon(); posicion();
  if (P.t0 && P.cur) { TIEMPOS.unshift([P.cur.song, P.modo || '', Math.round(performance.now() - P.t0)]); TIEMPOS.length = Math.min(TIEMPOS.length, 12); P.t0 = 0; }
});
audio.addEventListener('seeked', () => posicion());
audio.addEventListener('waiting', () => setPlayIcon('loading'));
audio.addEventListener('ended', () => { if (P.cur && P.puesta === P.cur.key) next(true); });
audio.addEventListener('loadedmetadata', () => {
  if (P.sigue && P.cur && P.puesta === P.cur.key) { if (P.sigue < audio.duration - 5) audio.currentTime = P.sigue; } P.sigue = 0;
  const q = P.cur;
  if (q && q.id && P.puesta === q.key && isFinite(audio.duration) && audio.duration > 1 && !q.secs) { q.secs = audio.duration; surco.metaSet(q.id, { secs: Math.round(audio.duration) }); }
});
/** Al dejar una canción se apunta cuánto se ha oído y si se ha saltado */
const Esc = { id: null, ms: 0, t: null, antes: null, cuando: 0 };
function cierraEscucha() { if (Esc.id && (Esc.ms > 1000 || P.salta)) surco.oido(Esc.id, Esc.ms, P.salta); P.salta = false; Esc.id = null; Esc.ms = 0; Esc.t = null; }
document.addEventListener('visibilitychange', () => { if (document.hidden && Esc.ms > 5000) { surco.oido(Esc.id, Esc.ms); Esc.ms = 0; } guardaCola(); });
audio.addEventListener('timeupdate', () => {
  if (P.cur && P.puesta === P.cur.key && !audio.paused) {
    const t = audio.currentTime, d = t - (Esc.t ?? t); if (Esc.id !== (P.cur.id || null)) { Esc.id = P.cur.id || null; Esc.ms = 0; } else if (d > 0 && d < 3) Esc.ms += d * 1000; Esc.t = t;
  }
  if (cargando && !audio.paused && audio.src !== SILENCIO && audio.readyState > 2) setPlayIcon();
  updateTime();
  const q = P.cur;
  if (q && !P.logged && audio.currentTime > 30) { P.logged = true; surco.playLog(q.id || q.key, Date.now() - Esc.cuando < 20 * 60000 ? Esc.antes : null); Esc.antes = q.id || null; Esc.cuando = Date.now(); if (!q.path && q.video && !CFG.ahorro && !surco.enCache(q.video)) surco.baja(q.video).then(b => surco.cacheGuarda(q.video, b)).catch(() => {}); }
  if (P.cur && !Lista.key && !Lista.haciendo && Math.floor(audio.currentTime) % 20 === 10) warmNext();
});
audio.addEventListener('error', async () => {
  const q = P.cur; if (!q || !audio.src || audio.src === SILENCIO) return;
  const key = q.key, t = audio.currentTime;
  P.tries++;
  if (q.path || P.tries > 3) { toast('No se pudo reproducir «' + q.song + '»'); return siguienteTrasFallo(); }
  setPlayIcon('loading');
  abiertas.delete(claveDe(q));
  if (!surco.conectado() || !await surco.listo()) { await surco.conecta(); }
  else if (P.modo !== 'Al vuelo') { const alt = await surco.ytAlt((q.artist + ' ' + q.song).trim(), q.video); if (alt) apuntaVideo(q, alt); }
  if (P.loadingKey !== key) return;
  if (!await surco.listo()) { toast('Se ha perdido la conexión'); return siguienteTrasFallo(); }
  if (!q.video) return siguienteTrasFallo();
  P.modo = 'Del servidor'; audio.src = surco.audioUrl(q.video) + '&r=' + P.tries;
  audio.play().then(() => { if (t > 1) audio.currentTime = t; }).catch(() => {});
});
/** Barra de tiempo de la pantalla bloqueada */
function posicion() { try { if (isFinite(audio.duration) && audio.duration > 0) navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: 1 }); } catch {} }

let cargando = false;
function setPlayIcon(state) {
  cargando = state === 'loading';
  const h = state === 'loading' ? `<svg class="i loading" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" stroke-dasharray="30 60"/></svg>` : audio.paused ? ic('play', true) : ic('pause', true);
  $('#bPlay').innerHTML = h; $('#mPlay').innerHTML = h;
  $('#vinyl').classList.toggle('on', !audio.paused);
  $('#arm').classList.toggle('on', !audio.paused);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = audio.paused && state !== 'loading' ? 'paused' : 'playing';
}

function updateNow() {
  const q = P.cur;
  if (!q) { document.documentElement.classList.remove('sonando'); return; }
  document.documentElement.classList.add('sonando');
  $('#np').innerHTML = `${cover(q.cover, q.song)}<div><b>${esc(q.song)}</b><small>${esc(q.artist || 'Desconocido')}</small></div>`;
  const fav = q.id && isFav(q.id), f = $('#npFav');
  $('#npAdd').classList.toggle('hidden', !!q.temp); $('#npAdd').onclick = () => pickList('Añadir a…', async l => { await surco.listAdd(l, [q.id]); toast(`Añadida a «${l}»`); reload(); });
  const key = q.key; tono(q.cover).then(c => { if (P.cur && P.cur.key === key) document.documentElement.style.setProperty('--tono', c || '#26282B'); });
  f.innerHTML = q.temp ? ic('plus') : ic('heart', fav); f.classList.toggle('on', !!fav);
  f.onclick = () => {
    if (q.temp) return saveSong(q);
    (fav ? surco.listRemove('Favoritas', q.id) : surco.listAdd('Favoritas', [q.id]));
    reload().then(updateNow);
  };
  $('#vinylLbl').style.backgroundImage = q.cover ? `url('${q.cover}')` : '';
  $('#nowTitle').textContent = q.song;
  $('#nowArtist').innerHTML = artistLinks(q.artist);
  $('#nowFrom').textContent = P.label || 'Surco';
  document.title = q.song + ' · ' + (q.artist || 'Surco');
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: q.song, artist: q.artist, album: P.label, artwork: q.cover ? [{ src: q.cover.replace(/\/250x250-/, '/500x500-'), sizes: '500x500' }] : [] });
  }
  $$('.tr').forEach(r => r.classList.toggle('playing', r.dataset.key === q.key || (q.id && r.dataset.id === q.id)));
  Now.songChanged();
}
function artistLinks(a) {
  const names = String(a || '').split(/\s*(?:,|&| x | feat\.? | ft\.? )\s*/).filter(Boolean);
  return names.map(n => `<a data-artist="${esc(n)}">${esc(n)}</a>`).join(', ');
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-artist]');
  if (a) { e.stopPropagation(); openNow(false); router.go('artistName', a.dataset.artist); }
});

let arrastra = false;
function updateTime() {
  if (arrastra) return;
  const mia = P.cur && P.puesta === P.cur.key, d = mia ? audio.duration : NaN, t = mia ? audio.currentTime : 0;
  $('#tNow').textContent = fmt(t);
  $('#tDur').textContent = '-' + fmt(Math.max(0, (isFinite(d) ? d : (P.cur?.secs || 0)) - t));
  $('#nowN').textContent = P.order.length > 1 ? `${P.pos + 1} de ${P.order.length}` : '';
  const f = isFinite(d) && d > 0 ? t / d : 0;
  $('#seek .fl').style.width = (f * 100) + '%';
  $('#seek .kn').style.left = (f * 100) + '%';
  $('#mFl').style.width = (f * 100) + '%';
}

/** Barra de tiempo: se arrastra con el dedo y salta al soltar */
(() => {
  const el = $('#seek'); let f = null;
  const mira = e => { const r = el.getBoundingClientRect(); f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); $('.fl', el).style.width = $('.kn', el).style.left = f * 100 + '%'; if (isFinite(audio.duration)) $('#tNow').textContent = fmt(f * audio.duration); };
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); arrastra = true; mira(e); });
  el.addEventListener('pointermove', e => { if (arrastra) mira(e); });
  el.addEventListener('pointerup', () => { arrastra = false; if (f != null && isFinite(audio.duration)) seek(f * audio.duration); });
  el.addEventListener('pointercancel', () => { arrastra = false; });
})();
$('#mPlay').onclick = e => { e.stopPropagation(); toggle(); };
$('#mNext').onclick = e => { e.stopPropagation(); next(false); };
$('#np').onclick = () => openNow(true);

$('#bPlay').onclick = toggle;
$('#bNext').onclick = () => next(false);
$('#bPrev').onclick = prev;
$('#bShuffle').onclick = () => {
  if (!P.queue.length) { P.shuffle = !P.shuffle; return paintModes(); }
  P.shuffle = !P.shuffle;
  const curIdx = P.order[P.pos];
  if (P.shuffle) { P.order = shuffled(P.queue.map((_, i) => i), curIdx); P.pos = 0; }
  else { P.order = P.queue.map((_, i) => i); P.pos = curIdx; }
  paintModes(); renderQueue(); warmNext();
};
$('#bRepeat').onclick = () => { P.repeat = (P.repeat + 1) % 3; paintModes(); warmNext(); };
function paintModes() {
  $('#bShuffle').classList.toggle('on', P.shuffle);
  $('#bRepeat').classList.toggle('on', P.repeat > 0);
  $('#bRepeat small').textContent = P.repeat === 2 ? '1' : '';
}
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', () => audio.play());
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  navigator.mediaSession.setActionHandler('nexttrack', () => next(false));
  navigator.mediaSession.setActionHandler('previoustrack', prev);
  try { navigator.mediaSession.setActionHandler('seekto', d => seek(d.seekTime)); } catch {}
}
document.addEventListener('keydown', e => {
  if (e.target.closest('input')) return;
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  else if (e.ctrlKey && e.key === 'ArrowRight') next(false);
  else if (e.ctrlKey && e.key === 'ArrowLeft') prev();
  else if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); router.go('search'); }
});

// radio: al acabar la última, una parecida (de la radio de Deezer del artista que buscaste)
async function radioTopUp() {
  if (!P.radio || P.radioBusy || P.pos < P.order.length - 1) return;
  const q = P.cur; if (!q) return;
  P.radioBusy = true;
  try {
    P.radioSeen.add(norm(q.song));
    if (!P.radioPool.length) P.radioPool = await Similar.radio(await Similar.artistId(q.artist, q.song), 50);
    let ok = P.radioPool.filter(s => !P.radioSeen.has(norm(s.song)));
    if (!ok.length) { P.radioPool = await Similar.radio(await Similar.artistId(q.artist, q.song), 50); ok = P.radioPool.filter(s => !P.radioSeen.has(norm(s.song))); }
    const s = ok.slice(0, 12)[Math.floor(Math.random() * Math.min(12, ok.length))];
    if (!s) { if (P.radioWaiting) setTimeout(() => { P.radioBusy = false; radioTopUp(); }, 3000); return; }
    P.radioPool = P.radioPool.filter(x => x !== s);
    P.radioSeen.add(norm(s.song));
    P.queue.push(qFromSong(s)); P.order.push(P.queue.length - 1);
    renderQueue();
    if (P.radioWaiting) { P.radioWaiting = false; P.pos++; load(true); }
    else warmNext();
  } finally { P.radioBusy = false; }
}

/** Al llegar a la última de una lista (sin «repetir»): luego vendrán parecidas a las de esa lista */
async function autoArm() {
  if (P.radio || P.repeat !== 0 || !P.order.length || P.pos < P.order.length - 1) return;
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
function playRadio(s) { play([qFromSong(s)], 0, 'Radio de «' + s.song + '»', null, { radio: true }); }

// la cola se guarda para seguir donde estabas al volver a abrir
function guardaCola() {
  if (!P.cur) return;
  const d = Math.max(0, P.pos - 20), o = P.order.slice(d, d + 200);
  surco.ls.set('cola', { q: o.map(i => { const { song, artist, cover, video, secs, id, temp } = P.queue[i]; return { song, artist, cover, video, secs, id, temp }; }), pos: P.pos - d, t: P.puesta === P.cur.key ? audio.currentTime : 0, label: P.label, source: P.source, radio: P.radio, repeat: P.repeat });
}
function recuperaCola() {
  const c = surco.ls.get('cola', null); if (!c || !c.q || !c.q[c.pos]) return;
  P.queue = c.q.map(x => x.id && BY.has(x.id) ? qFromItem(BY.get(x.id)) : { ...qFromSong(x) }); P.order = P.queue.map((_, i) => i);
  P.pos = c.pos; P.label = c.label; P.source = c.source; P.radio = !!c.radio; P.repeat = c.repeat || 0; P.sigue = c.t || 0;
  updateNow(); updateTime(); paintModes(); if (P.cur) calienta([P.cur], 1);
}
setInterval(() => { if (!audio.paused) guardaCola(); }, 15000);

// cola
function renderQueue() {
  const el = $('#qList');
  if ($('#queue').classList.contains('hidden')) return;
  const cur = P.cur;
  const up = P.order.slice(P.pos + 1).map(i => P.queue[i]);
  el.innerHTML = (up.length ? `<button class="pill" id="qVacia">Vaciar la cola</button>` : '') + (cur ? `<div class="lab">Sonando</div>${qi(cur, true, P.pos)}` : '<div class="empty">No hay nada sonando</div>')
    + (up.length ? `<div class="lab">A continuación${P.label ? ' · ' + esc(P.label) : ''}</div><div id="qUp">` + up.slice(0, 200).map((q, k) => qi(q, false, P.pos + 1 + k)).join('') + '</div>' : '')
    + (P.radio ? `<div class="lab">${ic('radio')} Radio: se irán añadiendo parecidas</div>` : '');
  if ($('#qUp')) ordenable($('#qUp'), (a, b) => { const [x] = P.order.splice(P.pos + 1 + a, 1); P.order.splice(P.pos + 1 + b, 0, x); renderQueue(); warmNext(); });
  function qi(q, c, p) { return `<div class="qi ${c ? 'cur' : ''}" data-p="${p}">${cover(q.cover, q.song)}<div><b>${esc(q.song)}</b><small>${esc(q.artist)}</small></div>${c ? '' : `<button class="ibtn" data-qx="${p}" aria-label="Quitar">${ic('x')}</button><span class="asa">${ic('asa')}</span>`}</div>`; }
}
/** Reordenar arrastrando por el asa */
function ordenable(caja, fin) {
  caja.querySelectorAll('.asa').forEach(a => a.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); a.setPointerCapture(e.pointerId);
    const el = a.closest('.qi, .or'), hs = [...caja.children], i0 = hs.indexOf(el), h = el.offsetHeight; let i1 = i0; const y0 = e.clientY, sc = caja.closest('.qs, #view, .opts'), s0 = sc ? sc.scrollTop : 0;
    el.classList.add('mueve');
    const mueve = ev => {
      if (sc) { const r = sc.getBoundingClientRect(); if (ev.clientY < r.top + 60) sc.scrollTop -= 8; else if (ev.clientY > r.bottom - 60) sc.scrollTop += 8; }
      const dy = ev.clientY - y0 + (sc ? sc.scrollTop - s0 : 0); el.style.transform = `translateY(${dy}px)`;
      i1 = Math.max(0, Math.min(hs.length - 1, i0 + Math.round(dy / h)));
      hs.forEach((x, i) => { if (x !== el) x.style.transform = i > i0 && i <= i1 ? `translateY(${-h}px)` : i < i0 && i >= i1 ? `translateY(${h}px)` : ''; });
    };
    const suelta = () => { a.removeEventListener('pointermove', mueve); el.classList.remove('mueve'); hs.forEach(x => { x.style.transform = ''; }); if (i1 !== i0) fin(i0, i1); };
    a.addEventListener('pointermove', mueve); a.addEventListener('pointerup', suelta, { once: true }); a.addEventListener('pointercancel', () => { i1 = i0; suelta(); }, { once: true });
  }));
}
$('#qList').addEventListener('click', e => {
  if (e.target.closest('#qVacia')) { P.order = P.order.slice(0, P.pos + 1); P.radio = false; return renderQueue(); }
  if (e.target.closest('.asa')) return;
  const x = e.target.closest('[data-qx]'); if (x) { P.order.splice(+x.dataset.qx, 1); warmNext(); return renderQueue(); }
 const r = e.target.closest('.qi'); if (!r) return; P.pos = +r.dataset.p; fallos = 0; load(true); renderQueue(); });
$('#bQueue').onclick = () => { $('#queue').classList.toggle('hidden'); renderQueue(); };
$('#qClose').onclick = () => $('#bQueue').click();
/** Al final de la cola (en aleatorio, repartidas) */
function addCola(qs) {
  if (!P.queue.length) return play(qs, 0, 'Tu cola');
  for (const q of qs) { P.queue.push(q); P.order.splice(P.shuffle ? P.pos + 1 + Math.floor(Math.random() * (P.order.length - P.pos)) : P.order.length, 0, P.queue.length - 1); }
  renderQueue(); warmNext();
}

// ============================================================ guardar / descargar

async function saveSong(s, list) {
  const go = async l => {
    const o = { song: s.song, artist: s.artist, cover: s.cover, video: s.video || null, secs: s.secs || 0, list: l };
    if (CFG.saveMode !== 'download') { const ok = await surco.cloudAdd(o, l); toast(ok ? `Guardada en «${l}»` : `Ya estaba en «${l}»`); await reload(); }
    else { surco.download(o); toast(`Descargando «${s.song}» en «${l}»`); }
  };
  if (list) go(list); else pickList(`Guardar «${s.song}» en…`, go);
}
function downloadCloud(it) {
  surco.download({ song: it.song, artist: it.artist, cover: it.cover, video: it.video, secs: it.secs, list: it.list, cloudId: it.id });
  toast(`Descargando «${it.song}»`);
}

let JOBS = [];
surco.on('dl:jobs', j => {
  JOBS = j;
  if (router.cur?.page === 'downloads' && $('#dJ')) $('#dJ').innerHTML = trabajos();
  pintaAvatar();
});
let rT = null;
surco.on('lib:changed', () => { clearTimeout(rT); rT = setTimeout(reload, 120); });

// ============================================================ filas de canciones

/** Tabla de canciones. rows: [{it (biblioteca) | s (Deezer)}]; ctx: {list, label, source, play(i)} */
let ttN = 0;
function trackTable(rows, ctx) {
  const showList = !!ctx.showList;
  const uid = 'tt' + (++ttN);
  const html = `<div class="tracks" id="${uid}">
    <div class="tr head ${showList ? '' : 'nolist'}"><span class="n">#</span><span>Título</span>${showList ? '<span>Lista</span>' : ''}<span class="dur">Duración</span><span></span></div>
    ${rows.map((r, i) => {
      const it = r.it, s = r.s || it;
      const key = it ? it.id : 'dz' + i;
      const playing = P.cur && ((it && P.cur.id === it.id) || (!it && P.cur.song === s.song && P.cur.artist === s.artist));
      return `<div class="tr ${showList ? '' : 'nolist'} ${playing ? 'playing' : ''} ${ctx.sel ? 'elige ' + (ctx.sel.has(it.id) ? 'si' : '') : ''}" data-i="${i}" data-id="${esc(it ? it.id : '')}" data-key="${esc(key)}">
        <span class="n">${i + 1}</span>${ctx.sel ? `<i class="marca">${ic('check')}</i>` : ''}
        <span class="tt">${cover(s.cover, s.song)}<div><b>${esc(s.song)}</b><small>${r.nueva ? '<i class="nva">Nueva</i>' : ''}${it && it.local ? `<i class="baj">${ic('down')}</i>` : ''}${esc(s.artist || 'Desconocido')}</small></div></span>
        ${showList ? `<span class="col">${esc(it ? (it.list || 'Sin lista') : (s.album || ''))}</span>` : ''}
        <span class="dur">${s.secs ? fmt(s.secs) : ''}</span>
        <span class="acts">
          ${it ? '' : `<button data-a="save" title="Guardar">${ic('plus')}</button>`}
          <button data-a="more" title="Más">${ic('more')}</button>
        </span></div>`;
    }).join('')}</div>`;
  const bind = root => {
    const box = root.id === uid ? root : root.querySelector('#' + uid);
    if (!box) return;
    $$('.tr[data-i]', box).forEach(row => {
      const i = +row.dataset.i, r = rows[i], it = r.it, s = r.s || it;
      row._q = () => it ? qFromItem(it) : { song: s.song, artist: s.artist, video: s.video || null };
      let largo = 0, tl = 0;
      if (ctx.onLong) {
        row.addEventListener('touchstart', () => { largo = 0; tl = setTimeout(() => { largo = Date.now(); ctx.onLong(it, i); }, 480); }, { passive: true });
        for (const ev of ['touchmove', 'touchend', 'touchcancel']) row.addEventListener(ev, () => clearTimeout(tl), { passive: true });
      }
      row.onclick = e => { if (e.target.closest('button,a') || Date.now() - largo < 900) return; if (ctx.sel) return ctx.elige(it, row); if (!it) busco('s', s); ctx.play(i); };
      $$('button[data-a]', row).forEach(b => b.onclick = async e => {
        e.stopPropagation();
        const a = b.dataset.a;
        if (a === 'fav') { await (isFav(it.id) ? surco.listRemove('Favoritas', it.id) : surco.listAdd('Favoritas', [it.id])); await reload(); }
        else if (a === 'save') saveSong(s);
        else if (a === 'dl') downloadCloud(it);
        else if (a === 'more') songMenu(e, r, ctx);
      });
    });
  };
  return { html, bind };
}

function songMenu(e, r, ctx) {
  const it = r.it, s = r.s || it;
  const items = [
    { label: 'Reproducir', icon: 'play', run: () => ctx.play(rowsIndex(ctx, r)) },
    { label: 'Poner a continuación', icon: 'queue', run: () => { addNext(it ? qFromItem(it) : qFromSong(s)); toast('Sonará a continuación'); } },
    { label: 'Añadir a la cola', icon: 'plus', run: () => { addCola([it ? qFromItem(it) : qFromSong(s)]); toast('Añadida a la cola'); } },
    { label: 'Enviar a un amigo', icon: 'mensaje', run: () => mandaCancion({ ...s, cover: s.cover, video: it?.video || s.video }) },
    { label: 'Radio de esta canción', icon: 'radio', run: () => playRadio({ song: s.song, artist: s.artist, cover: s.cover, video: it?.video || s.video }) },
    '-',
  ];
  if (it) {
    items.push({ label: 'Añadir a otra lista', icon: 'plus', run: () => pickList('Añadir a…', async l => { await surco.listAdd(l, [it.id]); toast(`Añadida a «${l}»`); reload(); }) });
    if (ctx.list) items.push({ label: 'Mover a otra lista', icon: 'folder', run: () => pickList('Mover a…', async l => { if (l === ctx.list) return; await surco.listAdd(l, [it.id]); await surco.listRemove(ctx.list, it.id); toast(`Movida a «${l}»`); reload(); }) });
    for (const l of LIB.lists) if (l.name !== ctx.list && l.ids.includes(it.id) && l.name !== 'Favoritas') { items.push({ label: `Ir a «${l.name}»`, icon: 'lib', run: () => { openNow(false); router.go('list', l.name); } }); break; }
    if (ctx.list) items.push({ label: 'Quitar de esta lista', icon: 'x', run: async () => { await surco.listRemove(ctx.list, it.id); reload(); } });
    if (it.cloud) items.push({ label: 'Descargar', icon: 'down', run: () => downloadCloud(it) });
    if (it.path) items.push({ label: 'Quitar la descarga', icon: 'cloud', run: () => confirmBox('¿Quitar la descarga?', 'La canción sigue en tus listas, pero para oírla hará falta internet. Si era un archivo tuyo, se buscará en YouTube.', 'Quitar', async () => { await surco.fileDelete(it.id); reload(); }) });
    items.push({ label: isFav(it.id) ? 'Quitar de Favoritas' : 'Añadir a Favoritas', icon: 'heart', run: () => { isFav(it.id) ? surco.listRemove('Favoritas', it.id) : surco.listAdd('Favoritas', [it.id]); reload(); } });
    items.push({ label: 'Ir al artista', icon: 'search', run: () => { openNow(false); router.go('artistName', s.artist.split(',')[0]); } });
    items.push('-', { label: 'Borrar de Surco', icon: 'trash', rojo: true, run: () => confirmBox('¿Borrar «' + s.song + '»?', 'Se quita de todas tus listas y se borra su descarga.', 'Borrar', async () => { await surco.songDelete(it.id); reload(); }) });
  } else {
    items.push({ label: 'Guardar en una lista', icon: 'plus', run: () => saveSong(s) });
    items.push({ label: 'Ir al artista', icon: 'search', run: () => { openNow(false); router.go('artistName', s.artist.split(',')[0]); } });
  }
  menu(e, items, `${cover(s.cover, s.song)}<div><b>${esc(s.song)}</b><small>${esc(s.artist || 'Desconocido')}</small></div>`);
}
function rowsIndex(ctx, r) { return ctx.rows ? ctx.rows.indexOf(r) : 0; }
function addNext(q) {
  if (!P.queue.length) return play([q], 0, 'Surco');
  P.queue.push(q); P.order.splice(P.pos + 1, 0, P.queue.length - 1); renderQueue(); warmNext();
}

function playList(name, shuffle) {
  const l = listOf(name); if (!l || !l.ids.length) return;
  const qs = itemsOf(l.ids).map(qFromItem);
  play(qs, shuffle ? Math.floor(Math.random() * qs.length) : 0, name, 'list:' + name, { shuffle });
}

// ============================================================ navegación

const router = {
  stack: [], idx: -1, cur: null,
  go(page, arg) { this.stack = this.stack.slice(0, this.idx + 1); this.stack.push({ page, arg }); this.idx = this.stack.length - 1; history[this.idx ? 'pushState' : 'replaceState']({ i: this.idx }, ''); this.show(); },
  back() { if (this.idx > 0) history.back(); },
  show() {
    this.cur = this.stack[this.idx];
    $('#back').classList.toggle('hidden', ['home', 'search', 'library'].includes(this.cur.page));
    const de = { home: 'home', search: 'search', searchQ: 'search', dzlist: 'search', como: 'search', parecidos: 'search', library: 'library', list: 'library', loose: 'library', all: 'library', artistas: 'library', descargadas: 'library', carpeta: 'library', mia: 'library', editar: 'library', spotify: 'library', spotifyTodo: 'library' }[this.cur.page];
    if (de) this.tab = de;
    $$('.nav').forEach(n => n.classList.toggle('on', n.dataset.go === this.tab));
    $('#searchBox').classList.toggle('hidden', this.cur.page !== 'searchQ');
    this.render();
    },
  async render(keepScroll) {
    const v = $('#view'), y = v.scrollTop;
    const { page, arg } = this.cur;
    const token = this.token = {};
    if (!keepScroll) cierraSel();
    try {
      const p = (Pages[page] || Pages.home)(arg, token);
      if (p instanceof Promise && !keepScroll) setTimeout(() => { if (token === this.token && !token.ok) { v.onclick = null; v.innerHTML = '<div class="empty">Cargando…</div>'; v.scrollTop = 0; } }, 180);
      const out = await p; token.ok = true;
      if (token !== this.token) return;
      if (out) { v.onclick = null; v.oncontextmenu = null; $('#chF')?.remove(); v.innerHTML = out.html; out.bind && out.bind(v); cabecera(v, page); }
    } catch (e) { console.error(e); v.innerHTML = `<div class="empty"><b>Algo ha fallado</b>${esc(e.message || e)}</div>`; }
    if (keepScroll) v.scrollTop = y; else v.scrollTop = 0;
    calientaVista();
  },
};
/** La cabecera va fuera de lo que se desplaza: así iOS no la difumina y el título aparece al bajar */
function cabecera(v, page) {
  const c = $('#cab'), b = $('.barra', v), h = $('h1', v); c.replaceChildren(); cabecera.h = null;
  if (b) { c.append(b); b.querySelectorAll('[data-go]').forEach(x => { x.onclick = () => router.go(x.dataset.go); }); }
  else if (h && page !== 'searchQ') { const t = document.createElement('b'); t.className = 'tit'; t.textContent = h.textContent; c.append(t); cabecera.h = h; }
  document.documentElement.classList.toggle('chateando', page === 'chat'); ponTitulo();
}
function ponTitulo() { const t = $('#cab .tit'); if (t) t.classList.toggle('on', cabecera.h.classList.contains('oculto') || cabecera.h.getBoundingClientRect().bottom < $('#view').getBoundingClientRect().top + 4); }
$('#back').onclick = () => router.back();
addEventListener('popstate', e => { cierraLado(); if (!$('#now').classList.contains('off')) openNow(false); if (e.state && router.stack[e.state.i]) { router.idx = e.state.i; router.show(); } });
$('#nav').onclick = e => { const b = e.target.closest('.nav'); if (!b) return; if (b.dataset.go === 'crear') return crear(e); openNow(false); if (router.cur.page !== b.dataset.go) router.go(b.dataset.go); else $('#view').scrollTo({ top: 0, behavior: 'smooth' }); };
$('#view').addEventListener('scroll', () => { ponTitulo(); calientaVista(); }, { passive: true });
let qT = null;
$('#q').addEventListener('input', () => {
  clearTimeout(qT);
  const v = $('#q').value.trim();
  qT = setTimeout(() => { if (router.cur.page !== 'searchQ') return; router.stack[router.idx].arg = v; router.render(); if (v) { clearTimeout(busco.t); busco.t = setTimeout(() => busco('q', { song: v }), 1800); } }, 300);
});

const Pages = {};

/** 5 canciones parecidas a las de la lista (radio de Deezer de sus artistas) */
async function recommend(name) {
  const l = listOf(name); if (!l) return;
  toast('Buscando canciones parecidas…');
  const its = itemsOf(l.ids);
  const counts = new Map(), sample = new Map();
  for (const it of its) { const a = Lyrics.cleanArtist(it.artist); const k = norm(a); if (k.length < 2) continue; counts.set(k, (counts.get(k) || 0) + 1); if (!sample.has(k)) sample.set(k, [a, it.song]); }
  const seeds = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => sample.get(k));
  if (!seeds.length) return toast('Añade alguna canción primero para saber qué te gusta');
  let pool = [];
  for (const [a, s] of seeds) pool.push(...await Similar.radio(await Similar.artistId(a, s), 30));
  const have = new Set(its.map(i => norm(i.song)));
  for (const r of LIB.recs[name] || []) have.add(norm(r.song));
  const perArtist = new Map(), out = [];
  pool.sort(() => Math.random() - 0.5);
  for (const s of pool) {
    if (out.length >= 5) break;
    const k = norm(s.song); if (have.has(k)) continue;
    const ak = norm(s.artist); if ((perArtist.get(ak) || 0) >= 2) continue;
    have.add(k); perArtist.set(ak, (perArtist.get(ak) || 0) + 1); out.push(s);
  }
  if (!out.length) return toast('No encontré más parecidas');
  await surco.recsSet(name, [...(LIB.recs[name] || []), ...out]);
  await reload();
}

Pages.searchQ = async (q, token) => {
  if ($('#q').value.trim() !== q) $('#q').value = q;
  if (!q) return recientesBusqueda();
  const enc = encodeURIComponent(q);
  const [tr, ar, al, ytv] = await Promise.all([dz(`search?limit=25&q=${enc}`), dz(`search/artist?limit=10&q=${enc}`), dz(`search/album?limit=15&q=${enc}`), surco.ytSearch(q)]);
  if (token !== router.token) return null;
  const songs = (tr?.data || []).map(dzSong);
  const artists = ar?.data || [];
  const albums = (al?.data || []).filter(a => a.record_type !== 'single' || norm(a.title) !== norm(songs[0]?.song || ''));
  const nq = norm(q);
  const topArtist = artists[0] && (norm(artists[0].name) === nq || nq.startsWith(norm(artists[0].name)) && nq.length - norm(artists[0].name).length < 3) ? artists[0] : null;
  const mine = LIB.items.filter(i => norm(i.song + ' ' + i.artist).includes(nq) || nq.split(' ').every(w => norm(i.song + ' ' + i.artist).includes(w))).slice(0, 8);
  const best = topArtist ? { kind: 'artist', a: topArtist } : songs[0] ? { kind: 'song', s: songs[0] } : null;
  let html = '';
  const songRows = songs.slice(0, 5).map(s => ({ s }));
  const st = trackTable(songRows, { rows: songRows, play: i => playRadio(songs[i]) });
  if (best || songs.length) {
    html += `<div class="topRes"><div><h2>Mejor resultado</h2>${best ? (best.kind === 'artist'
      ? `<button class="best round" id="best">${cover(best.a.picture_medium, best.a.name)}<b>${esc(best.a.name)}</b><span class="muted">Artista</span><span class="play" id="bestPlay">${ic('play', true)}</span></button>`
      : `<button class="best" id="best">${cover(best.s.cover, best.s.song)}<b>${esc(best.s.song)}</b><span class="muted">Canción · ${esc(best.s.artist)}</span><span class="play" id="bestPlay">${ic('play', true)}</span></button>`) : ''}</div>
      <div><h2>Canciones</h2>${st.html}</div></div>`;
  }
  if (artists.length) html += `<h2>Artistas</h2><div class="row">${artists.slice(0, 10).map(a => `<button class="card round" data-a="${a.id}">${cover(a.picture_medium, a.name)}<b>${esc(a.name)}</b><small>Artista</small></button>`).join('')}</div>`;
  if (albums.length) html += `<h2>Álbumes y sencillos</h2><div class="row">${albums.slice(0, 12).map(a => `<button class="card" data-al="${a.id}">${cover(a.cover_medium, a.title)}<b>${esc(a.title)}</b><small>${esc(a.record_type === 'single' ? 'Sencillo' : 'Álbum')} · ${esc(a.artist?.name || '')}</small></button>`).join('')}</div>`;
  const mineRows = mine.map(it => ({ it }));
  const mt = trackTable(mineRows, { rows: mineRows, showList: true, play: i => play(mine.map(qFromItem), i, 'Búsqueda') });
  if (mine.length) html += `<h2>En tu música</h2>${mt.html}`;
  const ys = ytv.slice(0, 10).map(v => ({ s: { song: v.song, artist: v.artist, cover: v.thumb, video: v.id, secs: v.secs } }));
  const yt = trackTable(ys, { rows: ys, play: i => playRadio(ys[i].s) });
  if (ys.length) html += `<h2>Más en YouTube</h2>${yt.html}`;
  if (!html) html = `<div class="empty"><b>No se encontró nada para «${esc(q)}»</b>Prueba con otras palabras.</div>`;
  return {
    html, bind: v => {
      st.bind(v); mt.bind(v); yt.bind(v);
      if ($('#best', v)) $('#best', v).onclick = e => {
        if (best.kind === 'artist') { if (e.target.closest('#bestPlay')) artistShuffle(best.a.id, best.a.name); else router.go('artist', best.a.id); }
        else playRadio(best.s);
      };
      v.onclick = e => {
        const a = e.target.closest('[data-a]'); if (a && !e.target.closest('.tr')) return router.go('artist', +a.dataset.a);
        const al = e.target.closest('[data-al]'); if (al) return router.go('album', +al.dataset.al);
      };
    },
  };
};

// ---------- Artista
Pages.artistName = async (name) => {
  const r = await dz(`search/artist?limit=5&q=${encodeURIComponent(name)}`);
  const a = (r?.data || []).find(x => norm(x.name) === norm(name)) || r?.data?.[0];
  if (!a) return { html: `<div class="empty"><b>No encontré a ${esc(name)}</b></div>` };
  if (router.cur.page === 'artistName') router.stack[router.idx] = { page: 'artist', arg: a.id };
  return Pages.artist(a.id);
};

async function artistPool(id) {
  const [top, albums] = await Promise.all([dz(`artist/${id}/top?limit=50`), dz(`artist/${id}/albums?limit=30`)]);
  const out = (top?.data || []).map(dzSong);
  const seen = new Set(out.map(s => norm(s.song)));
  for (const al of (albums?.data || []).slice(0, 8)) {
    const t = await dz(`album/${al.id}/tracks?limit=40`);
    for (const x of t?.data || []) { const s = { ...dzSong(x), cover: al.cover_medium }; if (!seen.has(norm(s.song))) { seen.add(norm(s.song)); out.push(s); } }
    if (out.length >= 80) break;
  }
  return out.slice(0, 80);
}
async function artistShuffle(id, name) {
  toast('Preparando aleatorio de ' + name + '…');
  const pool = await artistPool(id);
  if (!pool.length) return;
  const qs = pool.map(qFromSong);
  play(qs, Math.floor(Math.random() * qs.length), name, 'artist:' + id, { shuffle: true });
}

Pages.artist = async (id) => {
  const [a, top, albums, rel] = await Promise.all([dz(`artist/${id}`), dz(`artist/${id}/top?limit=10`), dz(`artist/${id}/albums?limit=50`), dz(`artist/${id}/related?limit=12`)]);
  if (!a || a.error) return { html: '<div class="empty"><b>No se pudo cargar el artista</b></div>' };
  busco('ar', { song: a.name, cover: a.picture_medium, id: a.id });
  const songs = (top?.data || []).map(dzSong);
  const als = albums?.data || [];
  const full = als.filter(x => x.record_type === 'album'), singles = als.filter(x => x.record_type !== 'album');
  const mine = LIB.items.filter(i => Lyrics.same(i.artist.split(',')[0], a.name));
  const rows = songs.map(s => ({ s }));
  const t = trackTable(rows, { rows, play: i => play(songs.map(qFromSong), i, a.name, 'artist:' + id) });
  let html = `<div class="hero round">${cover(a.picture_big || a.picture_medium, a.name)}<div><div class="kind">Artista</div><h1>${esc(a.name)}</h1><div class="meta">${(a.nb_fan || 0).toLocaleString('es-ES')} fans en Deezer</div></div></div>
    <div class="actions"><button class="play" id="arShuf" title="Aleatorio">${ic('play', true)}</button><button class="ibtn on" id="arShuf2" title="Aleatorio">${ic('shuffle')}</button><button class="pill" id="arRadio">${ic('radio')} Radio</button></div>
    <h2>Populares</h2>${t.html}`;
  const latest = [...als].sort((x, y) => String(y.release_date).localeCompare(String(x.release_date)))[0];
  if (latest) html += `<h2>Novedades</h2><div class="row"><button class="card" data-al="${latest.id}">${cover(latest.cover_medium, latest.title)}<b>${esc(latest.title)}</b><small>${esc(String(latest.release_date || '').slice(0, 4))} · ${latest.record_type === 'album' ? 'Álbum' : 'Sencillo'}</small></button></div>`;
  if (full.length) html += `<h2>Álbumes</h2><div class="row">${full.map(x => `<button class="card" data-al="${x.id}">${cover(x.cover_medium, x.title)}<b>${esc(x.title)}</b><small>${esc(String(x.release_date || '').slice(0, 4))} · Álbum</small></button>`).join('')}</div>`;
  if (singles.length) html += `<h2>Sencillos y EP</h2><div class="row">${singles.slice(0, 20).map(x => `<button class="card" data-al="${x.id}">${cover(x.cover_medium, x.title)}<b>${esc(x.title)}</b><small>${esc(String(x.release_date || '').slice(0, 4))} · ${x.record_type === 'ep' ? 'EP' : 'Sencillo'}</small></button>`).join('')}</div>`;
  if ((rel?.data || []).length) html += `<h2>A los fans también les gusta</h2><div class="row">${rel.data.map(x => `<button class="card round" data-a="${x.id}">${cover(x.picture_medium, x.name)}<b>${esc(x.name)}</b><small>Artista</small></button>`).join('')}</div>`;
  const mrows = mine.map(it => ({ it }));
  const mt = trackTable(mrows, { rows: mrows, showList: true, play: i => play(mine.map(qFromItem), i, a.name) });
  if (mine.length) html += `<h2>En tu música</h2>${mt.html}`;
  return {
    html, bind: v => {
      t.bind(v); mt.bind(v);
      $('#arShuf', v).onclick = $('#arShuf2', v).onclick = () => artistShuffle(id, a.name);
      $('#arRadio', v).onclick = async () => { const pool = await Similar.radio(id, 50); if (pool.length) play(pool.map(qFromSong), 0, 'Radio de ' + a.name, null, { radio: true }); };
      v.onclick = e => {
        if (e.target.closest('.tr')) return;
        const x = e.target.closest('[data-a]'); if (x) return router.go('artist', +x.dataset.a);
        const al = e.target.closest('[data-al]'); if (al) return router.go('album', +al.dataset.al);
      };
    },
  };
};

Pages.album = async (id) => {
  const al = await dz(`album/${id}`);
  if (!al || al.error) return { html: '<div class="empty"><b>No se pudo cargar el álbum</b></div>' };
  const songs = (al.tracks?.data || []).map(x => ({ ...dzSong(x), cover: al.cover_medium }));
  busco('al', { song: al.title, artist: al.artist?.name, cover: al.cover_medium, id: al.id });
  const rows = songs.map(s => ({ s }));
  const t = trackTable(rows, { rows, play: i => play(songs.map(qFromSong), i, al.title, 'album:' + id) });
  return {
    html: `<div class="hero">${cover(al.cover_big || al.cover_medium, al.title)}<div><div class="kind">${al.record_type === 'album' ? 'Álbum' : al.record_type === 'ep' ? 'EP' : 'Sencillo'}</div><h1>${esc(al.title)}</h1><div class="meta"><a data-artist="${esc(al.artist?.name)}" style="color:#fff;font-weight:700;cursor:pointer">${esc(al.artist?.name)}</a> · ${esc(String(al.release_date || '').slice(0, 4))} · ${songs.length} canciones</div></div></div>
      <div class="actions"><button class="play" id="alPlay">${ic('play', true)}</button><button class="ibtn" id="alShuf">${ic('shuffle')}</button><button class="pill" id="alSave">${ic('plus')} Guardar álbum</button></div>${t.html}`,
    bind: v => {
      t.bind(v);
      $('#alPlay', v).onclick = () => play(songs.map(qFromSong), 0, al.title, 'album:' + id);
      $('#alShuf', v).onclick = () => play(songs.map(qFromSong), Math.floor(Math.random() * songs.length), al.title, 'album:' + id, { shuffle: true });
      $('#alSave', v).onclick = async () => { const n = await surco.listCreate(al.title, true); for (const s of songs) { if (CFG.saveMode === 'download') surco.download({ ...s, list: n }); else surco.cloudAdd(s, n); } await reload(); toast(`Álbum guardado en tu Biblioteca`); };
    },
  };
};

const mb = b => b > 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.round(b / 1e6) + ' MB';
function eligeMusica() { const i = $('#fMusica'); i.value = ''; i.click(); }
function eligeDatos() { const i = $('#fDatos'); i.value = ''; i.click(); }
$('#fMusica').onchange = async e => {
  const fs = [...e.target.files]; if (!fs.length) return;
  try {
    const r = await surco.addFiles(fs, (i, n) => toast(`Guardando ${i} de ${n}…`));
    await reload(); toast(`${r.n} ${r.n === 1 ? 'canción añadida' : 'canciones añadidas'}${r.mal ? ` · ${r.mal} no valían` : ''}`);
  } catch (x) { toast(x.message); }
};
$('#fDatos').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const r = surco.dataImport(JSON.parse(await f.text())); await reload();
    modal(`<h3>Datos importados</h3><div class="muted">${r.lists} listas y ${r.added} canciones nuevas.${surco.srv().hay ? '' : ' Para oír las que no tengas en archivo hará falta el servidor.'}</div><div class="row2"><button class="pill fill" id="okI">Vale</button></div>`, m => { $('#okI', m).onclick = closeModal; });
  } catch (x) { toast(x instanceof SyntaxError ? 'El archivo no se puede leer' : x.message); }
};
async function comparte(nombre, o) {
  const f = new File([JSON.stringify(o)], nombre, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ============================================================ «Ahora suena»: vinilo + letra + acordes

function openNow(on) {
  $('#now').classList.toggle('off', !on);
  if (!on) $('#queue').classList.add('hidden');
  if (on) Now.songChanged(true);
}
$('#bLyrics').onclick = () => { const l = $('#now').classList.toggle('ly'); $('#bLyrics').classList.toggle('on', l); if (l) { Now.userScroll = 0; Now.cur = -2; } };
$('#nowClose').onclick = () => openNow(false);
// deslizar hacia abajo para cerrar
(() => {
  let y0 = null; const n = $('#now');
  $('#nowLeft').addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
  $('#nowLeft').addEventListener('touchmove', e => { if (y0 != null) n.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - y0)}px)`; }, { passive: true });
  const fin = e => { if (y0 == null) return; const d = e.changedTouches[0].clientY - y0; y0 = null; n.style.transform = ''; if (d > 110) openNow(false); };
  $('#nowLeft').addEventListener('touchend', fin); $('#nowLeft').addEventListener('touchcancel', fin);
})();
$('#bMore').onclick = e => { const q = P.cur; if (!q) return; const it = q.id && BY.get(q.id); const r = it ? { it } : { s: q }; songMenu(e, r, { rows: [r], play: () => toggle() }); };

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SHAPES = {
  C: [-1, 3, 2, 0, 1, 0], 'C#': [-1, 4, 6, 6, 6, 4], D: [-1, -1, 0, 2, 3, 2], Eb: [-1, 6, 8, 8, 8, 6], E: [0, 2, 2, 1, 0, 0], F: [1, 3, 3, 2, 1, 1],
  'F#': [2, 4, 4, 3, 2, 2], G: [3, 2, 0, 0, 0, 3], Ab: [4, 6, 6, 5, 4, 4], A: [-1, 0, 2, 2, 2, 0], Bb: [-1, 1, 3, 3, 3, 1], B: [-1, 2, 4, 4, 4, 2],
  Cm: [-1, 3, 5, 5, 4, 3], 'C#m': [-1, 4, 6, 6, 5, 4], Dm: [-1, -1, 0, 2, 3, 1], Ebm: [-1, 6, 8, 8, 7, 6], Em: [0, 2, 2, 0, 0, 0], Fm: [1, 3, 3, 1, 1, 1],
  'F#m': [2, 4, 4, 2, 2, 2], Gm: [3, 5, 5, 3, 3, 3], Abm: [4, 6, 6, 4, 4, 4], Am: [-1, 0, 2, 2, 1, 0], Bbm: [-1, 1, 3, 3, 2, 1], Bm: [-1, 2, 4, 4, 3, 2],
};
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

function diagram(name) {
  const f = SHAPES[name];
  const W = 66, H = 74, top = 13, left = 10, w = W - 20, h = H - top - 4, sx = w / 5, sy = h / 4;
  let base = 1;
  if (f) { const pl = f.filter(x => x > 0); if (Math.max(...pl, 0) > 4) base = Math.min(...pl); }
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  for (let r = 0; r <= 4; r++) s += `<line x1="${left}" x2="${left + w}" y1="${top + r * sy}" y2="${top + r * sy}" stroke="#CDE9E3" stroke-opacity="${r === 0 && base === 1 ? .9 : .35}" stroke-width="${r === 0 && base === 1 ? 3 : 1}"/>`;
  for (let c = 0; c <= 5; c++) s += `<line x1="${left + c * sx}" x2="${left + c * sx}" y1="${top}" y2="${top + h}" stroke="#CDE9E3" stroke-opacity=".35"/>`;
  if (f) f.forEach((fr, c) => {
    const x = left + c * sx;
    if (fr < 0) s += `<text x="${x}" y="8" fill="#CDE9E3" fill-opacity=".7" font-size="9" text-anchor="middle">×</text>`;
    else if (fr === 0) s += `<circle cx="${x}" cy="5" r="3" fill="none" stroke="#CDE9E3" stroke-opacity=".7"/>`;
    else s += `<circle cx="${x}" cy="${top + (fr - base + .5) * sy}" r="5" fill="#CDE9E3"/>`;
  });
  if (base > 1) s += `<text x="1" y="${top + sy * .7}" fill="#CDE9E3" font-size="9">${base}</text>`;
  return s + '</svg>';
}

const Now = {
  key: null, doc: null, chords: null, chordMsg: null, placed: {}, cur: -2, userScroll: 0, gen: 0, active: null,
  get on() { return lsGet('acordes', false); },
  get tone() { return lsGet('tono', 0); },
  name(s, t = this.tone) { return NAMES[((s.root + t) % 12 + 12) % 12] + (s.minor ? 'm' : ''); },
  async songChanged(force) {
    const q = P.cur;
    if (!q || $('#now').classList.contains('off')) return;
    const key = q.key;
    if (key === this.key && !force) return;
    if (key === this.key && force) { this.render(); return; }
    this.key = key; this.doc = null; this.chords = null; this.placed = {}; this.cur = -2;
    const gen = ++this.gen;
    $('#lyScroll').innerHTML = '<div class="lyEmpty"><svg class="i loading" style="width:30px;height:30px"><circle cx="12" cy="12" r="8" stroke-dasharray="30 60"/></svg></div>';
    $('#bChords').classList.toggle('fill', this.on);
    if (this.on) this.loadChords();
    let dur = audio.duration;
    for (let i = 0; i < 20 && !(dur > 0); i++) { await sleep(100); dur = audio.duration; }
    const d = await Lyrics.fetch(Lyrics.cleanArtist(q.artist), q.song, isFinite(dur) ? dur : (q.secs || 0));
    if (gen !== this.gen) return;
    this.doc = d;
    this.render();
  },
  async loadChords() {
    const q = P.cur; if (!q) return;
    const key = norm(q.artist) + '|' + norm(q.song);
    const saved = lsGet('acordes:' + key, null);
    if (saved) { this.chords = saved; this.place(); this.render(); return; }
    const gen = this.gen;
    this.chordMsg = 'Preparando…'; this.paintBar();
    if (!q.path && !q.video) { q.video = await surco.ytFind(q.song, q.artist); }
    const datos = await (q.path ? surco.blob(q.path) : surco.baja(q.video, p => { if (gen === this.gen) { this.chordMsg = 'Escuchando la canción… ' + Math.round(p * 100) + ' %'; this.paintBar(); } })).catch(() => null);
    if (gen !== this.gen) return;
    if (!datos) { this.chordMsg = 'No se pudieron sacar los acordes de esta canción'; return this.paintBar(); }
    this.chordMsg = 'Sacando los acordes…'; this.paintBar();
    try {
      const dec = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await datos.arrayBuffer());
      const off2 = new OfflineAudioContext(1, Math.ceil(dec.duration * 11025), 11025);
      const src = off2.createBufferSource(); src.buffer = dec; src.connect(off2.destination); src.start();
      const pcm = (await off2.startRendering()).getChannelData(0);
      const res = await runChords(pcm);
      if (gen !== this.gen) return;
      this.chords = res && res.length ? res : null;
      this.chordMsg = this.chords ? null : 'No se pudieron sacar los acordes de esta canción';
      if (this.chords) lsSet('acordes:' + key, this.chords);
    } catch (e) { console.error(e); this.chordMsg = 'No se pudieron sacar los acordes de esta canción'; }
    this.place(); this.render();
  },
  place() {
    this.placed = {};
    const d = this.doc, cs = this.chords;
    if (!d || !d.synced || !cs) return;
    for (const c of cs) {
      let li = Lyrics.lineAt(d, c.start + 0.05);
      if (li < 0) continue;
      let line = d.lines[li];
      if (c.start > line.end + 1 && li + 1 < d.lines.length) line = d.lines[++li];
      let wi = 0; line.words.forEach((w, i) => { if (w.start <= c.start + 0.15) wi = i; });
      ((this.placed[li] = this.placed[li] || {})[wi] = this.placed[li][wi] || []).push(c);
    }
  },
  render() {
    const box = $('#lyScroll'), d = this.doc, on = this.on;
    $('#chordBar').classList.toggle('hidden', !on);
    box.classList.toggle('withChords', on && !!this.chords);
    this.cur = -2;
    if (!d) { box.innerHTML = `<div class="lyEmpty">No hay letra para esta canción${on ? '<br><span class="muted small">Los acordes salen arriba igualmente</span>' : ''}</div>`; this.paintBar(); return; }
    if (!d.synced) { box.innerHTML = `<div class="lyNote">Esta letra no va sincronizada</div><div class="ly" style="white-space:pre-wrap;color:rgba(255,255,255,.85);cursor:default">${esc(d.plain)}</div>`; this.paintBar(); return; }
    if (on && this.chords) this.place();
    const first = d.lines[0];
    const intro = on && this.chords ? this.chords.filter(c => c.start + .05 < first.start).slice(-8) : [];
    box.innerHTML = (intro.length ? `<div class="intro">Intro&nbsp; ${intro.map(c => this.name(c)).join('&nbsp; ')}</div>` : '')
      + d.lines.map(l => `<div class="ly" data-l="${l.id}">${l.words.map((w, i) => {
        const cs = on && this.placed[l.id] && this.placed[l.id][i];
        return `<span class="w">${cs ? `<i class="ch" data-c="${cs.map(c => c.start).join(',')}">${cs.map(c => this.name(c)).join(' ')}</i>` : ''}${esc(w.text)}</span>`;
      }).join('')}</div>`).join('');
    this.paintBar();
  },
  paintBar() {
    const bar = $('#chordBar');
    if (!this.on) return;
    if (this.chordMsg) { bar.innerHTML = `<svg class="i ${/^No/.test(this.chordMsg) ? '' : 'loading'}" style="width:24px;height:24px"><circle cx="12" cy="12" r="8" stroke-dasharray="30 60"/></svg><span class="muted">${esc(this.chordMsg)}</span>`; return; }
    if (!this.chords) { bar.innerHTML = ''; return; }
    if (!$('.cur', bar)) {
      bar.innerHTML = `<div class="cur"><b>–</b><small>ahora</small></div><div class="dg"></div><div class="nx"><b></b><small></small></div><div class="tone"><small>Tono</small><div><button data-t="-1">−</button><span></span><button data-t="1">+</button></div></div>`;
      $$('[data-t]', bar).forEach(b => b.onclick = () => { lsSet('tono', this.tone + +b.dataset.t); this.lastC = null; this.render(); });
    }
    $('.tone span', bar).textContent = this.tone > 0 ? '+' + this.tone : String(this.tone);
    this.tickBar(true);
  },
  tickBar(force) {
    if (!this.on || !this.chords || this.chordMsg) return;
    const t = audio.currentTime, bar = $('#chordBar');
    const cur = [...this.chords].reverse().find(s => s.start <= t + .05 && t < s.end + .4) || null;
    const nx = this.chords.find(s => s.start > t + .05);
    const cn = cur ? this.name(cur) : null;
    if (force || cn !== this.lastC) { this.lastC = cn; $('.cur b', bar).textContent = cn || '–'; $('.dg', bar).innerHTML = diagram(cn); }
    $('.nx b', bar).textContent = nx ? this.name(nx) : '';
    $('.nx small', bar).textContent = nx ? 'en ' + Math.max(0, Math.ceil(nx.start - t)) + ' s' : '';
    if (cur !== this.active) {
      this.active = cur;
      $$('.ch.on').forEach(x => x.classList.remove('on'));
      if (cur) $$('.ch').forEach(x => { if (x.dataset.c.split(',').includes(String(cur.start))) x.classList.add('on'); });
    }
  },
  tick() {
    if ($('#now').classList.contains('off')) return;
    this.tickBar();
    const d = this.doc; if (!d || !d.synced) return;
    const t = audio.currentTime, c = Lyrics.lineAt(d, t);
    const box = $('#lyScroll');
    if (c !== this.cur) {
      const old = this.cur; this.cur = c;
      $$('.ly', box).forEach(el => { const i = +el.dataset.l; el.classList.toggle('past', i < c); el.classList.toggle('cur', i === c); });
      if (old >= 0) $$(`.ly[data-l="${old}"] .w`, box).forEach(w => w.classList.remove('lit'));
      if (c >= 0 && Date.now() - this.userScroll > 3500) {
        const el = $(`.ly[data-l="${c}"]`, box);
        if (el) box.scrollTo({ top: el.offsetTop - box.clientHeight * 0.28, behavior: 'smooth' });
      }
    }
    if (c >= 0) {
      const ws = d.lines[c].words, els = $$(`.ly[data-l="${c}"] .w`, box);
      ws.forEach((w, i) => els[i] && els[i].classList.toggle('lit', t >= w.start));
    }
  },
};
(function loop() { try { if ($('#now').classList.contains('ly')) Now.tick(); } catch {} requestAnimationFrame(loop); })();
$('#lyScroll').addEventListener('touchmove', () => { Now.userScroll = Date.now(); }, { passive: true });
$('#lyScroll').addEventListener('click', e => { const l = e.target.closest('.ly[data-l]'); if (l && Now.doc && Now.doc.synced) { seek(Now.doc.lines[+l.dataset.l].start); Now.userScroll = 0; } });
$('#bChords').onclick = () => {
  lsSet('acordes', !Now.on);
  $('#bChords').classList.toggle('fill', Now.on);
  if (Now.on && !Now.chords) Now.loadChords(); else Now.render();
};

let worker = null;
function runChords(pcm) {
  return new Promise(res => {
    try {
      if (!worker) worker = new Worker('chords-worker.js');
      const w = worker;
      const onMsg = e => {
        if (e.data.progress != null) { Now.chordMsg = 'Sacando los acordes… ' + Math.round(e.data.progress * 100) + ' %'; Now.paintBar(); return; }
        w.removeEventListener('message', onMsg); res(e.data.result);
      };
      w.addEventListener('message', onMsg);
      w.onerror = () => { worker = null; res(analyze(pcm)); };
      w.postMessage(pcm);
    } catch { res(analyze(pcm)); }
  });
}


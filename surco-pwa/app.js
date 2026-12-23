// Surco para el móvil (web) — interfaz. Sale de la de PC (surco-pc/renderer/app.js).
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, f) => `<svg class="i${f ? ' f' : ''}"><use href="#i-${n}"/></svg>`;
const norm = Lyrics.norm;
const fmt = s => { if (!isFinite(s) || s <= 0) return '0:00'; s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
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

function menu(ev, items) {
  ev.preventDefault(); ev.stopPropagation();
  const m = $('#menu');
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button data-i="${i}">${it.icon ? ic(it.icon) : ''}${esc(it.label)}</button>`).join('');
  m.classList.remove('hidden');
  $('#velo').classList.remove('hidden');
  m.onclick = e => { const b = e.target.closest('button'); if (!b) return; cierraMenu(); items[+b.dataset.i].run(); };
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
    ${lists.map(l => `<button data-l="${esc(l.name)}">${mosaic(l.ids.slice(0, 4).map(i => BY.get(i)?.cover), l.name)}<span>${esc(l.name)}</span></button>`).join('')}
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
  renderSide();
  if (router.cur && ['home', 'library', 'list', 'loose', 'all'].includes(router.cur.page)) router.render(true);
  fillCovers();
}

const listOf = name => LIB.lists.find(l => l.name === name);
const isFav = id => (listOf('Favoritas')?.ids || []).includes(id);
const itemsOf = ids => ids.map(i => BY.get(i)).filter(Boolean);

function renderSide() {}
const nuevaLista = () => ask('Nombre de la nueva lista', '', async n => { const name = await surco.listCreate(n); await reload(); router.go('list', name); });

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
      }
      if (fillCovers.tried.size % 6 === 0 && router.cur && router.cur.page === 'home') router.render(true);
      await sleep(150);
    }
    if (todo.length) { renderSide(); if (router.cur && ['home', 'library', 'list', 'loose', 'all'].includes(router.cur.page)) router.render(true); }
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
async function videoDe(q) {
  if (!q.video) { q.video = await surco.ytFind(q.song, q.artist); if (q.video && q.id) surco.cloudSetVideo(q.id, q.video); }
  return q.video;
}
async function srcFor(q) {
  if (q.path) { const b = await surco.blob(q.path).catch(() => null); if (b) { const u = URL.createObjectURL(b); Lista.suena(u); return u; } }
  if (!await surco.listo()) return null;
  return await videoDe(q) ? surco.audioUrl(q.video) : null;
}

let fallos = 0;
async function load(autoplay) {
  const q = P.cur; if (!q) return;
  P.tries = 0; P.logged = false;
  const key = q.key; P.loadingKey = key;
  const ya = Lista.usa(q);
  P.puesta = null;   // qué canción tiene puesta de verdad el reproductor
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
    if (!b) {
      if (!await surco.listo() || !await videoDe(n)) return;
      try { b = await surco.baja(n.video); }
      catch (e) {   // esa versión no va: se busca otra ahora, que todavía hay tiempo
        if (!surco.conectado()) throw e;
        const alt = await surco.ytAlt((n.artist + ' ' + n.song).trim(), n.video); if (!alt) throw e;
        n.video = alt; b = await surco.baja(alt); if (n.id) surco.cloudSetVideo(n.id, alt);
      }
    }
    if (Lista.haciendo === n.key) Lista.pon(n.key, b);
  } catch {} finally { if (Lista.haciendo === n.key) Lista.haciendo = null; }
}

function next(auto) {
  if (!P.queue.length) return;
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
audio.addEventListener('playing', () => { fallos = 0; setPlayIcon(); posicion(); });
audio.addEventListener('seeked', () => posicion());
audio.addEventListener('waiting', () => setPlayIcon('loading'));
audio.addEventListener('ended', () => { if (P.cur && P.puesta === P.cur.key) next(true); });
audio.addEventListener('loadedmetadata', () => {
  const q = P.cur;
  if (q && q.id && P.puesta === q.key && isFinite(audio.duration) && audio.duration > 1 && !q.secs) { q.secs = audio.duration; surco.metaSet(q.id, { secs: Math.round(audio.duration) }); }
});
audio.addEventListener('timeupdate', () => {
  if (cargando && !audio.paused && audio.src !== SILENCIO && audio.readyState > 2) setPlayIcon();
  updateTime();
  const q = P.cur;
  if (q && !P.logged && audio.currentTime > 30) { P.logged = true; surco.playLog(q.id || q.key); }
  if (P.cur && !Lista.key && !Lista.haciendo && Math.floor(audio.currentTime) % 20 === 10) warmNext();
});
audio.addEventListener('error', async () => {
  const q = P.cur; if (!q || !audio.src || audio.src === SILENCIO) return;
  const key = q.key, t = audio.currentTime;
  P.tries++;
  if (q.path || P.tries > 3) { toast('No se pudo reproducir «' + q.song + '»'); return siguienteTrasFallo(); }
  setPlayIcon('loading');
  if (!surco.conectado() || !await surco.listo()) { await surco.conecta(); }
  else { const alt = await surco.ytAlt((q.artist + ' ' + q.song).trim(), q.video); if (alt) { q.video = alt; if (q.id) surco.cloudSetVideo(q.id, alt); } }
  if (P.loadingKey !== key) return;
  if (!await surco.listo()) { toast('Se ha perdido la conexión'); return siguienteTrasFallo(); }
  audio.src = surco.audioUrl(q.video) + '&r=' + P.tries;
  audio.play().then(() => { if (t > 1) audio.currentTime = t; }).catch(() => {});
});
/** Barra de tiempo de la pantalla bloqueada */
function posicion() { try { if (isFinite(audio.duration) && audio.duration > 0) navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: 1 }); } catch {} }

let cargando = false;
function setPlayIcon(state) {
  cargando = state === 'loading';
  const h = state === 'loading' ? `<svg class="i loading"><circle cx="12" cy="12" r="8" stroke-dasharray="30 60"/></svg>` : audio.paused ? ic('play', true) : ic('pause', true);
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
  $('#tDur').textContent = fmt(isFinite(d) ? d : (P.cur?.secs || 0));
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

// cola
function renderQueue() {
  const el = $('#qList');
  if ($('#queue').classList.contains('hidden')) return;
  const cur = P.cur;
  const up = P.order.slice(P.pos + 1).map(i => P.queue[i]);
  el.innerHTML = (cur ? `<div class="lab">Sonando</div>${qi(cur, true, P.pos)}` : '<div class="empty">No hay nada sonando</div>')
    + (up.length ? `<div class="lab">A continuación${P.label ? ' · ' + esc(P.label) : ''}</div>` + up.slice(0, 200).map((q, k) => qi(q, false, P.pos + 1 + k)).join('') : '')
    + (P.radio ? `<div class="lab">${ic('radio')} Radio: se irán añadiendo parecidas</div>` : '');
  function qi(q, c, p) { return `<div class="qi ${c ? 'cur' : ''}" data-p="${p}">${cover(q.cover, q.song)}<div><b>${esc(q.song)}</b><small>${esc(q.artist)}</small></div></div>`; }
}
$('#qList').addEventListener('click', e => { const r = e.target.closest('.qi'); if (!r) return; P.pos = +r.dataset.p; fallos = 0; load(true); renderQueue(); });
$('#bQueue').onclick = () => { $('#queue').classList.toggle('hidden'); renderQueue(); };
$('#qClose').onclick = () => $('#bQueue').click();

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
  const n = j.filter(x => !/^(Hecho|Error)/.test(x.status)).length;
  $('#dlBadge').textContent = n; $('#dlBadge').classList.toggle('hidden', !n);
  if (router.cur?.page === 'downloads') router.render(true);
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
      return `<div class="tr ${showList ? '' : 'nolist'} ${playing ? 'playing' : ''}" data-i="${i}" data-id="${esc(it ? it.id : '')}" data-key="${esc(key)}">
        <span class="n">${i + 1}</span>
        <span class="tt">${cover(s.cover, s.song)}<div><b>${esc(s.song)}</b><small>${it && it.local ? `<i class="baj">${ic('down')}</i>` : ''}${esc(s.artist || 'Desconocido')}</small></div></span>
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
      row.onclick = e => { if (e.target.closest('button,a')) return; ctx.play(i); };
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
    { label: 'Radio de esta canción', icon: 'radio', run: () => playRadio({ song: s.song, artist: s.artist, cover: s.cover, video: it?.video || s.video }) },
    '-',
  ];
  if (it) {
    items.push({ label: 'Añadir a otra lista', icon: 'plus', run: () => pickList('Añadir a…', async l => { await surco.listAdd(l, [it.id]); toast(`Añadida a «${l}»`); reload(); }) });
    if (ctx.list) items.push({ label: 'Quitar de esta lista', icon: 'x', run: async () => { await surco.listRemove(ctx.list, it.id); reload(); } });
    if (it.cloud) items.push({ label: 'Descargar', icon: 'down', run: () => downloadCloud(it) });
    if (it.path) items.push({ label: 'Quitar la descarga', icon: 'cloud', run: () => confirmBox('¿Quitar la descarga?', 'La canción sigue en tus listas, pero para oírla hará falta internet. Si era un archivo tuyo, se buscará en YouTube.', 'Quitar', async () => { await surco.fileDelete(it.id); reload(); }) });
    items.push({ label: isFav(it.id) ? 'Quitar de Favoritas' : 'Añadir a Favoritas', icon: 'heart', run: () => { isFav(it.id) ? surco.listRemove('Favoritas', it.id) : surco.listAdd('Favoritas', [it.id]); reload(); } });
    items.push({ label: 'Ir al artista', icon: 'search', run: () => router.go('artistName', s.artist.split(',')[0]) });
    items.push('-', { label: 'Borrar de Surco', icon: 'trash', run: () => confirmBox('¿Borrar «' + s.song + '»?', 'Se quita de todas tus listas y se borra su descarga.', 'Borrar', async () => { await surco.songDelete(it.id); reload(); }) });
  } else {
    items.push({ label: 'Guardar en una lista', icon: 'plus', run: () => saveSong(s) });
    items.push({ label: 'Ir al artista', icon: 'search', run: () => router.go('artistName', s.artist.split(',')[0]) });
  }
  menu(e, items);
}
function rowsIndex(ctx, r) { return ctx.rows ? ctx.rows.indexOf(r) : 0; }
function addNext(q) {
  if (!P.queue.length) return play([q], 0, 'Surco');
  P.queue.push(q); P.order.splice(P.pos + 1, 0, P.queue.length - 1); renderQueue(); warmNext();
}

function listMenu(e, name) {
  const l = listOf(name);
  menu(e, [
    { label: 'Reproducir', icon: 'play', run: () => playList(name) },
    { label: 'Aleatorio', icon: 'shuffle', run: () => playList(name, true) },
    ...(name !== 'Favoritas' ? ['-', { label: 'Cambiar nombre', icon: 'edit', run: () => ask('Nuevo nombre', name, async n => { const nn = await surco.listRename(name, n); await reload(); if (router.cur?.arg === name) router.go('list', nn); }) },
      { label: 'Borrar lista', icon: 'trash', run: () => confirmBox(`¿Borrar «${name}»?`, 'Las canciones descargadas no se borran: pasan a «Canciones sin lista».', 'Borrar', async () => { await surco.listDelete(name); await reload(); router.go('library'); }) }] : []),
  ]);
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
    $('#back').classList.toggle('hidden', ['home', 'search', 'library', 'settings'].includes(this.cur.page));
    $$('.nav').forEach(n => n.classList.toggle('on', n.dataset.go === this.cur.page || (['searchQ', 'genre'].includes(this.cur.page) && n.dataset.go === 'search') || (['list', 'loose', 'all'].includes(this.cur.page) && n.dataset.go === 'library')));
    $('#searchBox').classList.toggle('hidden', !['search', 'searchQ'].includes(this.cur.page));
    this.render();
    renderSide();
  },
  async render(keepScroll) {
    const v = $('#view'), y = v.scrollTop;
    const { page, arg } = this.cur;
    const token = this.token = {};
    v.style.setProperty('--x', 0);
    $('#main').style.setProperty('--hue', '#1E4A47');
    try {
      const out = await (Pages[page] || Pages.home)(arg, token);
      if (token !== this.token) return;
      if (out) { v.onclick = null; v.oncontextmenu = null; v.innerHTML = out.html; out.bind && out.bind(v); }
    } catch (e) { console.error(e); v.innerHTML = `<div class="empty"><b>Algo ha fallado</b>${esc(e.message || e)}</div>`; }
    if (keepScroll) v.scrollTop = y; else v.scrollTop = 0;
  },
};
$('#back').onclick = () => router.back();
addEventListener('popstate', e => { if (!$('#now').classList.contains('off')) openNow(false); if (e.state && router.stack[e.state.i]) { router.idx = e.state.i; router.show(); } });
$('#nav').onclick = e => { const b = e.target.closest('.nav'); if (b) { openNow(false); router.go(b.dataset.go); } };
$('#view').addEventListener('scroll', () => $('#top').classList.toggle('solid', $('#view').scrollTop > 40));
let qT = null;
$('#q').addEventListener('input', () => {
  clearTimeout(qT);
  const v = $('#q').value.trim();
  qT = setTimeout(() => { if (!v) { if (router.cur.page === 'searchQ') router.go('search'); return; } if (router.cur.page === 'searchQ') { router.stack[router.idx].arg = v; router.render(); } else router.go('searchQ', v); }, 380);
});

const Pages = {};

// ---------- Inicio
Pages.home = () => {
  const h = new Date().getHours();
  const hello = h < 6 ? 'Buenas noches' : h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
  const lists = [...LIB.lists].filter(l => l.ids.length).sort((a, b) => b.ids.length - a.ids.length);
  const recent = LIB.recent.map(i => BY.get(i)).filter(Boolean).slice(0, 12);
  const top = Object.entries(LIB.plays).sort((a, b) => b[1] - a[1]).map(([i]) => BY.get(i)).filter(Boolean).slice(0, 10);
  const looseIt = itemsOf(LIB.loose).sort((a, b) => b.added - a.added).slice(0, 20);
  const quick = lists.slice(0, 6);
  const y = surco.yo();
  let html = `<div class="cab"><button class="ini" data-go="settings">${esc((y ? y.nombre : 'S').charAt(0).toUpperCase())}</button><h1>${hello}</h1><button class="ibtn" data-go="downloads">${ic('down')}${JOBS.length ? `<i>${JOBS.length}</i>` : ''}</button></div>`;
  if (!LIB.items.length) {
    html += `<div class="empty"><b>Aún no hay música</b>${surco.srv().hay ? 'Busca canciones y guárdalas, o trae' : 'Trae'} las que tengas en el iPhone o tus listas de otro Surco.<br><br><button class="pill fill" id="eFiles">${ic('plus')} Añadir archivos</button><br><br><button class="pill" id="eImp">${ic('folder')} Importar mis listas</button></div>`;
    return { html, bind: v => { bindCards(v); $('#eFiles', v).onclick = eligeMusica; $('#eImp', v).onclick = eligeDatos; } };
  }
  html += `<div class="quick">${quick.map(l => `<button class="qk" data-l="${esc(l.name)}">${l.name === 'Favoritas' ? `<div class="cv" style="background:linear-gradient(135deg,#F07A9A,#7A4BD6)">${ic('heart', true)}</div>` : mosaic(l.ids.slice(0, 4).map(i => BY.get(i)?.cover), l.name)}<span>${esc(l.name)}</span></button>`).join('')}</div>`;
  const mx = mixes();
  if (mx.length) html += `<h2>Hechos para ti</h2><div class="row">${mx.map(m => `<button class="card" data-mix="${m.n}">${mixTile(m.n)}<b>Mix ${m.n + 1}</b><small>${esc(m.de)}</small></button>`).join('')}</div>`;
  if (recent.length) html += `<h2>Escuchado hace poco</h2><div class="row">${recent.map(it => card(it)).join('')}</div>`;
  if (top.length) html += `<h2>Lo que más pones</h2><div class="row">${top.map(it => card(it)).join('')}</div>`;
  if (looseIt.length) html += `<h2>Canciones sin lista <a data-go="loose">Mostrar todas</a></h2><div class="row">${looseIt.map(it => card(it)).join('')}</div>`;
  if (lists.length) html += `<h2>Tus listas <a data-go="library">Mostrar todas</a></h2><div class="row">${lists.slice(0, 14).map(l => listCard(l)).join('')}</div>`;
  return { html, bind: v => bindCards(v) };
};
/** Mixes del día: cada uno parte de un artista que escuchas y se rellena con lo que tienes cerca en tus listas */
function mixes() {
  const hoy = new Date().toDateString();
  if (mixes.k === hoy && mixes.n === LIB.items.length) return mixes.v;
  let x = 0; for (const c of hoy) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  const az = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const mezcla = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(az() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const por = new Map();
  for (const it of LIB.items) { const n = Lyrics.cleanArtist(it.artist), k = norm(n); if (k.length < 2) continue; const e = por.get(k) || { n, its: [], p: 0 }; e.its.push(it); e.p += 1 + (LIB.plays[it.id] || 0); por.set(k, e); }
  const as = [...por.values()].sort((a, b) => b.p - a.p).slice(0, 10), usados = new Set(), out = [];
  if (LIB.items.length >= 12) for (const a of as) {
    if (out.length >= 6) break; if (usados.has(a.n)) continue;
    const cerca = new Map(), mios = new Set(a.its.map(i => i.id));
    for (const l of LIB.lists) { const c = l.ids.filter(i => mios.has(i)).length; if (c) for (const i of l.ids) if (!mios.has(i)) cerca.set(i, (cerca.get(i) || 0) + c / l.ids.length); }
    const otras = [...cerca.entries()].sort((p, q) => q[1] - p[1]).slice(0, 60).map(e => BY.get(e[0])).filter(Boolean);
    const its = mezcla([...mezcla([...a.its]).slice(0, 12), ...mezcla(otras).slice(0, 18)]);
    if (its.length < 8) continue;
    const de = [...new Set([a.n, ...its.map(i => Lyrics.cleanArtist(i.artist)).filter(Boolean)])].slice(0, 3); de.slice(0, 1).forEach(n => usados.add(n));
    out.push({ n: out.length, de: de.join(', '), its });
  }
  mixes.k = hoy; mixes.n = LIB.items.length; return mixes.v = out;
}
const mixTile = n => `<div class="cv mix m${n % 6}"><em>MIX</em><strong>Mix ${n + 1}</strong></div>`;
Pages.mix = n => {
  const m = mixes()[n]; if (!m) return { html: '<div class="empty"><b>Este mix ya ha cambiado</b></div>' };
  const its = m.its.map(i => BY.get(i.id)).filter(Boolean), rows = its.map(it => ({ it }));
  const t = trackTable(rows, { rows, play: i => play(its.map(qFromItem), i, 'Mix ' + (n + 1)) });
  return { html: `<div class="hero">${mixTile(n)}<div><div class="kind">Hecho para ti</div><h1>Mix ${n + 1}</h1><div class="meta">${esc(m.de)} · ${its.length} canciones · cambia cada día</div></div></div><div class="actions"><button class="play" id="aPlay">${ic('play', true)}</button><button class="ibtn" id="aShuf">${ic('shuffle')}</button><button class="pill" id="aSave">${ic('plus')} Guardar como lista</button></div>${t.html}`,
    bind: v => { t.bind(v); $('#aPlay', v).onclick = () => play(its.map(qFromItem), 0, 'Mix ' + (n + 1)); $('#aShuf', v).onclick = () => play(its.map(qFromItem), Math.floor(Math.random() * its.length), 'Mix ' + (n + 1), null, { shuffle: true }); $('#aSave', v).onclick = () => ask('Nombre de la lista', 'Mix de ' + m.de.split(',')[0], async x => { const l = await surco.listCreate(x); await surco.listAdd(l, its.map(i => i.id)); await reload(); router.go('list', l); }); } };
};
function card(it) {
  return `<button class="card" data-it="${esc(it.id)}">${cover(it.cover, it.song)}<b>${esc(it.song)}</b><small>${esc(it.artist || 'Desconocido')}</small></button>`;
}
function listCard(l) {
  return `<button class="card" data-l="${esc(l.name)}">${l.name === 'Favoritas' ? `<div class="cv" style="background:linear-gradient(135deg,#F07A9A,#7A4BD6);font-size:42px">${ic('heart', true)}</div>` : mosaic(l.ids.slice(0, 4).map(i => BY.get(i)?.cover), l.name)}<b>${esc(l.name)}</b><small>${nc(l.ids.length)}</small></button>`;
}
function bindCards(v) {
  v.onclick = e => {
    const p = e.target.closest('[data-p]');
    if (p) { e.stopPropagation(); return playList(p.dataset.p); }
    const g = e.target.closest('[data-go]'); if (g) return router.go(g.dataset.go);
    const m = e.target.closest('[data-mix]'); if (m) return router.go('mix', +m.dataset.mix);
    const l = e.target.closest('[data-l]'); if (l) return router.go('list', l.dataset.l);
    const c = e.target.closest('[data-it]');
    if (c) { const it = BY.get(c.dataset.it); if (it) { const row = c.parentElement; const ids = $$('[data-it]', row).map(x => x.dataset.it); play(itemsOf(ids).map(qFromItem), ids.indexOf(it.id), 'Inicio'); } }
  };
  v.oncontextmenu = e => { const l = e.target.closest('[data-l]'); if (l) listMenu(e, l.dataset.l); };
}

// ---------- Biblioteca
let seccion = 0;
Pages.library = () => {
  const lists = [...LIB.lists].sort((a, b) => (a.name === 'Favoritas' ? -1 : b.name === 'Favoritas' ? 1 : a.name.localeCompare(b.name)));
  const L = lists.filter(l => !l.album), A = lists.filter(l => l.album);
  const fila = l => `<button class="fila" data-l="${esc(l.name)}">${l.name === 'Favoritas' ? `<div class="cv fav">${ic('heart', true)}</div>` : mosaic(l.ids.slice(0, 4).map(i => BY.get(i)?.cover), l.name)}<div><b>${esc(l.name)}</b><small>${l.album ? 'Álbum' : 'Lista'} · ${l.ids.length} ${l.ids.length === 1 ? 'canción' : 'canciones'}</small></div></button>`;
  const html = `<div class="cab"><h1>Biblioteca</h1><button class="ibtn" id="bMas">${ic('plus')}</button></div>
    <div class="chips"><button class="chip ${seccion ? '' : 'on'}" data-s="0">Listas · ${L.length}</button><button class="chip ${seccion ? 'on' : ''}" data-s="1">Álbumes · ${A.length}</button></div>
    ${seccion ? (A.length ? `<div class="grid">${A.map(listCard).join('')}</div>` : '<div class="empty"><b>Aún no hay álbumes</b>Abre un álbum desde Buscar y dale a «Guardar álbum».</div>')
      : `<button class="fila" data-go="all">${cover(null, '♪')}<div><b>Todas las canciones</b><small>${nc(LIB.items.length)}</small></div></button>${LIB.loose.length ? `<button class="fila" data-go="loose">${cover(null, '·')}<div><b>Canciones sin lista</b><small>${nc(LIB.loose.length)}</small></div></button>` : ''}${L.map(fila).join('')}`}`;
  return { html, bind: v => { bindCards(v); $$('[data-s]', v).forEach(b => b.onclick = e => { e.stopPropagation(); seccion = +b.dataset.s; router.render(); });
    $('#bMas', v).onclick = e => menu(e, [{ label: 'Nueva lista', icon: 'plus', run: nuevaLista }, { label: 'Añadir archivos de música', icon: 'folder', run: eligeMusica }, { label: 'Importar mis listas de otro Surco', icon: 'down', run: eligeDatos }]); } };
};

// ---------- Una lista
Pages.list = async (name) => {
  const l = listOf(name);
  if (!l) return { html: `<div class="empty"><b>Esa lista ya no existe</b></div>` };
  const its = itemsOf(l.ids);
  const rows = its.map(it => ({ it }));
  const secs = its.reduce((s, i) => s + (i.secs || 0), 0);
  const cloud = its.filter(i => i.cloud).length;
  const ctx = { list: name, rows, play: i => play(its.map(qFromItem), i, name, 'list:' + name) };
  const t = trackTable(rows, ctx);
  const recs = LIB.recs[name] || [];
  const cv = name === 'Favoritas' ? `<div class="cv" style="background:linear-gradient(135deg,#F07A9A,#7A4BD6)">${ic('heart', true)}</div>` : mosaic(its.slice(0, 4).map(i => i.cover), name);
  $('#main').style.setProperty('--hue', name === 'Favoritas' ? '#5B3A7A' : '#1F5A55');
  let html = `<div class="hero">${cv}<div><div class="kind">${l.album ? 'Álbum' : 'Lista'}</div><h1>${esc(name)}</h1><div class="meta">${nc(its.length)}${secs ? ' · ' + Math.round(secs / 60) + ' min' : ''}${cloud ? ` · ${cloud} sin descargar` : ''}</div></div></div>
    <div class="actions"><button class="play" id="lPlay" title="Reproducir">${ic('play', true)}</button><button class="ibtn" id="lShuf" title="Aleatorio">${ic('shuffle')}</button>
    ${cloud ? `<button class="pill" id="lDl">${ic('down')} ${cloud}</button>` : ''}
    <button class="pill" id="lRec">${ic('sparkle')} Recomendar</button><button class="ibtn" id="lMore" title="Más">${ic('more')}</button></div>`;
  html += its.length ? t.html : `<div class="empty"><b>Esta lista está vacía</b>Busca canciones y guárdalas aquí, o dale a «Recomendar».</div>`;
  if (recs.length) {
    html += `<div class="recs"><h2>Recomendadas para esta lista <a id="rMore">5 más</a></h2><div class="tracks">${recs.map((s, i) => `<div class="tr nolist" data-r="${i}"><span class="n">${ic('sparkle')}</span><span class="tt">${cover(s.cover, s.song)}<div><b>${esc(s.song)}</b><small>${artistLinks(s.artist)}</small></div></span><span class="dur">${s.secs ? fmt(s.secs) : ''}</span><span class="acts"><button data-k="keep" title="Dejar en la lista">${ic('check')}</button><button data-k="drop" title="Quitar">${ic('x')}</button></span></div>`).join('')}</div></div>`;
  }
  return {
    html, bind: v => {
      t.bind(v);
      $('#lPlay', v).onclick = () => playList(name);
      $('#lShuf', v).onclick = () => playList(name, true);
      $('#lMore', v).onclick = e => listMenu(e, name);
      if ($('#lDl', v)) $('#lDl', v).onclick = () => { its.filter(i => i.cloud).forEach(downloadCloud); };
      $('#lRec', v).onclick = () => recommend(name);
      if ($('#rMore', v)) $('#rMore', v).onclick = () => recommend(name);
      $$('[data-r]', v).forEach(r => {
        const s = recs[+r.dataset.r];
        r.onclick = e => { if (!e.target.closest('button,a')) playRadio(s); };
        $$('[data-k]', r).forEach(b => b.onclick = async () => {
          const left = (LIB.recs[name] || []).filter(x => x !== s);
          await surco.recsSet(name, left);
          if (b.dataset.k === 'keep') await saveSong(s, name);
          await reload();
        });
      });
    },
  };
};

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

Pages.loose = () => {
  const its = itemsOf(LIB.loose).sort((a, b) => b.added - a.added);
  const rows = its.map(it => ({ it }));
  const t = trackTable(rows, { rows, play: i => play(its.map(qFromItem), i, 'Canciones sin lista') });
  return { html: `<div class="hero">${cover(null, '♪')}<div><div class="kind">Carpeta</div><h1>Canciones sin lista</h1><div class="meta">${its.length} canciones</div></div></div><div class="actions"><button class="play" id="aPlay">${ic('play', true)}</button><button class="ibtn" id="aShuf">${ic('shuffle')}</button></div>` + (its.length ? t.html : '<div class="empty">No hay canciones sueltas.</div>'),
    bind: v => { t.bind(v); $('#aPlay', v).onclick = () => play(its.map(qFromItem), 0, 'Canciones sin lista'); $('#aShuf', v).onclick = () => play(its.map(qFromItem), Math.floor(Math.random() * its.length), 'Canciones sin lista', null, { shuffle: true }); } };
};
Pages.all = () => {
  const its = [...LIB.items].sort((a, b) => b.added - a.added);
  const rows = its.map(it => ({ it }));
  const t = trackTable(rows, { rows, showList: true, play: i => play(its.map(qFromItem), i, 'Todas las canciones') });
  return { html: `<h1>Todas las canciones</h1><div class="actions"><button class="play" id="aPlay">${ic('play', true)}</button><button class="ibtn" id="aShuf">${ic('shuffle')}</button></div>` + t.html,
    bind: v => { t.bind(v); $('#aPlay', v).onclick = () => play(its.map(qFromItem), 0, 'Todas las canciones'); $('#aShuf', v).onclick = () => play(its.map(qFromItem), Math.floor(Math.random() * its.length), 'Todas las canciones', null, { shuffle: true }); } };
};

// ---------- Buscar
Pages.search = async (_, token) => {
  const genres = await dz('genre');
  if (!genres) return { html: `<h1>Buscar</h1><div class="empty"><b>Sin conexión</b>Lo que tienes descargado está en tu Biblioteca.</div>` };
  const g = (genres?.data || []).filter(x => x.id !== 0).slice(0, 18);
  const colors = ['#E8875A', '#4DB6A9', '#7A4BD6', '#D6457A', '#3E8F86', '#C9A13B', '#3B6FC9', '#8F3E6E', '#2D8F5A', '#B65A3E'];
  return {
    html: `<h1>Explorar</h1><div class="grid">${g.map((x, i) => `<button class="card" data-g="${x.id}" data-n="${esc(x.name)}" style="background:${colors[i % colors.length]};height:100px;overflow:hidden"><b style="font-size:17px;margin:0">${esc(x.name)}</b><img src="${esc(x.picture_medium)}" style="position:absolute;right:-14px;bottom:-8px;width:70px;height:70px;transform:rotate(22deg);border-radius:6px;box-shadow:0 6px 18px rgba(0,0,0,.4)"></button>`).join('')}</div>`,
    bind: v => { v.onclick = e => { const b = e.target.closest('[data-g]'); if (b) router.go('genre', { id: b.dataset.g, name: b.dataset.n }); }; },
  };
};

Pages.genre = async ({ id, name }) => {
  const ar = await dz(`genre/${id}/artists`);
  const as = (ar?.data || []).slice(0, 30);
  return { html: `<h1>${esc(name)}</h1><div class="grid">${as.map(a => `<button class="card round" data-a="${a.id}">${cover(a.picture_medium, a.name)}<b>${esc(a.name)}</b><small>Artista</small></button>`).join('')}</div>`,
    bind: v => { v.onclick = e => { const b = e.target.closest('[data-a]'); if (b) router.go('artist', +b.dataset.a); }; } };
};

Pages.searchQ = async (q, token) => {
  $('#q').value = q;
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
  const songs = (top?.data || []).map(dzSong);
  const als = albums?.data || [];
  const full = als.filter(x => x.record_type === 'album'), singles = als.filter(x => x.record_type !== 'album');
  const mine = LIB.items.filter(i => Lyrics.same(i.artist.split(',')[0], a.name));
  const rows = songs.map(s => ({ s }));
  const t = trackTable(rows, { rows, play: i => play(songs.map(qFromSong), i, a.name, 'artist:' + id) });
  $('#main').style.setProperty('--hue', '#3E5F5A');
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
  const rows = songs.map(s => ({ s }));
  const t = trackTable(rows, { rows, play: i => play(songs.map(qFromSong), i, al.title, 'album:' + id) });
  $('#main').style.setProperty('--hue', '#4A3E5F');
  return {
    html: `<div class="hero">${cover(al.cover_big || al.cover_medium, al.title)}<div><div class="kind">${al.record_type === 'album' ? 'Álbum' : al.record_type === 'ep' ? 'EP' : 'Sencillo'}</div><h1>${esc(al.title)}</h1><div class="meta"><a data-artist="${esc(al.artist?.name)}" style="color:#fff;font-weight:700;cursor:pointer">${esc(al.artist?.name)}</a> · ${esc(String(al.release_date || '').slice(0, 4))} · ${songs.length} canciones</div></div></div>
      <div class="actions"><button class="play" id="alPlay">${ic('play', true)}</button><button class="ibtn" id="alShuf">${ic('shuffle')}</button><button class="pill" id="alSave">${ic('plus')} Guardar álbum</button></div>${t.html}`,
    bind: v => {
      t.bind(v);
      $('#alPlay', v).onclick = () => play(songs.map(qFromSong), 0, al.title, 'album:' + id);
      $('#alShuf', v).onclick = () => play(songs.map(qFromSong), Math.floor(Math.random() * songs.length), al.title, 'album:' + id, { shuffle: true });
      $('#alSave', v).onclick = () => pickList(`Guardar «${al.title}» en…`, async l => { for (const s of songs) await saveSong(s, l); });
      $('#alSave', v).onclick = async () => { const n = await surco.listCreate(al.title, true); for (const s of songs) { if (CFG.saveMode === 'download') surco.download({ ...s, list: n }); else surco.cloudAdd(s, n); } await reload(); toast(`Álbum guardado en tu Biblioteca`); };
    },
  };
};

// ---------- Descargas y ajustes
Pages.downloads = () => ({
  html: `<h1>Descargas</h1>${JOBS.length ? JOBS.map(j => `<div class="set job"><div><b>${esc(j.title)}</b><small>${esc(j.status)}${j.p > 0 && j.p < 1 ? ' · ' + Math.round(j.p * 100) + ' %' : ''}</small><div class="pb"><i style="width:${Math.round((j.p || 0) * 100)}%"></i></div></div></div>`).join('') : '<div class="empty"><b>No hay descargas en marcha</b>Lo que descargues aparecerá aquí y se podrá escuchar sin internet.</div>'}`,
});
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

Pages.settings = async () => {
  CFG = surco.cfgGet();
  const y = surco.yo(), c = surco.srv(), e = await surco.espacio(), hoy = new Date().toISOString().slice(0, 10);
  let adm = null;
  if (y && y.admin && c.base) { try { adm = await surco.pide('/api/admin/todo'); } catch {} }
  const via = c.via === 'túnel' ? 'Conectado por el túnel de reserva' : c.via === 'directa' ? 'Conectado directamente a casa' : 'Conectado';
  const hace = c.sinc ? new Date(c.sinc).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  return {
    html: `<h1>Tú</h1>
      <div class="set"><div class="ini gr">${esc((y ? y.nombre : '?').charAt(0).toUpperCase())}</div><div><b>${y ? esc(y.nombre) : 'Sin cuenta'}</b><small>${y ? (hace ? 'Listas al día: ' + hace : 'Tus listas se guardan en tu cuenta') : 'Tu música está solo en este móvil'}</small></div>
        ${y ? '<button class="pill" id="sSal">Salir</button>' : '<button class="pill fill" id="sEnt">Entrar</button>'}</div>
      <div class="set"><div><b><i class="punto ${c.base ? 'ok' : ''}"></i>Servidor</b><small>${c.base ? via : c.hay ? 'No se puede conectar ahora. Lo descargado suena igual' : 'Todavía no está puesto en marcha'}</small></div><button class="pill" id="sRec">${c.hay ? 'Probar' : 'Dirección'}</button></div>
      <div class="set col"><div><b>Al guardar canciones</b><small>Descargadas suenan sin internet; sin descargar no ocupan espacio.</small></div><div class="seg"><button data-m="cloud" class="${CFG.saveMode !== 'download' ? 'on' : ''}">Sin descargar</button><button data-m="download" class="${CFG.saveMode === 'download' ? 'on' : ''}">Descargarlas</button></div></div>
      <div class="set col"><div><b>Música en este móvil</b><small>${e.canciones} canciones · ${mb(e.bytes)}. Si borras la app se pierden las descargas.</small></div><button class="pill" id="sFil">${ic('plus')} Añadir archivos</button></div>
      <div class="set col"><div><b>Tus listas en un archivo</b><small>Para traerlas del Surco de iPhone, Android o PC, o llevártelas. Impórtalo una sola vez para no duplicar escuchas.</small></div><div class="dos"><button class="pill" id="dImp">Importar</button><button class="pill" id="dExp">Exportar</button></div></div>
      ${y ? `<div class="set"><div><b>Contraseña</b></div><button class="pill" id="sCla">Cambiar</button></div>` : ''}
      ${adm ? `<h2>Administrar</h2><div class="set col"><div><b>Invitar a un amigo</b><small>Cada código vale para una cuenta, durante 14 días.</small></div><button class="pill fill" id="aInv">Crear código</button></div>
        <div class="set col"><div><b>Cuentas (${adm.usuarios.length})</b></div>${adm.usuarios.map(u => `<div class="us"><span>${esc(u.nombre)}${u.admin ? ' · admin' : ''}<small>${u.visto ? 'Última vez: ' + new Date(u.visto).toLocaleDateString('es-ES') : 'Sin sesión abierta'}</small></span><button class="ibtn" data-us="${esc(u.id)}">${ic('more')}</button></div>`).join('')}</div>
        <div class="set col"><div><b>Copia de seguridad</b><small>Cuentas y listas de todos. Guárdala fuera del Oppo, y no la compartas. En el servidor hay ${adm.audio.canciones} canciones preparadas (${mb(adm.audio.bytes)}).</small></div><button class="pill" id="aCop">Descargar copia</button></div>` : ''}
      <div class="muted small pie">Surco web ${surco.VERSION}${c.hay ? ` · <a id="sDir">Dirección del servidor</a>` : ''}</div>`,
    bind: v => {
      const cl = (id, f) => { const b = $('#' + id, v); if (b) b.onclick = f; };
      const dir = () => { ask('Dirección del servidor', c.manual || 'https://', async t => { try { const [u, cod] = t.trim().split('#'); const ok = await surco.setServidor(u === 'https://' ? '' : u); if (ok && cod && !surco.yo()) { surco.setInvitacion(cod); surco.setSolo(null); return location.reload(); } toast(ok ? 'Conectado' : 'No responde'); } catch (x) { toast(x.message); } router.render(true); }); };
      cl('sEnt', () => { surco.setSolo(null); location.reload(); });
      cl('sSal', () => confirmBox('¿Salir de tu cuenta?', 'Tus listas se quedan guardadas en ella.', 'Salir', async () => { audio.pause(); await surco.sal(); location.reload(); }));
      cl('sRec', async () => { if (!c.hay) return dir(); toast('Conectando…'); toast(await surco.conecta() ? 'Conectado' : 'No responde'); router.render(true); });
      cl('sDir', dir); cl('sFil', eligeMusica); cl('dImp', eligeDatos);
      cl('dExp', () => comparte(`Surco-datos-${hoy}.json`, surco.dataExport()));
      cl('sCla', () => modal(`<h3>Cambiar contraseña</h3><input class="f" id="c1" type="password" placeholder="La actual" autocomplete="current-password"><input class="f" id="c2" type="password" placeholder="La nueva (8 o más)" autocomplete="new-password"><div class="row2"><button class="pill" id="cNo">Cancelar</button><button class="pill fill" id="cOk">Cambiar</button></div>`, m => {
        $('#cNo', m).onclick = closeModal;
        $('#cOk', m).onclick = async () => { try { const viejo = $('#c1', m).value, nueva = $('#c2', m).value; await surco.pide('/api/clave', { vieja: viejo, nueva }); await surco.entra({ nombre: y.nombre, pass: nueva }); closeModal(); toast('Contraseña cambiada'); } catch (x) { toast(x.message); } };
      }));
      cl('aInv', async () => {
        try { const { codigo } = await surco.pide('/api/admin/invitar', { usos: 1 }); const t = `Surco: abre ${location.origin + location.pathname} en Safari, dale a Compartir → «Añadir a pantalla de inicio», abre la app y crea tu cuenta con este código: ${codigo}`;
          modal(`<h3>Código de invitación</h3><div class="codigo">${esc(codigo)}</div><div class="row2"><button class="pill" id="iNo">Cerrar</button><button class="pill fill" id="iSi">Enviar</button></div>`, m => { $('#iNo', m).onclick = closeModal; $('#iSi', m).onclick = () => navigator.share ? navigator.share({ text: t }).catch(() => {}) : navigator.clipboard.writeText(t).then(() => toast('Copiado')); }); } catch (x) { toast(x.message); }
      });
      cl('aCop', async () => { try { const o = await surco.pide('/api/admin/copia', null, 60000); modal(`<h3>Copia lista</h3><div class="muted">Elige dónde guardarla.</div><div class="row2"><button class="pill fill" id="gC">Guardar</button></div>`, m => { $('#gC', m).onclick = () => { closeModal(); comparte(`surco-copia-${hoy}.json`, o); }; }); } catch (x) { toast(x.message); } });
      $$('[data-us]', v).forEach(b => b.onclick = ev => { const id = b.dataset.us; menu(ev, [
        { label: 'Ponerle otra contraseña', icon: 'edit', run: () => ask('Contraseña nueva para ' + id, '', async n => { try { await surco.pide('/api/admin/clave', { id, nueva: n }); toast('Cambiada: ya puede entrar con ella'); } catch (x) { toast(x.message); } }) },
        ...(id === y.nombre.toLowerCase() ? [] : [{ label: 'Borrar la cuenta', icon: 'trash', run: () => confirmBox('¿Borrar a ' + id + '?', 'Se borran su cuenta y sus listas del servidor. No se puede deshacer.', 'Borrar', async () => { try { await surco.pide('/api/admin/borrar', { id }); router.render(true); } catch (x) { toast(x.message); } }) }])]); });
      $$('[data-m]', v).forEach(b => b.onclick = () => { surco.cfgSet({ saveMode: b.dataset.m }); router.render(true); });
    },
  };
};
surco.on('conexion', () => { if (router.cur && router.cur.page === 'settings' && $('#modal').classList.contains('hidden')) router.render(true); });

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

// ============================================================ arranque

/** Entrar, crear cuenta o usarla sin cuenta */
async function puerta(aviso) {
  const g = $('#gate'); g.classList.remove('hidden');
  // dirección de prueba con invitación incluida (https://…#CÓDIGO)
  const inv = surco.invitacion(); let nueva = !!inv; if (inv) $('#gInv').value = inv;
  const pinta = () => {
    $('#gInv').classList.toggle('hidden', !nueva); $('#gateGo').textContent = nueva ? 'Crear cuenta' : 'Entrar';
    $('#gCam').textContent = nueva ? 'Ya tengo cuenta' : 'Tengo una invitación'; $('#gPas').autocomplete = nueva ? 'new-password' : 'current-password';
  };
  pinta(); $('#gateErr').textContent = aviso || '';
  const estado = () => { const s = surco.srv(); $('#gEst').textContent = s.base ? '' : s.hay ? 'No se puede conectar con el servidor' : 'El servidor todavía no está en marcha. De momento puedes usarla con tus archivos.'; };
  surco.conecta().then(estado);
  await new Promise(fin => {
    const sale = () => { g.classList.add('hidden'); fin(); };
    $('#gCam').onclick = () => { nueva = !nueva; pinta(); };
    $('#gSolo').onclick = () => { surco.setSolo(true); sale(); };
    $('#gForm').onsubmit = async e => {
      e.preventDefault(); const b = $('#gateGo'); if (b.disabled) return; b.disabled = true; $('#gateErr').textContent = '';
      try { await surco.entra({ nombre: $('#gNom').value, pass: $('#gPas').value, ...(nueva ? { invitacion: $('#gInv').value } : {}) }, nueva); document.activeElement && document.activeElement.blur(); sale(); }
      catch (x) { $('#gateErr').textContent = x.message; const f = $('#gForm'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); }
      finally { b.disabled = false; }
    };
  });
}

/** Instalada en el iPhone: se ocupa la pantalla entera, hasta el borde de abajo */
function ajustaAlto() {
  const inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const alto = screen.height, falta = alto - innerHeight;
  // solo si lo que falta es la barra de estado; con el teclado abierto o girado no se toca
  if (inst && /iPhone/.test(navigator.userAgent) && innerWidth < innerHeight && falta >= 0 && falta < 80) document.documentElement.style.setProperty('--alto', alto + 'px');
}
ajustaAlto(); addEventListener('resize', ajustaAlto); addEventListener('pageshow', ajustaAlto);

// nada de zoom
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

(async function start() {
  if ('serviceWorker' in navigator) {
    const habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    // versión nueva: se aplica sola si no hay nada sonando
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && audio.paused && $('#gate').classList.contains('hidden')) location.reload(); });
  }
  await surco.abre();
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (!instalada && /iPhone|iPad/.test(navigator.userAgent)) $('#gIns').classList.remove('hidden');
  if (!surco.yo() && !surco.solo()) await puerta();
  else surco.conecta();
  CFG = surco.cfgGet();
  paintModes();
  await reload();
  router.go('home');
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  let av = false;
  surco.on('sesion', async () => { if (av) return; av = true; await surco.sal(); await surco.abre(); await puerta('Tu sesión ha caducado. Entra otra vez'); av = false; await reload(); router.go('home'); });
})();

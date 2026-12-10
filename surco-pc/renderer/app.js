// Surco para PC — interfaz
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, f) => `<svg class="i${f ? ' f' : ''}"><use href="#i-${n}"/></svg>`;
const norm = Lyrics.norm;
const fmt = s => { if (!isFinite(s) || s <= 0) return '0:00'; s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fileUrl = p => 'surcofile://f/' + encodeURIComponent(p);
const sleep = ms => new Promise(r => setTimeout(r, ms));

let LIB = { items: [], lists: [], loose: [], plays: {}, recent: [], recs: {} };
let BY = new Map();
let CFG = { saveMode: 'download', volume: 0.9 };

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
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(ev.clientX, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(ev.clientY, innerHeight - r.height - 8) + 'px';
  m.onclick = e => { const b = e.target.closest('button'); if (!b) return; m.classList.add('hidden'); items[+b.dataset.i].run(); };
}
document.addEventListener('click', () => $('#menu').classList.add('hidden'));
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#menu').classList.add('hidden'); closeModal(); } });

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

function renderSide() {
  const cur = router.cur && router.cur.page === 'list' ? router.cur.arg : null;
  const lists = [...LIB.lists].sort((a, b) => (a.name === 'Favoritas' ? -1 : b.name === 'Favoritas' ? 1 : a.name.localeCompare(b.name)));
  $('#sideScroll').innerHTML = lists.map(l => `<button class="sl ${cur === l.name ? 'on' : ''}" data-l="${esc(l.name)}">
    ${l.name === 'Favoritas' ? `<div class="cv" style="background:linear-gradient(135deg,#F07A9A,#7A4BD6)">${ic('heart', true)}</div>` : mosaic(l.ids.slice(0, 4).map(i => BY.get(i)?.cover), l.name)}
    <div><b>${esc(l.name)}</b><small>Lista · ${l.ids.length} ${l.ids.length === 1 ? 'canción' : 'canciones'}</small></div></button>`).join('')
    + `<button class="sl ${router.cur?.page === 'loose' ? 'on' : ''}" data-loose="1">${cover(null, '♪')}<div><b>Canciones sin lista</b><small>${LIB.loose.length} canciones</small></div></button>`;
}
$('#sideScroll').addEventListener('click', e => {
  const b = e.target.closest('.sl'); if (!b) return;
  if (b.dataset.loose) router.go('loose'); else router.go('list', b.dataset.l);
});
$('#sideScroll').addEventListener('contextmenu', e => { const b = e.target.closest('.sl'); if (b && b.dataset.l) listMenu(e, b.dataset.l); });
$('#newList').onclick = () => ask('Nombre de la nueva lista', '', async n => { const name = await surco.listCreate(n); await reload(); router.go('list', name); });

// portadas que faltan (archivos propios): se buscan en Deezer poco a poco
let coverBusy = false;
async function fillCovers() {
  if (coverBusy) return; coverBusy = true;
  try {
    const todo = LIB.items.filter(i => i.local && !i.cover && !fillCovers.tried.has(i.id)).slice(0, 40);
    for (const it of todo) {
      fillCovers.tried.add(it.id);
      const d = await surco.json(`https://api.deezer.com/search?limit=1&q=${encodeURIComponent((it.artist + ' ' + it.song).trim())}`);
      const t = d && d.data && d.data[0];
      if (t && t.album && t.album.cover_medium && (Lyrics.same(t.title_short || t.title, it.song))) {
        it.cover = t.album.cover_medium;
        await surco.metaSet(it.id, { cover: it.cover, secs: it.secs || t.duration || 0 });
      }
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
  P.label = label; P.source = source;
  P.radio = !!opts.radio; P.radioSeen = new Set(); P.radioPool = []; P.radioWaiting = false;
  load(true);
  renderQueue();
}
function shuffled(order, first) {
  const rest = order.filter(i => i !== first);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return first != null && first >= 0 ? [first, ...rest] : rest;
}

async function srcFor(q) {
  if (q.path) return fileUrl(q.path);
  if (!q.video) {
    q.video = await surco.ytFind(q.song, q.artist);
    if (q.video && q.cloud && q.id) surco.cloudSetVideo(q.id, q.video);
  }
  return q.video ? 'surcoaudio://v/' + q.video : null;
}

async function load(autoplay) {
  const q = P.cur; if (!q) return;
  P.tries = 0; P.logged = false;
  const key = q.key; P.loadingKey = key;
  updateNow(); autoArm(); radioTopUp();
  setPlayIcon('loading');
  const src = await srcFor(q);
  if (P.loadingKey !== key) return;
  if (!src) { toast('No se encontró «' + q.song + '» en YouTube'); return next(true); }
  audio.src = src;
  if (autoplay) audio.play().catch(() => {});
  warmNext();
}

async function warmNext() {
  const n = P.queue[P.order[P.pos + 1]];
  if (!n || n.path) return;
  await sleep(1500);
  if (!n.video) { n.video = await surco.ytFind(n.song, n.artist); if (n.video && n.cloud && n.id) surco.cloudSetVideo(n.id, n.video); }
  if (n.video) surco.ytWarm(n.video);
}

function next(auto) {
  if (!P.queue.length) return;
  if (auto && P.repeat === 2) { audio.currentTime = 0; audio.play(); return; }
  if (P.pos + 1 < P.order.length) { P.pos++; load(true); }
  else if (P.radio) { P.radioWaiting = true; radioTopUp(); }
  else if (P.repeat === 1 || !auto) { P.pos = 0; load(true); }
  else { audio.pause(); setPlayIcon(); }
  renderQueue();
}
function prev() {
  if (audio.currentTime > 3 || P.pos === 0) { audio.currentTime = 0; return; }
  P.pos--; load(true); renderQueue();
}
function toggle() { if (!P.cur) return; if (audio.paused) audio.play(); else audio.pause(); }
function seek(t) { if (isFinite(t)) audio.currentTime = t; }

audio.addEventListener('play', () => setPlayIcon());
audio.addEventListener('pause', () => setPlayIcon());
audio.addEventListener('playing', () => setPlayIcon());
audio.addEventListener('waiting', () => setPlayIcon('loading'));
audio.addEventListener('ended', () => next(true));
audio.addEventListener('loadedmetadata', () => {
  const q = P.cur;
  if (q && q.id && q.path && isFinite(audio.duration) && !q.secs) { q.secs = audio.duration; surco.metaSet(q.id, { secs: Math.round(audio.duration) }); }
});
audio.addEventListener('timeupdate', () => {
  updateTime();
  const q = P.cur;
  if (q && !P.logged && audio.currentTime > 30) { P.logged = true; surco.playLog(q.id || q.key); }
});
audio.addEventListener('error', async () => {
  const q = P.cur; if (!q || !audio.src) return;
  P.tries++;
  if (q.path || P.tries > 3) { toast('No se pudo reproducir «' + q.song + '»'); return next(true); }
  // 1: enlace nuevo; 2-3: otra versión en YouTube
  if (q.video) {
    surco.ytForget(q.video);
    if (P.tries >= 2) { const alt = await surco.ytAlt((q.artist + ' ' + q.song).trim(), q.video); if (alt) q.video = alt; }
  }
  const t = audio.currentTime;
  audio.src = 'surcoaudio://v/' + q.video + '?r=' + P.tries;
  audio.play().then(() => { if (t > 1) audio.currentTime = t; }).catch(() => {});
});

function setPlayIcon(state) {
  const b = $('#bPlay');
  if (state === 'loading' && !audio.paused) b.innerHTML = `<svg class="i loading"><circle cx="12" cy="12" r="8" stroke-dasharray="30 60"/></svg>`;
  else if (state === 'loading') b.innerHTML = `<svg class="i loading"><circle cx="12" cy="12" r="8" stroke-dasharray="30 60"/></svg>`;
  else b.innerHTML = audio.paused ? ic('play', true) : ic('pause', true);
  $('#vinyl').classList.toggle('on', !audio.paused);
  $('#arm').classList.toggle('on', !audio.paused);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
}

function updateNow() {
  const q = P.cur;
  if (!q) { $('#np').innerHTML = ''; return; }
  $('#np').innerHTML = `${cover(q.cover, q.song)}<div><b id="npT">${esc(q.song)}</b><small>${artistLinks(q.artist)}</small></div>
    <button class="ibtn ${q.id && isFav(q.id) ? 'on' : ''}" id="npFav" title="${q.temp ? 'Guardar' : 'Favoritas'}">${q.temp ? ic('plus') : ic('heart', q.id && isFav(q.id))}</button>`;
  $('#np .cv').onclick = () => openNow(true);
  $('#npT').onclick = () => openNow(true);
  $('#npFav').onclick = () => {
    if (q.temp) return saveSong(q);
    if (!q.id) return;
    (isFav(q.id) ? surco.listRemove('Favoritas', q.id) : surco.listAdd('Favoritas', [q.id])).then(reload).then(updateNow);
  };
  $('#vinylLbl').style.backgroundImage = q.cover ? `url('${q.cover}')` : '';
  $('#nowTitle').textContent = q.song;
  $('#nowArtist').innerHTML = artistLinks(q.artist);
  $('#nowFrom').textContent = P.label || 'Surco';
  document.title = q.song + ' · ' + (q.artist || 'Surco');
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: q.song, artist: q.artist, album: P.label, artwork: q.cover ? [{ src: q.cover, sizes: '250x250' }] : [] });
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

function updateTime() {
  const d = audio.duration, t = audio.currentTime;
  $('#tNow').textContent = fmt(t);
  $('#tDur').textContent = fmt(isFinite(d) ? d : (P.cur?.secs || 0));
  const f = isFinite(d) && d > 0 ? t / d : 0;
  $('#seek .fl').style.width = (f * 100) + '%';
  $('#seek .kn').style.left = (f * 100) + '%';
}

function slider(el, onSet) {
  const set = e => { const r = el.getBoundingClientRect(); onSet(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
  el.addEventListener('mousedown', e => { set(e); const mv = ev => set(ev); const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); }; addEventListener('mousemove', mv); addEventListener('mouseup', up); });
}
slider($('#seek'), f => { if (isFinite(audio.duration)) seek(f * audio.duration); });
slider($('#vol'), f => setVol(f));
function setVol(v) { audio.volume = v; audio.muted = false; $('#vol .fl').style.width = v * 100 + '%'; $('#vol .kn').style.left = v * 100 + '%'; $('#bMute').innerHTML = ic(v === 0 ? 'mute' : 'vol'); CFG.volume = v; clearTimeout(setVol.t); setVol.t = setTimeout(() => surco.cfgSet({ volume: v }), 400); }
$('#bMute').onclick = () => { audio.muted = !audio.muted; $('#bMute').innerHTML = ic(audio.muted ? 'mute' : 'vol'); };

$('#bPlay').onclick = toggle;
$('#bNext').onclick = () => next(false);
$('#bPrev').onclick = prev;
$('#bShuffle').onclick = () => {
  if (!P.queue.length) { P.shuffle = !P.shuffle; return paintModes(); }
  P.shuffle = !P.shuffle;
  const curIdx = P.order[P.pos];
  if (P.shuffle) { P.order = shuffled(P.queue.map((_, i) => i), curIdx); P.pos = 0; }
  else { P.order = P.queue.map((_, i) => i); P.pos = curIdx; }
  paintModes(); renderQueue();
};
$('#bRepeat').onclick = () => { P.repeat = (P.repeat + 1) % 3; paintModes(); };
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
$('#qList').addEventListener('click', e => { const r = e.target.closest('.qi'); if (!r) return; P.pos = +r.dataset.p; load(true); renderQueue(); });
$('#bQueue').onclick = () => { $('#queue').classList.toggle('hidden'); $('#bQueue').classList.toggle('on', !$('#queue').classList.contains('hidden')); renderQueue(); };
$('#qClose').onclick = () => $('#bQueue').click();

// ============================================================ guardar / descargar

async function saveSong(s, list) {
  const go = async l => {
    const o = { song: s.song, artist: s.artist, cover: s.cover, video: s.video || null, secs: s.secs || 0, list: l };
    if (CFG.saveMode === 'cloud') { const ok = await surco.cloudAdd(o, l); toast(ok ? `Guardada en «${l}» (sin descargar)` : `Ya estaba en «${l}»`); await reload(); }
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
surco.on('lib:changed', () => reload());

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
        <span class="tt">${cover(s.cover, s.song)}<div><b>${esc(s.song)}${it && it.cloud ? `<span class="cloudTag" title="Guardada sin descargar">${ic('cloud')}</span>` : ''}</b><small>${artistLinks(s.artist)}</small></div></span>
        ${showList ? `<span class="col">${esc(it ? (it.list || 'Sin lista') : (s.album || ''))}</span>` : ''}
        <span class="dur">${s.secs ? fmt(s.secs) : ''}</span>
        <span class="acts">
          ${it ? `<button data-a="fav" class="${isFav(it.id) ? 'keep' : ''}" title="Favoritas" style="${isFav(it.id) ? 'color:#F07A9A' : ''}">${ic('heart', isFav(it.id))}</button>` : `<button data-a="save" title="Guardar">${ic('plus')}</button>`}
          ${it && it.cloud ? `<button data-a="dl" title="Descargar">${ic('down')}</button>` : ''}
          <button data-a="more" title="Más">${ic('more')}</button>
        </span></div>`;
    }).join('')}</div>`;
  const bind = root => {
    const box = root.id === uid ? root : root.querySelector('#' + uid);
    if (!box) return;
    $$('.tr[data-i]', box).forEach(row => {
      const i = +row.dataset.i, r = rows[i], it = r.it, s = r.s || it;
      row.ondblclick = () => ctx.play(i);
      row.onclick = e => { if (e.target.closest('button,a')) return; $$('.tr.sel', box).forEach(x => x.classList.remove('sel')); row.classList.add('sel'); };
      row.oncontextmenu = e => songMenu(e, r, ctx);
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
    if (it.path) items.push({ label: 'Mostrar en la carpeta', icon: 'folder', run: () => surco.showFile(it.path) });
    items.push({ label: 'Ir al artista', icon: 'search', run: () => router.go('artistName', s.artist.split(',')[0]) });
    items.push('-', { label: it.cloud ? 'Borrar de Surco' : 'Borrar (a la papelera)', icon: 'trash', run: () => confirmBox('¿Borrar «' + s.song + '»?', it.cloud ? 'Se quita de Surco.' : 'El archivo va a la papelera del ordenador.', 'Borrar', async () => { await surco.songDelete(it.id); reload(); }) });
  } else {
    items.push({ label: 'Guardar en una lista', icon: 'plus', run: () => saveSong(s) });
    items.push({ label: 'Ir al artista', icon: 'search', run: () => router.go('artistName', s.artist.split(',')[0]) });
  }
  menu(e, items);
}
function rowsIndex(ctx, r) { return ctx.rows ? ctx.rows.indexOf(r) : 0; }
function addNext(q) {
  if (!P.queue.length) return play([q], 0, 'Surco');
  P.queue.push(q); P.order.splice(P.pos + 1, 0, P.queue.length - 1); renderQueue();
}

function listMenu(e, name) {
  const l = listOf(name);
  menu(e, [
    { label: 'Reproducir', icon: 'play', run: () => playList(name) },
    { label: 'Aleatorio', icon: 'shuffle', run: () => playList(name, true) },
    ...(name !== 'Favoritas' ? ['-', { label: 'Cambiar nombre', icon: 'edit', run: () => ask('Nuevo nombre', name, async n => { const nn = await surco.listRename(name, n); await reload(); if (router.cur?.arg === name) router.go('list', nn); }) },
      { label: 'Borrar lista', icon: 'trash', run: () => confirmBox(`¿Borrar «${name}»?`, 'Las canciones descargadas no se borran: pasan a «Canciones sin lista».', 'Borrar', async () => { await surco.listDelete(name); await reload(); router.go('library'); }) }] : []),
    '-', { label: 'Abrir carpeta', icon: 'folder', run: () => surco.openFolder(LIB.root + '/Listas/' + name) },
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
  go(page, arg) { this.stack = this.stack.slice(0, this.idx + 1); this.stack.push({ page, arg }); this.idx = this.stack.length - 1; this.show(); },
  back() { if (this.idx > 0) { this.idx--; this.show(); } },
  fwd() { if (this.idx < this.stack.length - 1) { this.idx++; this.show(); } },
  show() {
    this.cur = this.stack[this.idx];
    $('#back').disabled = this.idx <= 0; $('#fwd').disabled = this.idx >= this.stack.length - 1;
    $$('.nav').forEach(n => n.classList.toggle('on', n.dataset.go === this.cur.page || (this.cur.page === 'searchQ' && n.dataset.go === 'search')));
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
$('#fwd').onclick = () => router.fwd();
$('#nav').onclick = e => { const b = e.target.closest('.nav'); if (b) { openNow(false); router.go(b.dataset.go); if (b.dataset.go === 'search') setTimeout(() => $('#q').focus(), 50); } };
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
  const quick = lists.slice(0, 8);
  let html = `<h1>${hello}</h1>`;
  if (!LIB.items.length) {
    html += `<div class="empty"><b>Aún no hay música</b>Busca canciones y descárgalas o guárdalas, o pon tus archivos en la carpeta de Surco:<br><br><button class="pill" id="openRoot">${ic('folder')} Abrir carpeta de música</button>&nbsp; <button class="pill fill" id="goSearch">${ic('search')} Buscar música</button></div>`;
    return { html, bind: v => { $('#openRoot', v).onclick = () => surco.openFolder(); $('#goSearch', v).onclick = () => router.go('search'); } };
  }
  html += `<div class="quick">${quick.map(l => `<button class="qk" data-l="${esc(l.name)}">${l.name === 'Favoritas' ? `<div class="cv" style="background:linear-gradient(135deg,#F07A9A,#7A4BD6)">${ic('heart', true)}</div>` : mosaic(l.ids.slice(0, 4).map(i => BY.get(i)?.cover), l.name)}<span>${esc(l.name)}</span><span class="play" data-p="${esc(l.name)}">${ic('play', true)}</span></button>`).join('')}</div>`;
  if (recent.length) html += `<h2>Escuchado hace poco</h2><div class="row">${recent.map(it => card(it)).join('')}</div>`;
  if (top.length) html += `<h2>Lo que más pones</h2><div class="row">${top.map(it => card(it)).join('')}</div>`;
  if (looseIt.length) html += `<h2>Canciones sin lista <a data-go="loose">Mostrar todas</a></h2><div class="row">${looseIt.map(it => card(it)).join('')}</div>`;
  html += `<h2>Tus listas <a data-go="library">Mostrar todas</a></h2><div class="row">${lists.slice(0, 14).map(l => listCard(l)).join('')}</div>`;
  return { html, bind: v => bindCards(v) };
};
function card(it) {
  return `<button class="card" data-it="${esc(it.id)}">${cover(it.cover, it.song)}<b>${esc(it.song)}</b><small>${esc(it.artist || 'Desconocido')}</small><span class="play">${ic('play', true)}</span></button>`;
}
function listCard(l) {
  return `<button class="card" data-l="${esc(l.name)}">${l.name === 'Favoritas' ? `<div class="cv" style="background:linear-gradient(135deg,#F07A9A,#7A4BD6);font-size:42px">${ic('heart', true)}</div>` : mosaic(l.ids.slice(0, 4).map(i => BY.get(i)?.cover), l.name)}<b>${esc(l.name)}</b><small>${l.ids.length} canciones</small><span class="play" data-p="${esc(l.name)}">${ic('play', true)}</span></button>`;
}
function bindCards(v) {
  v.onclick = e => {
    const p = e.target.closest('[data-p]');
    if (p) { e.stopPropagation(); return playList(p.dataset.p); }
    const g = e.target.closest('[data-go]'); if (g) return router.go(g.dataset.go);
    const l = e.target.closest('[data-l]'); if (l) return router.go('list', l.dataset.l);
    const c = e.target.closest('[data-it]');
    if (c) { const it = BY.get(c.dataset.it); if (it) { const row = c.parentElement; const ids = $$('[data-it]', row).map(x => x.dataset.it); play(itemsOf(ids).map(qFromItem), ids.indexOf(it.id), 'Inicio'); } }
  };
  v.oncontextmenu = e => { const l = e.target.closest('[data-l]'); if (l) listMenu(e, l.dataset.l); };
}

// ---------- Biblioteca
Pages.library = () => {
  const lists = [...LIB.lists].sort((a, b) => (a.name === 'Favoritas' ? -1 : b.name === 'Favoritas' ? 1 : a.name.localeCompare(b.name)));
  const html = `<h1>Tu biblioteca</h1><div class="chips"><button class="chip" id="newL">${ic('plus')} Nueva lista</button><button class="chip" data-go="all">Todas las canciones (${LIB.items.length})</button><button class="chip" data-go="loose">Sin lista (${LIB.loose.length})</button></div>
    <div class="grid">${lists.map(listCard).join('')}</div>`;
  return { html, bind: v => { bindCards(v); $('#newL', v).onclick = () => $('#newList').click(); } };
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
  let html = `<div class="hero">${cv}<div><div class="kind">Lista</div><h1>${esc(name)}</h1><div class="meta">${its.length} canciones${secs ? ' · ' + Math.round(secs / 60) + ' min' : ''}${cloud ? ` · ${cloud} sin descargar` : ''}</div></div></div>
    <div class="actions"><button class="play" id="lPlay" title="Reproducir">${ic('play', true)}</button><button class="ibtn" id="lShuf" title="Aleatorio">${ic('shuffle')}</button>
    ${cloud ? `<button class="pill" id="lDl">${ic('down')} Descargar ${cloud}</button>` : ''}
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
        r.ondblclick = () => playRadio(s);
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
  const g = (genres?.data || []).filter(x => x.id !== 0).slice(0, 18);
  const colors = ['#E8875A', '#4DB6A9', '#7A4BD6', '#D6457A', '#3E8F86', '#C9A13B', '#3B6FC9', '#8F3E6E', '#2D8F5A', '#B65A3E'];
  return {
    html: `<h1>Explorar</h1><div class="grid">${g.map((x, i) => `<button class="card" data-g="${x.id}" data-n="${esc(x.name)}" style="background:${colors[i % colors.length]};height:120px;overflow:hidden"><b style="font-size:20px;margin:0">${esc(x.name)}</b><img src="${esc(x.picture_medium)}" style="position:absolute;right:-14px;bottom:-8px;width:90px;height:90px;transform:rotate(22deg);border-radius:6px;box-shadow:0 6px 18px rgba(0,0,0,.4)"></button>`).join('')}</div>`,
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
  router.stack[router.idx] = { page: 'artist', arg: a.id };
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
    },
  };
};

// ---------- Descargas y ajustes
Pages.downloads = () => ({
  html: `<h1>Descargas</h1>${JOBS.length ? JOBS.map(j => `<div class="set job"><div><b>${esc(j.title)}</b><small>${esc(j.status)}${j.p > 0 && j.p < 1 ? ' · ' + Math.round(j.p * 100) + ' %' : ''}</small><div class="pb"><i style="width:${Math.round((j.p || 0) * 100)}%"></i></div></div></div>`).join('') : '<div class="empty"><b>No hay descargas en marcha</b>Lo que descargues aparecerá aquí y se guarda en tu carpeta de música.</div>'}`,
});
Pages.settings = async () => {
  CFG = await surco.cfgGet();
  return {
    html: `<h1>Ajustes</h1>
      <div class="set"><div><b>Carpeta de tu música</b><small>${esc(CFG.root)}</small></div><button class="pill" id="sOpen">${ic('folder')} Abrir</button><button class="pill" id="sPick">Cambiar</button></div>
      <div class="set"><div><b>Cuando guardas canciones nuevas</b><small>Descargarlas (se pueden escuchar sin internet) o guardarlas sin descargar (suenan desde YouTube).</small></div><div class="seg"><button data-m="download" class="${CFG.saveMode !== 'cloud' ? 'on' : ''}">Descargarlas</button><button data-m="cloud" class="${CFG.saveMode === 'cloud' ? 'on' : ''}">Sin descargar</button></div></div>
      <div class="set"><div><b>Tus datos</b><small>Listas, favoritas y escuchas en un archivo, para pasarlos al móvil o traerlos del iPhone o del Android. Las canciones que falten aquí se guardan sin descargar.</small></div><button class="pill fill" id="dExp">Exportar</button><button class="pill" id="dImp">Importar</button></div>
      <div class="set"><div><b>Atajos</b><small>Espacio: reproducir/pausa · Ctrl+→ / Ctrl+←: siguiente/anterior · Ctrl+F: buscar. Las teclas multimedia del teclado también funcionan.</small></div></div>
      <div class="muted small" style="text-align:center;margin-top:24px">Surco para PC ${esc(CFG.version)} · Las listas son carpetas dentro de «Listas»; las canciones sin lista están en «Musica».</div>`,
    bind: v => {
      $('#sOpen', v).onclick = () => surco.openFolder();
      $('#dExp', v).onclick = async () => { const r = await surco.dataExport(); if (r) toast(`Exportadas ${r.lists} listas y ${r.songs} canciones`); };
      $('#dImp', v).onclick = () => confirmBox('Importar datos', 'Elige un archivo «Surco-datos-….json». Se añaden sus listas y escuchas a lo que ya tienes (no se borra nada). Impórtalo una sola vez para no duplicar escuchas.', 'Elegir archivo', async () => {
        const r = await surco.dataImport(); if (!r) return;
        if (r.error) return toast(r.error);
        await reload();
        modal(`<h3>Datos importados</h3><div class="muted">${r.lists} listas · ${r.placed} canciones que ya tenías colocadas en sus listas · ${r.added} guardadas sin descargar (están en sus listas con una nube; dale a descargar si las quieres sin internet).</div><div class="row2"><button class="pill fill" id="okI">Vale</button></div>`, m => { $('#okI', m).onclick = closeModal; });
      });
      $('#sPick', v).onclick = async () => { const r = await surco.pickRoot(); if (r) { await reload(); router.render(true); } };
      $$('[data-m]', v).forEach(b => b.onclick = async () => { await surco.cfgSet({ saveMode: b.dataset.m }); CFG.saveMode = b.dataset.m; router.render(true); });
    },
  };
};

// ============================================================ «Ahora suena»: vinilo + letra + acordes

function openNow(on) {
  $('#now').classList.toggle('off', !on);
  $('#bLyrics').classList.toggle('on', on);
  if (on) Now.songChanged(true);
}
$('#bLyrics').onclick = () => openNow($('#now').classList.contains('off'));
$('#nowClose').onclick = () => openNow(false);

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
    const key = q.path || q.video || q.key;
    const saved = lsGet('acordes:' + key, null);
    if (saved) { this.chords = saved; this.place(); this.render(); return; }
    const gen = this.gen;
    this.chordMsg = 'Preparando…'; this.paintBar();
    if (!q.path && !q.video) { q.video = await surco.ytFind(q.song, q.artist); }
    const off = surco.on('audio:progress', p => { if (gen === this.gen) { this.chordMsg = 'Escuchando la canción… ' + Math.round(p * 100) + ' %'; this.paintBar(); } });
    const file = await surco.audioLocal({ path: q.path, video: q.video });
    off();
    if (gen !== this.gen) return;
    if (!file) { this.chordMsg = 'No se pudieron sacar los acordes de esta canción'; return this.paintBar(); }
    this.chordMsg = 'Sacando los acordes…'; this.paintBar();
    try {
      const buf = await (await fetch(fileUrl(file))).arrayBuffer();
      const ctx = new AudioContext();
      const dec = await ctx.decodeAudioData(buf);
      ctx.close();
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
(function loop() { try { Now.tick(); } catch {} requestAnimationFrame(loop); })();
$('#lyScroll').addEventListener('wheel', () => { Now.userScroll = Date.now(); });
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

async function gate() {
  if (await surco.gateCheck()) return;
  const g = $('#gate'); g.classList.remove('hidden');
  const i = $('#gateIn'); i.focus();
  await new Promise(done => {
    const go = async () => {
      if (await surco.gateSubmit(i.value)) { g.classList.add('hidden'); done(); }
      else { $('#gateErr').textContent = 'Código incorrecto'; i.classList.remove('shake'); void i.offsetWidth; i.classList.add('shake'); i.select(); }
    };
    $('#gateGo').onclick = go;
    i.onkeydown = e => { if (e.key === 'Enter') go(); };
  });
}

(async function start() {
  await gate();
  CFG = await surco.cfgGet();
  setVol(CFG.volume ?? 0.9);
  paintModes();
  await reload();
  router.go('home');
  JOBS = await surco.jobs();
})();

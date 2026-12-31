// Surco web — la pantalla del tocadiscos: gestos, cola, letra y acordes.
'use strict';
/** Hay letras que traen «aquí (¡» como una sola palabra: se parte por el paréntesis */
const sueltaCoro = l => l.words.some(w => /\S\s+\(/.test(w.text)) ? { ...l, words: l.words.flatMap(w => { const m = /^(.*\S)\s+(\(.*)$/.exec(w.text); return m ? [{ ...w, text: m[1] }, { ...w, text: m[2] }] : [w]; }) } : l;
/** Los coros entre paréntesis van en su propia línea y más pequeños */
const coro = (ws, i, cierra) => { const a = ws.findIndex(w => w.text.startsWith('(')), b = ws.findIndex((w, k) => k >= a && /\)\W*$/.test(w.text)); return a < 1 || b < 0 || b - a < 1 ? '' : !cierra && i === a ? '<span class="coro">' : cierra && i === b ? '</span>' : ''; };
/** La misma portada, más grande */
const hd = u => u ? u.replace(/\/(?:250x250|56x56)-/, '/500x500-').replace(/\/300x300bb/, '/600x600bb') : u;
Disco.monta($('#giradiscos'));
$('#bPlay').innerHTML = $('#mPlay').innerHTML = $('#npPlay').innerHTML = pp();

/** ¿Se está viendo el tocadiscos? En el ordenador es un panel que se queda puesto */
const seVe = () => raiz.classList.contains('pc') ? raiz.classList.contains('panel') : !$('#now').classList.contains('off');
const Ahora = {
  k: null,
  disco(q) {
    const h = cover(hd(q.cover), q.song); if (this.k !== q.key || this.c !== q.cover) $('#funda').innerHTML = h;
    if (this.k !== q.key) { Disco.cambia(h, this.k && seVe() && !$('#now').classList.contains('conLetra') ? P.dir : 0); this.k = q.key; this.c = q.cover; }
    else if (this.c !== q.cover) { Disco.etiqueta(h); this.c = q.cover; }
    $('#nowMini').innerHTML = disquito(q.cover, q.song, true); P.dir = 0;
  },
};
/** La raya entre la pared y la mesa va por el centro del plato */
function horizonte() { const n = $('#now'), m = $('#mesa'); if (m.offsetHeight) n.style.setProperty('--raya1', Math.round(m.offsetTop + m.offsetHeight * 0.52) + 'px'); }
addEventListener('resize', horizonte); setTimeout(horizonte, 400);
function openNow(on) {
  const n = $('#now'); n.style.transform = ''; if (on && !P.cur) return;
  n.classList.toggle('off', !on); raiz.classList.toggle('conNow', on);
  if (on) { horizonte(); updateTime(); Now.songChanged(true); n.classList.toggle('pista1', !surco.ls.get('sabefunda', false)); }
}
$('#np').onclick = () => openNow(true); $('#nowClose').onclick = () => openNow(false);
$('#npPrev').onclick = () => $('#bPrev').click(); $('#npNext').onclick = () => $('#bNext').click();
$('#mPlay').onclick = $('#npPlay').onclick = $('#bPlay').onclick = () => { toque(); toggle(); };
$('#mNext').onclick = $('#bNext').onclick = () => { toque(); next(false); };
$('#bPrev').onclick = () => { toque(); prev(); };
$('#npNo').onclick = () => { const q = P.cur; if (q && !q.voz) diNoGusta(q); };
$('#npFav').onclick = () => P.cur && !P.cur.voz && alternaFav(P.cur);
$('#npVer').onclick = () => { if (!Now.doc?.lines?.length) return toast('Esta canción no tiene letra'); toque(); Postal.verso(Math.max(0, Now.cur)); };
$('#npAdd').onclick = () => { const q = P.cur; if (!q || q.voz) return; toque(); const it = q.id ? BY.get(q.id) : mia(q); it ? enListas(it) : saveSong(q); };
$('#nowFrom').onclick = () => { if (P.ir) { openNow(false); router.go(P.ir.page, P.ir.arg); } };
$('#nowArtist').onclick = e => { const l = P.cur && !P.cur.voz ? artistas1(partes(P.cur).a) : [], va = n => { openNow(false); router.go('artistName', n); }; if (l.length > 1) menu(e, l.map(n => ({ label: n, icon: 'persona', run: () => va(n) })), 'Ver el artista'); else if (l[0]) va(l[0]); };
$('#bMore').onclick = e => { const q = P.cur; if (!q || q.voz) return; const it = q.id && BY.get(q.id); songMenu(e, it ? { it } : { s: q }, { sinCola: true, extra: q.voz ? null : { label: $('#now').classList.contains('conFunda') ? 'Ver el tocadiscos' : 'Ver la portada', icon: $('#now').classList.contains('conFunda') ? 'disco' : 'portada', run: () => verFunda() } }); };
$('#bShuffle').onclick = () => {
  toque(); if (P.jam && P.jam.modo('shuffle')) return; if (P.source === 'dj') return toast('Con el DJ el orden lo pone él');
  P.shuffle = !P.shuffle; if (!P.queue.length) return paintModes();
  const c = P.order[P.pos];
  if (P.shuffle) { P.order = shuffled(P.queue.map((_, i) => i), c); P.pos = 0; } else { P.order = P.queue.map((_, i) => i); P.pos = c; }
  paintModes(); renderQueue(); updateTime(); warmNext(); toast(P.shuffle ? 'Aleatorio' : 'En orden');
};
$('#bRepeat').onclick = () => { toque(); if (P.jam && P.jam.modo('repeat')) return; P.repeat = (P.repeat + 1) % 3; paintModes(); warmNext(); toast(['Sin repetir', 'Repetir todo', 'Repetir esta'][P.repeat]); };
function paintModes() {
  $('#bShuffle').classList.toggle('on', P.shuffle); $('#bShuffle').setAttribute('aria-pressed', P.shuffle);
  $('#bRepeat').classList.toggle('on', P.repeat > 0); $('#bRepeat').innerHTML = ic(P.repeat === 2 ? 'repeat1' : 'repeat');
}

// ---------- gestos: hacia abajo se cierra, hacia los lados se cambia el disco y al tocarlo se ve la portada
(() => {
  const n = $('#now'); let g = null;
  n.addEventListener('pointerdown', e => {
    if (e.target.closest('.slider, #lyScroll, .gd-mano, #btns, #extra, #chordBar') || (e.pointerType === 'mouse' && e.button)) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), eje: 0, mesa: !!e.target.closest('#mesa'), boton: !!e.target.closest('button, #nowArtist') };
  });
  n.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return; g.dx = e.clientX - g.x; g.dy = e.clientY - g.y;
    if (!g.eje) { if (Math.hypot(g.dx, g.dy) < 9) return; g.eje = Math.abs(g.dx) > Math.abs(g.dy) ? (g.mesa || e.target.closest('#nowInfo') ? 'x' : 'n') : g.dy > 0 ? 'y' : 'n'; if (g.eje === 'n') { g = null; return; } n.setPointerCapture(g.id); if (g.eje === 'y') n.classList.add('arrastra'); }
    if (g.eje === 'y') n.style.transform = `translateY(${Math.max(0, g.dy - 9)}px)`;
    else if (!n.classList.contains('conLetra')) { const tope = (g.dx < 0 && !siguiente() && !P.radio) || (g.dx > 0 && !P.pos) ? 0.25 : 1; Disco.disco.style.transform = `translateX(${g.dx * tope}px) rotate(${g.dx * tope * 0.04}deg)`; }
  });
  const fin = e => {
    if (!g || e.pointerId !== g.id) return; const { eje, dx = 0, dy = 0, t, mesa, boton } = g, v = Date.now() - t; g = null;
    if (!eje) { if (mesa && e.type === 'pointerup' && v < 500 && (!boton || e.target.closest('#funda'))) { toque(); if (!P.cur?.voz) verFunda(); } return; }
    if (eje === 'y') { n.classList.remove('arrastra'); void n.offsetHeight; if (e.type === 'pointerup' && (dy > 150 || (dy > 40 && dy / v > 0.6))) openNow(false); else n.style.transform = ''; return; }
    const d = Disco.disco, pasa = e.type === 'pointerup' && (Math.abs(dx) > 90 || (Math.abs(dx) > 30 && Math.abs(dx) / v > 0.5));
    if (pasa && dx < 0 && (siguiente() || P.radio)) { toque(); return next(false); }
    if (pasa && dx > 0 && P.pos > 0) { toque(); return prev(true); }
    const de = d.style.transform; d.style.transform = ''; d.animate([{ transform: de }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,1.35,.5,1)' });
  };
  n.addEventListener('pointerup', fin); n.addEventListener('pointercancel', fin);
  // la miniatura: hacia arriba se abre; hacia los lados, otra canción
  const m = $('#np'); let h = null;
  m.addEventListener('touchstart', e => { h = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
  m.addEventListener('touchmove', e => { if (!h) return; const dx = e.touches[0].clientX - h.x, dy = e.touches[0].clientY - h.y; if (e.cancelable) e.preventDefault(); if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { h.dx = dx; m.lastElementChild.style.transform = `translateX(${dx * 0.7}px)`; m.lastElementChild.style.opacity = Math.max(0.2, 1 - Math.abs(dx) / 220); } else if (dy < -28) { h = null; openNow(true); } }, { passive: false });
  for (const x of ['touchend', 'touchcancel']) m.addEventListener(x, e => { const dx = h && h.dx; h = null; const s = m.lastElementChild; if (s) s.style.transform = s.style.opacity = ''; if (dx && x === 'touchend') { e.preventDefault(); if (Math.abs(dx) > 60) { toque(); if (dx < 0) next(false); else { if (P.pos > 0) audio.currentTime = 0; prev(); } } } });
})();

/** Tocar el disco enseña la portada, y tocar la portada vuelve al disco */
function verFunda(on = !$('#now').classList.contains('conFunda')) { $('#now').classList.toggle('conFunda', on); surco.ls.set('sabefunda', true); $('#now').classList.remove('pista1'); }
// altavoces y auriculares: en iPhone sale el selector de siempre (AirPlay); en Android, el de Chromecast si hay alguno
if (audio.webkitShowPlaybackTargetPicker) { $('#bAlt').classList.remove('hidden'); $('#bAlt').onclick = () => { toque(); audio.webkitShowPlaybackTargetPicker(); }; }
else if (audio.remote && audio.remote.watchAvailability) { audio.remote.watchAvailability(si => $('#bAlt').classList.toggle('hidden', !si)).catch(() => {}); $('#bAlt').onclick = () => { toque(); audio.remote.prompt().catch(() => {}); }; }

// ---------- la barra de tiempo y la aguja
(() => {
  const s = $('#seek'); let f = null;
  const mira = e => { const r = s.getBoundingClientRect(); f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); $('.fl', s).style.transform = `scaleX(${f})`; $('.kn', s).style.left = f * 100 + '%'; const d = duracion(); if (d) { $('#tNow').textContent = fmt(f * d); $('#tDur').textContent = '-' + fmt(d - f * d); } };
  s.addEventListener('pointerdown', e => { if (!P.cur) return; s.setPointerCapture(e.pointerId); arrastra = true; s.classList.add('toca'); mira(e); });
  s.addEventListener('pointermove', e => { if (arrastra) mira(e); });
  const fin = si => () => { if (!arrastra) return; arrastra = false; s.classList.remove('toca'); if (si && f != null) irA(f); };
  s.addEventListener('pointerup', fin(true)); s.addEventListener('pointercancel', fin(false));
})();
/** Salta a esa parte (de 0 a 1). Si aún no se ha cargado, empezará por ahí */
function irA(f) { const q = P.cur; if (!q) return; const d = duracion(); if (P.puesta === q.key && isFinite(audio.duration)) seek(f * duracion()); else { P.sigue = f * d; updateTime(); } }
Disco.conAguja({ puede: () => !!P.cur && duracion() > 0, texto: f => fmt(f * duracion()), suelta: f => { toque(); irA(f); if (P.puesta === P.cur?.key && audio.paused) audio.play().catch(() => {}); updateTime(); } });

// ============================================================ cola
function renderQueue() {
  const c = $('#qList'); if (!$('#queue').classList.contains('on')) return;
  if (P.jam && P.jam.cola(c)) return;
  const cur = P.cur, up = P.order.slice(P.pos + 1).map(i => P.queue[i]);
  const qi = (q, s, p) => `<div class="qi ${s ? 'cur playing' : ''}" data-p="${p}">${cover(q.cover, q.song, '', s ? '<span class="ondas"><i></i><i></i><i></i></span>' : '')}<span class="txt"><b>${esc(partes(q).t)}</b><small>${esc(partes(q).a)}</small></span>${s ? '' : `<span class="asa">${ic('asa')}</span>`}</div>`;
  if (!cur) { c.innerHTML = vacio('cola', 'No hay nada sonando', 'Pon una canción y aquí verás lo que viene después.'); return; }
  c.innerHTML = `<div class="rotulito"><span>Sonando</span></div>${qi(cur, true, P.pos)}${up.length ? `<div class="rotulito"><span class="una">${P.label ? 'Siguiente en ' + esc(P.label) : 'Siguiente'}</span><button id="qVacia">Vaciar cola</button></div><div id="qUp">${up.slice(0, 200).map((q, k) => qi(q, false, P.pos + 1 + k)).join('')}</div>` : ''}${P.radio ? `<p class="nota" style="padding:14px 0">Al terminar seguirán sonando canciones parecidas.</p>` : ''}`;
  if ($('#qUp')) ordenable($('#qUp'), (a, b) => { const [x] = P.order.splice(P.pos + 1 + a, 1); P.order.splice(P.pos + 1 + b, 0, x); renderQueue(); warmNext(); });
}
$('#qList').addEventListener('click', e => {
  if (P.jam && P.jam.colaToca(e)) return;
  if (e.target.closest('#qVacia')) { const o = [...P.order], r = P.radio, k = P.cur?.key; P.order = P.order.slice(0, P.pos + 1); P.radio = false; Lista.key = null; updateTime(); toast('Cola vaciada', () => { if (P.cur?.key !== k) return; P.order = o; P.radio = r; renderQueue(); warmNext(); }); return renderQueue(); }
  if (e.target.closest('.asa')) return;
  const r = e.target.closest('.qi'); if (!r || r.classList.contains('cur')) return; P.pos = +r.dataset.p; P.dir = 1; fallos = 0; load(true); renderQueue();
});
/** Hacia la izquierda se quita de la cola */
(() => {
  let g = null; const l = $('#qList');
  l.addEventListener('touchstart', e => { const f = e.target.closest('.qi:not(.cur)'); g = f && !e.target.closest('.asa') ? { f, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0 } : null; }, { passive: true });
  l.addEventListener('touchmove', e => { if (!g) return; const dx = e.touches[0].clientX - g.x, dy = Math.abs(e.touches[0].clientY - g.y); if (!g.on) { if (dy > 10 || dx > 8) { g = null; return; } if (dx > -12) return; g.on = true; g.f.classList.add('quitando'); } if (e.cancelable) e.preventDefault(); e.stopPropagation(); g.dx = Math.min(0, dx + 12); g.f.style.setProperty('--x', g.dx + 'px'); g.f.classList.toggle('ya', g.dx < -90); }, { passive: false });
  const fin = () => { if (!g || !g.on) { g = null; return; } const { f, dx } = g; g = null; if (dx < -90) { toque(); f.style.setProperty('--x', '-110%'); setTimeout(() => { if (P.jam) P.jam.orden({ a: 'quita', i: +f.dataset.ji }); else { const o = [...P.order], q = P.cur?.key; P.order.splice(+f.dataset.p, 1); warmNext(); updateTime(); renderQueue(); toast('Quitada de la cola', () => { if (P.cur?.key !== q) return; P.order = o; renderQueue(); warmNext(); }); } }, 180); } else { f.style.setProperty('--x', '0px'); setTimeout(() => f.classList.remove('quitando', 'ya'), 240); } };
  l.addEventListener('touchend', fin); l.addEventListener('touchcancel', fin);
})();
$('#bQueue').onclick = () => { abreHoja($('#queue')); renderQueue(); $('#qList').scrollTop = 0; };
$('#qClose').onclick = cierraHoja;

// ============================================================ letra y acordes
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SHAPES = {
  C: [-1, 3, 2, 0, 1, 0], 'C#': [-1, 4, 6, 6, 6, 4], D: [-1, -1, 0, 2, 3, 2], Eb: [-1, 6, 8, 8, 8, 6], E: [0, 2, 2, 1, 0, 0], F: [1, 3, 3, 2, 1, 1],
  'F#': [2, 4, 4, 3, 2, 2], G: [3, 2, 0, 0, 0, 3], Ab: [4, 6, 6, 5, 4, 4], A: [-1, 0, 2, 2, 2, 0], Bb: [-1, 1, 3, 3, 3, 1], B: [-1, 2, 4, 4, 4, 2],
  Cm: [-1, 3, 5, 5, 4, 3], 'C#m': [-1, 4, 6, 6, 5, 4], Dm: [-1, -1, 0, 2, 3, 1], Ebm: [-1, 6, 8, 8, 7, 6], Em: [0, 2, 2, 0, 0, 0], Fm: [1, 3, 3, 1, 1, 1],
  'F#m': [2, 4, 4, 2, 2, 2], Gm: [3, 5, 5, 3, 3, 3], Abm: [4, 6, 6, 4, 4, 4], Am: [-1, 0, 2, 2, 1, 0], Bbm: [-1, 1, 3, 3, 2, 1], Bm: [-1, 2, 4, 4, 3, 2],
};
function diagram(name) {
  const f = SHAPES[name], W = 66, H = 74, top = 13, left = 10, w = W - 20, h = H - top - 4, sx = w / 5, sy = h / 4; let base = 1;
  if (f) { const pl = f.filter(x => x > 0); if (Math.max(...pl, 0) > 4) base = Math.min(...pl); }
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="currentColor" stroke="currentColor">`;
  for (let r = 0; r <= 4; r++) s += `<path d="M${left} ${top + r * sy}h${w}" stroke-opacity="${r === 0 && base === 1 ? 1 : .35}" stroke-width="${r === 0 && base === 1 ? 3 : 1}"/>`;
  for (let c = 0; c <= 5; c++) s += `<path d="M${left + c * sx} ${top}v${h}" stroke-opacity=".35"/>`;
  if (f) f.forEach((fr, c) => {
    const x = left + c * sx;
    if (fr < 0) s += `<path d="M${x - 2.5} 2.5l5 5m0-5l-5 5" stroke-opacity=".7" fill="none"/>`;
    else if (fr === 0) s += `<circle cx="${x}" cy="5" r="3" fill="none" stroke-opacity=".8"/>`;
    else s += `<circle cx="${x}" cy="${top + (fr - base + .5) * sy}" r="5" stroke="none"/>`;
  });
  if (base > 1) s += `<text x="0" y="${top + sy * .75}" font-size="10" stroke="none">${base}</text>`;
  return s + '</svg>';
}

/** Trozos de una misma palabra («uh-», «¡»…), que van sin espacio detrás */
const pega = (a, b) => b && (/[-–¡¿([«“]$/.test(a) || /^[,.!?;:)\]»”…]/.test(b));
/** Un verso entero, bien escrito */
const frase = l => l.words.reduce((s, w, i) => s + w.text + (i + 1 < l.words.length && !pega(w.text, l.words[i + 1].text) ? ' ' : ''), '').trim();
const Now = {
  key: null, doc: undefined, chords: null, chordMsg: null, placed: {}, cur: -2, userScroll: 0, gen: 0, active: null, lin: [],
  get on() { return surco.ls.get('acordes', false); }, get tone() { return surco.ls.get('tono', 0); },
  get abierta() { return seVe() && $('#now').classList.contains('conLetra'); },
  name(s, t = this.tone) { return NAMES[((s.root + t) % 12 + 12) % 12] + (s.minor ? 'm' : ''); },
  async songChanged(force) {
    const q = P.cur; if (!q || !this.abierta) return;
    if (q.key === this.key && (this.doc !== 'fallo' || !force)) { if (force) this.render(); return; }
    this.key = q.key; this.doc = undefined; this.chords = null; this.chordMsg = null; this.placed = {}; this.aj = surco.ls.get('letraaj', {})[claveDe(q)] || 0;
    const gen = ++this.gen; this.render(); $('#lyScroll').scrollTop = 0;
    if (this.on) this.loadChords();
    // con la duración se acierta con la versión, pero no se espera mucho por ella
    for (let i = 0; i < 12 && !(duracion() > 0); i++) await sleep(100);
    let d; try { d = await Lyrics.fetch(q.artist, q.song, duracion()); } catch { d = 'fallo'; }
    if (gen !== this.gen) return; this.doc = d && d.synced ? { ...d, lines: d.lines.map(sueltaCoro) } : d; this.render();
  },
  async loadChords() {
    const q = P.cur; if (!q) return;
    const key = claveDe(q), saved = surco.ls.get('ac:' + key, null), gen = this.gen;
    if (saved) { this.chords = saved; this.chordMsg = null; this.render(); return; }
    const di = t => { if (gen === this.gen) { this.chordMsg = t; this.paintBar(); } };
    di('Preparando…');
    try {
      if (!q.path && !videoSabido(q)) apuntaVideo(q, await surco.ytFind(q.song, q.artist, q.secs));
      const datos = q.path ? await surco.blob(q.path) : await surco.cacheLee(q.video) || await surco.baja(q.video, p => di(`Escuchando la canción… ${Math.round(p * 100)} %`));
      if (gen !== this.gen) return; di('Sacando los acordes…');
      const dec = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await datos.arrayBuffer());
      const o = new OfflineAudioContext(1, Math.ceil(dec.duration * 11025), 11025), src = o.createBufferSource(); src.buffer = dec; src.connect(o.destination); src.start();
      const res = await runChords((await o.startRendering()).getChannelData(0)); if (gen !== this.gen) return;
      if (!res || !res.length) throw 0; this.chords = res; this.chordMsg = null; surco.ls.set('ac:' + key, res);
    } catch (e) { if (e) console.error(e); if (gen !== this.gen) return; this.chordMsg = 'No se han podido sacar los acordes de esta canción'; }
    this.render();
  },
  place() {
    this.placed = {}; const d = this.doc, cs = this.chords; if (!d || !d.synced || !cs) return;
    for (const c of cs) {
      let li = Lyrics.lineAt(d, c.start + 0.05); if (li < 0) continue;
      let line = d.lines[li]; if (c.start > line.end + 1 && li + 1 < d.lines.length) line = d.lines[++li];
      let wi = 0; line.words.forEach((w, i) => { if (w.start <= c.start + 0.15) wi = i; });
      ((this.placed[li] = this.placed[li] || {})[wi] = this.placed[li][wi] || []).push(c);
    }
  },
  render() {
    const box = $('#lyScroll'), d = this.doc, on = this.on; this.cur = -2; this.lin = []; this.active = null;
    $('#chordBar').classList.toggle('hidden', !on); box.classList.toggle('conAcordes', on && !!this.chords); $('#bChords').classList.toggle('on', on && $('#now').classList.contains('conLetra'));
    if (d === undefined) box.innerHTML = [82, 58, 90, 66, 74, 48].map(w => `<i class="hueso l" style="display:block;width:${w}%;height:27px;margin-bottom:26px;border-radius:14px"></i>`).join('');
    else if (d === 'fallo') { box.innerHTML = `<div class="lyVacio"><span>No se ha podido traer la letra</span><button class="bt sec" id="lyOtra">Probar otra vez</button></div>`; el('lyOtra', () => { this.key = null; this.songChanged(true); }); }
    else if (!d) { box.innerHTML = `<div class="lyVacio"><span>Esta canción no tiene letra</span><small>${on ? 'Los acordes salen arriba igualmente.' : 'O es instrumental, o nadie la ha escrito todavía en LRCLIB.'}</small></div>`; }
    else if (!d.synced) box.innerHTML = `<p class="lyNota">Esta letra no va sincronizada</p><div class="ly lisa">${esc(d.plain)}</div>`;
    else {
      if (on && this.chords) this.place();
      const intro = on && this.chords ? this.chords.filter(c => c.start + .05 < d.lines[0].start).slice(-8) : [];
      box.innerHTML = (intro.length ? `<div class="intro">Intro: ${intro.map(c => this.name(c)).join('&ensp;')}</div>` : '')
        + d.lines.map(l => `<div class="ly" data-l="${l.id}">${l.words.map((w, i) => { const cs = on && this.placed[l.id] && this.placed[l.id][i], j = pega(w.text, l.words[i + 1]?.text), v = i && pega(l.words[i - 1].text, w.text); return `${coro(l.words, i)}${j && !v ? '<span class="nb">' : ''}<span class="w ${j ? 'p' : ''}">${cs ? `<i class="ch" data-c="${cs.map(c => c.start).join(',')}">${cs.map(c => this.name(c)).join(' ')}</i>` : ''}${esc(w.text)}</span>${v && !j ? '</span>' : ''}${coro(l.words, i, true)}`; }).join('')}</div>`).join('')
        + `<div class="ajuste"><span>¿Va descompasada?</span><button data-aj="-0.5">Antes</button><button data-aj="0.5">Después</button></div>`;
      this.lin = $$('.ly', box).map(e => ({ e, w: $$('.w', e) }));
      this.tick(true);
    }
    this.paintBar();
  },
  paintBar() {
    const bar = $('#chordBar'); if (!this.on) return;
    if (this.chordMsg) { bar.innerHTML = `<span>${esc(this.chordMsg)}</span>`; return; }
    if (!this.chords) { bar.innerHTML = ''; return; }
    if (!$('.cur', bar)) {
      bar.innerHTML = `<div class="cur"><small>Ahora</small><b></b></div><div class="dg"></div><div class="nx"><small></small><b></b></div><div class="tono"><small>Tono</small><div><button data-t="-1" aria-label="Bajar el tono">−</button><span></span><button data-t="1" aria-label="Subir el tono">+</button></div></div>`;
      $$('[data-t]', bar).forEach(b => b.onclick = () => { surco.ls.set('tono', this.tone + +b.dataset.t); this.lastC = null; this.render(); });
    }
    $('.tono span', bar).textContent = this.tone > 0 ? '+' + this.tone : String(this.tone);
    this.tickBar(true);
  },
  tickBar(force) {
    if (!this.on || !this.chords || this.chordMsg) return;
    const t = tAhora(), bar = $('#chordBar'); if (!$('.cur', bar)) return;
    const cur = this.chords.findLast(s => s.start <= t + .05 && t < s.end + .4) || null, nx = this.chords.find(s => s.start > t + .05), cn = cur ? this.name(cur) : null;
    if (force || cn !== this.lastC) { this.lastC = cn; $('.cur b', bar).textContent = cn || '–'; $('.dg', bar).innerHTML = diagram(cn); }
    const s = nx ? `En ${Math.max(0, Math.ceil(nx.start - t))} s` : ''; if (s !== this.lastN || force) { this.lastN = s; $('.nx b', bar).textContent = nx ? this.name(nx) : ''; $('.nx small', bar).textContent = s; }
    if (cur !== this.active) { this.active = cur; $$('.ch.on').forEach(x => x.classList.remove('on')); if (cur) $$('.ch').forEach(x => { if (x.dataset.c.split(',').includes(String(cur.start))) x.classList.add('on'); }); }
  },
  tick(ya) {
    this.tickBar(); const d = this.doc; if (!d || !d.synced || !this.lin.length || P.puesta !== P.cur?.key) return;
    const t = tAhora() - this.aj, c = Lyrics.lineAt(d, t), box = $('#lyScroll');
    if (c !== this.cur) {
      const viejo = this.cur; this.cur = c;
      this.lin.forEach(({ e }, i) => { e.classList.toggle('past', i < c); e.classList.toggle('cur', i === c); });
      if (viejo >= 0) this.lin[viejo]?.w.forEach(w => { w.classList.remove('lit'); w._on = false; });
      if (Date.now() - this.userScroll > 3500) { const e = this.lin[Math.max(0, c)]?.e; if (e) box.scrollTo({ top: c < 0 ? 0 : e.offsetTop - box.clientHeight * 0.26, behavior: ya ? 'auto' : 'smooth' }); }
    }
    if (c >= 0) d.lines[c].words.forEach((w, i) => { const e = this.lin[c].w[i], on = t >= w.start; if (e && !!e._on !== on) { e._on = on; e.classList.toggle('lit', on); } });
  },
};
(function loop() { if (Now.abierta && !document.hidden) { try { Now.tick(); } catch (e) { console.error(e); } } requestAnimationFrame(loop); })();
$('#lyScroll').addEventListener('touchmove', () => { Now.userScroll = Date.now(); }, { passive: true });
/** A los pocos segundos de no tocar nada, los mandos se apartan y la letra crece. Un toque los trae de vuelta */
const Solas = { t: 0,
  pon(si) { const n = $('#now'); if (raiz.classList.contains('pc')) si = false; if (si === n.classList.contains('sola')) return; if (si) n.style.setProperty('--hctl', $('#ctl').offsetHeight + 'px'); n.classList.toggle('sola', si); if (Now.cur >= 0) { const e = Now.lin[Now.cur]?.e, b = $('#lyScroll'); setTimeout(() => e && Date.now() - Now.userScroll > 3000 && b.scrollTo({ top: e.offsetTop - b.clientHeight * 0.26, behavior: 'smooth' }), 380); } },
  cuenta() { clearTimeout(this.t); this.pon(false); this.t = setTimeout(() => { if (Now.abierta && !Now.on && Now.doc?.synced && !audio.paused && !hojaOn && !hayModal()) this.pon(true); }, 5000); } };
$('#now').addEventListener('pointerdown', e => { if (!$('#now').classList.contains('sola') || !e.target.closest('#lyScroll')) Solas.cuenta(); }, true);
audio.addEventListener('pause', () => Solas.cuenta());
// mantener pulsado un verso: una imagen para compartirlo
(() => { let t = 0, x = 0, y = 0; const l = $('#lyScroll'); l.addEventListener('touchstart', e => { const v = e.target.closest('.ly[data-l]'); clearTimeout(t); if (!v || !Now.doc?.synced) return; x = e.touches[0].clientX; y = e.touches[0].clientY; t = setTimeout(() => { largo = Date.now(); toque(); Postal.verso(+v.dataset.l); }, 520); }, { passive: true });
  l.addEventListener('touchmove', e => { if (Math.hypot(e.touches[0].clientX - x, e.touches[0].clientY - y) > 9) clearTimeout(t); }, { passive: true }); for (const k of ['touchend', 'touchcancel']) l.addEventListener(k, () => clearTimeout(t)); })();
$('#lyScroll').addEventListener('click', e => {
  if (Date.now() - largo < 700) return; if ($('#now').classList.contains('sola')) return Solas.cuenta();
  const a = e.target.closest('[data-aj]'); if (a) { Now.aj = +(Now.aj + +a.dataset.aj).toFixed(1); const o = surco.ls.get('letraaj', {}); o[claveDe(P.cur)] = Now.aj; surco.ls.set('letraaj', o); return toast(Now.aj ? `La letra va ${String(Math.abs(Now.aj)).replace('.', ',')} s ${Now.aj < 0 ? 'antes' : 'después'}` : 'La letra va como venía'); }
  const l = e.target.closest('.ly[data-l]'); if (l && Now.doc?.synced) { Now.userScroll = 0; seek(Now.doc.lines[+l.dataset.l].start + Now.aj); }
});
function ponLetra(on) { $('#now').classList.toggle('conLetra', on); $('#bLyrics').classList.toggle('on', on); $('#bLyrics').firstElementChild.innerHTML = `<use href="#i-letra${on ? '-f' : ''}"/>`; $('#bChords').classList.toggle('on', on && Now.on); Now.userScroll = 0; Solas.cuenta(); if (on) Now.songChanged(true); }
$('#bLyrics').onclick = () => { toque(); ponLetra(!$('#now').classList.contains('conLetra')); };
$('#bChords').onclick = () => {
  toque(); const abierta = $('#now').classList.contains('conLetra'), on = abierta ? !Now.on : true; surco.ls.set('acordes', on);
  if (!abierta) ponLetra(true); if (on && !Now.chords) Now.loadChords(); else Now.render();
};

let worker = null;
function runChords(pcm) {
  return new Promise(res => {
    try {
      if (!worker) worker = new Worker('chords-worker.js'); const w = worker;
      const msg = e => { if (e.data.progress != null) { Now.chordMsg = `Sacando los acordes… ${Math.round(e.data.progress * 100)} %`; Now.paintBar(); return; } w.removeEventListener('message', msg); res(e.data.result); };
      w.addEventListener('message', msg); w.onerror = () => { worker = null; res(analyze(pcm)); }; w.postMessage(pcm);
    } catch { res(analyze(pcm)); }
  });
}

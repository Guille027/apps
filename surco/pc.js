// Surco en el ordenador: a partir de 1000 px de ancho, listas a la izquierda, tocadiscos a la derecha y los mandos abajo de lado a lado.
// No hace otra app: coge las piezas de siempre y las cambia de sitio. Al estrechar la ventana, cada una vuelve al suyo.
'use strict';
const PC = {
  on: false, x: 0, y: 0, casa: new Map(), ancha: matchMedia('(min-width: 1000px) and (min-height: 480px)'), justa: matchMedia('(max-width: 1239px)'),
  /** Mueve una pieza y se acuerda de dónde estaba */
  lleva(e, a) { if (!this.casa.has(e)) { const m = document.createComment(e.id); e.before(m); this.casa.set(e, m); } a.append(e); },
  monta() {
    if (this.hecho) return; this.hecho = true; const mk = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };
    $('#pie').append(mk(`<div id="pcMarca">${disquito(null, 'Surco')}<span>Surco</span></div>`), mk(`<section id="pcListas"><header><h2>Tus listas</h2><button class="ib" id="pcMas" aria-label="Nueva lista">${ic('plus')}</button></header><div class="cuerpo"></div></section>`));
    document.body.append(mk('<footer id="barra" class="tinte" aria-label="Mandos"></footer>'), mk(`<button class="pcFl" data-d="-1" aria-label="Ver los de antes">${ic('left')}</button>`), mk(`<button class="pcFl" data-d="1" aria-label="Ver más">${ic('right')}</button>`));
    this.der = mk(`<div id="pcDer"><div id="pcVol"><button class="ib" aria-label="Silenciar">${ic('altavoz')}</button><input type="range" min="0" max="100" aria-label="Volumen"></div><button class="ib" id="pcPan" aria-label="Ver u ocultar el tocadiscos">${ic('disco')}</button></div>`);
    $('#pcMas').onclick = () => nuevaLista(); $('#pcListas .cuerpo').onclick = e => { const b = e.target.closest('[data-l]'); if (b) router.go('list', b.dataset.l); };
    const v = $('input', this.der), pon = n => { n = Math.max(0, Math.min(100, n)); audio.volume = n / 100; v.value = n; v.style.setProperty('--v', n + '%'); $('#pcVol', this.der).classList.toggle('mudo', !n); surco.ls.set('vol', n); if (n) this.vol = n; };
    this.vol = surco.ls.get('vol', 100) || 60; this.ponVol = pon; v.oninput = () => pon(+v.value); $('#pcVol .ib', this.der).onclick = () => pon(+v.value ? 0 : this.vol); $('#pcVol', this.der).onwheel = e => { e.preventDefault(); pon(+v.value - Math.sign(e.deltaY) * 5); };
    for (const b of $$('#extra button, #btns button, #pcMas').concat($$('button', this.der))) b.title = b.getAttribute('aria-label') || b.textContent.trim();
    for (const id of ['#bLyrics', '#bChords']) $(id).addEventListener('click', () => { if (!this.on) return; if (hojaOn) cierraHoja(); if (!raiz.classList.contains('panel')) { if (!$('#now').classList.contains('conLetra')) ponLetra(true); this.panel(true); } });
    $('#pcPan', this.der).onclick = () => this.panel(); this.flechas();
  },
  panel(si = !raiz.classList.contains('panel')) { raiz.classList.toggle('panel', si); $('#pcPan')?.classList.toggle('on', si); if (!this.justa.matches) surco.ls.set('pcpanel', si); if (si) { horizonte(); updateTime(); Now.songChanged(true); } if (P.cur) Ahora.disco(P.cur); },
  mira() {
    const si = this.ancha.matches; raiz.classList.toggle('justa', si && this.justa.matches); if (si === this.on) return; this.on = si; if (si) this.monta(); cierraHoja();
    raiz.classList.toggle('pc', si);
    if (si) {
      openNow0(false); this.lleva($('#mini'), $('#barra')); this.lleva($('#ctl'), $('#barra')); $('#barra').append(this.der); this.lleva($('#extra'), this.der); this.der.prepend($('#extra')); const a = avatarPc(); $('#pcMarca .bava')?.remove(); $('#pcMarca').append(a);
      this.ponVol(surco.ls.get('vol', 100)); this.panel(!this.justa.matches && surco.ls.get('pcpanel', true)); if (P.tinte) tine($('#barra'), P.tinte); this.listas();
    } else { audio.volume = 1; for (const [e, m] of [...this.casa].reverse()) m.after(e); raiz.classList.remove('panel'); }
    if (router.cur) router.render(true);
  },
  /** Tus listas y discos, siempre a la vista; las que más usas, arriba */
  listas() {
    if (!this.on) return; const c = $('#pcListas .cuerpo'), t = document.createElement('div'), ls = orden(LIB.lists, l => (l.name === 'Favoritas' ? 9e15 : 0) + (cUltima(l) || l.c || 0));
    t.innerHTML = ls.map(filaLista).join('') || '<p>Aquí saldrán tus listas y tus discos. Con el + haces la primera.</p>'; morfa(c, t); this.aqui();
  },
  aqui() { const l = router.cur?.page === 'list' ? router.cur.arg : null; $$('#pcListas [data-l]').forEach(b => b.classList.toggle('aqui', b.dataset.l === l)); },
  /** Las filas de fundas se pasan con dos flechas que salen al acercar el ratón */
  flechas() {
    const [i, d] = $$('.pcFl'); let t = null; const pon = () => { const r = t && t.isConnected && t.getBoundingClientRect(), m = $('#main').getBoundingClientRect(); if (!r || !this.on) { i.classList.remove('on'); d.classList.remove('on'); return; } const y = r.top + Math.min(r.height, 170) / 2 - 22; i.style.cssText = `left:${m.left + 10}px;top:${y}px`; d.style.cssText = `left:${m.right - 66}px;top:${y}px`; const v = y > m.top + 60 && y < m.bottom - 44; i.classList.toggle('on', v && t.scrollLeft > 8); d.classList.toggle('on', v && t.scrollLeft < t.scrollWidth - t.clientWidth - 8); };
    document.addEventListener('pointerover', e => { if (!this.on || e.pointerType !== 'mouse' || e.target.closest('.pcFl')) return; const x = e.target.closest('#view .tira'); if (x === t) return; t = x; pon(); });
    $('#view').addEventListener('scroll', pon, { passive: true }); for (const b of [i, d]) b.onclick = () => { t?.scrollBy({ left: +b.dataset.d * t.clientWidth * 0.8, behavior: 'smooth' }); setTimeout(pon, 420); };
  },
};
const avatarPc = () => { const d = document.createElement('div'); d.innerHTML = boton(); return d.firstElementChild; };

// ---------- lo de siempre, avisando también a esta parte
const openNow0 = openNow, tine0 = tine, abreHoja0 = abreHoja, marcaSuena0 = marcaSuena, reload0 = reload;
openNow = on => { if (!PC.on) return openNow0(on); if (on) { if (P.cur && !raiz.classList.contains('panel')) PC.panel(true); } else if (PC.justa.matches) PC.panel(false); };
tine = (e, t) => { tine0(e, t); if (e.id === 'now' && $('#barra')) tine0($('#barra'), t); };
marcaSuena = () => { marcaSuena0(); PC.aqui(); };
reload = async (...a) => { const r = await reload0(...a); PC.listas(); return r; };
abreHoja = h => {
  if (!PC.on) return abreHoja0(h); if (h.id === 'queue' && hojaOn === h) return cierraHoja();
  abreHoja0(h); if (h.id === 'queue') return $('#velo').classList.remove('on');
  if (h.id === 'menu') { const w = 316, a = h.offsetHeight; h.style.setProperty('--mx', Math.max(12, Math.min(PC.x + 4, innerWidth - w - 12)) + 'px'); h.style.setProperty('--my', Math.max(12, Math.min(PC.y + 6, innerHeight - a - 12)) + 'px'); }
};
document.addEventListener('pointerdown', e => { PC.x = e.clientX; PC.y = e.clientY; }, true);
$('#np').onclick = () => PC.on ? PC.panel() : openNow(true);
// botón derecho: las opciones de lo que haya debajo
document.addEventListener('contextmenu', e => {
  if (!PC.on || e.target.closest('input, textarea')) return; e.preventDefault(); PC.x = e.clientX; PC.y = e.clientY; const f = e.target.closest('.tr[data-i]'), t = f && filaDe(f); if (t && !t.ctx.sel) return songMenu(e, t.r, t.ctx); const l = e.target.closest('[data-l]'); if (l && listOf(l.dataset.l)) return listMenu(e, l.dataset.l); if (e.target.closest('#np, #now')) return $('#bMore').onclick(e);
});
// teclado: / o Ctrl+K para buscar, M para silenciar
document.addEventListener('keydown', e => { if (!PC.on || e.target.closest('input, textarea') || hayModal()) return; if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); router.go('searchQ'); setTimeout(() => $('#q').focus(), 60); } else if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey) $('#pcVol .ib').click(); });
PC.ancha.addEventListener('change', () => PC.mira()); PC.justa.addEventListener('change', () => { if (!PC.on) return; raiz.classList.toggle('justa', PC.justa.matches); PC.panel(!PC.justa.matches && surco.ls.get('pcpanel', true)); });
PC.mira();

// Surco web — ¿Qué suena?: escucha unos segundos por el micrófono, saca la huella de la canción y la busca
'use strict';
const Oreja = {
  est: 'listo', r: null, aviso: '', n: 0, TOPE: 16, cu: null,
  get l() { return surco.semanaDe('ident')?.l || []; },
  /** Con el botón de Buscar se empieza ya: el permiso del micrófono hay que pedirlo dentro del toque */
  abre() { toque(); router.go('reconoce'); this.escucha(); },
  pon(e, aviso = '') { this.est = e; this.aviso = aviso; if (router.cur.page === 'reconoce') router.render(true); },
  para(e = 'listo', aviso) { this.n++; const c = this.cu; this.cu = null; if (c) { c.flujo?.getTracks().forEach(t => t.stop()); try { c.nodo?.disconnect(); c.ctx.close(); } catch {} c.obrero.terminate(); try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch {} } this.pon(e, aviso); },
  async escucha() {
    if (this.cu) return this.para(); if (!navigator.onLine) return this.pon('nada', 'Sin internet no puedo buscarla.');
    if (!navigator.mediaDevices?.getUserMedia) return this.pon('nada', 'Este navegador no deja usar el micrófono.');
    const n = ++this.n; if (!audio.paused) audio.pause(); this.r = null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}   // el iPhone no abre el micrófono si no se le avisa
    const c = this.cu = { ctx: new (window.AudioContext || window.webkitAudioContext)(), obrero: new Worker('huella.js'), trozos: [], largo: 0 }; this.pon('oye');
    try {
      const f = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (n !== this.n) return f.getTracks().forEach(t => t.stop()); c.flujo = f; if (c.ctx.state !== 'running') await c.ctx.resume();
    } catch (e) { if (n === this.n) this.para('nada', e.name === 'NotAllowedError' ? 'Surco no tiene permiso para usar el micrófono. Actívalo en los ajustes del móvil o del navegador y prueba otra vez.' : 'No encuentro ningún micrófono, o lo está usando otra app.'); return; }
    const hz = c.ctx.sampleRate; c.nodo = c.ctx.createScriptProcessor(4096, 1, 1); c.ctx.createMediaStreamSource(c.flujo).connect(c.nodo); c.nodo.connect(c.ctx.destination);
    c.nodo.onaudioprocess = e => {
      const x = Float32Array.from(e.inputBuffer.getChannelData(0)); c.trozos.push(x); c.largo += x.length; let s = 0; for (const v of x) s += v * v;
      const d = $('#orDisco'); if (d) d.style.setProperty('--n', Math.min(1, Math.sqrt(Math.sqrt(s / x.length)) * 1.7).toFixed(2)); if (router.cur.page !== 'reconoce') this.para();
    };
    let sinRed = 0;
    for (const seg of [4, 7, 10.5, this.TOPE]) {
      for (const t0 = Date.now(); c.largo / hz < seg;) { await sleep(120); if (n !== this.n) return; if (Date.now() - t0 > 12000) return this.para('nada', 'No me llega sonido del micrófono. Cierra otras apps que lo estén usando y prueba otra vez.'); }
      const x = this.junta(c.trozos, Math.round(Math.min(12, seg) * hz)); let r = null;
      try { const h = await this.huella(c.obrero, x, hz); if (n !== this.n) return; if (h.picos > 12) r = await surco.reconoce(h.huella, h.ms); }
      catch (e) { if (n !== this.n) return; if (e.viejo) return this.para('nada', surco.yo()?.admin ? 'Falta actualizar tu servidor. En Termux: surco actualizar y luego surco reiniciar.' : 'El servidor aún no sabe hacer esto. Pídele a quien lo lleva que lo actualice.'); if (++sinRed > 1) return this.para('nada', 'No he podido preguntar ahora mismo. Prueba dentro de un momento.'); }
      if (n !== this.n) return; if (r?.song) { const s = await this.completa(r); if (n !== this.n) return; return this.encontrada(s); }
    }
    this.para('nada', 'No la he reconocido. Acerca el móvil a la música y prueba otra vez.');
  },
  junta(ts, m) { const o = new Float32Array(m); let p = m; for (let i = ts.length - 1; i >= 0 && p > 0; i--) { const t = ts[i], k = Math.min(p, t.length); o.set(t.subarray(t.length - k), p - k); p -= k; } return o; },
  huella: (w, x, hz) => new Promise((ok, no) => { w.onmessage = e => ok(e.data); w.onerror = no; w.postMessage({ x, hz }, [x.buffer]); }),
  /** La misma canción en Deezer: así tiene portada, duración y todo lo demás como cualquier otra */
  async completa(r) {
    const t = Lyrics.cleanTitle(r.song), a = r.artist.split(/ & |, | feat/i)[0], v = (await dz(`search?limit=10&q=${encodeURIComponent(a + ' ' + t)}`))?.data || [], d = v.find(x => norm(Lyrics.cleanTitle(x.title)) === norm(t) && (Lyrics.same(x.artist?.name, a) || norm(r.artist).includes(norm(x.artist?.name))));
    return d ? dzSong(d) : { song: r.song, artist: r.artist, cover: r.cover || null, secs: 0 };
  },
  encontrada(s) { const k = Oidas.k(s); this.r = s; surco.semanaPon('ident', { l: [{ song: s.song, artist: s.artist, cover: s.cover, secs: s.secs, t: Date.now() }, ...this.l.filter(x => Oidas.k(x) !== k)].slice(0, 60) }); try { navigator.vibrate?.(30); } catch {} this.para('si'); },
};
Pages.reconoce = () => {
  const p = Arte.PAL[1], o = Oreja, fila = s => { const y = mia(s); return y ? { it: y } : { s }; }, r = o.est === 'si' && o.r, rows = o.l.filter(s => !r || Oidas.k(s) !== Oidas.k(r)).map(fila), va = o.est === 'oye';
  const aros = [46, 38.5, 31, 23.5].map((q, i) => `<circle class="aro" style="--i:${i}" cx="50" cy="50" r="${q}"/>`).join(''), y = r && mia(r);
  return { campo: true, tinte: Promise.resolve(tinteContra(p)), html: `<div class="campo oreja ${o.est}">${r
      ? `<div class="orCar">${cover(hd(r.cover), r.song, 'gal')}</div><h1>${esc(partes(r).t)}</h1><p>${esc(r.artist)}</p><div class="orMan"><button class="bt pri" id="orPlay">${ic('play')}Escuchar</button><button class="cir" id="orSave" aria-label="${y ? 'Ya la tienes guardada' : 'Guardar'}">${ic(y ? 'guardada' : 'guardar')}</button><button class="cir" id="orMas" aria-label="Más opciones">${ic('more')}</button></div><button class="lnk" id="orOtra">Buscar otra</button>`
      : `<button id="orDisco" aria-label="${va ? 'Parar' : 'Escuchar'}"><svg viewBox="0 0 100 100" aria-hidden="true">${aros}<circle class="gall" cx="50" cy="50" r="17"/></svg>${ic(va ? 'x' : 'onda')}</button><h1>${va ? 'Escuchando…' : '¿Qué suena?'}</h1><p>${va ? 'Acerca el móvil a la música' : esc(o.aviso) || 'Toca el disco y te digo qué canción es'}</p>`}</div>${rows.length ? bloque(r ? 'Las de antes' : 'Las que has encontrado', trackTable(rows, { play: i => play(rows.map(qDe), i, 'Las que has encontrado', 'ident') }).html) : ''}`,
    bind: v => { bindCards(v); const f = r && fila(r); el('orDisco', () => { toque(); o.escucha(); }); el('orOtra', () => { toque(); o.escucha(); }); el('orPlay', () => { toque(); play([qDe(f)], 0, '¿Qué suena?', 'ident1'); }); el('orSave', () => { toque(); const z = mia(r); z ? enListas(z) : saveSong(r); }); el('orMas', e => songMenu(e, f, {})); } };
};

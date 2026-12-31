// Surco web — modo DJ: una sesión que no se acaba, hecha por bloques (lo que más pones, lo olvidado, lo nuevo…), con alguien que los presenta.
// Los bloques y las frases salen de tu biblioteca, aquí mismo; la voz la hace el servidor y la mezcla con el principio de la canción.
'use strict';
const DJ = {
  sesion: 0, usadas: new Set(), tipos: [], bloques: new Map(), n: 0, haciendo: null, dichas: new Set(), voz: null, saltos: 0,
  get on() { return P.source === 'dj'; },
  get conVoz() { return surco.ls.get('djvoz', true) && this.voz === 'lista' && surco.conectado(); },

  // ============================================================ empezar, seguir y cambiar
  async empieza(pedido) {
    if (this.on && !pedido) return openNow(true); if (P.jam) return toast('Sal antes de la jam');
    if (fondo().length < 8) { toast('Escucha unas cuantas canciones para que el DJ sepa qué te gusta'); return abreBusqueda(); }
    const s = ++this.sesion; toque(); toast('El DJ se está preparando…'); this.usadas = new Set(surco.ls.get('djusadas', []).slice(-60)); this.tipos = []; this.bloques.clear(); this.tandas.clear(); this.puentes.clear(); this.saltos = 0;
    await this.miraVoz(); const b = pedido ? await this.pedido(pedido) : await this.bloque(true); if (s !== this.sesion) return; if (!b) return toast('Ahora mismo no sé qué ponerte. Prueba dentro de un rato');
    // para empezar pronto, la primera tanda es corta: mientras saluda, el servidor ya la está mezclando
    const saluda = pedido ? b.texto : this.saludo(b), cola = b.songs, habla = this.conVoz ? this.clip(saluda, 14000).catch(() => null) : null, lista = (async () => { await Promise.race([habla, sleep(5000)]); return s === this.sesion && this.encarga(b, null, 3); })(); b.hecha = lista; this.ultimo = b; let voz = null;   // primero la voz, que es lo que se espera
    if (habla) voz = await habla; else if (this.mezcla) await Promise.race([lista, sleep(6000)]); if (s !== this.sesion) return;
    if (voz) cola.unshift(voz); else cola[0].dice = saluda; delete cola[voz ? 1 : 0].dj;
    play(cola, 0, 'Modo DJ', 'dj'); this.coloca(b); P.ir = { page: 'home' }; openNow(true); this.pinta(); this.sigue();
    if (this.voz === 'bajando' && surco.ls.get('djvoz', true)) this.esperaVoz();
    if (this.voz === 'falta' && surco.ls.get('djvoz', true) && !surco.ls.get('djpreg')) setTimeout(() => this.ofreceVoz(), 1800);
  },
  /** Siempre hay un bloque preparado por delante */
  async sigue() {
    if (!this.on || this.haciendo) return; const cur = P.cur?.bl, por = P.order.slice(P.pos + 1).map(i => P.queue[i]); if (por.some(q => q.ini && q.bl !== cur)) return;
    const s = this.sesion; this.haciendo = this.bloque(); let b; try { b = await this.haciendo; } catch (e) { console.error(e); } finally { this.haciendo = null; } if (!b || s !== this.sesion || !this.on) return;
    this.mete(b);
  },
  mete(b, suelto) { const antes = suelto ? null : this.ultimo; this.ultimo = b; for (const q of b.songs) { P.queue.push(q); P.order.push(P.queue.length - 1); } renderQueue(); warmNext(); const q = b.songs.find(x => !x.voz); b.hecha = this.encarga(b, this.conVoz && q.dj ? q.dj : null, 5, antes); b.hecha.then(ok => { if (!ok && q.dj) this.audio(q).catch(() => {}); }); },

  // ============================================================ la mezcla: el servidor oye la tanda entera, decide por dónde se enlaza cada canción y devuelve un audio con todo
  tandas: new Map(), puentes: new Map(), ultimo: null, get mezcla() { return surco.sabe('djmezcla') && surco.conectado() && surco.ls.get('djmezcla', true); },
  tanda(q) { const x = q && this.on && !P.jam && this.tandas.get(q.key); return x && !x.set.malo ? x : null; },
  /** «antes» es la tanda anterior: la nueva empieza con su última canción, para que entre una y otra también haya transición */
  async encarga(b, texto, cuantas = 5, antes = null) {
    let une = null; if (antes && surco.sabe('djpuente')) { await antes.hecha?.catch(() => {}); const m = antes.set?.marcas, u = m && m[m.length - 1], q = u && P.queue.find(x => x.key === u.k); if (u && q && m.length > 1) une = { q, en: u.off + u.limpio - u.t }; }
    const ok = await this.encargo(b, texto, cuantas, une); return ok || !une ? ok : this.encargo(b, texto, cuantas, null);
  },
  async encargo(b, texto, cuantas, une) {
    const qs = [...b.songs.filter(q => !q.voz), ...(surco.sabe('djelige') ? b.reserva || [] : [])], s = this.sesion; if (!surco.sabe('djmezcla') || !surco.ls.get('djmezcla', true) || qs.length < 2) return false;
    for (let k = 0; !surco.conectado(); k++) { if (k > 5 || s !== this.sesion) return false; if (!await surco.listo()) await sleep(4000); }   // un corte de un momento no deja la tanda sin mezclar
    try {
      let r = null; const pon = () => surco.pide('/api/dj/set', { texto, quien: surco.ls.get('djquien', 1), cuantas: Math.min(cuantas, qs.length) + (une ? 1 : 0), ...(une ? { puente: { en: une.en }, fija: texto ? 2 : 1 } : {}), canciones: (une ? [une.q, ...qs] : qs).map(q => ({ k: q.key, video: videoSabido(q), song: q.song, artist: q.artist })) }, 20000); try { r = await pon(); } catch (e) { if (e.codigo) throw e; await sleep(3000); r = await pon(); }
      for (const t = Date.now(); r.falta;) { if (s !== this.sesion || Date.now() - t > 6 * 60000) return false; try { r = await surco.pide('/api/dj/set?id=' + r.id, null, 30000); } catch (e) { if (e.codigo) throw e; await sleep(2000); } }
      if (s !== this.sesion || !r.marcas) return false; const set = { id: r.id, url: surco.djUrl(r.id), marcas: r.marcas };
      for (const q of qs) if (r.videos?.[q.key] && !q.video) apuntaVideo(q, r.videos[q.key]); if (r.habla) { const q = qs.find(x => x.key === r.marcas[une ? 1 : 0].k); if (q) q.djOk = { habla: r.habla, desde: r.desde }; }
      b.set = set; r.marcas.forEach((m, i) => (une && !i ? this.puentes : this.tandas).set(m.k, { set, i })); this.coloca(b); return true;
    } catch (e) { console.error('DJ, mezcla:', e.message, String(e.stack).split('\n').slice(1, 4).join(' ')); return false; }
  },
  /** La cola, con las que ha elegido y en el orden en que las ha mezclado (lo que ya ha sonado no se toca) */
  coloca(b) {
    if (!b.set || !this.on) return; const del = new Map([...b.songs, ...(b.reserva || [])].filter(q => !q.voz).map(q => [q.key, q])), o = b.set.marcas.map(m => m.k), ya = new Set(P.order.slice(0, P.pos + 1).map(i => P.queue[i].key)), j = o.indexOf(P.cur?.key);
    let p = P.order.findIndex((i, k) => k > P.pos && del.has(P.queue[i].key)); if (p < 0) { if (j < 0) return; p = P.pos + 1; } const quedan = o.filter((k, n) => n > j && !ya.has(k) && del.has(k)); if (!quedan.length) return;
    P.order = P.order.filter((i, k) => k <= P.pos || !del.has(P.queue[i].key));
    P.order.splice(p, 0, ...quedan.map((k, n) => { const q = del.get(k); q.ini = !n && !P.order.slice(0, P.pos + 1).some(i => P.queue[i].bl === q.bl); this.usadas.add(this.k(q)); let i = P.queue.findIndex(x => x.key === k); if (i < 0) i = P.queue.push(q) - 1; return i; }));
    renderQueue(); warmNext();
  },
  /** Otro rollo: directo al bloque siguiente */
  async cambia() {
    toque(); if (!this.on) return; if (this.haciendo) { toast('Buscando otra cosa…'); await this.haciendo.catch(() => {}); await sleep(50); } let k = P.order.findIndex((i, p) => p > P.pos && P.queue[i].ini);
    if (k < 0) { toast('Buscando otra cosa…'); await this.sigue(); k = P.order.findIndex((i, p) => p > P.pos && P.queue[i].ini); } if (k < 0) return toast('No se me ocurre nada más ahora mismo');
    // si su presentación aún no está, se le dan unos segundos mientras sigue lo que suena; y si no, por escrito
    const q = P.queue[P.order[k]]; if (q.dj && !q.djOk && !this.tanda(q)) { if (this.conVoz) { toast('Buscando otra cosa…'); await Promise.race([this.audio(q), sleep(5000)]); if (!this.on || P.queue[P.order[k]] !== q || P.pos >= k) return; } if (!q.djOk) { q.dice = q.dj; q.dj = null; } }
    P.dir = 1; P.pos = k; load(true); renderQueue();
  },
  pide() {
    const ideas = this.ideas();
    modal(`<h3>¿Qué te pongo?</h3><form id="djF" class="linea" style="margin:0"><input class="f" id="djT" placeholder="Algo tranquilo para el bus" maxlength="120" autocomplete="off" enterkeyhint="go"><button class="ib env" aria-label="Pedir" disabled>${ic('enviar')}</button></form><div class="ideas">${ideas.map(i => `<button data-idea="${esc(i)}">${esc(i)}</button>`).join('')}</div><button class="aj ${surco.ls.get('djvoz', true) ? 'on' : ''}" id="djV" role="switch" aria-checked="${surco.ls.get('djvoz', true)}"><span class="txt"><b>El DJ habla entre canciones</b>${this.voz === 'lista' ? '' : `<small>${this.voz === 'bajando' ? 'El servidor se está bajando la voz' : 'De momento, por escrito'}</small>`}</span><i class="llave"></i></button>${this.buena ? `<div id="djQ" style="margin:4px 0 14px">${seg('voz', this.VOCES.map(v => v[1]), Math.max(0, this.VOCES.findIndex(v => v[0] === surco.ls.get('djquien', 1))))}</div>` : ''}${surco.sabe('djmezcla') ? `<button class="aj ${surco.ls.get('djmezcla', true) ? 'on' : ''}" id="djM" role="switch" aria-checked="${surco.ls.get('djmezcla', true)}"><span class="txt"><b>Mezclar las canciones</b><small>Enlaza una con otra al mismo ritmo. Sin esto suenan enteras</small></span><i class="llave"></i></button>` : ''}`, m => {
      const va = async t => { t = t.trim(); if (!t) return; closeModal(); if (!this.on) return this.empieza(t); toast('Voy a ello…'); const s = this.sesion, b = await this.pedido(t); if (s !== this.sesion || !this.on) return; if (!b) return toast('De eso no encuentro nada. Pídemelo de otra manera');
        let voz = null; const lista = this.encarga(b, null); if (this.conVoz) { try { voz = await this.clip(b.texto, 16000); } catch {} } else if (this.mezcla) await Promise.race([lista, sleep(5000)]); if (s !== this.sesion || !this.on) return; if (voz) b.songs.unshift(voz); else b.songs[0].dice = b.texto; delete b.songs[voz ? 1 : 0].dj; b.songs.forEach((q, i) => { q.ini = !i; }); P.order = P.order.slice(0, P.pos + 1); this.mete(b, true); P.dir = 1; P.pos++; load(true); renderQueue(); };
      $('#djT').oninput = () => { $('#djF .env').disabled = !$('#djT').value.trim(); }; $('#djF').onsubmit = e => { e.preventDefault(); $('#djT').blur(); va($('#djT').value); }; $$('[data-idea]', m).forEach(b => b.onclick = () => va(b.dataset.idea));
      if ($('#djQ')) requestAnimationFrame(() => ponSeg($('#djQ')));
      $$('#djQ [data-voz]').forEach(x => { x.onclick = () => { const v = this.VOCES[+x.dataset.voz]; surco.ls.set('djquien', v[0]); $$('#djQ [data-voz]').forEach(y => { y.classList.toggle('on', y === x); y.setAttribute('aria-pressed', y === x); }); ponSeg($('#djQ')); toque(); }; });
      if ($('#djM')) el('djM', () => { const v = !surco.ls.get('djmezcla', true); surco.ls.set('djmezcla', v); $('#djM').classList.toggle('on', v); $('#djM').setAttribute('aria-checked', v); toque(); if (this.on) toast('Desde la próxima tanda'); });
      el('djV', () => { const v = !surco.ls.get('djvoz', true); surco.ls.set('djvoz', v); $('#djV').classList.toggle('on', v); toque(); if (v && this.voz === 'falta') this.ofreceVoz(); });
    });
  },
  ideas() {
    const h = new Date().getHours(), a = barajar(artistas(true).filter(x => x.p > 1).slice(0, 12), Math.random)[0]?.n, l = barajar(LIB.lists.filter(x => !x.album && x.ids.length > 9 && x.name !== 'Favoritas'), Math.random)[0]?.name;
    return [h < 6 ? 'Algo tranquilo para dormir' : h < 12 ? 'Algo para espabilar' : h < 19 ? 'Algo para estudiar' : 'Algo para venirse arriba', a && 'Más de ' + a, 'Lo que hace tiempo que no pongo', l && `De tu lista «${l}»`, 'Sorpréndeme'].filter(Boolean).slice(0, 5);
  },
  pinta() { raiz.classList.toggle('enDJ', this.on); if (this.on) { const b = this.bloques.get(P.cur?.bl); $('#nowFrom').textContent = b ? 'Modo DJ: ' + b.titulo.charAt(0).toLowerCase() + b.titulo.slice(1) : 'Modo DJ'; } },
  /** Lo que está diciendo, escrito como la letra: se enciende palabra a palabra según lo dice */
  subtitula() {
    const q = P.cur, dicho = q && q.djOk && (P.modo === 'DJ' || P.tramo), t = q && (q.voz?.texto || (dicho ? q.dj : !surco.ls.get('djvoz', true) && q.dice)), hasta = q && (q.voz ? 1e9 : dicho ? q.djOk.habla + 0.6 : q.dice ? 9 : 0), si = !!t && this.on && P.puesta === q.key && audio.currentTime < hasta, n = $('#now'), c = $('#djDice');
    if (n.classList.contains('habla') !== si) n.classList.toggle('habla', si); if (!si) return;
    if (c._t !== t) { c._t = t; c.innerHTML = limpiaDJ(t).split(' ').map(w => `<span>${esc(w)}</span>`).join(' '); c.scrollTop = 0; c._n = -1; this.pesos(c); this.paginas(c); }
    // sin voz se enseña entero, sin prisas; con voz, al ritmo al que habla (las comas y los puntos son pausas)
    const de = q.voz ? 0.15 : q.djOk?.desde || 0, a = q.voz ? q.voz.habla : q.djOk?.habla, f = a ? (audio.currentTime - de) / Math.max(1, a - de) : (audio.currentTime + 0.6) / 7, k = c._p.findIndex(x => x > f), m = k < 0 ? c.children.length : k;
    if (m === c._n) return; c._n = m; const pg = c._g.findLastIndex(x => x <= Math.min(m, c.children.length - 1)), ini = c._g[Math.max(0, pg)], fin = c._g[pg + 1] ?? 1e9; [...c.children].forEach((e, i) => { e.classList.toggle('ya', i <= m); e.hidden = i < ini || i >= fin; });
  },
  /** Trozos que caben en tres renglones; si se puede, cada uno acaba en un punto o en una coma */
  paginas(c) {
    const ws = [...c.children], g = [0]; let ini = 0; c._g = g; if (!c.offsetWidth) { ws.forEach((w, i) => { if (i - ini >= 14) g.push(ini = i); }); return; }
    while (ini < ws.length) {
      ws.forEach((w, i) => { w.hidden = i < ini; }); const y = ws[ini].offsetTop; let f = ini; while (f < ws.length && ws[f].offsetTop < y + 80) f++; if (f >= ws.length) break;
      let k = f; for (const re of [/[.!?]»?$/, /[,;:]$/]) { let b = f - 1; while (b > ini + 4 && !re.test(ws[b].textContent)) b--; if (b > ini + 4) { k = b + 1; break; } } g.push(ini = k);
    }
  },
  pesos(c) { let s = 0; const p = [...c.children].map(e => { const w = e.textContent; s += w.length + 1 + (/[.!?]»?$/.test(w) ? 9 : /[,;:]$/.test(w) ? 4 : 0); return s; }); c._p = p.map(x => x / s); },

  // ============================================================ la voz
  VOCES: [[1, 'Vera'], [2, 'Nora'], [8, 'Leo'], [5, 'Bruno']],
  async miraVoz() { if (!surco.conectado() || !surco.sabe('dj')) { this.voz = null; return; } try { const r = await surco.pide('/api/dj', null, 9000); this.voz = r.voz; this.buena = !!r.buena; this.p = r.p; } catch { /* se queda con lo que sabía */ } },
  /** En un servidor nuevo la voz se baja sola: se avisa y se espera */
  async esperaVoz() { if (this.esp) return; this.esp = true; toast('Bajando la voz del DJ. Hablará en unos minutos'); for (let k = 0; k < 90 && this.voz === 'bajando'; k++) { await sleep(5000); await this.miraVoz(); } this.esp = false; if (this.voz === 'lista') toast('El DJ ya tiene voz'); },
  ofreceVoz() {
    if (hayModal() || !this.on) return; surco.ls.set('djpreg', 1);
    if (!surco.yo()?.admin) return cuenta('El DJ aún no tiene voz', 'De momento te lo presenta por escrito. Para que hable, quien lleva el servidor tiene que poner el modo DJ y bajar la voz una vez.');
    modal(`<h3>¿Quieres que el DJ hable?</h3><p class="apagado">Tu servidor tiene que bajarse una voz en español, solo la primera vez. Son unos 85 MB y ocupa 110. Mientras tanto te lo escribe.</p><button class="bt pri ancho" id="dvS">Bajar la voz</button><button class="lnk" id="dvN">Seguir sin voz</button>`, () => {
      el('dvN', () => { surco.ls.set('djvoz', false); closeModal(); });
      el('dvS', async () => { closeModal(); try { await surco.pide('/api/dj/instala', {}); toast('Bajando la voz al servidor…'); const t = setInterval(async () => { await this.miraVoz(); if (this.voz === 'bajando') return; clearInterval(t); toast(this.voz === 'lista' ? 'El DJ ya tiene voz' : 'No se ha podido bajar la voz. Prueba otro día'); }, 4000); } catch (e) { toast(e.message); } });
    });
  },
  /** Una frase suelta, como una pista más de la cola */
  async clip(texto, ms = 15000) { const r = await surco.pide('/api/dj/prepara', { texto, quien: surco.ls.get('djquien', 1) }, ms); return { key: 'voz' + r.id + ++this.n, voz: { id: r.id, texto, habla: r.habla }, song: 'Modo DJ', artist: 'Tu DJ', cover: null, secs: r.habla + 1, temp: true, enBib: null, ini: true, bl: this.n0 }; },
  /** El audio de una pista del DJ: la frase sola o la canción con la presentación encima */
  async audio(q) {
    if (q.voz) return surco.djUrl(q.voz.id); if (!q.dj || !this.conVoz) return null;
    if (!q.djP) q.djP = (async () => { if (!await videoDe(q)) return null; const r = await surco.pide('/api/dj/prepara', { texto: q.dj, video: q.video, quien: surco.ls.get('djquien', 1) }, 90000); q.djOk = r; return surco.djUrl(r.id); })().catch(() => { q.djP = null; q.dj = null; return null; });
    return q.djP;
  },

  // ============================================================ los bloques
  /** Cuántas se buscan para cada bloque: si el servidor sabe elegir las que casan, el doble de las que van a sonar */
  get N() { return this.mezcla && surco.sabe('djelige') ? 10 : 5; },
  k: s => norm(Lyrics.cleanArtist(s.artist)) + '|' + norm(Lyrics.cleanTitle(s.song)),
  /** Cómo se dice una canción en voz alta: sin invitados, remasterizaciones ni corchetes */
  di: s => (partes(s).t.replace(/\s*[([][^)\]]*[)\]]\s*$/g, '').trim() || s.song),
  libre(s) { return !this.usadas.has(this.k(s)) && gusta(s); },
  /** Coge unas cuantas sin repetir y con como mucho «max» por artista */
  elige(l, n, max = 1) { const por = new Map(), out = []; for (const s of l) { if (out.length >= n) break; const a = norm(Lyrics.cleanArtist(s.artist)); if (!this.libre(s) || (por.get(a) || 0) >= max || out.some(x => this.k(x) === this.k(s))) continue; por.set(a, (por.get(a) || 0) + 1); out.push(s); } return out; },
  async bloque(primero) {
    const F = this.FUENTES, van = this.tipos.slice(-3), nuevos = ['viernes', 'descubre'], toca = primero ? ['ahora', 'hora', 'favoritas'] : this.tipos.length % 3 === 1 ? ['descubre', 'viernes', 'amigos', 'parecidas'] : ['olvidadas', 'artista', 'lista', 'hora', 'ahora', 'favoritas'];
    const orden_ = [...barajar(toca, Math.random), ...barajar(Object.keys(F), Math.random)].filter((t, i, a) => a.indexOf(t) === i && !van.includes(t));
    for (const t of [...orden_, 'cualquiera']) { let r = null; try { r = await F[t].call(this); } catch (e) { console.error('DJ', t, e); } if (r && r.l.length >= (t === 'cualquiera' ? 1 : 3)) return this.arma(t, r); }
    return null;
  },
  arma(tipo, { l, titulo, ctx = {} }, texto) {
    const id = this.n0 = ++this.n; this.tipos.push(tipo); for (const s of l.slice(0, 5)) this.usadas.add(this.k(s)); surco.ls.set('djusadas', [...this.usadas].slice(-120));
    const todas = l.map((s, i) => { const it = s.id && BY.has(s.id) ? s : mia(s); return { ...(it ? qFromItem(it) : qFromSong(s)), key: 'dj' + id + '.' + i + (it ? it.id : ''), bl: id, ini: i === 0 }; }), p = l[0];
    const t = texto || this.frase(tipo, { ...ctx, c: this.di(p), a: Lyrics.cleanArtist(p.artist) || p.artist, n: p.id ? plays(p) : 0 }); const songs = todas.slice(0, 5); songs[0].dj = t; this.bloques.set(id, { titulo, tipo }); return { id, songs, reserva: todas.slice(5), texto: t, titulo, tipo };
  },
  FUENTES: {
    ahora() { const h = Date.now(), pun = i => plays(i) * Math.pow(0.5, (h - ultima(i)) / (21 * DIA)) * (0.75 + Math.random() * 0.5); return { l: this.elige(orden(fondo().filter(i => plays(i) > 1 && h - ultima(i) < 60 * DIA), pun), this.N, 2), titulo: 'Lo que no paras de poner' }; },
    favoritas() { const f = itemsOf(listOf('Favoritas')?.ids || []); return f.length < 8 ? null : { l: this.elige(barajar(f, Math.random), this.N), titulo: 'De tus favoritas' }; },
    hora() { const h = new Date().getHours(), H = surco.historial().t, v = i => { const a = H[i.id]; return a ? a[4][(h + 23) % 24] + 2 * a[4][h] + a[4][(h + 1) % 24] : 0; }; const l = orden(fondo().filter(i => v(i) > 1), i => v(i) * (0.7 + Math.random() * 0.6)); return l.length < 6 ? null : { l: this.elige(l, this.N), titulo: h < 6 ? 'De madrugada' : h < 13 ? 'De buena mañana' : h < 20 ? 'Para la tarde' : 'Para la noche' }; },
    olvidadas() { const h = Date.now(), v = fondo().filter(i => plays(i) && ultima(i)), v30 = v.filter(i => h - ultima(i) > 30 * DIA), l = v30.length > 7 ? barajar(orden(v30, plays).slice(0, 40), Math.random) : barajar(orden(v, i => -ultima(i)).slice(0, 20), Math.random), e = this.elige(l, this.N); return { l: e, titulo: 'Rescatadas del cajón', ctx: { cuando: e[0] ? cuandoFue(ultima(e[0])) : '' } }; },
    async artista() {
      const a = barajar(artistas(true).filter(x => x.p > 2 && x.its.length > 2 && !surco.ls.get('djart', []).includes(x.k)).slice(0, 10), Math.random)[0]; if (!a) return null; surco.ls.set('djart', [...surco.ls.get('djart', []), a.k].slice(-6));
      const suyas = orden(a.its, i => plays(i) * (0.6 + Math.random())), l = this.elige(suyas, this.N > 5 ? 6 : 3, 9), id = await Similar.artistId(a.n, ''), d = id && await dz(`artist/${id}`), mas = id ? this.elige(((await dz(`artist/${id}/top?limit=30`))?.data || []).slice(6).map(dzSong).filter(s => !mia(s)), this.N > 5 ? 5 : 2, 9) : []; return { l: [...l.slice(0, 3), ...mas.slice(0, 2), ...l.slice(3), ...mas.slice(2)], titulo: 'Un rato con ' + a.n, ctx: { total: a.p, fans: d?.nb_fan || 0, discos: d?.nb_album || 0, mias: a.its.length } };
    },
    lista() { const ls = LIB.lists.filter(l => !l.album && l.ids.length > 7 && l.name !== 'Favoritas'), l = barajar(orden(ls, cEscuchas).slice(0, 12), Math.random)[0]; return l ? { l: this.elige(barajar(itemsOf(l.ids), Math.random), this.N), titulo: 'De tu lista ' + l.name, ctx: { lista: l.name } } : null; },
    viernes() { const g = novOrden(); return g?.s.length ? { l: this.elige(g.s, this.N - 1), titulo: 'Recién salidas' } : null; },
    async descubre() {
      const g = surco.ls.get('descubre', null)?.items || []; if (!g.length) return null; const x = barajar(g, Math.random), por = x[0].because, l = [];
      for (const r of [...x.filter(i => i.because === por), ...x.filter(i => i.because !== por)].slice(0, this.N + 1)) { if (l.length >= this.N - 1) break; const t = ((await dz(`artist/${r.id}/top?limit=5`))?.data || []).map(dzSong).filter(s => !mia(s) && this.libre(s)); if (t[0]) l.push(t[Math.floor(Math.random() * Math.min(2, t.length))]); }
      return { l, titulo: 'Para que descubras', ctx: { por } };
    },
    async parecidas() { const it = barajar(orden(fondo().filter(plays), plays).slice(0, 25), Math.random)[0]; if (!it) return null; const r = await Similar.radio(await Similar.artistId(it.artist, it.song), 40); return { l: [it, ...this.elige(r.filter(s => norm(s.song) !== norm(it.song)), this.N - 1)], titulo: 'En la onda de ' + (Lyrics.cleanArtist(it.artist) || it.artist) }; },
    amigos() { const a = barajar(Soc.amigos.filter(x => (x.ult || []).length > 2), Math.random)[0]; return a ? { l: this.elige(a.ult, this.N - 1), titulo: 'Lo que escucha ' + a.nombre, ctx: { amigo: a.nombre } } : null; },
    cualquiera() { const l = this.elige(barajar(fondo(), Math.random), this.N); if (l.length) return { l, titulo: 'Un poco de todo' }; this.usadas.clear(); return { l: this.elige(barajar(fondo(), Math.random), this.N), titulo: 'Un poco de todo' }; },
  },

  // ============================================================ entender lo que le pides
  async pedido(t) {
    const n = ' ' + norm(t) + ' ', dice = (tipo, r, x) => r && r.l.length ? this.arma(tipo, r, x) : null, uno = a => a[Math.floor(Math.random() * a.length)], abre = uno(['Marchando', 'Venga', 'Hecho', 'Vale']), con = l => `Empiezo con «${this.di(l[0])}», de «${Lyrics.cleanArtist(l[0].artist) || l[0].artist}».`;
    const am = Soc.amigos.find(a => n.includes(' ' + norm(a.nombre) + ' ') && a.ult?.length); if (am) return dice('amigos', { l: this.elige(am.ult, this.N + 1), titulo: 'Lo que escucha ' + am.nombre }, `${abre}, a ver qué anda poniendo ${am.nombre}.`);
    const li = LIB.lists.filter(l => norm(l.name).length > 2 && n.includes(' ' + norm(l.name) + ' ') && l.ids.length > 2).sort((a, b) => b.name.length - a.name.length)[0]; if (li) return dice('lista', { l: this.elige(barajar(itemsOf(li.ids), Math.random), this.N + 1, 2), titulo: 'De tu lista ' + li.name }, `${abre}, tiro de «${li.name}» y te la mezclo.`);
    if (/ (sorprende|sorprendeme|descubr\w*|no conozc\w*|cosas nuevas|algo nuevo) /.test(n)) return dice('descubre', await this.FUENTES.descubre.call(this) || await this.FUENTES.parecidas.call(this), 'Me gusta la actitud. Van unas que no has oído nunca, y si alguna te entra, guárdatela.');
    if (/ (novedad\w*|recien|estren\w*|viernes) /.test(n)) return dice('viernes', this.FUENTES.viernes.call(this), `${abre}, lo último que han sacado los tuyos.`);
    if (/ (olvid\w*|hace tiempo|hace mucho|rescat\w*|ya no pongo|no pongo|de antes que) /.test(n)) return dice('olvidadas', this.FUENTES.olvidadas.call(this), `${abre}. He bajado al trastero y he encontrado estas.`);
    if (/ (favorit\w*|que mas (escucho|pongo)|mas escuchad\w*|de siempre|sobre seguro) /.test(n)) return dice('ahora', this.FUENTES.favoritas.call(this) || this.FUENTES.ahora.call(this), `${abre}, sobre seguro.`);
    // artistas: primero los tuyos y, si no, los de Deezer
    const como_ = / (como|parecid\w*|estilo|en plan|tipo|onda) /.test(n), mio = artistas(true).filter(a => a.k.length > 2 && n.includes(' ' + a.k + ' ')).sort((a, b) => b.k.length - a.k.length)[0]; let art = mio ? { n: mio.n, id: await Similar.artistId(mio.n, '') } : null;
    const G = GENEROS_DJ.find(x => x[0].test(n)), M = ANIMOS_DJ.find(x => x[0].test(n)), dec = /(?:anos |los )?(\b[5-9]0\b|\b(?:19[5-9]0|20[0-2]0)\b)/.exec(n), esp = / (espan\w*|castellano) /.test(n);
    if (!art && !G && !M && !dec) { const lim = n.replace(/ (pon|ponme|ponnos|quiero|quiere|dame|algo|mas|musica|canciones|temas|temazos|de|del|la|el|los|las|un|una|unas|unos|poco|rato|como|parecido|parecida|a|al|para|por|favor|en|plan|tipo|estilo|escuchar|oir|me|apetece|venga|y|con) (?=\S)/g, ' ').replace(/ (pon|ponme|quiero|dame|algo|mas|musica|canciones|de|del|la|el|como|a|para) (?=\S)/g, ' ').trim(); if (lim.length > 2) { const a = await artistaDz(lim); if (a && (norm(a.name) === norm(lim) || Lyrics.same(a.name, lim)) && a.nb_fan > 200) art = { n: a.name, id: a.id }; } }
    if (art?.id) {
      const top = ((await dz(`artist/${art.id}/top?limit=40`))?.data || []).map(dzSong);
      if (como_) { const r = this.elige((await Similar.radio(art.id, 50)).filter(s => norm(s.artist) !== norm(art.n)), this.N + 1); return dice('parecidas', { l: r, titulo: 'En la onda de ' + art.n }, `${abre}, gente que suena parecido a «${art.n}». ${con(r)}`); }
      const l = this.elige([...barajar(mio ? mio.its : [], Math.random).slice(0, 3), ...barajar(top.slice(0, 12), Math.random)], this.N + 1, 9); return dice('artista', { l, titulo: 'Un rato con ' + art.n }, l.length ? `${abre}, un rato con «${art.n}». Empiezo con «${this.di(l[0])}».` : '');
    }
    // género, ánimo, época: de las listas públicas de Deezer, con preferencia por los artistas que ya escuchas
    // cada lista suelta es del gusto de quien la hizo; las canciones que se repiten en varias son las que de verdad pegan
    const q = [G?.[1], M?.[1], dec && (dec[1].length === 2 ? dec[1] + 's' : dec[1]), esp && !/espa|flamenc|regg/.test(G?.[1] || '') ? 'español' : '', / (viejo|vieja|antigu\w*|old|de antes|clasic\w*) /.test(n) && G ? 'antiguo' : ''].filter(Boolean).join(' ') || t, busca_ = async x => ((await dz(`search/playlist?limit=30&q=${encodeURIComponent(x)}`))?.data || []).filter((p, i, a) => p.nb_tracks > 14 && p.nb_tracks < 1200 && a.findIndex(y => y.nb_tracks === p.nb_tracks) === i).slice(0, 9);
    let ps = await busca_(q); if (ps.length < 3 && G) ps = [...ps, ...await busca_(G[1])]; if (ps.length < 3 && M) ps = [...ps, ...await busca_(M[1])]; if (!ps.length) return null;
    const m = new Map(), mis = new Set(artistas(true).map(a => a.k)), rs = await Promise.all(ps.slice(0, 9).map(p => dz(`playlist/${p.id}/tracks?limit=100`)));
    for (const r of rs) for (const k of new Set((r?.data || []).map(x => this.k(dzSong(x))))) { const x = r.data.find(y => this.k(dzSong(y)) === k), e = m.get(k) || { s: dzSong(x), n: 0, r: x.rank || 0 }; e.n++; m.set(k, e); }
    const l = this.elige(orden([...m.values()], e => e.n + (mis.has(norm(Lyrics.cleanArtist(e.s.artist))) ? 0.8 : 0) + e.r / 1.6e6 + Math.random() * 0.7).map(e => e.s), this.N + 1); if (l.length < 3) return null;
    const que = [G?.[2], M?.[2]].filter(Boolean).join(' ') || (dec ? 'algo de esa época' : 'algo así'); return dice('pedido', { l, titulo: t.charAt(0).toUpperCase() + t.slice(1) }, `${abre}, ${que}. ${con(l)}`);
  },

  // ============================================================ lo que dice
  saludo(b) {
    const y = surco.yo()?.nombre || '', d = new Date(), h = d.getHours(), dia = d.getDate() + '/' + (d.getMonth() + 1), fiesta = { '24/12': 'Es Nochebuena, así que hoy se cena con buena música.', '25/12': 'Feliz Navidad, por cierto.', '31/12': 'Última sesión del año, hay que cerrarlo bien.', '1/1': 'Feliz año. Empezamos con buen pie.', '5/1': 'Noche de Reyes. Espero que te hayas portado bien.', '6/1': 'Feliz día de Reyes.', '14/2': 'San Valentín. No digo nada.', '31/10': 'Noche de Halloween, pero no te voy a asustar.' }[dia], hola = `${saludo(h)}${y ? ', ' + y : ''}.`, vez = surco.ls.get('djveces', 0); surco.ls.set('djveces', vez + 1);
    const p = b.songs[0], c = `«${this.di(p)}», de «${Lyrics.cleanArtist(p.artist) || p.artist}»`;
    if (!vez) return `${hola} Soy tu DJ. Si algo no te cuadra, dale a otro rollo. Empezamos con ${c}.`;
    const v = [`Otra vez por aquí. Me gusta.`, `¿Qué tal va el ${['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][d.getDay()]}?`, 'Ponte cómodo, que de la música me encargo yo.', 'A ver qué te tengo preparado hoy.', 'Vamos a ello.'][Math.floor(Math.random() * 5)];
    return `${hola} ${fiesta || v} Abro con ${c}.`;
  },
  frase(t, x) {
    const c = `«${x.c}»`, a = `«${x.a}»`, van = this.saltos > 1 ? ['Vale, eso no ha colado. Cambio.', 'Mensaje recibido, no era el momento.', 'Ya veo que no. Probemos otra cosa.'][Math.floor(Math.random() * 3)] + ' ' : ''; this.saltos = 0;
    const F = {
      ahora: [`Ahora, sobre seguro. Esto es lo que no paras de poner. ${c}, de ${a}${x.n > 4 ? `, que ya llevas ${x.n} escuchas` : ''}.`, `Tus más escuchadas de estas semanas. ${x.n > 9 ? `Con ${c} llevas ${x.n} veces, y las que quedan.` : `Primero, ${c}.`}`, `Vuelvo a lo tuyo. ${a}, que últimamente te tiene enganchado.`, `Estas no fallan. ${c}, de ${a}.`],
      favoritas: [`Un repaso a tus favoritas. Por algo les diste al corazón. ${c}, de ${a}.`, `Tiro de favoritas, que nunca falla. ${a}.`, `Estas las guardaste tú, así que sin quejas. ${c}.`],
      hora: [`A estas horas sueles poner esto. No es que te vigile, es que tengo memoria. ${c}, de ${a}.`, `Tengo calado lo que te gusta a esta hora. ${a}.`, `Música para este rato del día, según tu propio historial. Va ${c}.`],
      olvidadas: [`¿Te acuerdas de esta? No la ponías ${x.cuando}. ${c}, de ${a}.`, `He estado rebuscando en tu biblioteca. ${a} llevaba sin sonar ${x.cuando}.`, `Cambio de tercio. Estas las ponías mucho y las dejaste tiradas. ${c}.`, `Te rescato unas cuantas que tenías cogiendo polvo. La primera, ${c}, de ${a}.`],
      artista: [`Un rato con ${a}. ${x.total > 9 ? `Entre todas sus canciones llevas ${x.total} escuchas.` : `Tienes ${x.mias} canciones suyas guardadas.`} Empiezo con ${c}.`, `Le toca a ${a}. ${x.fans > 1e4 ? `Le sigue ${x.fans >= 1e6 ? `más de ${Math.floor(x.fans / 1e6)} ${x.fans < 2e6 ? 'millón' : 'millones'}` : `más de ${Math.floor(x.fans / 1e3)} mil`} de personas, y tú de los que más.` : 'Y al final te cuelo alguna que no tienes.'}`, `Bloque entero de ${a}, que sé que no te vas a quejar. Las últimas no las tienes guardadas, tú verás.`],
      lista: [`Tiro de una lista tuya, ${`«${x.lista}»`}, pero en otro orden. ${c}.`, `Esta selección ya la hiciste tú. Es de «${x.lista}».`, `Abro «${x.lista}» y saco lo que me da la gana. Primero, ${a}.`],
      viernes: [`Ojo, que esto acaba de salir. ${a} estrena ${c}.`, `Recién sacado del horno. Lo nuevo de ${a} y de alguno más de los tuyos.`, `Para que luego no digas que no te enteras. ${a} ha sacado ${c}.`],
      descubre: [`Ahora me la juego. Si te gusta «${x.por}», dale una oportunidad a ${a}.`, `Todo lo que viene es nuevo para ti. Empiezo con ${a}, que tira por donde «${x.por}».`, `Un par de apuestas mías. Si alguna te entra, guárdatela. ${c}, de ${a}.`],
      parecidas: [`Esta ya la conoces. Las que van detrás, no tanto, pero son del mismo palo. ${c}.`, `Partimos de ${a} y a ver dónde acabamos.`],
      amigos: [`Esto es lo que anda escuchando ${x.amigo}. A ver si te lo quedas tú también.`, `Me he colado en lo que pone ${x.amigo}. Tiene buen gusto, casi siempre. ${c}.`],
      cualquiera: [`Un poco de todo, sin pensar. ${c}, de ${a}.`, `Ahora voy a lo loco. ${a}.`],
    }[t] || [`${c}, de ${a}.`];
    const l = F.filter(f => !this.dichas.has(f.slice(0, 18))), f = (l.length ? l : F)[Math.floor(Math.random() * (l.length || F.length))]; this.dichas.add(f.slice(0, 18)); if (this.dichas.size > 24) this.dichas.clear(); return van + f;
  },
};
const limpiaDJ = t => String(t).replace(/\s+/g, ' ');
const cuandoFue = t => { const d = (Date.now() - t) / DIA; if (d > 330) return `desde hace ${d > 700 ? Math.round(d / 365) + ' años' : 'un año'}`; const f = new Date(t); return `desde ${f.toLocaleDateString('es-ES', { month: 'long' })}`; };
const GENEROS_DJ = [[/ (reg+a?e?ton|regueton|perreo) /, 'reggaeton', 'reguetón'], [/ trap /, 'trap', 'trap'], [/ (rap|hip hop) /, 'rap español', 'rap'], [/ indie /, 'indie español', 'indie'], [/ (rock|rockero) /, 'rock', 'rock'], [/ punk /, 'punk', 'punk'], [/ metal /, 'metal', 'metal'], [/ (tecno|techno) /, 'techno', 'techno'], [/ (house) /, 'house', 'house'], [/ (electronica|edm|dance) /, 'electronica', 'electrónica'], [/ (flamenco|flamenquito|rumba) /, 'flamenco', 'flamenquito'], [/ jazz /, 'jazz', 'jazz'], [/ (clasica|piano) /, 'piano classical', 'clásica'], [/ (salsa) /, 'salsa', 'salsa'], [/ (bachata) /, 'bachata', 'bachata'], [/ (cumbia) /, 'cumbia', 'cumbia'], [/ (k pop|kpop) /, 'k-pop', 'k-pop'], [/ (reggae) /, 'reggae', 'reggae'], [/ (soul|funk) /, 'soul funk', 'soul y funk'], [/ (r b|rnb) /, 'r&b', 'erre and bi'], [/ (villancico\w*|navidad\w*) /, 'navidad', 'villancicos'], [/ pop /, 'pop', 'pop']];
const ANIMOS_DJ = [[/ (dormir|sueno|noche tranquila) /, 'dormir', 'algo para ir cerrando los ojos'], [/ (tranqui\w*|relaj\w*|calm\w*|chill|suave\w*|desconectar\w*) /, 'musica tranquila', 'algo tranquilo'], [/ (fiesta|salir|bailar|discoteca|arriba|botellon|previa|animad\w*) /, 'fiesta', 'para venirse arriba'], [/ (gym|gimnasio|entren\w*|correr|pesas|deporte|espabilar|energia) /, 'gym', 'para darlo todo'], [/ (estudi\w*|trabaj\w*|concentr\w*|currar|deberes|examen\w*) /, 'estudiar', 'para no levantar la cabeza'], [/ (triste\w*|llor\w*|desamor|ruptura|bajon|penas?) /, 'canciones tristes', 'para regodearse un rato'], [/ (coche|viaje|carretera|conduc\w*|bus|tren|autobus|avion) /, 'viaje en coche', 'para el camino'], [/ (ducha|limpi\w*|cocin\w*|casa) /, 'buen rollo', 'con buen rollo'], [/ (romantic\w*|amor|enamor\w*|ligar) /, 'canciones de amor', 'ponte tonto'], [/ (verano|playa|piscina|sol) /, 'verano', 'aunque haga frío, verano'], [/ (sesenta\w*|setenta\w*) /, '70s', 'de cuando tus padres'], [/ (ochenta\w*) /, '80s', 'los ochenta'], [/ (noventa\w*) /, '90s', 'los noventa'], [/ (dos mil|2000) /, '2000s', 'los dos mil']];
$('#bOtro').onclick = () => DJ.cambia(); $('#bPide').onclick = () => { toque(); DJ.pide(); };

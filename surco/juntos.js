// Surco web — cosas entre amigos: listas entre varios, fusiones y jams.
'use strict';
const yoId = () => (surco.yo()?.nombre || '').toLowerCase();
/** Lista de nombres escrita como se dice: «Nico, Lucía y tú» */
const nombres = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
const avas = us => `<span class="avas">${us.slice(0, 4).map(u => avaDe(u)).join('')}</span>`;
const sinJuntos = () => { if (!surco.yo()) { toast('Primero entra en tu cuenta'); return true; } if (!surco.enLinea()) { toast('Ahora mismo no hay conexión con el servidor'); return true; } if (!surco.sabe('juntos')) { cuenta('Falta actualizar el servidor', 'Tu servidor es de una versión anterior y todavía no sabe hacer listas entre varios, fusiones ni jams. Vuelve a encenderlo con la misma orden de siempre y se pone al día solo.'); return true; } return false; };

const Juntos = {
  fus: [], invitan: [], firma: '',
  async trae() {
    if (!surco.yo() || !surco.enLinea() || !surco.sabe('juntos')) return;
    let j; try { j = await surco.juntos(); } catch { return; } if (!j) return;
    for (const [n, cs] of j.nov) { const q = Soc.amigos.find(a => a.id === cs[0].de)?.nombre || cs[0].de; avisa('ju' + n + cs[0].t, cs.length === 1 ? `${q} ha añadido «${cs[0].song}» a ${n}` : `${q} ha añadido ${nc(cs.length)} a ${n}`, 'library'); }
    for (const n of j.solas) avisa('js' + n + Date.now(), `${n} ya no se comparte. Te quedas con una copia`, 'library');
    for (const i of j.invitan) if (i.t !== 'jam' || i.invitado) avisa('in' + i.id, i.t === 'lista' ? `${i.de.nombre} te invita a la lista ${i.nombre}` : i.t === 'fusion' ? `${i.de.nombre} quiere hacer una fusión contigo` : `${i.de.nombre} te invita a su jam`, 'amigos');
    this.fus = j.fusiones; this.invitan = j.invitan;
    if (j.jam && !Jam.s && !Jam.fueraDe) Jam.vuelve(j.jam);
    const f = JSON.stringify([this.fus.map(x => [x.id, x.v, x.miembros.length]), this.invitan]);
    if (f !== this.firma) { this.firma = f; pintaAvatar(); if (['amigos', 'home', 'fusion'].includes(router.cur?.page) && !hayModal() && document.activeElement?.tagName !== 'INPUT') router.render(true); }
  },
  /** Lo que se ve en la pestaña Amigos: invitaciones, fusiones y listas entre varios */
  bloques() {
    const inv = this.invitan.filter(i => i.t !== 'jam'), ls = LIB.lists.filter(l => l.junta);
    return (inv.length ? bloque('Te invitan', inv.map(i => `<div class="fila red">${avaDe(i.de)}<span class="txt"><b>${esc(i.t === 'lista' ? i.nombre : 'Fusión con ' + i.de.nombre)}</b><small>${i.t === 'lista' ? `${esc(i.de.nombre)} quiere que añadas canciones` : 'Una lista con lo que os gusta a los dos'}</small></span><button class="ib" data-ino="${i.id}" aria-label="Rechazar">${ic('x')}</button><button class="bt pri peq" data-isi="${i.id}" data-t="${i.t}">Unirme</button></div>`).join('')) : '')
      + (Soc.amigos.length ? bloque('Fusiones', this.fus.length ? tira(this.fus.map(fichaFusion).join('') + `<button class="ficha" id="fuN">${cuadro('plus')}<b>Nueva fusión</b><small>Con otro amigo</small></button>`, 'media') : `<button class="grande" id="fuN">${conDisco(`<span class="cv">${arteFusion([surco.yo()?.nombre || 'tú', Soc.amigos[0].nombre])}</span>`)}<span class="txt"><b class="rotulo">Mezcla tu gusto con el de un amigo</b><small>Sale una lista nueva cada día y cuánto os parecéis.</small></span></button>`) : '')
      + (ls.length ? bloque('Listas entre varios', ls.map(l => `<button class="fila" data-l="${esc(l.name)}">${lcv(l)}<span class="txt"><b>${esc(l.name)}</b><small>${nc(l.ids.length)}</small></span>${avas(l.junta.miembros)}</button>`).join('')) : '');
  },
  enlaza() {
    el('fuN', e => { e.stopPropagation(); nuevaFusion(); });
    for (const b of $$('[data-ino],[data-isi]')) b.onclick = async e => {
      e.stopPropagation(); const si = !!b.dataset.isi; b.disabled = true;
      try { await surco.pide('/api/juntos/responde', { id: b.dataset.isi || b.dataset.ino, si }); toque(); toast(si ? 'Hecho, ya estás dentro' : 'Rechazada'); await this.trae(); if (si && b.dataset.t === 'fusion') router.go('fusion', b.dataset.isi); else router.render(true); } catch (x) { toast(x.message); b.disabled = false; }
    };
  },
};
surco.on('conexion', () => setTimeout(() => Juntos.trae(), 700));
setInterval(() => { if (!document.hidden && surco.enLinea()) Juntos.trae(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => Juntos.trae(), 1200); });

// ============================================================ listas entre varios
function comparteCon(l) {
  if (sinJuntos()) return; const ya = l.junta;
  eligeAmigos(ya ? 'Invitar a más amigos' : 'Hacerla entre varios', 'Podrán añadir, quitar y ordenar canciones. Los cambios les llegan a todos.', 'Invitar', async ids => {
    try { toast('Enviando…'); await surco.juntaHaz(l.name, ids); await reload(); toast(ids.length === 1 ? `Invitación enviada a ${amigoDe(ids[0]).nombre}` : 'Invitaciones enviadas'); router.render(true); } catch (e) { toast(e.message); }
  });
}
/** Quién está en la lista, y qué se puede hacer */
function juntaMenu(l) {
  const j = l.junta, mia_ = j.de === yoId(), copia = async t => { try { await surco.juntaSuelta(l.name); await reload(); toast(t); router.render(true); } catch (e) { toast(e.message); } };
  modal(`<h3>${esc(l.name)}</h3><div class="opts">${j.miembros.map(u => `<div class="fila red">${avaDe(u)}<span class="txt"><b>${esc(u.nombre)}${u.id === yoId() ? ' (tú)' : ''}</b><small>${u.id === j.de ? 'La empezó' : 'Añade canciones'}</small></span>${mia_ && u.id !== j.de ? `<button class="ib" data-f="${esc(u.id)}" aria-label="Quitar">${ic('x')}</button>` : ''}</div>`).join('')}${j.esperan.map(u => `<div class="fila red apagada">${avaDe(u)}<span class="txt"><b>${esc(u.nombre)}</b><small>Aún no ha contestado</small></span></div>`).join('')}</div><button class="bt pri ancho" id="jI">${ic('mas-amigo')}Invitar a alguien</button><button class="lnk rojo" id="jS">${mia_ ? 'Dejar de compartirla' : 'Salir de la lista'}</button>`, m => {
    el('jI', () => { closeModal(); setTimeout(() => comparteCon(l), 260); });
    el('jS', () => { closeModal(); setTimeout(() => confirmBox(mia_ ? '¿Dejar de compartirla?' : '¿Salir de la lista?', 'Te quedas con una copia para ti, pero ya no verás los cambios de los demás.', mia_ ? 'Dejar de compartir' : 'Salir', () => copia(mia_ ? 'Ya es solo tuya' : 'Has salido, te quedas una copia')), 260); });
    $$('[data-f]', m).forEach(b => b.onclick = async () => { try { await surco.juntaFuera(j.id, b.dataset.f); closeModal(); toast('Quitado'); } catch (e) { toast(e.message); } });
  });
}
/** La cara de quien añadió cada canción */
const quienPuso = l => l.junta && l.junta.miembros.length > 1 ? it => { const u = l.junta.miembros.find(x => x.id === l.junta.quien[it.id]); return u ? `<span class="puso" title="${esc(u.nombre)}">${avaDe(u)}</span>` : ''; } : null;

// ============================================================ fusiones
/** Una cara hecha con un trozo de la de cada uno */
function arteFusion(us) {
  const n = us.length = Math.min(3, us.length), w = 100 / n;
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${us.map((u, i) => `<svg x="${i * w}" y="0" width="${w}" height="100" viewBox="${i * w} 0 ${w} 100">${Arte.cara(u).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`).join('')}</svg>`;
}
const dentroDe = f => [surco.yo()?.nombre || 'tú', ...otrosDe(f).map(u => u.nombre)];
const otrosDe = f => [...f.miembros, ...f.esperan].filter(u => u.id !== yoId());
const nomFusion = f => 'Fusión con ' + nombres(otrosDe(f).map(u => u.nombre));
const fichaFusion = f => { const ot = otrosDe(f).map(u => u.nombre); return `<button class="ficha" data-fu="${f.id}"><span class="papel crema"><span class="cv">${arteFusion(dentroDe(f))}</span><b>${esc(nombres([...ot, 'tú']))}</b></span><small class="dos">${f.canciones.length ? `Vuestra fusión de hoy${f.n > 14 ? `. Os parecéis un ${f.n}\u00a0%` : ''}` : 'Esperando a que acepte'}</small></button>`; };
document.addEventListener('click', e => { const f = e.target.closest('[data-fu]'); if (f) router.go('fusion', f.dataset.fu); });
function nuevaFusion(ids) {
  if (sinJuntos()) return;
  const va = async x => { try { const f = await surco.pide('/api/juntos/fusion', { con: x }); await Juntos.trae(); if (!Juntos.fus.some(y => y.id === f.id)) Juntos.fus.push(f); if (!f.canciones.length) toast('Invitación enviada'); router.go('fusion', f.id); } catch (e) { toast(e.message); } };
  if (ids) return va(ids); eligeAmigos('Nueva fusión', 'Mezcla lo que escucháis en una lista que cambia cada día. Puede ser con uno o con varios.', 'Crear la fusión', va);
}
Pages.fusion = id => {
  const f = Juntos.fus.find(x => x.id === id); if (!f) return { html: vacio('fusion', 'Esa fusión ya no está') };
  const nom = nomFusion(f), ot = otrosDe(f), de = u => f.miembros.find(x => x.id === u), sal = e => menu(e, [f.canciones.length && { label: 'Guardar como lista', icon: 'plus', run: guarda }, f.canciones.length && { label: 'Añadir a la cola', icon: 'cola', run: () => { addCola(f.canciones.map(qFromSong)); toast('Añadida a la cola'); } }, { label: 'Salir de la fusión', icon: 'x', rojo: true, run: () => confirmBox('¿Salir de la fusión?', 'Tus gustos dejan de mezclarse. Podéis hacer otra cuando queráis.', 'Salir', async () => { try { await surco.pide('/api/juntos/sal', { id }); await Juntos.trae(); router.back(); } catch (x) { toast(x.message); } }) }], { cv: `<span class="cv">${arteFusion(dentroDe(f))}</span>`, t: nom });
  const guarda = () => ask('Guardar como lista', nom, async x => { const l = await surco.listCreate(x); for (const s of f.canciones) surco.cloudAdd(s, l); await reload(); router.go('list', l); }, { si: 'Guardar' });
  const cab = partida({ t: nom, art: `<span class="cv">${arteFusion(dentroDe(f))}</span>`, max: f.canciones.length ? 30 : 40, antes: f.canciones.length ? `<span class="parecido" aria-label="Os parecéis un ${f.n} %"><b class="cifra">${f.n}<em>%</em></b><small>en común</small></span>` : '', datos: f.canciones.length ? `${f.n > 84 ? 'Sois casi la misma persona' : f.n > 69 ? 'Os entendéis muy bien' : f.n > 39 ? 'Os cruzáis a medias' : f.n > 14 ? 'Tenéis algo en común' : 'Cada uno a lo suyo'}` : `En cuanto ${esc(nombres(f.esperan.map(u => u.nombre)))} acepte, aquí saldrá vuestra lista.`, acc: f.canciones.length ? mandos([['fuG', 'guardar', 'Guardar la de hoy']]) : '' });
  const der = `<button class="ib" id="fuM" aria-label="Más opciones">${ic('more')}</button>`, tinte = Promise.resolve(tinteContra(Arte.pal(ot[0]?.nombre || 'x')));
  if (!f.canciones.length) return { campo: true, tinte, der, html: cab + `<section class="bl"><p class="nota">Mientras tanto, puedes escribirle para que entre en Surco y la acepte.</p>${ot.map(u => `<button class="bt sec ancho" data-ch="${esc(u.id)}" style="margin-top:14px">${ic('mensaje')}Escribir a ${esc(u.nombre)}</button>`).join('')}</section>`, bind: v => { el('fuM', sal); v.onclick = e => { const c = e.target.closest('[data-ch]'); if (c) router.go('chat', c.dataset.ch); }; } };
  const rows = f.canciones.map(s => { const ya = mia(s); return { ...(ya ? { it: ya } : { s }), quien: `<span class="puso">${avas(s.de.map(de).filter(Boolean))}</span>` }; }), qs = () => rows.map(qDe), par = f.parejas.find(p => p.a === yoId() || p.b === yoId());
  return { campo: true, tinte, der, html: cab + `${par && par.comun.length ? `<p class="desc">Os une${par.comun.length > 1 ? 'n' : ''} ${esc(nombres(par.comun.slice(0, 3)))}${f.une ? `, y sobre todo «${esc(f.une.song)}»` : ''}. Mañana cambia.</p>` : '<p class="desc">Aún no coincidís en ningún artista. A ver qué os descubrís.</p>'}${trackTable(rows, { marca: true, play: i => play(qs(), i, nom, 'fusion:' + id) }).html}`,
    bind: v => { bindCards(v); bindMandos(qs, nom, 'fusion:' + id); el('fuM', sal); el('fuG', guarda); } };
};

// ============================================================ jam: la misma cola para todos, a la vez
const Jam = {
  s: null, reloj: 0, n: 0, fueraDe: false,
  get oye() { return this.s?.gente.find(g => g.id === yoId())?.oye !== false; }, get manda() { return !!this.s?.manda; }, get mia() { return this.s?.de === yoId(); },
  get jefe() { return this.s?.gente.find(g => g.id === this.s.de)?.nombre || 'alguien'; },
  /** Por dónde va la canción según el reloj del servidor */
  donde() { const s = this.s; return !s ? 0 : s.suena && !s.prepara ? s.p0 + (Date.now() + this.reloj - s.t0) / 1000 : s.p0; },
  avisa(i) { if (surco.sabe('jam2') && this.s) surco.pide('/api/jam/orden', { id: this.s.id, a: 'listo', i }, 15000).catch(() => {}); },
  orden(b) { return surco.pide('/api/jam/orden', { id: this.s.id, ...b }, 20000).then(r => { if (r.fuera) return this.acaba(b.a === 'sal' ? '' : 'La jam ha terminado'); this.toma(r); return r; }).catch(e => { toast(e.message); }); },
  nadie() { if (this.manda) return false; toast(`Ahora manda solo ${this.jefe}. Tú puedes añadir canciones`); return true; },
  // --- lo que hacen los mandos mientras dura
  pon(l, i, label) { if (this.manda) { this.orden({ a: 'cambia', canciones: l.slice(Math.max(0, i - 5), i + 150).map(paraMandar), pos: Math.min(i, 5) }); toast('Ahora suena para todos'); } else { this.orden({ a: 'mete', canciones: [paraMandar(l[i])] }); toast('Añadida a la cola de la jam'); } return true; },
  pasa(n, solo) { const c = this.s.cola[this.s.pos]; if (solo) { if (c) { this.sola(); this.orden({ a: 'acaba', i: c.i }); } return true; } if (!this.nadie()) this.orden({ a: 'pasa', n }); return true; },
  pausa() { if (this.toca) { this.toca = false; if (this.s.suena) { this.arranca(); return true; } } if (!this.nadie()) this.orden({ a: this.s.suena ? 'pausa' : 'sigue' }); return true; },
  salta(p) { if (!this.nadie()) this.orden({ a: 'salta', p }); else updateTime(); return true; },
  mete(qs, ya) { this.orden({ a: 'mete', canciones: qs.map(paraMandar), ya: !!ya }); return true; },
  modo() { toast('En una jam se sigue el orden de la cola'); return true; },
  cola(c) {
    const s = this.s, cur = s.cola[s.pos], up = s.cola.slice(s.pos + 1), g = u => { const x = s.gente.find(y => y.id === u); return x ? avaDe(x) : ''; };
    const qi = (q, on) => `<div class="qi ${on ? 'cur' : ''}" data-ji="${q.i}">${cover(q.cover, q.song)}<span class="txt"><b>${esc(q.song)}</b><small>${esc(q.artist)}</small></span><span class="puso">${g(q.de)}</span></div>`;
    c.innerHTML = (cur ? `<div class="rotulito">Suena para todos</div>${qi(cur, true)}` : '') + (up.length ? `<div class="rotulito"><span>Después</span>${this.manda ? '<button id="jV">Vaciar cola</button>' : ''}</div>${up.map(q => qi(q)).join('')}` : `<p class="nota" style="padding:20px 0">No hay nada más en la cola. Busca una canción y añádela: la oiréis todos.</p>`); return true;
  },
  colaToca(e) { const i = e.target.closest('[data-ji]'); if (e.target.closest('#jV')) this.orden({ a: 'vacia' }); else if (i && !i.classList.contains('cur') && !this.nadie()) this.orden({ a: 'pon', i: +i.dataset.ji }); return true; },
  // --- entrar, seguir el hilo y salir
  async hora() { let m = 1e9; for (let i = 0; i < 4; i++) { try { const a = Date.now(), j = await surco.pide('/api/hola', null, 5000), b = Date.now(); if (j.t && b - a < m) { m = b - a; this.reloj = j.t - (a + b) / 2; } } catch {} } },
  async empieza(con = []) {
    if (sinJuntos()) return; const q = P.cur, l = q ? P.order.slice(P.pos, P.pos + 60).map(i => P.queue[i]) : barajar(itemsOf(listOf('Favoritas')?.ids.length ? listOf('Favoritas').ids : LIB.items.map(i => i.id)), Math.random).slice(0, 40).map(qFromItem);
    if (!l.length) return toast('Pon antes una canción'); toast('Empezando la jam…'); const t = q && P.puesta === q.key ? tAhora() : 0;
    try { await this.hora(); const r = await surco.pide('/api/jam/nueva', { con, avisa: true, canciones: l.map(paraMandar) }); this.entra(r); if (t > 5) this.sigueEn = t; if (con.length) toast('Invitaciones enviadas'); this.abre(); } catch (e) { toast(e.message); }
  },
  async une(b) { if (sinJuntos()) return; try { toast('Entrando…'); await this.hora(); this.entra(await surco.pide('/api/jam/entra', { ...b, avisa: true })); closeModal(); openNow(true); toast(`Estás en la jam de ${this.jefe}`); } catch (e) { toast(e.message); } },
  async vuelve(id) { try { await this.hora(); this.entra(await surco.pide('/api/jam/entra', { id, avisa: true })); } catch {} },
  entra(r) { this.fueraDe = false; if (!P.jam) this.antes = { queue: P.queue, order: P.order, pos: P.pos, label: P.label, source: P.source, ir: P.ir, repeat: P.repeat, shuffle: P.shuffle }; P.jam = this; this.k = null; P.tramo = null; this.marca = null; this.blobs.clear(); this.toma(r); this.mira(++this.n); clearInterval(this.rit); this.rit = setInterval(() => this.ajusta(), 1000); $('#bJam').classList.add('on'); raiz.classList.add('enJam'); if (['amigos', 'home'].includes(router.cur?.page)) router.render(true); },
  async mira(n) { while (this.s && n === this.n) { try { const r = await surco.pide(`/api/jam?id=${this.s.id}&v=${this.s.v}`, null, 32000); if (n !== this.n) return; if (r.fuera) return this.acaba('La jam ha terminado'); this.toma(r); } catch (e) { if (e.codigo === 404) return this.acaba('La jam ha terminado'); await sleep(2000); } } },
  toma(r) {
    if (!r || !r.cola || (this.s && r.id === this.s.id && r.v < this.s.v)) return; const antes = this.s; this.s = r; const c = r.cola[r.pos];
    P.queue = r.cola.map(q => ({ ...qFromSong(q), key: 'jam' + q.i, ji: q.i })); P.order = P.queue.map((_, i) => i); P.pos = c ? r.pos : -1; P.label = this.mia ? 'Tu jam' : 'Jam de ' + this.jefe; P.source = 'jam'; P.ir = null; P.radio = false; P.repeat = 0; P.shuffle = false;
    if (antes) for (const g of r.gente) if (!antes.gente.some(x => x.id === g.id)) toast(`${g.nombre} ha entrado en la jam`);
    if (c && this.k !== 'jam' + c.i) { this.k = 'jam' + c.i; P.dir = antes ? 1 : 0; P.puesta = null; P.loadingKey = null; this.listo = false; this.marca = null; audio.pause(); updateNow(); }
    if (c && c.video && !this.listo && (!r.prepara || surco.sabe('jam2'))) this.carga(c);
    // que entre alguien o se añada una canción no toca lo que está sonando: solo se actúa si cambia el propio compás
    const m = [this.k, r.suena, r.prepara, r.p0, r.t0].join(); if (m !== this.marca) { this.marca = m; this.aplica(); }
    renderQueue(); updateTime(); if ($('#jamHoja')) this.abre();
  },
  blobs: new Map(),   // canciones de la jam ya enteras en el móvil
  /** Entera en memoria, y no a trozos por la red: así un bache de cobertura no la para */
  async trae(c) {
    let b = this.blobs.get(c.video); if (b) return b; const v = c.video;
    b = (async () => { let x = await surco.cacheLee(v); for (let n = 0; !x && n < 4; n++) { try { const d = await (await surco.baja(v)).arrayBuffer(); x = new Blob([d], { type: 'audio/mp4' }); setTimeout(() => surco.cacheGuarda(v, x), 4000); } catch (e) { await sleep(700 * (n + 1)); } } return x; })();
    this.blobs.set(v, b); const x = await b; if (!x) this.blobs.delete(v); for (const k of [...this.blobs.keys()].slice(0, -4)) this.blobs.delete(k); return x;
  },
  async carga(c) {
    this.listo = true; if (!this.oye || !c.video) return; const k = 'jam' + c.i; if (this.s.suena) { setPlayIcon('loading'); nota('Cargando para todos…'); }
    const b = await this.trae(c); if (this.k !== k || !this.s) return; if (!b) { this.listo = false; return nota('No llega la canción'); }
    this.pone(k, b); this.avisa(c.i); this.aplica();
    if (this.sigueEn && this.manda) { const p = this.sigueEn; this.sigueEn = 0; this.orden({ a: 'salta', p }); }
  },
  pone(k, b) { const u = URL.createObjectURL(b); Lista.suena(u); P.loadingKey = P.puesta = k; P.tries = 0; P.logged = false; P.t0 = 0; audio.src = u; audio.playbackRate = 1; this.ult = 0; this.fuera = 0; nota('');
    this.quieto = 0; audio.addEventListener('loadedmetadata', () => { if (P.puesta === k && this.s) this.aplica(); }, { once: true }); },
  repon() { this.quieto = 0; const c = this.s?.cola[this.s.pos], k = this.k; if (c?.video && k === 'jam' + c.i) this.trae(c).then(b => { if (b && this.k === k && this.s) this.pone(k, b); }); },
  /** La siguiente se baja ya, y se avisa de que está */
  async adelanta() { const s = this.s, n = s.cola[s.pos + 1]; if (!n?.video || !this.oye || this.ade === n.i) return; this.ade = n.i; if (await this.trae(n)) { if (this.s) { this.lista1 = n.i; this.avisa(n.i); } } else this.ade = null; },
  /** Al acabar una, la otra arranca al momento en cada móvil, sin preguntar: con la pantalla bloqueada, un silencio duerme la app */
  async sola() {
    const s = this.s, n = s.cola[s.pos + 1]; if (!n || !this.oye || this.lista1 !== n.i || !surco.sabe('jam2')) return; const b = await this.trae(n); if (this.s !== s && this.k === 'jam' + n.i) return; if (!b) return;
    this.k = 'jam' + n.i; this.listo = true; this.marca = null; P.pos++; P.dir = 1; this.s = { ...s, pos: s.pos + 1, p0: 0, t0: Date.now() + this.reloj, prepara: false }; updateNow(); this.pone(this.k, b); audio.play().catch(() => {}); renderQueue();
  },
  aplica() {
    const s = this.s; if (!s) return; clearTimeout(this.sale);
    if (!this.oye) { if (!audio.paused) audio.pause(); return setPlayIcon(); }
    if (P.puesta !== this.k || s.prepara) return setPlayIcon(s.suena ? 'loading' : undefined);
    if (audio.readyState < 1) return;   // saltar antes de que esté cargada la deja clavada; al cargar se vuelve aquí
    if (!s.suena) { audio.pause(); try { audio.currentTime = s.p0; } catch {} return; }
    const d = this.donde(); if (d < 0) { if (audio.paused || audio.currentTime > 0.5) { audio.pause(); try { if (Math.abs(audio.currentTime - s.p0) > 0.05) audio.currentTime = s.p0; } catch {} setPlayIcon('loading'); } this.sale = setTimeout(() => this.arranca(), Math.max(0, (s.t0 - Date.now() - this.reloj) - this.tarda * 1000)); return; } this.arranca();
  },
  tarda: 0.06,   // lo que le cuesta a este móvil empezar a sonar desde que se le pide; se aprende sobre la marcha
  arranca() {
    if (!this.s?.suena || !this.oye || P.puesta !== this.k || audio.readyState < 1) return; const d = this.donde(), x = d - audio.currentTime;
    if (Math.abs(x) > (audio.paused ? 0.12 : 0.35)) try { audio.currentTime = Math.max(0, d + this.tarda); this.ult = Date.now(); } catch {}
    if (audio.paused) audio.play().then(() => { this.toca = false; }).catch(e => { if (e.name === 'NotAllowedError') { this.toca = true; toast('Toca el botón de reproducir para oír la jam'); setPlayIcon(); } });
  },
  /** Vigila que nadie se vaya. Corregir se oye, así que solo se salta si el desfase es claro y se mantiene, y nunca dos veces seguidas */
  ajusta() {
    const s = this.s; if (!s || !this.oye || P.puesta !== this.k || s.prepara || !s.suena) return; const d = this.donde(); if (d < 0.8) return;
    // si se queda clavada (o ni llega a cargar), se vuelve a poner desde la memoria
    if ((!audio.paused || audio.readyState < 1) && audio.currentTime === this.tAnt) { if (++this.quieto > 2) return this.repon(); } else this.quieto = 0; this.tAnt = audio.currentTime;
    if (audio.paused) { if (this.toca || audio.ended || (isFinite(audio.duration) && d > audio.duration - 0.5)) return; return this.arranca(); }
    if (audio.readyState < 3 || audio.seeking) return; if (audio.currentTime > 3) this.adelanta(); const x = d - audio.currentTime, h = Date.now(), hace = h - this.ult;
    if (hace > 1500 && hace < 3500 && this.ult) { this.tarda = Math.max(0, Math.min(0.6, this.tarda + x * 0.7)); }   // cuánto se quedó corto el último salto
    if (Math.abs(x) < 0.3) { this.fuera = 0; if (!HLS) audio.playbackRate = Math.abs(x) > 0.07 ? 1 + Math.sign(x) * 0.015 : 1; return; }   // Safari cruje al cambiar la velocidad: ahí no se toca
    if (++this.fuera < 3 || hace < 9000) return; this.fuera = 0; this.ult = h; audio.playbackRate = 1; try { audio.currentTime = d + this.tarda; } catch {}
  },
  acaba(t) {
    if (!this.s) return; this.s = null; this.n++; this.k = null; P.jam = null; clearInterval(this.rit); clearTimeout(this.sale); this.blobs.clear(); this.ade = this.lista1 = null; audio.playbackRate = 1; audio.pause(); $('#bJam').classList.remove('on'); raiz.classList.remove('enJam'); this.fueraDe = true; setTimeout(() => { this.fueraDe = false; }, 30000);
    const a = this.antes; if (a && a.queue.length) { Object.assign(P, a); P.puesta = P.loadingKey = null; P.sigue = 0; updateNow(); } else { P.queue = []; P.order = []; P.pos = -1; updateNow(); openNow(false); } this.antes = null; paintModes(); setPlayIcon(); renderQueue(); if ($('#jamHoja')) closeModal(); if (t) toast(t); Juntos.trae(); if (['amigos', 'home'].includes(router.cur?.page)) router.render(true);
  },
  // --- lo que se ve
  bloque() {
    const s = this.s, inv = Juntos.invitan.find(i => i.t === 'jam');
    if (s) { const c = s.cola[s.pos]; return `<button class="junto" id="jaV">${disquito(c?.cover, c?.song || '?', s.suena)}<span class="txt"><b class="rotulo">${this.mia ? 'Tu jam' : 'Jam de ' + esc(this.jefe)}</b><small>${esc(c ? c.song : 'Sin canciones')}</small></span>${avas(s.gente)}</button>`; }
    if (inv) return `<button class="junto" id="jaU" data-j="${inv.id}">${disquito(inv.cancion?.cover, inv.cancion?.song || '?', true)}<span class="txt"><b class="rotulo">Jam de ${esc(inv.de.nombre)}</b><small>${inv.cancion ? `Suena ${esc(inv.cancion.song)}` : 'Está en marcha'}</small></span><span class="bt pri peq">Unirme</span></button>`;
    return `<button class="junto ven" id="jaN">${Arte.tarjeta('cascos')}<span class="txt"><b class="rotulo">Jam</b><small>Todos ponéis canciones y suenan a la vez, estéis donde estéis.</small><span class="bt pri peq">Empezar</span></span></button>`;
  },
  enlaza() { el('jaV', () => { openNow(true); }); el('jaN', () => this.abre()); el('jaU', () => this.une({ id: $('#jaU').dataset.j })); },
  /** Con un amigo: si ya tiene una jam te unes; si no, la empiezas con él */
  con(a) { const i = Juntos.invitan.find(x => x.t === 'jam' && x.de.id === a.id); if (i) return this.une({ id: i.id }); if (this.s) return this.abre(); confirmBox(`¿Empezar una jam con ${a.nombre}?`, 'Le llega la invitación, y cuando entre oiréis lo mismo a la vez.', 'Empezar', () => this.empieza([a.id])); },
  abre() {
    const s = this.s;
    if (!s) return modal(`<h3>Jam</h3><div id="jamHoja" hidden></div><p class="apagado">La misma cola para todos. Cada uno añade canciones y suenan a la vez en todos los móviles, o solo en uno si estáis en el mismo sitio.</p><button class="bt pri ancho" id="jE">${ic('jam')}Empezar una jam</button>${Soc.amigos.length ? `<button class="bt sec ancho" id="jC">Empezarla con amigos</button>` : ''}<form class="linea" id="jF" style="margin:0"><input class="f" id="jK" placeholder="Tengo un código" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="8"><button class="bt sec">Entrar</button></form>`, () => {
      el('jE', () => { closeModal(); this.empieza(); }); el('jC', () => { closeModal(); setTimeout(() => eligeAmigos('Empezar una jam', 'Les llega la invitación. Pueden entrar cuando quieran.', 'Empezar', ids => this.empieza(ids)), 260); });
      $('#jF').onsubmit = e => { e.preventDefault(); const c = $('#jK').value.trim(); if (c) { $('#jK').blur(); this.une({ codigo: c }); } };
    });
    const llave = (id, on, t, x) => `<button class="aj ${on ? 'on' : ''}" id="${id}" role="switch" aria-checked="${on}"><span class="txt"><b>${t}</b>${x ? `<small>${x}</small>` : ''}</span><i class="llave"></i></button>`;
    const c = s.cola[s.pos], quien = id => s.gente.find(g => g.id === id) || Soc.amigos.find(a => a.id === id), up = s.cola.slice(s.pos + 1, s.pos + 4), puso = c && quien(c.de), de0 = x => { const g = quien(x.de); return g ? `<span class="puso">${avaDe(g)}</span>` : ''; };
    const ahora = c && (c.id ? BY.get(c.id) : mia(c)), fav = !!ahora && isFav(ahora.id), h = `<h3>${this.mia ? 'Tu jam' : 'Jam de ' + esc(this.jefe)}</h3><div id="jamHoja" hidden></div>
      <div class="mesaJ"><span class="vin ${s.suena ? 'gira' : ''}"><i>${c ? cover(hd(c.cover), c.song, 'gal') : ''}</i></span>${s.gente.slice(0, 8).map((g, i, t) => { const a = (90 - (i - (t.length - 1) / 2) * 37) * Math.PI / 180; return `<button class="silla ${g.oye ? '' : 'callado'}" ${this.mia && g.id !== s.de ? `data-e="${esc(g.id)}"` : 'disabled'} aria-label="${esc(g.nombre)}" style="left:${(50 + 50 * Math.cos(a)).toFixed(1)}%;top:${(50 + 50 * Math.sin(a)).toFixed(1)}%">${avaDe(g)}</button>`; }).join('')}</div>
      <div class="cancionJ"><b class="rotulo">${esc(c ? partes(c).t : 'Aún no suena nada')}</b><small>${c ? esc(partes(c).a) + (s.gente.length > 1 && puso ? `<br>${puso.id === yoId() ? 'Puesta por ti' : 'Puesta por ' + esc(puso.nombre)}` : '') : 'Añade la primera'}</small>${c && (this.mia || !s.solo) ? `<span class="mandoJ"><button class="cir" id="jF" aria-label="${fav ? 'Quitar de Favoritas' : 'Añadir a Favoritas'}">${ic('heart', fav)}</button><button class="redondo" id="jP" aria-label="${s.suena ? 'Pausar' : 'Reproducir'}">${ic(s.suena ? 'pause' : 'play')}</button><button class="cir" id="jN" aria-label="Siguiente">${ic('next')}</button></span>` : ''}</div>
      <div class="codJam"><span><small>Código para unirse</small><b class="codigo">${s.codigo}</b></span><button class="bt pri peq" id="jM">${ic('mas-amigo')}Invitar</button></div>
      <p class="rotulito"><span>A continuación</span><button id="jA">${ic('plus')}Añadir</button></p><div class="sigueJ">${up.map(x => `<div class="qi">${cover(x.cover, x.song)}<span class="txt"><b>${esc(partes(x).t)}</b><small>${esc(partes(x).a)}</small></span>${de0(x)}</div>`).join('') || '<p class="apagado">Nada más en la cola. Pon tú la siguiente.</p>'}</div>
      <div>${llave('jO', this.oye, 'Que suene también en este móvil')}${this.mia ? llave('jL', !s.solo, 'Todos pueden pausar y pasar') : ''}</div><button class="lnk rojo" id="jS">${this.mia ? 'Terminar la jam' : 'Salir de la jam'}</button>`;
    const ata = () => {
      el('jO', () => { toque(); this.orden({ a: 'oye', oye: !this.oye }).then(() => { this.listo = false; const c = this.s?.cola[this.s.pos]; if (c && !this.s.prepara) this.carga(c); }); }); el('jL', () => { toque(); this.orden({ a: 'solo', solo: !s.solo }); });
      el('jA', () => { closeModal(); setTimeout(() => eligeCancion(x => { const i = BY.get(x.id) || x; this.orden({ a: 'mete', canciones: [paraMandar(i)] }).then(r => r && toast('Añadida a la jam')); }), 260); });
      el('jP', () => $('#bPlay').click()); el('jN', () => $('#bNext').click()); el('jF', async () => { await alternaFav(c); setTimeout(() => { if ($('#jamHoja')) this.abre(); }, 500); }); el('jS', () => { const va = () => this.orden({ a: 'sal' }); closeModal(); if (this.mia && s.gente.length > 1) setTimeout(() => confirmBox('¿Terminar la jam?', 'Se acaba para todos. La música sigue sonando en tu móvil.', 'Terminar', va), 260); else va(); }); $$('#modal [data-e]').forEach(b => b.onclick = e => { const g = s.gente.find(x => x.id === b.dataset.e); menu(e, [{ label: 'Sacar de la jam', icon: 'x', rojo: true, run: () => this.orden({ a: 'echa', u: b.dataset.e }) }], { cv: avaDe(g, 'gr'), t: g.nombre }); });
      el('jM', () => { const t = `Únete a mi jam en Surco. En Amigos, abre «Jam» y pon el código ${s.codigo}`; menu(null, [Soc.amigos.length && { label: 'A un amigo de Surco', icon: 'mensaje', run: () => { closeModal(); setTimeout(() => eligeAmigo(a => mandaA(a, { x: t }, `Invitación enviada a ${a.nombre}`).catch(socFallo), 'Invitar a la jam'), 260); } }, { label: 'Compartir el código', icon: 'share', run: () => navigator.share ? navigator.share({ text: t }).catch(() => {}) : navigator.clipboard.writeText(t).then(() => toast('Copiado')) }].filter(Boolean), 'Invitar a la jam'); });
    };
    const ya = $('#jamHoja'); if (ya && hayModal()) { const b = ya.parentElement, t = document.createElement('div'); t.innerHTML = '<div class="asidero"></div>' + conEquis(h); morfa(b, t); ata(); } else modal(h, ata);
  },
};
$('#bJam').onclick = () => { toque(); Jam.abre(); };

// Surco web — amigos: qué escucha cada uno, mensajes e invitaciones.
'use strict';
const VACIO = { amigos: [], tePiden: [], pides: [], comparte: true, foto: null };
const Soc = { ...VACIO, t: 0, ok: false };
const socFirma = () => JSON.stringify([Soc.amigos, Soc.tePiden, Soc.pides, Soc.comparte]);
const amigoDe = id => Soc.amigos.find(a => a.id === id);
const sinLeer = () => Soc.amigos.reduce((s, a) => s + a.sinLeer, 0);
const fotoOk = f => /^data:image\/jpeg;base64,[\w+/=]+$/.test(f || '');
const avaDe = (u, cls = '') => fotoOk(u.foto) ? `<span class="ava ${cls}" style="background-image:url('${u.foto}')"></span>` : `<span class="ava ${cls}">${Arte.cara(u.nombre)}</span>`;
const haceRato = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : 'el ' + new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }); };
const socFallo = e => toast(e.codigo === 404 && e.message === 'No existe' ? 'El servidor es de una versión anterior: vuelve a encenderlo para que se actualice' : e.message);

async function socTrae() {
  if (!surco.yo() || !surco.enLinea()) return;
  const antes = socFirma();
  try { Object.assign(Soc, await surco.pide('/api/amigos'), { t: Date.now(), ok: true }); } catch (e) { Soc.ok = false; return; }
  for (const u of Soc.tePiden) avisa('am' + u.id + new Date().toDateString(), `${u.nombre} quiere ser tu amigo`, 'amigos');
  // la foto va con la cuenta: si cambias de móvil, vuelve
  const mi = surco.ls.get(claveFoto(), null);
  if (!mi && Soc.foto) surco.ls.set(claveFoto(), Soc.foto); else if (mi && !Soc.foto) subeFoto();
  if (Soc.amigos.length && !audio.paused) cuentaAhora();
  if (antes !== socFirma()) { pintaAvatar(); if (['amigos', 'amigo', 'home'].includes(router.cur?.page) && !hayModal() && document.activeElement?.tagName !== 'INPUT') router.render(true); }
}
function subeFoto() {
  const f = surco.ls.get(claveFoto(), null); if (!f || !surco.enLinea()) return;
  const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 128; c.getContext('2d').drawImage(im, 0, 0, 128, 128); surco.pide('/api/amigos/ajustes', { foto: c.toDataURL('image/jpeg', 0.75) }).catch(() => {}); }; im.src = f;
}
setInterval(() => { if (!document.hidden && Date.now() - Soc.t > 25000) socTrae(); }, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(socTrae, 800); });
surco.on('conexion', () => setTimeout(socTrae, 400));

// ---------- lo que suena ahora, para tus amigos
let ahT = 0, ahK = '';
function cuentaAhora() {
  clearTimeout(ahT);
  ahT = setTimeout(() => {
    const q = P.cur, su = !audio.paused; if (!q || !surco.conectado() || !Soc.ok || !Soc.comparte || (!Soc.amigos.length && !Soc.pides.length)) return;
    const k = q.key + su; if (k === ahK) return; ahK = k;
    surco.pide('/api/amigos/ahora', { suena: su, s: paraMandar(q) }).catch(() => { ahK = ''; });
  }, 2500);
}
for (const e of ['playing', 'pause']) audio.addEventListener(e, () => { if (audio.src !== SILENCIO) cuentaAhora(); });
const paraMandar = s => ({ song: s.song, artist: s.artist || '', cover: /^https:/.test(s.cover || '') ? s.cover : null, video: s.video || null, secs: s.secs || 0 });

function anadeAmigo() {
  if (!surco.yo()) return toast('Primero entra en tu cuenta');
  if (!surco.enLinea()) return toast('Ahora mismo no hay conexión con el servidor');
  ask('Añadir a un amigo', '', async n => { try { const r = await surco.pide('/api/amigos/pedir', { nombre: n }); toast(r.amigos ? 'Ya sois amigos' : 'Petición enviada'); await socTrae(); } catch (e) { socFallo(e); } }, { pista: 'Su nombre en Surco', si: 'Enviar petición' });
}
const quitaAmigo = (a, t = 'Ya no sois amigos') => surco.pide('/api/amigos/quitar', { id: a.id }).then(() => { toast(t); return socTrae(); }).catch(socFallo);

// ---------- páginas
/** Un amigo con lo que tiene puesto: su disco (girando si suena) y su cara */
const vivo = a => { const s = a.ult?.[0]; return `<button class="vivo" data-am="${esc(a.id)}"><span class="par ${a.suena ? 'suena1' : ''}">${avaDe(a)}${s && a.suena ? cover(s.cover, s.song, '', a.suena ? '<span class="ondas"><i></i><i></i><i></i></span>' : '') : ''}</span><b>${esc(a.nombre)}</b><small>${s ? esc(partes(s).t) : 'Sin música'}</small></button>`; };
/** El hueco del final: un disco por llenar */
/** Más gente: por su nombre, o con una invitación si aún no tiene Surco */
function anadeAlguien(e) { e?.stopPropagation?.(); if (!surco.yo()) return toast('Primero entra en tu cuenta'); surco.yo().admin ? menu(e, [{ label: 'Añadir a un amigo', nota: 'Por su nombre de Surco', icon: 'mas-amigo', run: anadeAmigo }, { label: 'Invitar a alguien nuevo', nota: 'Le mandas un mensaje y, al entrar, ya sois amigos', icon: 'avion', run: () => invita() }], 'Más gente') : anadeAmigo(); }
const hueco = () => surco.yo() ? `<button class="vivo" data-invita="1"><span class="par"><span class="porllenar">${ic('plus')}</span></span><b>Invitar</b><small>A otro amigo</small></button>` : '';
Pages.amigos = () => {
  const cab = `<div class="barra">${boton()}<h1>Amigos</h1>${surco.yo() ? `<button class="ib" id="aA" aria-label="Añadir o invitar a alguien">${ic('mas-amigo')}</button>` : ''}</div>`, y = surco.yo();
  if (!y) return { html: cab + vacio('amigos', 'La música, mejor acompañada', 'Con una cuenta ves qué escuchan tus amigos, hacéis listas entre varios y ponéis música a la vez.', '<button class="bt pri" id="aE">Entrar o crear cuenta</button>'), bind: () => el('aE', () => { surco.setSolo(null); location.reload(); }) };
  if (!Soc.ok) socTrae();
  const corta = (u, b) => `<div class="fila red">${avaDe(u)}<span class="txt"><b>${esc(u.nombre)}</b></span>${b}</div>`, L0 = orden(Soc.amigos, a => (a.sinLeer ? 4e15 : 0) + (a.ultimo?.t || 0) + (a.ult?.[0]?.t || 0) / 1e6), todos = orden(Soc.amigos.filter(a => a.ult?.[0]), a => (a.suena ? 1e15 : 0) + a.ult[0].t), oyen = todos.filter(a => a.suena).slice(0, 1), L = L0.filter(a => !oyen.includes(a));
  /** Todo lo de un amigo en una fila: qué escucha o qué te ha dicho, y su conversación a la derecha */
  const filaAmigo = a => { const s = a.ult?.[0], u = a.ultimo, dice = u && a.sinLeer; return `<div class="fila red" data-am="${esc(a.id)}"><span class="par chico ${a.suena ? 'suena1' : ''}">${avaDe(a)}${s && a.suena ? cover(s.cover, s.song, '', ONDAS) : ''}</span><span class="txt"><b>${esc(a.nombre)}</b><small class="conHora"><span>${s ? (a.suena ? 'Escuchando ' : '') + esc(partes(s).t) : 'Aún no ha puesto nada'}</span>${s && !a.suena ? `<time>${haceRato(s.t)}</time>` : ''}</small></span><button class="ib chatea" data-ch="${esc(a.id)}" aria-label="Escribir a ${esc(a.nombre)}">${ic('mensaje')}${a.sinLeer ? `<em class="num">${a.sinLeer}</em>` : ''}</button></div>`; };
  const anade = anadeAlguien;
  const jam = Jam.bloque(), enMarcha = !!Jam.s || Juntos.invitan.some(i => i.t === 'jam');
  return { html: cab + oyen.map(a => { const s = a.ult[0], { t, a: ar } = partes(s); return `<div class="escucha tinte" data-tinte="${esc(s.cover || '')}" data-am="${esc(a.id)}"><span class="par suena1">${avaDe(a)}${cover(s.cover, s.song, '', '<span class="ondas"><i></i><i></i><i></i></span>')}</span><span class="txt"><small>${esc(a.nombre)} está escuchando</small><b class="rotulo">${esc(t)}</b><small class="una">${esc(ar)}</small></span><div class="acc1"><button class="bt pri peq" data-mismo="${esc(a.id)}">Poner su canción</button><button class="cir" data-ch="${esc(a.id)}" aria-label="Escribir a ${esc(a.nombre)}">${a.sinLeer ? `<em class="num">${a.sinLeer}</em>` : ic('mensaje')}</button></div></div>`; }).join('')
    + (enMarcha ? `<section class="bl">${jam}</section>` : '')
    + (Soc.tePiden.length ? bloque('Quieren ser tus amigos', Soc.tePiden.map(u => corta(u, `<button class="ib" data-no="${esc(u.id)}" aria-label="Rechazar">${ic('x')}</button><button class="bt pri peq" data-si="${esc(u.id)}">Aceptar</button>`)).join('')) : '')
    + (Soc.amigos.length ? bloque(!L.length ? 'Más gente' : oyen.length ? 'Más amigos' : 'Tus amigos', L.map(filaAmigo).join('') + (Soc.amigos.length > 2 ? '' : `<button class="fila red" data-invita="1"><span class="porllenar ava">${ic('plus')}</span><span class="txt"><b>Invitar a alguien</b></span></button>`))
      : `<section class="bl">${vacio('amigos', 'Aún estás solo por aquí', `Añade a tus amigos por su nombre de Surco. El tuyo es <b>${esc(y.nombre)}</b>.`, `<button class="bt pri" id="aA2">Añadir a un amigo</button>${y.admin ? '<button class="bt sec" id="aI">Invitar a alguien nuevo</button>' : ''}`)}</section>`)
    + (enMarcha ? '' : `<section class="bl">${jam}</section>`)
    + Juntos.bloques() + (Soc.pides.length ? bloque('Esperando respuesta', Soc.pides.map(u => corta(u, `<button class="bt sec peq" data-no="${esc(u.id)}">Cancelar</button>`)).join('')) : '')
    + `<section class="grupo"><button class="aj ${Soc.comparte ? 'on' : ''}" id="aC" role="switch" aria-checked="${Soc.comparte}"><span class="txt"><b>Enseñar lo que escucho</b><small>Tus amigos ven lo que suena y las 12 últimas</small></span><i class="llave"></i></button></section>`,
    bind: v => {
      bindCards(v); tineBandas(v); const o = v.onclick; el('aA', anade); el('aA2', e => { e.stopPropagation(); anadeAmigo(); }); el('aI', e => { e.stopPropagation(); invita(); }); Jam.enlaza(); Juntos.enlaza();
      el('aC', async () => { toque(); try { await surco.pide('/api/amigos/ajustes', { comparte: !Soc.comparte }); ahK = ''; await socTrae(); cuentaAhora(); } catch (e) { socFallo(e); } });
      v.onclick = e => { const x = k => e.target.closest(`[data-${k}]`)?.dataset[k], c = x('ch'), s = x('si'), n = x('no'), m = x('mismo'); if (x('invita')) return anade(e); if (m) return playRadio(amigoDe(m).ult[0]); if (c) return router.go('chat', c); if (s) return void surco.pide('/api/amigos/aceptar', { id: s }).then(() => { toque(); toast('Ya sois amigos'); return socTrae(); }).catch(socFallo); if (n) return void quitaAmigo({ id: n }, 'Quitada'); o(e); };
    } };
};
Pages.amigo = id => {
  const a = amigoDe(id); if (!a) return { html: vacio('amigo', 'Ya no está entre tus amigos') };
  const rows = (a.ult || []).map(s => ({ s })), s = a.ult?.[0];
  return { campo: true, tinte: s ? tinteDe(s.cover, s.song) : null, der: `<button class="ib" id="fX" aria-label="Más opciones">${ic('more')}</button>`,
    html: `<div class="campo lado">${s ? `<span class="par enorme ${a.suena ? 'suena1' : ''}">${avaDe(a)}${cover(s.cover, s.song, '', a.suena ? '<span class="ondas"><i></i><i></i><i></i></span>' : '')}</span>` : avaDe(a, 'gigante')}<div><h1 class="largo">${esc(a.nombre)}</h1><p class="datos">${s ? `${a.suena ? 'Escuchando' : 'Escuchó'} <b>${esc(partes(s).t)}</b>${a.suena ? '' : ' ' + haceRato(s.t)}` : 'Aún no ha puesto nada'}</p></div><div class="mandos">${s ? `<button class="bt pri" id="fI">${ic('play')}Poner su canción</button>` : `<button class="bt pri" id="fM">${ic('mensaje')}Escribirle</button>`}<i></i>${s ? `<button class="cir" id="fM" aria-label="Escribirle">${ic('mensaje')}</button>` : ''}</div></div>
      <div class="fijas"><button class="fija naranja" id="fJ">${Arte.tarjeta('cascos')}<b>Jam</b><small>Escuchad a la vez</small></button><button class="fija rosa" id="fF">${Arte.tarjeta('fusion')}<b>Fusión</b><small>Una lista de los dos</small></button></div>${rows.length ? bloque('Lo último que ha puesto', trackTable(rows, { play: i => playRadio(rows[i].s) }).html) : ''}`,
    bind: v => { bindCards(v); el('fI', () => playRadio(s)); el('fM', () => router.go('chat', id)); el('fF', () => nuevaFusion([id])); el('fJ', () => Jam.con(a)); 
      el('fX', e => menu(e, [{ label: 'Pasarle una canción', icon: 'disco', run: () => eligeCancion(s => mandaA(a, { s: paraMandar(s) }, `Enviada a ${a.nombre}`).catch(socFallo)) }, { label: 'Pasarle una lista', icon: 'lib', run: () => eligeLista(l => mandaLista(a, l)) }, '-', { label: 'Quitar de amigos', icon: 'x', rojo: true, run: () => confirmBox(`¿Quitar a ${a.nombre}?`, 'Dejaréis de ver lo que escucháis y no podréis escribiros.', 'Quitar', () => quitaAmigo(a).then(() => router.back())) }], { cv: avaDe(a, 'gr'), t: a.nombre })); } };
};
function eligeLista(ok) { const ls = ordena(LIB.lists.filter(l => l.ids.length)); if (!ls.length) return toast('Aún no tienes listas con canciones'); modal(`<h3>Elige una lista</h3><div class="opts">${ls.map((l, i) => `<button class="fila" data-i="${i}">${lcv(l)}<span class="txt"><b>${esc(l.name)}</b><small>${nc(l.ids.length)}</small></span></button>`).join('')}</div>`, m => { $('.opts', m).onclick = e => { const b = e.target.closest('[data-i]'); if (b) { closeModal(); ok(ls[+b.dataset.i]); } }; }); }
function eligeAmigo(ok, t = 'Enviar a') {
  if (!surco.yo()) return toast('Primero entra en tu cuenta');
  if (!Soc.amigos.length) { toast('Primero añade a un amigo'); cierraTodo(); return router.go('amigos'); }
  modal(`<h3>${esc(t)}</h3><div class="opts">${Soc.amigos.map(a => `<button class="fila red" data-i="${esc(a.id)}">${avaDe(a)}<span class="txt"><b>${esc(a.nombre)}</b></span></button>`).join('')}</div>`, m => { $('.opts', m).onclick = e => { const b = e.target.closest('[data-i]'); if (b) { closeModal(); ok(amigoDe(b.dataset.i)); } }; });
}
/** Elegir a varios amigos a la vez */
function eligeAmigos(t, sub, si, ok, ya = [], max = 9) {
  if (!surco.yo()) return toast('Primero entra en tu cuenta');
  if (!Soc.amigos.length) { toast('Primero añade a un amigo'); cierraTodo(); return router.go('amigos'); }
  const s = new Set(ya);
  modal(`<h3>${esc(t)}</h3><p class="apagado">${esc(sub)}</p><div class="opts">${Soc.amigos.map(a => `<button class="fila red ${s.has(a.id) ? 'si' : ''}" data-i="${esc(a.id)}" aria-pressed="${s.has(a.id)}">${avaDe(a)}<span class="txt"><b>${esc(a.nombre)}</b></span><span class="marca" style="margin:0">${ic('check')}</span></button>`).join('')}</div><button class="bt pri ancho" id="eS">${esc(si)}</button>`, m => {
    const p = () => { $('#eS').disabled = !s.size; }; p();
    $('.opts', m).onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; const i = b.dataset.i; toque(); if (s.has(i)) s.delete(i); else if (s.size < max) s.add(i); else return toast(`Como mucho ${max}`); b.classList.toggle('si', s.has(i)); b.setAttribute('aria-pressed', s.has(i)); p(); };
    el('eS', () => { closeModal(); ok([...s]); }); });
}
const mandaA = (a, b, t) => surco.pide('/api/mensajes', { con: a.id, ...b }).then(m => { toast(t); return m; });
const mandaCancion = s => eligeAmigo(a => mandaA(a, { s: paraMandar(s) }, `Enviada a ${a.nombre}`).catch(socFallo));
const mandaSueltas = (a, n, songs) => mandaA(a, { l: { n, c: songs.slice(0, 500).map(paraMandar) } }, `Enviada a ${a.nombre}`).then(m => { if (Ch.id === a.id && router.cur.page === 'chat') { Ch.m.push(m); pintaChat(true); } }).catch(socFallo);
const mandaLista = (a, l) => mandaSueltas(a, l.name, itemsOf(l.ids));

// ---------- conversación
/** Arriba del todo, lo que os une: la fusión que tengáis o la de hacerla */
function tarjetaFusion(a) { const f = Juntos.fus.find(x => x.canciones.length && x.miembros.length === 2 && x.miembros.some(m => m.id === a.id)), p = Arte.pal(a.nombre); return `<button class="tuyo" ${f ? `data-fu="${f.id}"` : 'data-hazfu="1"'} style="background:${p[0]};color:${p[1]}"><span class="cv">${arteFusion([surco.yo()?.nombre || 'tú', a.nombre])}</span><span class="txt">${f ? `<b class="cifra">${f.n}<em>%</em></b><small>Vuestra fusión de hoy</small>` : '<b class="rotulo">Haced una fusión</b><small>Vuestros gustos en una lista</small>'}</span>${ic('right')}</button>`; }
const Ch = { id: null, m: [] };
const junto = (a, b) => a && b && a.mio === b.mio && Math.abs(a.t - b.t) < 5 * 60000, cerca = (a, b) => a && b && Math.abs(a.t - b.t) < 5 * 60000;
function globo(m, i) {
  const ant = Ch.m[i - 1], sig = Ch.m[i + 1], h = new Date(m.t).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit' });
  return `<div class="glo ${m.mio ? 'mio' : ''} ${junto(ant, m) ? 'sig' : ''} ${m.s && !m.x ? 'solo1' : ''}">${m.s ? `<button class="gsc" data-gs="${i}">${cover(m.s.cover, m.s.song)}<span class="txt"><b class="rotulo">${esc(partes(m.s).t)}</b><small>${esc(partes(m.s).a)}</small></span><span class="redondo peq">${ic('play')}</span></button>` : ''}${m.l ? `<button class="gs" data-gl="${i}">${mosaic(m.l.c.slice(0, 12).map(s => s.cover), m.l.n)}<span class="txt"><b>${esc(m.l.n)}</b><small>${nc(m.l.c.length)}</small></span>${ic('right')}</button>` : ''}${m.x ? `<p>${esc(m.x)}</p>` : ''}</div>${cerca(m, sig) ? '' : `<time class="ghora ${m.mio ? 'mio' : ''}">${h}</time>`}`;
}
function pintaChat(abajo) {
  const c = $('#chL'); if (!c) return; const v = $('#view'), fin = abajo || v.scrollHeight - v.scrollTop - v.clientHeight < 120; let d = '';
  c.innerHTML = Ch.m.map((m, i) => { const k = new Date(m.t).toDateString(), s = k !== d ? `<div class="gdia">${k === new Date().toDateString() ? 'Hoy' : new Date(m.t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</div>` : ''; d = k; return s + globo(m, i); }).join('') || vacio('chat', 'Rompe el hielo', 'Escríbele algo o pásale una canción.');
  tineBandas(c); if (fin) v.scrollTop = v.scrollHeight;
}
async function chatTrae(abajo) {
  const id = Ch.id; if (!id || router.cur?.page !== 'chat' || document.hidden) return;
  try { const r = await surco.pide(`/api/mensajes?con=${encodeURIComponent(id)}&desde=${Ch.m.length ? Ch.m[Ch.m.length - 1].t : 0}`); if (Ch.id !== id) return; const n = r.mensajes.filter(m => !Ch.m.some(x => x.t === m.t)); if (n.length || abajo) { Ch.m.push(...n); pintaChat(abajo); } const a = amigoDe(id); if (a && a.sinLeer) { a.sinLeer = 0; pintaAvatar(); } } catch (e) { if (abajo) socFallo(e); }
}
setInterval(chatTrae, 4000);
Pages.chat = id => {
  const a = amigoDe(id); if (!a) return { html: vacio('amigo', 'Ya no está entre tus amigos') };
  if (Ch.id !== id) { Ch.id = id; Ch.m = []; }
  const s0 = a.ult?.[0];
  return { titulo: a.nombre, der: `<button class="bt sec peq" id="chJ" aria-label="Empezar una jam con ${esc(a.nombre)}">${ic('jam')}Jam</button>`, cab: `<button class="chCab" id="chP" aria-label="Ver a ${esc(a.nombre)}">${avaDe(a)}<span class="txt"><b>${esc(a.nombre)}</b><small>${s0 ? (a.suena ? 'Escuchando ' : 'Lo último, ') + esc(s0.song) : 'Amigo en Surco'}</small></span></button>`, html: `${tarjetaFusion(a)}<div id="chL"></div><form id="chF"><p class="rotulito sugT"><span>Mándale una canción</span></p><div class="sugs" id="chS"></div><button type="button" class="ib" id="chM" aria-label="Pasar música">${ic('plus')}</button><input class="f" id="chX" placeholder="Mensaje" maxlength="1000" autocomplete="off" enterkeyhint="send"><button class="ib env" id="chE" aria-label="Enviar" disabled>${ic('enviar')}</button></form>`,
    bind: v => {
      const F = $('#chF'); $('#main').append(F); pintaChat(true); chatTrae(true); el('chP', () => router.go('amigo', id)); el('chJ', () => Jam.con(a)); let lleva = null; const env = () => { $('#chE').disabled = !lleva && !$('#chX').value.trim(); }; $('#chX').oninput = env;
      const pega1 = q => { lleva = q; for (const b of $$('.sug', F)) { const si = !!q && su[+b.dataset.su] === q; b.classList.toggle('si', si); b.setAttribute('aria-pressed', si); } $('#chX').placeholder = q ? 'Dile algo (o nada)' : 'Mensaje'; env(); };
      // a un toque: lo que suena y lo último que has puesto
      const su = [...new Map([P.cur && !P.cur.voz ? P.cur : null, ...orden(LIB.items.filter(ultima), ultima).slice(0, 6)].filter(Boolean).map(q => [norm(q.song), q])).values()].slice(0, 5);
      $('#chS').innerHTML = su.map((q, i) => `<button type="button" class="sug" data-su="${i}" aria-pressed="false">${cover(q.cover, q.song)}<b>${esc(partes(q).t)}</b>${ic('avion')}${ic('check')}</button>`).join(''); raiz.classList.toggle('conSugs', !!su.length);
      $('#chS').onclick = e => { const b = e.target.closest('[data-su]'); if (!b) return; toque(); const q = su[+b.dataset.su]; pega1(lleva === q ? null : q); };
      const manda = b => surco.pide('/api/mensajes', { con: id, ...b }).then(m => { Ch.m.push(m); pintaChat(true); });
      F.onsubmit = e => { e.preventDefault(); const i = $('#chX'), x = i.value.trim(), q = lleva; if (!x && !q) return; i.value = ''; pega1(null); if (x) i.focus(); manda({ ...(x ? { x } : {}), ...(q ? { s: paraMandar(q) } : {}) }).catch(er => { i.value = x; pega1(q); socFallo(er); }); };
      el('chM', e => menu(e, [P.cur && { label: 'La que suena', nota: P.cur.song, icon: 'altavoz', run: () => manda({ s: paraMandar(P.cur) }).catch(socFallo) }, { label: 'Una canción', icon: 'disco', run: () => eligeCancion(s => manda({ s: paraMandar(s) }).catch(socFallo)) }, { label: 'Una lista', icon: 'lib', run: () => eligeLista(l => mandaLista(a, l)) }], `Pasarle a ${a.nombre}`));
      v.onclick = e => { if (e.target.closest('[data-hazfu]')) return nuevaFusion([id]); const s = e.target.closest('[data-gs]'), l = e.target.closest('[data-gl]'); if (s) playRadio(Ch.m[+s.dataset.gs].s); if (l) { const x = Ch.m[+l.dataset.gl].l; router.go('listaDe', { n: x.n, c: x.c, de: Ch.m[+l.dataset.gl].mio ? 'ti' : a.nombre }); } };
    } };
};
function eligeCancion(ok) {
  modal(`<h3>Elige una canción</h3><label class="filtro">${ic('search')}<input id="eQ" type="search" placeholder="Buscar en tu biblioteca" autocomplete="off" autocorrect="off"></label><div class="opts" id="eL"></div>`, () => { let l = []; const p = () => { const q = norm($('#eQ').value); l = orden(LIB.items.filter(i => !q || norm(i.song + ' ' + i.artist).includes(q)), i => Math.max(i.added, ultima(i))).slice(0, 60); $('#eL').innerHTML = l.map((i, k) => `<button class="fila" data-i="${k}">${cover(i.cover, i.song)}<span class="txt"><b>${esc(i.song)}</b><small>${esc(i.artist)}</small></span></button>`).join('') || '<p class="nota centro" style="padding:20px 0">Nada con ese nombre.</p>'; }; p(); $('#eQ').oninput = p; $('#eL').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { closeModal(); ok(l[+b.dataset.i]); } }; });
}
Pages.listaDe = x => paginaRed({ t: x.n, sub: 'De ' + x.de, songs: x.c, src: 'de:' + x.de + x.n, cv: mosaic(x.c.slice(0, 12).map(s => s.cover), x.n) });

// ---------- invitar a alguien que aún no tiene Surco
async function invita() {
  try {
    const { codigo, direccion } = await surco.pide('/api/admin/invitar', { usos: 1 }), c = surco.srv(), dir = direccion ? direccion + '.duckdns.org' : c.via === 'directa' || c.via === 'túnel' ? '' : c.base, inv = (dir ? dir + '#' : '') + codigo, enlace = location.origin + location.pathname;
    const t = `Te invito a Surco, mi app de música.\n\nEn iPhone:\n1. Abre en Safari ${enlace}\n2. Compartir y «Añadir a pantalla de inicio»\n\nEn Android:\n1. Abre en Chrome ${enlace}\n2. Menú de los tres puntos e «Instalar aplicación»\n\nLuego ábrela desde el icono, toca «Tengo una invitación» y pega esto:\n\n${inv}`;
    modal(`<h3>Invitar a alguien</h3><div class="codigo ${dir ? 'peq' : ''}">${esc(inv)}</div><p class="apagado">Vale para una persona, durante 14 días. En cuanto entre, ya seréis amigos.${dir && !direccion ? ' Esta dirección cambia si se reinicia el servidor.' : ''}</p><button class="bt pri ancho" id="iSi">${ic('avion')}Enviar la invitación</button>`, () => el('iSi', () => navigator.share ? navigator.share({ text: t }).catch(() => {}) : navigator.clipboard.writeText(t).then(() => toast('Copiada'))));
  } catch (x) { toast(x.message); }
}

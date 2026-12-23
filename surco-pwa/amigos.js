// Surco web — amigos, lo que escucha cada uno y mensajes.
'use strict';
const VACIO = { amigos: [], tePiden: [], pides: [], comparte: true, foto: null };
const Soc = { ...VACIO, t: 0, ok: false };
const socFirma = () => JSON.stringify([Soc.amigos, Soc.tePiden, Soc.pides, Soc.comparte]);
const amigoDe = id => Soc.amigos.find(a => a.id === id);
const sinLeer = () => Soc.amigos.reduce((s, a) => s + a.sinLeer, 0);
const avaDe = (u, cls = '') => u.foto && /^data:image\/jpeg;base64,[\w+/=]+$/.test(u.foto) ? `<span class="ava ${cls}" style="background-image:url('${u.foto}')"></span>` : `<span class="ava ${cls}">${esc(u.nombre.charAt(0).toUpperCase())}</span>`;
const haceRato = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }); };
const socFallo = e => toast(e.codigo === 404 && e.message === 'No existe' ? 'El servidor es antiguo: vuelve a encenderlo para tener amigos' : e.message);

async function socTrae() {
  if (!surco.yo() || !surco.enLinea()) return;
  const antes = socFirma();
  try { Object.assign(Soc, await surco.pide('/api/amigos'), { t: Date.now(), ok: true }); } catch (e) { Soc.ok = false; return; }
  for (const u of Soc.tePiden) avisa('am' + u.id + new Date().toDateString(), `${u.nombre} quiere ser tu amigo`, 'amigos');
  // la foto va con la cuenta: si cambias de móvil, vuelve
  const mia = surco.ls.get(claveFoto(), null);
  if (!mia && Soc.foto) surco.ls.set(claveFoto(), Soc.foto); else if (mia && !Soc.foto) subeFoto();
  if (Soc.amigos.length && !audio.paused) cuentaAhora();
  if (antes !== socFirma()) { pintaAvatar(); if ($('#lado').classList.contains('on')) { const y = $('#lado').scrollTop; abreLado(); $('#lado').scrollTop = y; } if (['amigos', 'amigo'].includes(router.cur?.page) && $('#modal').classList.contains('hidden') && document.activeElement?.tagName !== 'INPUT') router.render(true); }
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

// ---------- panel lateral
function ladoAmigos() {
  const q = P.cur, tu = `<button class="amigo" data-ir="perfil">${avatar('gr')}${q ? cover(q.cover, q.song, 'mini') : ''}<b>Tú</b><small>${q ? esc(q.song) : 'Sin música'}</small></button>`;
  const am = orden(Soc.amigos, a => (a.suena ? 1e15 : 0) + (a.ult?.[0]?.t || 0)).map(a => { const s = a.ult?.[0]; return `<button class="amigo ${a.suena ? 'vivo' : ''}" data-am="${esc(a.id)}">${avaDe(a, 'gr')}${s ? cover(s.cover, s.song, 'mini') : ''}<b>${esc(a.nombre)}</b><small>${s ? esc(s.song) : 'Sin música'}</small></button>`; }).join('');
  const n = Soc.tePiden.length, men = orden(Soc.amigos.filter(a => a.ultimo), a => a.ultimo.t);
  return `<h3>Amigos <button data-ir="amigos">${n ? `${n} ${n === 1 ? 'petición' : 'peticiones'}` : 'Ver todo'}</button></h3><div class="amigos">${tu}${am}<button class="amigo" data-anade><span class="ava gr">${ic('plus')}</span><b>Añadir</b><small>Un amigo</small></button></div>
    <h3>Mensajes</h3>${men.map(filaMen).join('') || `<p class="muted">${Soc.amigos.length ? 'Toca a un amigo para escribirle o pasarle canciones.' : 'Cuando añadas amigos podrás pasarles canciones y listas.'}</p>`}`;
}
const filaMen = a => `<button class="fila red" data-ch="${esc(a.id)}">${avaDe(a, 'gr')}<div><b>${esc(a.nombre)}</b><small>${a.ultimo.mio ? 'Tú: ' : ''}${esc(a.ultimo.x)} · ${haceRato(a.ultimo.t)}</small></div>${a.sinLeer ? `<em class="num">${a.sinLeer}</em>` : ''}</button>`;
function ladoToca(e) {
  const a = e.target.closest('[data-am]'), c = e.target.closest('[data-ch]');
  if (e.target.closest('[data-anade]')) { cierraLado(); anadeAmigo(); return true; }
  if (a || c) { cierraLado(); router.go(a ? 'amigo' : 'chat', a ? a.dataset.am : c.dataset.ch); return true; }
}
function anadeAmigo() {
  if (!surco.yo()) return toast('Primero entra en tu cuenta');
  if (!surco.enLinea()) return toast('Hace falta estar conectado al servidor');
  ask('¿Cómo se llama en Surco?', '', async n => { try { const r = await surco.pide('/api/amigos/pedir', { nombre: n }); toast(r.amigos ? 'Ya sois amigos' : 'Petición enviada'); await socTrae(); } catch (e) { socFallo(e); } });
}
const quitaAmigo = (a, t = 'Ya no sois amigos') => surco.pide('/api/amigos/quitar', { id: a.id }).then(() => { toast(t); return socTrae(); }).catch(socFallo);

// ---------- páginas
Pages.amigos = () => {
  if (!surco.yo()) return { html: '<h1>Amigos</h1><div class="empty"><b>Hace falta una cuenta</b>Entra desde Configuración para añadir amigos.</div>' };
  if (!Soc.ok) socTrae();
  const y = surco.yo(), corta = (u, b) => `<div class="fila red">${avaDe(u, 'gr')}<div><b>${esc(u.nombre)}</b></div>${b}</div>`;
  return { html: `<h1>Amigos</h1><div class="chips">${chip('aA', 'plus', 'Añadir amigo')}${y.admin ? chip('aI', 'share', 'Invitar a Surco') : ''}</div>
      ${Soc.tePiden.length ? `<h2>Quieren ser tus amigos</h2>${Soc.tePiden.map(u => corta(u, `<button class="ibtn" data-no="${esc(u.id)}" aria-label="Rechazar">${ic('x')}</button><button class="pill fill" data-si="${esc(u.id)}">Aceptar</button>`)).join('')}` : ''}
      ${Soc.amigos.length ? `<h2>Tus amigos</h2>${Soc.amigos.map(a => { const s = a.ult?.[0]; return `<button class="fila red" data-am="${esc(a.id)}">${avaDe(a, 'gr')}<div><b>${esc(a.nombre)}</b><small>${s ? `${a.suena ? '<em class="nva">Escuchando</em>' : ''}${esc(s.song)}${a.suena ? '' : ' · ' + haceRato(s.t)}` : 'Sin música'}</small></div>${a.sinLeer ? `<em class="num">${a.sinLeer}</em>` : ''}</button>`; }).join('')}` : `<div class="empty"><b>Aún no tienes amigos aquí</b>Añádelos por su nombre de Surco (el tuyo es «${esc(y.nombre)}»).${y.admin ? ' Los que entren con tu invitación se añaden solos.' : ''}</div>`}
      ${Soc.pides.length ? `<h2>Peticiones enviadas</h2>${Soc.pides.map(u => corta(u, `<button class="pill" data-no="${esc(u.id)}">Cancelar</button>`)).join('')}` : ''}
      <button class="set inter ${Soc.comparte ? 'on' : ''}" id="aC" style="margin-top:28px"><span><b>Enseñar lo que escucho</b><small>Tus amigos ven la canción que suena y las 12 últimas. Nadie más.</small></span><i></i></button>`,
    bind: v => {
      el('aA', anadeAmigo, v); el('aI', () => invita(), v);
      el('aC', async () => { try { await surco.pide('/api/amigos/ajustes', { comparte: !Soc.comparte }); ahK = ''; await socTrae(); cuentaAhora(); } catch (e) { socFallo(e); } }, v);
      v.onclick = e => { const a = e.target.closest('[data-am]'), s = e.target.closest('[data-si]'), n = e.target.closest('[data-no]'); if (a) router.go('amigo', a.dataset.am); if (s) surco.pide('/api/amigos/aceptar', { id: s.dataset.si }).then(() => { toast('Ya sois amigos'); return socTrae(); }).catch(socFallo); if (n) quitaAmigo({ id: n.dataset.no }, 'Quitada'); };
    } };
};
Pages.amigo = id => {
  const a = amigoDe(id); if (!a) return { html: '<div class="empty"><b>Ya no está entre tus amigos</b></div>' };
  const rows = (a.ult || []).map(s => ({ s })), t = trackTable(rows, { rows, play: i => playRadio(rows[i].s) });
  return { html: `<div class="hero">${avaDe(a, 'xl')}<div><h1>${esc(a.nombre)}</h1><div class="meta">${a.suena ? 'Escuchando música ahora' : a.ult?.[0] ? 'Última canción ' + haceRato(a.ult[0].t) : 'Sin música'}</div></div></div>
      <div class="actions"><button class="pill fill" id="fM">${ic('mensaje')} Mensaje</button><button class="pill" id="fL">${ic('lib')} Pasarle una lista</button><button class="ibtn" id="fX" aria-label="Más">${ic('more')}</button></div>
      ${rows.length ? `<h2>${a.suena ? 'Está escuchando' : 'Lo último que ha puesto'}</h2>${t.html}` : '<div class="empty">Aquí verás lo que escucha.</div>'}`,
    bind: v => { v.onclick = null; t.bind(v); el('fM', () => router.go('chat', id), v); el('fL', () => eligeLista(l => mandaLista(a, l)), v); el('fX', e => menu(e, [{ label: 'Quitar de amigos', icon: 'x', rojo: true, run: () => confirmBox(`¿Quitar a ${a.nombre}?`, 'Dejaréis de ver lo que escucháis y no podréis escribiros.', 'Quitar', () => quitaAmigo(a).then(() => router.go('amigos'))) }], `${avaDe(a)}<div><b>${esc(a.nombre)}</b></div>`), v); } };
};
function eligeLista(ok) { const ls = LIB.lists.filter(l => l.ids.length); if (!ls.length) return toast('Aún no tienes listas con canciones'); modal(`<h3>Elige una lista</h3><div class="opts">${ls.map((l, i) => `<button data-i="${i}">${lcv(l)}<span>${esc(l.name)}<small>${nc(l.ids.length)}</small></span></button>`).join('')}</div><div class="row2"><button class="pill" id="eN">Cancelar</button></div>`, m => { el('eN', closeModal, m); $('.opts', m).onclick = e => { const b = e.target.closest('[data-i]'); if (b) { closeModal(); ok(ls[+b.dataset.i]); } }; }); }
function eligeAmigo(ok) {
  if (!Soc.amigos.length) { toast('Primero añade a un amigo'); return router.go('amigos'); }
  modal(`<h3>Enviar a…</h3><div class="opts">${Soc.amigos.map(a => `<button data-i="${esc(a.id)}">${avaDe(a, 'gr')}<span>${esc(a.nombre)}</span></button>`).join('')}</div><div class="row2"><button class="pill" id="eN">Cancelar</button></div>`, m => { el('eN', closeModal, m); $('.opts', m).onclick = e => { const b = e.target.closest('[data-i]'); if (b) { closeModal(); ok(amigoDe(b.dataset.i)); } }; });
}
const mandaA = (a, b, t) => surco.pide('/api/mensajes', { con: a.id, ...b }).then(m => { toast(t); return m; });
const mandaCancion = s => eligeAmigo(a => mandaA(a, { s: paraMandar(s) }, `Enviada a ${a.nombre}`).catch(socFallo));
const mandaLista = (a, l) => mandaA(a, { l: { n: l.name, c: itemsOf(l.ids).slice(0, 500).map(paraMandar) } }, `«${l.name}» enviada a ${a.nombre}`).then(m => { if (Ch.id === a.id && router.cur.page === 'chat') { Ch.m.push(m); pintaChat(true); } }).catch(socFallo);

// ---------- conversación
const Ch = { id: null, m: [], t: null };
function globo(m, i) {
  const h = new Date(m.t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return `<div class="glo ${m.mio ? 'mio' : ''}">${m.s ? `<button class="gs" data-s="${i}">${cover(m.s.cover, m.s.song)}<span><b>${esc(m.s.song)}</b><small>${esc(m.s.artist)}</small></span>${ic('play', true)}</button>` : ''}${m.l ? `<button class="gs" data-l="${i}">${mosaic(m.l.c.slice(0, 12).map(s => s.cover), m.l.n)}<span><b>${esc(m.l.n)}</b><small>Lista · ${nc(m.l.c.length)}</small></span></button>` : ''}${m.x ? `<p>${esc(m.x)}</p>` : ''}<small>${h}</small></div>`;
}
function pintaChat(abajo) {
  const c = $('#chL'); if (!c) return; const v = $('#view'), fin = abajo || v.scrollHeight - v.scrollTop - v.clientHeight < 120; let d = '';
  c.innerHTML = Ch.m.map((m, i) => { const k = new Date(m.t).toDateString(), s = k !== d ? `<div class="gdia">${k === new Date().toDateString() ? 'Hoy' : new Date(m.t).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}</div>` : ''; d = k; return s + globo(m, i); }).join('') || '<div class="empty">Escríbele algo o pásale una canción.</div>';
  if (fin) v.scrollTop = v.scrollHeight;
}
async function chatTrae(abajo) {
  const id = Ch.id; if (!id || router.cur.page !== 'chat' || document.hidden) return;
  try { const r = await surco.pide(`/api/mensajes?con=${encodeURIComponent(id)}&desde=${Ch.m.length ? Ch.m[Ch.m.length - 1].t : 0}`); if (Ch.id !== id) return; const n = r.mensajes.filter(m => !Ch.m.some(x => x.t === m.t)); if (n.length || abajo) { Ch.m.push(...n); pintaChat(abajo); } const a = amigoDe(id); if (a && a.sinLeer) { a.sinLeer = 0; pintaAvatar(); } } catch (e) { if (abajo) socFallo(e); }
}
setInterval(chatTrae, 4000);
Pages.chat = id => {
  const a = amigoDe(id); if (!a) return { html: '<div class="empty"><b>Ya no está entre tus amigos</b></div>' };
  if (Ch.id !== id) { Ch.id = id; Ch.m = []; }
  return { html: `<h1 class="oculto">${esc(a.nombre)}</h1><div id="chL"></div><form id="chF"><button type="button" class="ibtn" id="chM" aria-label="Pasar música">${ic('plus')}</button><input id="chX" placeholder="Mensaje" maxlength="1000" autocomplete="off" enterkeyhint="send"><button class="ibtn" aria-label="Enviar">${ic('enviar')}</button></form>`, titulo: true,
    bind: v => {
      const F = $('#chF', v); $('#main').append(F); pintaChat(true); chatTrae(true);
      const manda = b => surco.pide('/api/mensajes', { con: id, ...b }).then(m => { Ch.m.push(m); pintaChat(true); });
      F.onsubmit = e => { e.preventDefault(); const i = $('#chX'), x = i.value.trim(); if (!x) return; i.value = ''; manda({ x }).catch(er => { i.value = x; socFallo(er); }); };
      $('#chM').onclick = e => menu(e, [...(P.cur ? [{ label: 'La que suena', nota: P.cur.song, icon: 'disco', run: () => manda({ s: paraMandar(P.cur) }).catch(socFallo) }] : []), { label: 'Una canción mía', icon: 'search', run: () => eligeCancion(s => manda({ s: paraMandar(s) }).catch(socFallo)) }, { label: 'Una lista', icon: 'lib', run: () => eligeLista(l => mandaLista(a, l)) }], '<b>Pasar música</b>');
      v.onclick = e => { const s = e.target.closest('[data-s]'), l = e.target.closest('[data-l]'); if (s) playRadio(Ch.m[+s.dataset.s].s); if (l) { const x = Ch.m[+l.dataset.l].l; router.go('listaDe', { n: x.n, c: x.c, de: a.nombre }); } };
    } };
};
function eligeCancion(ok) {
  modal(`<h3>Elige una canción</h3><input class="f" id="eQ" placeholder="Buscar en tu música" autocomplete="off"><div class="opts" id="eL"></div><div class="row2"><button class="pill" id="eN">Cancelar</button></div>`, m => { let l = []; const p = () => { const q = norm($('#eQ', m).value); l = orden(LIB.items.filter(i => !q || norm(i.song + ' ' + i.artist).includes(q)), i => i.added).slice(0, 60); $('#eL', m).innerHTML = l.map((i, k) => `<button data-i="${k}">${cover(i.cover, i.song)}<span>${esc(i.song)}<small>${esc(i.artist)}</small></span></button>`).join('') || '<div class="muted">Nada con eso.</div>'; }; p(); $('#eQ', m).oninput = p; el('eN', closeModal, m); $('#eL', m).onclick = e => { const b = e.target.closest('[data-i]'); if (b) { closeModal(); ok(l[+b.dataset.i]); } }; });
}
Pages.listaDe = x => paginaRed({ t: x.n, sub: 'Te la ha pasado ' + x.de, songs: x.c, src: 'de:' + x.de + x.n });

// ---------- invitar
async function invita() {
  try {
    const { codigo, direccion } = await surco.pide('/api/admin/invitar', { usos: 1 }), c = surco.srv(), dir = direccion ? direccion + '.duckdns.org' : c.via === 'directa' || c.via === 'túnel' ? '' : c.base, inv = (dir ? dir + '#' : '') + codigo;
    const t = `Te invito a Surco, mi app de música:\n\n1. Abre en Safari ${location.origin + location.pathname}\n2. Compartir → «Añadir a pantalla de inicio»\n3. Ábrela desde el icono, toca «Tengo una invitación» y pega esto:\n\n${inv}`;
    modal(`<h3>Invitación para un amigo</h3><div class="codigo ${dir ? 'peq' : ''}">${esc(inv)}</div><p class="muted">Vale para una persona, durante 14 días. Al entrar ya seréis amigos.${dir && !direccion ? ' Ojo: esta dirección cambia si se reinicia el servidor.' : ''}</p><div class="row2"><button class="pill" id="iNo">Cerrar</button><button class="pill fill" id="iSi">Enviar</button></div>`, m => { $('#iNo', m).onclick = closeModal; $('#iSi', m).onclick = () => navigator.share ? navigator.share({ text: t }).catch(() => {}) : navigator.clipboard.writeText(t).then(() => toast('Copiado')); });
  } catch (x) { toast(x.message); }
}

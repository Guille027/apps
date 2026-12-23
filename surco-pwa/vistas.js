// Surco web — páginas: Inicio, Buscar, Biblioteca, listas, el panel del perfil, estadísticas y configuración.
'use strict';
const DIA = 864e5;
const plays = it => LIB.plays[it.id] || 0;
const ultima = it => LIB.recentT[it.id] || 0;
const orden = (a, f) => [...a].sort((x, y) => f(y) - f(x));
const cEscuchas = l => l.ids.reduce((s, i) => s + (LIB.plays[i] || 0), 0);
const cUltima = l => l.ids.reduce((s, i) => Math.max(s, LIB.recentT[i] || 0), 0);
const cSecs = its => its.reduce((s, i) => s + (i.secs || 0), 0);
const el = (id, f, v = document) => { const b = $('#' + id, v); if (b) b.onclick = f; };
const cadaDia = (k, n) => { let x = 0; for (const c of new Date().toDateString() + k) x = (x * 31 + c.charCodeAt(0)) >>> 0; return n ? x % n : x; };
/** Azar que no cambia en todo el día */
function dado(k) { let x = cadaDia(k); return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
const barajar = (a, az) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(az() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ============================================================ perfil: foto y panel lateral
const inicial = () => { const y = surco.yo(); return (y ? y.nombre : 'S').charAt(0).toUpperCase(); };
const claveFoto = () => 'foto:' + (surco.yo() ? surco.yo().nombre.toLowerCase() : '');
const avatar = (cls = '') => { const f = surco.ls.get(claveFoto(), null); return f ? `<span class="ava ${cls}" style="background-image:url('${f}')"></span>` : `<span class="ava ${cls}">${esc(inicial())}</span>`; };
const hayAviso = () => avisos().some(a => !a.leido);
const hayPunto = () => hayAviso() || JOBS.length || sinLeer() || Soc.tePiden.length;
const boton = () => `<button class="bava" aria-label="Tu perfil">${avatar()}${hayPunto() ? '<i class="pto"></i>' : ''}</button>`;
function pintaAvatar() { $$('.bava').forEach(b => { b.outerHTML = boton(); }); }
document.addEventListener('click', e => { if (e.target.closest('.bava')) { e.stopPropagation(); abreLado(); } }, true);

const avisos = () => surco.ls.get('avisos', []);
function avisa(id, txt, page) { const l = avisos(); if (l.some(a => a.id === id)) return; surco.ls.set('avisos', [{ id, txt, page, t: Date.now() }, ...l].slice(0, 30)); pintaAvatar(); }
surco.on('dl:fallo', t => avisa('dl' + t, `No se pudo descargar «${t}»`, 'downloads'));

function abreLado() {
  if (Date.now() - Soc.t > 4000) socTrae();
  const y = surco.yo(), otras = surco.otras(), q = P.cur;
  const fila = (i, t, p, x = '') => `<button class="lfila" data-ir="${p}">${ic(i)}<span>${t}</span>${x}</button>`;
  $('#lado').innerHTML = `<div class="lcaja"><button class="lperfil" data-ir="perfil">${avatar('gr')}<span><b>${esc(y ? y.nombre : 'Sin cuenta')}</b><small>Ver perfil</small></span></button>
      ${otras.map((c, i) => `<button class="lperfil ot" data-cta="${i}"><span class="ava">${esc(c.nombre.charAt(0).toUpperCase())}</span><span><b>${esc(c.nombre)}</b><small>Cambiar a esta cuenta</small></span></button>`).join('')}
      <button class="lperfil ot" id="lMas"><span class="ava">${ic('plus')}</span><span><b>${y ? 'Añadir cuenta' : 'Entrar o crear cuenta'}</b><small>${y ? 'Usa Surco con otra cuenta en este móvil' : 'Para buscar, descargar y sincronizar'}</small></span></button></div>
    ${fila('stats', 'Estadísticas de escucha', 'stats')}${fila('reloj', 'Recientes', 'recientes')}
    ${fila('down', 'Descargas', 'downloads', JOBS.length ? `<em>${JOBS.length}</em>` : '')}${fila('aviso', 'Tus avisos', 'avisos', hayAviso() ? '<i class="pto"></i>' : '')}${fila('gear', 'Configuración', 'settings')}
    ${ladoAmigos()}`;
  $('#lado').classList.add('on'); $('#veloLado').classList.add('on');
  $('#lado').onclick = e => {
    if (ladoToca(e)) return;
    const c = e.target.closest('[data-cta]'); if (c) { audio.pause(); return surco.cambiaCuenta(otras[+c.dataset.cta]); }
    if (e.target.closest('#lMas')) { audio.pause(); return surco.otraCuenta(); }
    const b = e.target.closest('[data-ir]'); if (b) { cierraLado(); router.go(b.dataset.ir); }
  };
}
function cierraLado() { $('#lado').classList.remove('on'); $('#veloLado').classList.remove('on'); }
$('#veloLado').onclick = cierraLado;
(() => { let x0 = null; const l = $('#lado'); l.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true }); l.addEventListener('touchend', e => { if (x0 != null && e.changedTouches[0].clientX - x0 < -70) cierraLado(); x0 = null; }); })();

Pages.perfil = () => {
  const y = surco.yo(), ar = artistas().filter(a => a.p > 0).slice(0, 10), ls = LIB.lists.filter(l => l.ids.length && !l.album);
  return { html: `<div class="hero">${`<button id="pFoto" aria-label="Cambiar foto">${avatar('xl')}</button>`}<div><h1>${esc(y ? y.nombre : 'Sin cuenta')}</h1><div class="meta">${nc(LIB.items.length)} · ${LIB.lists.length} listas · ${ar.length} artistas</div></div></div>
      <div class="actions"><button class="pill" id="pCam">${ic('edit')} Cambiar foto</button><button class="pill" data-go="stats">${ic('stats')} Estadísticas</button><button class="pill" data-go="amigos">${ic('amigos')} Amigos</button></div>
      ${ar.length ? `<h2>Los que más escuchas</h2><div class="row">${ar.map(cArtista).join('')}</div>` : ''}${ls.length ? `<h2>Tus listas</h2>${orden(ls, cEscuchas).slice(0, 8).map(filaLista).join('')}` : ''}`,
    bind: v => { bindCards(v); const f = () => eligeFoto(200, d => { surco.ls.set(claveFoto(), d); subeFoto(); pintaAvatar(); router.render(true); }); el('pFoto', f, v); el('pCam', f, v); } };
};
/** Foto del carrete, recortada en cuadrado y pequeña */
function eligeFoto(n, ok) {
  const i = $('#fFoto'); i.value = '';
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return; const u = URL.createObjectURL(f), im = new Image();
    im.onload = () => { const l = Math.min(im.width, im.height), c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').drawImage(im, (im.width - l) / 2, (im.height - l) / 2, l, l, 0, 0, n, n); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.78)); };
    im.onerror = () => toast('Esa foto no se puede abrir'); im.src = u;
  };
  i.click();
}

// ============================================================ piezas
const cArtista = a => `<button class="card round" data-ar="${esc(a.n)}">${cover(a.pic, a.n)}<b>${esc(a.n)}</b><small>Artista</small></button>`;
const tipo = l => l.album ? 'Álbum' : 'Lista';
const filaLista = l => `<button class="fila" data-l="${esc(l.name)}">${lcv(l)}<div><b>${esc(l.name)}</b><small>${tipo(l)} · ${nc(l.ids.length)}</small></div></button>`;
const listCard = l => `<button class="card" data-l="${esc(l.name)}">${lcv(l)}<b>${esc(l.name)}</b><small>${tipo(l)} · ${nc(l.ids.length)}</small></button>`;
const card = it => `<button class="card" data-it="${esc(it.id)}">${cover(it.cover, it.song)}<b>${esc(it.song)}</b><small>${esc(it.artist || 'Desconocido')}</small></button>`;
const cAlbum = r => `<button class="card" data-al="${r.albumId}">${cover(r.cover || r.pic, r.album || r.name)}<b>${esc(r.album || r.name)}</b><small>${esc(r.name)}</small></button>`;
const fRow = (t, h, ir) => `<h2>${t}${ir ? ` <a data-go="${ir}">Ver todo</a>` : ''}</h2><div class="row">${h}</div>`;
/** Tus artistas, por lo que los escuchas */
function artistas() {
  const c = LIB.items.filter(i => i.cover).length; if (artistas.lib === LIB && artistas.c === c) return artistas.v;
  const m = new Map();
  for (const it of LIB.items) { const n = Lyrics.cleanArtist(it.artist), k = norm(n); if (k.length < 2) continue; const e = m.get(k) || { n, k, its: [], p: 0, pic: null }; e.its.push(it); e.p += plays(it); e.pic = e.pic || it.cover; m.set(k, e); }
  artistas.lib = LIB; artistas.c = c; return artistas.v = [...m.values()].sort((a, b) => b.p * 3 + b.its.length - a.p * 3 - a.its.length);
}
function bindCards(v) {
  let tl = 0, largo = 0;
  v.ontouchstart = e => { const l = e.target.closest('[data-l]'); if (l) tl = setTimeout(() => { largo = Date.now(); listMenu(e, l.dataset.l); }, 500); };
  v.ontouchmove = v.ontouchend = () => clearTimeout(tl);
  v.onclick = e => {
    if (Date.now() - largo < 700 || e.target.closest('.tr')) return;
    const d = (k, f) => { const x = e.target.closest(`[data-${k}]`); if (x) { f(x.dataset[k], x); return true; } };
    d('go', p => router.go(p)) || d('mix', n => router.go('mix', +n)) || d('l', n => router.go('list', n)) || d('carpeta', n => router.go('carpeta', n)) || d('ar', n => router.go('artistName', n)) || d('al', n => router.go('album', +n))
      || d('it', (id, x) => { const ids = $$('[data-it]', x.parentElement).map(y => y.dataset.it); play(itemsOf(ids).map(qFromItem), ids.indexOf(id), 'Inicio'); });
  };
}

// ============================================================ Inicio
let filtro = 0;
Pages.home = () => {
  const chips = ['Todo', 'Listas', 'Álbumes', 'Descargadas'].map((t, i) => `<button class="chip ${filtro === i ? 'on' : ''}" data-f="${i}">${t}</button>`).join('');
  let html = `<div class="barra">${boton()}<div class="chips">${chips}</div></div>`;
  const bind = v => { bindCards(v); $$('[data-f]', v).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); filtro = +b.dataset.f; router.render(); })); el('eFiles', eligeMusica, v); el('eImp', eligeDatos, v); el('hPlay', e => { e.stopPropagation(); playList($('#hPlay').dataset.n); }, v); };
  if (!LIB.items.length) return { html: html + `<div class="empty"><b>Aún no hay música</b>${surco.srv().hay ? 'Busca canciones y guárdalas, o trae' : 'Trae'} las que tengas en el iPhone o tus listas de otro Surco.<br><br><button class="pill fill" id="eFiles">${ic('plus')} Añadir archivos</button><br><br><button class="pill" id="eImp">${ic('folder')} Importar mis listas</button></div>`, bind };
  const con = LIB.lists.filter(l => l.ids.length), porUso = a => orden(a, l => cUltima(l) || l.c || 0);
  const qk = (cv, t, at) => `<button class="qk" ${at}>${cv}<span>${esc(t)}</span></button>`;
  if (filtro === 1 || filtro === 2) {
    const L = porUso(con.filter(l => !!l.album === (filtro === 2)));
    return { html: html + (L.length ? `<div class="grid">${L.map(listCard).join('')}</div>` : `<div class="empty"><b>${filtro === 1 ? 'Aún no hay listas' : 'Aún no hay álbumes'}</b>${filtro === 1 ? 'Créalas con el botón Crear.' : 'Abre un álbum desde Buscar y guárdalo.'}</div>`), bind };
  }
  if (filtro === 3) { const its = orden(LIB.items.filter(i => i.local), i => i.added), rows = its.map(it => ({ it })), t = trackTable(rows, { rows, play: i => play(its.map(qFromItem), i, 'Descargadas') }); return { html: html + (its.length ? t.html : '<div class="empty"><b>No hay nada descargado</b>Lo que descargues suena sin internet.</div>'), bind: v => { bind(v); t.bind(v); } }; }
  const mx = mixes(), L = porUso(con);
  const rap = [...L.slice(0, 8 - Math.min(2, mx.length)).map(l => qk(lcv(l), l.name, `data-l="${esc(l.name)}"`)), ...mx.slice(0, 2).map(m => qk(mixTile(m), 'Mix ' + (m.n + 1), `data-mix="${m.n}"`))];
  // con pocas listas, se completa con accesos que siempre sirven
  const fijos = [qk('<div class="cv ico">' + ic('disco') + '</div>', 'Todas las canciones', 'data-go="all"'), qk('<div class="cv ico">' + ic('down') + '</div>', 'Descargadas', 'data-go="descargadas"'), qk('<div class="cv ico">' + ic('sparkle') + '</div>', 'Novedades', 'data-go="novedades"'), qk('<div class="cv ico">' + ic('radio') + '</div>', 'Algo como…', 'data-go="como"')];
  while (rap.length < 4 || rap.length % 2) { const f = fijos.shift(); if (!f) break; rap.push(f); }
  html += `<div class="quick">${rap.join('')}</div>`;
  const mias = L.filter(l => !l.album && l.name !== 'Favoritas');
  if (mias.length) html += fRow('Tus listas', mias.slice(0, 12).map(listCard).join(''), 'library');
  if (mx.length) html += fRow('Hechos para ti', mx.map(m => `<button class="card" data-mix="${m.n}">${mixTile(m)}<b>Mix ${m.n + 1}</b><small>${esc(m.de)}</small></button>`).join(''));
  const nov = surco.ls.get('novedades', null);
  if (nov && nov.s.length) html += `<h2>Novedades del viernes <a data-go="novedades">Ver todo</a></h2><button class="ancha" data-go="novedades"><span class="abanico">${nov.s.slice(0, 3).reverse().map(s => cover(s.cover, s.song)).join('')}</span><span><b>Novedades</b><small>${esc([...new Set(nov.s.map(s => s.artist))].slice(0, 4).join(', '))}</small></span></button>`;
  const des = surco.ls.get('descubre', null);
  if (des && des.items.length) html += fRow('Descubre algo nuevo', des.items.slice(0, 10).map(cAlbum).join(''), 'descubrir');
  const h = new Date().getHours(), rec = sugiere(con, h);
  if (rec) html += `<h2>${h < 6 ? 'Para esta madrugada' : h < 13 ? 'Para esta mañana' : h < 21 ? 'Para esta tarde' : 'Recomendado esta noche'}</h2><div class="ancha" data-l="${esc(rec.l.name)}">${lcv(rec.l)}<span><small>SURCO TE SUGIERE</small><b>${esc(rec.t)}</b><small>${esc(rec.s)}</small></span><button class="play" id="hPlay" data-n="${esc(rec.l.name)}" aria-label="Reproducir">${ic('play', true)}</button></div>`;
  const vuelve = orden(con.filter(cUltima), cUltima).slice(0, 10); if (vuelve.length) html += fRow('Vuelve a escuchar', vuelve.map(listCard).join(''));
  const ahora = Date.now(), pun = i => plays(i) * Math.pow(0.5, (ahora - ultima(i)) / (30 * DIA));
  const top = orden(LIB.items.filter(i => plays(i) >= 2), pun).slice(0, 10); if (top.length > 2) html += fRow('Lo que más pones', top.map(card).join(''));
  const olv = barajar(orden(LIB.items.filter(i => plays(i) >= 2 && ahora - ultima(i) > 21 * DIA), plays).slice(0, 15), dado('olv')).slice(0, 6); if (olv.length > 2) html += fRow('Hace tiempo que no suenan', olv.map(card).join(''));
  const nue = orden(LIB.items, i => i.added).slice(0, 12); html += fRow('Añadidas hace poco', nue.map(card).join(''), 'all');
  setTimeout(() => { novedades(); descubre(); }, 1500);
  return { html, bind };
};
function sugiere(ls, h) {
  if (!ls.length) return null; const H = surco.historial().t, ahora = Date.now(); let best = null, bv = 0;
  for (const l of ls) { let v = 0; for (const i of l.ids) { const a = H[i]; if (a) v += a[4][(h + 23) % 24] + 2 * a[4][h] + a[4][(h + 1) % 24]; } v /= Math.sqrt(l.ids.length); if (v > bv) { bv = v; best = l; } }
  const old = orden(ls.filter(l => cEscuchas(l) >= 3 && ahora - cUltima(l) >= 14 * DIA), cEscuchas)[0];
  if (old && (!best || cadaDia('s', 2))) return { l: old, t: `Redescubre «${old.name}»`, s: 'No suena desde el ' + new Date(cUltima(old)).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) };
  if (best) return { l: best, t: `«${best.name}» para ${h < 6 ? 'esta madrugada' : h < 13 ? 'esta mañana' : h < 21 ? 'esta tarde' : 'esta noche'}`, s: 'Es lo que más sueles poner a estas horas' };
  const g = orden(ls, l => l.ids.length)[0]; return { l: g, t: `Dale al play a «${g.name}»`, s: nc(g.ids.length) };
}

// ============================================================ Mix diarios: 15 tuyas + 15 nuevas parecidas
function mixes() {
  const hoy = new Date().toDateString();
  if (mixes.k === hoy && mixes.n === LIB.items.length) return mixes.v;
  const az = dado('mix'), usados = new Set(), out = [];
  if (LIB.items.length >= 12) for (const a of artistas().slice(0, 12)) {
    if (out.length >= 4) break; if (usados.has(a.k)) continue;
    const mios = new Set(a.its.map(i => i.id)), cerca = new Map();
    for (const l of LIB.lists) { const c = l.ids.filter(i => mios.has(i)).length; if (c) for (const i of l.ids) if (!mios.has(i)) cerca.set(i, (cerca.get(i) || 0) + c / l.ids.length); }
    const otras = [...cerca.entries()].sort((p, q) => q[1] - p[1]).slice(0, 50).map(e => BY.get(e[0])).filter(Boolean);
    const its = barajar([...barajar(a.its, az).slice(0, 7), ...barajar(otras, az).slice(0, 8)], az); if (its.length < 6) continue;
    const de = [...new Set([a.n, ...its.map(i => Lyrics.cleanArtist(i.artist)).filter(Boolean)])].slice(0, 3); de.slice(0, 2).forEach(n => usados.add(norm(n)));
    out.push({ n: out.length, de: de.join(', '), its, cover: a.pic });
  }
  mixes.k = hoy; mixes.n = LIB.items.length; return mixes.v = out;
}
const mixCv = m => (m.its.map(i => BY.get(i.id)).find(i => i && i.cover) || {}).cover;
const mixTile = m => `<div class="cv mix m${m.n % 6}" ${mixCv(m) ? `style="background-image:url('${esc(mixCv(m))}')"` : ''}><strong>Mix ${m.n + 1}</strong></div>`;
async function nuevasMix(m) {
  const hoy = new Date().toDateString(); let g = surco.ls.get('mixnuevas', {}); if (g.dia !== hoy) g = { dia: hoy, m: {} };
  if (g.m[m.n]) return g.m[m.n];
  const tengo = new Set(LIB.items.map(i => norm(i.song))), mis = new Set(artistas().map(a => a.k)), az = dado('nm' + m.n), cnt = new Map();
  for (const it of m.its) { const n = Lyrics.cleanArtist(it.artist); if (norm(n)) cnt.set(n, (cnt.get(n) || 0) + 1 + plays(it)); }
  const rel = [];
  for (const [n] of [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 4)) { const id = await Similar.artistId(n, ''); if (id) for (const a of (await dz(`artist/${id}/related?limit=12`))?.data || []) if (!mis.has(norm(a.name)) && !rel.some(r => r.id === a.id)) rel.push(a); }
  const out = [];
  for (const a of barajar(rel, az).slice(0, 15)) { const t = ((await dz(`artist/${a.id}/top?limit=8`))?.data || []).map(dzSong).find(s => !tengo.has(norm(s.song))); if (t) { tengo.add(norm(t.song)); out.push(t); } }
  if (out.length) { g = surco.ls.get('mixnuevas', {}); if (g.dia !== hoy) g = { dia: hoy, m: {} }; g.m[m.n] = out; surco.ls.set('mixnuevas', g); }
  return out;
}
Pages.mix = n => {
  const m = mixes()[n]; if (!m) return { html: '<div class="empty"><b>Este mix ya ha cambiado</b></div>' };
  const g = surco.ls.get('mixnuevas', {}), nue = (g.dia === new Date().toDateString() && g.m[n]) || [];
  const rows = []; const its = m.its.map(i => BY.get(i.id)).filter(Boolean);
  for (let i = 0; i < Math.max(its.length, nue.length); i++) { if (its[i]) rows.push({ it: its[i] }); if (nue[i]) { const s = nue[i], ya = LIB.items.find(x => norm(x.song) === norm(s.song) && Lyrics.same(x.artist, s.artist)); rows.push(ya ? { it: ya } : { s, nueva: true }); } }
  const qs = () => rows.map(r => r.it ? qFromItem(r.it) : qFromSong(r.s)), nom = 'Mix ' + (n + 1), t = trackTable(rows, { rows, play: i => play(qs(), i, nom, 'mix:' + n) });
  if (!nue.length) nuevasMix(m).then(o => { if (o.length && router.cur.page === 'mix' && router.cur.arg === n) router.render(true); });
  return { html: `<div class="hero">${mixTile(m)}<div><h1>${nom}</h1><div class="meta">${esc(m.de)}<br>${nc(rows.length)}${nue.length ? ` · ${nue.length} nuevas para ti` : ' · buscando canciones nuevas…'} · cambia cada día</div></div></div>${acciones()}<div class="chips centro"><button class="chip" id="aSave">${ic('plus')} Guardar como lista</button></div>${t.html}`,
    bind: v => { t.bind(v); bindAcciones(v, qs, nom, 'mix:' + n); el('aSave', () => ask('Nombre de la lista', 'Mix de ' + m.de.split(',')[0], async x => { const l = await surco.listCreate(x); for (const r of rows) r.it ? await surco.listAdd(l, [r.it.id]) : surco.cloudAdd(r.s, l); await reload(); router.go('list', l); }), v); } };
};
/** Botones de una lista: a la izquierda lo suyo, a la derecha aleatorio y reproducir */
const acciones = (izq = '') => `<div class="acc">${izq}<i></i><button class="ibtn ${surco.ls.get('alea') ? 'on' : ''}" id="aShuf" aria-label="Aleatorio">${ic('shuffle')}</button><button class="play" id="aPlay" aria-label="Reproducir">${ic('play', true)}</button></div>`;
function bindAcciones(v, qs, label, src) {
  const pinta = () => { const b = $('#aPlay', v); if (b) b.innerHTML = ic(P.source === src && P.cur && !audio.paused ? 'pause' : 'play', true); };
  el('aShuf', () => { const s = !surco.ls.get('alea'); surco.ls.set('alea', s); $('#aShuf', v).classList.toggle('on', s); }, v);
  el('aPlay', () => { if (P.source === src && P.cur) toggle(); else { const q = qs(); if (!q.length) return toast('Está vacía'); const a = surco.ls.get('alea'); play(q, a ? Math.floor(Math.random() * q.length) : 0, label, src, { shuffle: a }); } setTimeout(pinta, 60); }, v);
  pinta(); bindAcciones.pinta = pinta;
}
for (const ev of ['play', 'pause']) audio.addEventListener(ev, () => bindAcciones.pinta && bindAcciones.pinta());

// ============================================================ una lista
const Sel = { on: false, ids: new Set(), lista: null };
let busca = { n: null, t: '' };
function cierraSel() { if (!Sel.on) return; Sel.on = false; Sel.ids.clear(); $('#selBar').classList.add('hidden'); }
function pintaSel(its, name) {
  const b = $('#selBar'), n = Sel.ids.size, sel = () => its.filter(i => Sel.ids.has(i.id)), fin = () => { cierraSel(); reload(); };
  b.classList.remove('hidden');
  const ac = (id, i, t, r) => `<button data-s="${id}" class="${r ? 'rojo' : ''}">${ic(i)}<small>${t}</small></button>`;
  b.innerHTML = `<div class="scab"><button data-s="no">Cancelar</button><b>${n ? nc(n) : 'Elige canciones'}</b><button data-s="todas">${n === its.length ? 'Ninguna' : 'Todas'}</button></div><div class="sac ${n ? '' : 'no'}">${ac('mas', 'plus', 'A una lista')}${ac('cola', 'queue', 'A la cola')}${name ? ac('mover', 'folder', 'Mover') + ac('quitar', 'x', 'Quitar') : ''}${sel().some(i => i.cloud) ? ac('bajar', 'down', 'Descargar') : ''}${ac('borrar', 'trash', 'Borrar', 1)}</div>`;
  b.onclick = e => {
    const x = e.target.closest('[data-s]'); if (!x) return; const k = x.dataset.s, s = sel(), ids = s.map(i => i.id);
    if (k === 'no') { cierraSel(); return router.render(true); }
    if (k === 'todas') { Sel.ids = n === its.length ? new Set() : new Set(its.map(i => i.id)); return router.render(true); }
    if (!n) return;
    if (k === 'mas') pickList('Añadir a…', async l => { await surco.listAdd(l, ids); toast(`${nc(n)} en «${l}»`); fin(); });
    if (k === 'cola') { addCola(s.map(qFromItem)); toast(nc(n) + ' a la cola'); fin(); }
    if (k === 'mover') pickList('Mover a…', async l => { if (l === name) return; await surco.listAdd(l, ids); surco.listSet(name, { ids: listOf(name).ids.filter(i => !ids.includes(i)) }); toast(`Movidas a «${l}»`); fin(); });
    if (k === 'quitar') { surco.listSet(name, { ids: listOf(name).ids.filter(i => !ids.includes(i)) }); toast(`Quitadas de «${name}»`); fin(); }
    if (k === 'bajar') { s.filter(i => i.cloud).forEach(downloadCloud); toast('Descargando ' + nc(s.filter(i => i.cloud).length)); fin(); }
    if (k === 'borrar') confirmBox(`¿Borrar ${nc(n)}?`, 'Se quitan de todas tus listas y se borran sus descargas.', 'Borrar', async () => { for (const i of ids) await surco.songDelete(i); fin(); });
  };
}
/** Página de canciones de tu biblioteca, con buscador y selección */
function paginaCanciones({ clave, its, cab, izq = '', chips = '', label, src, name, pie = '', bind }) {
  if (busca.n !== clave) busca = { n: clave, t: '' };
  const rows = its.map(it => ({ it }));
  const ctx = { list: name, rows, play: i => play(its.map(qFromItem), i, label, src), sel: Sel.on ? Sel.ids : null,
    elige: (it, row) => { Sel.ids.has(it.id) ? Sel.ids.delete(it.id) : Sel.ids.add(it.id); row.classList.toggle('si', Sel.ids.has(it.id)); pintaSel(its, name); },
    onLong: it => { if (Sel.on) return; Sel.on = true; Sel.ids = new Set([it.id]); router.render(true); } };
  const t = trackTable(rows, ctx), filtra = v => { const q = norm(busca.t); $$('.tr[data-i]', v).forEach(r => { const i = its[+r.dataset.i]; r.classList.toggle('hidden', !!q && !norm(i.song + ' ' + i.artist).includes(q)); }); };
  return { html: `<label class="filtro">${ic('search')}<input id="fil" placeholder="Buscar en esta lista" value="${esc(busca.t)}" autocomplete="off" autocorrect="off" spellcheck="false"></label>${cab}${acciones(izq)}${chips ? `<div class="chips">${chips}</div>` : ''}${its.length ? t.html : '<div class="empty"><b>Aún no hay canciones aquí</b>Búscalas y guárdalas, o dale a «Añadir».</div>'}${pie}`,
    bind: v => { v.ontouchstart = v.ontouchmove = v.ontouchend = null; t.bind(v); bindAcciones(v, () => its.map(qFromItem), label, src); $('#fil', v).oninput = e => { busca.t = e.target.value; filtra(v); }; if (busca.t) filtra(v); el('cSel', () => { Sel.on = true; Sel.ids.clear(); router.render(true); }, v); if (Sel.on) pintaSel(its, name); bind && bind(v); } };
}
const chip = (id, i, t) => `<button class="chip" id="${id}">${ic(i)} ${t}</button>`;
Pages.list = name => {
  const l = listOf(name); if (!l) return { html: '<div class="empty"><b>Esa lista ya no existe</b></div>' };
  const its = itemsOf(l.ids), nube = its.filter(i => i.cloud), recs = LIB.recs[name] || [], n = cEscuchas(l);
  const pie = (recs.length ? `<h2>Recomendadas para esta lista</h2>${recs.map((s, i) => `<div class="tr" data-r="${i}"><span class="tt">${cover(s.cover, s.song)}<div><b>${esc(s.song)}</b><small>${esc(s.artist)}</small></div></span><span class="acts"><button data-k="drop" aria-label="Quitar">${ic('x')}</button><button data-k="keep" class="si" aria-label="Dejar en la lista">${ic('check')}</button></span></div>`).join('')}` : '') + (its.length ? `<div class="centro"><button class="pill" id="lRec2">${ic('sparkle')} ${recs.length ? 'Recomendar 5 más' : 'Recomendar canciones'}</button></div>` : '');
  return paginaCanciones({ clave: 'l:' + name, its, name, label: name, src: 'list:' + name, pie,
    cab: `<div class="hero"><button id="lInfo" aria-label="Nombre y portada">${lcv(l)}</button><div><h1>${esc(name)}</h1>${l.desc ? `<p>${esc(l.desc)}</p>` : ''}<div class="meta">${tipo(l)} · ${nc(its.length)}${cSecs(its) ? ' · ' + larga(cSecs(its)) : ''}${n ? ` · ${n} escuchas` : ''}</div></div></div>`,
    izq: `<button class="ibtn ${its.length && !nube.length ? 'hecho' : ''}" id="lDl" aria-label="Descargar">${ic(its.length && !nube.length ? 'check' : 'down')}</button><button class="ibtn" id="lSh" aria-label="Compartir">${ic('share')}</button><button class="ibtn" id="lMore" aria-label="Más">${ic('more')}</button>`,
    chips: chip('cAdd', 'plus', 'Añadir') + chip('cRec', 'sparkle', 'Recomendar') + (its.length ? chip('cEd', 'asa', 'Ordenar') : '') + (name !== 'Favoritas' ? chip('cInf', 'edit', 'Nombre y portada') : '') + (its.length ? chip('cSel', 'check', 'Seleccionar') : ''),
    bind: v => {
      el('lDl', () => { if (!nube.length) return toast('Todas descargadas'); nube.forEach(downloadCloud); toast('Descargando ' + nc(nube.length)); }, v);
      el('lSh', () => comparteLista(l), v); el('lMore', e => listMenu(e, name), v); el('cAdd', () => elegirCanciones(name), v); el('cRec', () => recommend(name), v); el('lRec2', () => recommend(name), v);
      el('cEd', () => router.go('editar', name), v); el('cInf', () => infoLista(name), v); el('lInfo', () => name !== 'Favoritas' && infoLista(name), v);
      $$('[data-r]', v).forEach(r => { const s = recs[+r.dataset.r]; r._q = () => s;
        r.onclick = e => { if (!e.target.closest('button')) play(recs.map(qFromSong), +r.dataset.r, 'Recomendadas · ' + name); };
        $$('[data-k]', r).forEach(b => b.onclick = async () => { await surco.recsSet(name, (LIB.recs[name] || []).filter(x => x !== s)); if (b.dataset.k === 'keep') await saveSong(s, name); await reload(); }); });
    } });
};
function comparteLista(l) {
  const t = `«${l.name}» · ${nc(l.ids.length)}\n` + itemsOf(l.ids).slice(0, 200).map((s, i) => `${i + 1}. ${s.artist ? s.artist + ' - ' : ''}${s.song}`).join('\n');
  navigator.share ? navigator.share({ text: t }).catch(() => {}) : navigator.clipboard.writeText(t).then(() => toast('Copiada'));
}
function listMenu(e, name) {
  const l = listOf(name); if (!l) return; const its = itemsOf(l.ids), nube = its.filter(i => i.cloud), fija = name === 'Favoritas';
  menu(e, [
    ...(its.length && Soc.amigos.length ? [{ label: 'Pasar a un amigo', icon: 'mensaje', run: () => eligeAmigo(a => mandaLista(a, l)) }] : []),
    { label: 'Reproducir', icon: 'play', run: () => playList(name) }, { label: 'Aleatorio', icon: 'shuffle', run: () => playList(name, true) },
    { label: 'Añadir a la cola', icon: 'queue', run: () => { if (its.length) { addCola(its.map(qFromItem)); toast('Añadida a la cola'); } } },
    ...(nube.length ? [{ label: 'Descargar', nota: nc(nube.length) + ' sin descargar', icon: 'down', run: () => { nube.forEach(downloadCloud); toast('Descargando ' + nc(nube.length)); } }] : []), '-',
    { label: 'Añadir canciones', icon: 'plus', run: () => elegirCanciones(name) }, { label: 'Editar lista', nota: 'Ordenar y quitar canciones', icon: 'asa', run: () => router.go('editar', name) },
    ...(fija ? [] : [{ label: 'Nombre y portada', icon: 'edit', run: () => infoLista(name) }]),
    { label: 'Añadir a otra lista', icon: 'lib', run: () => pickList('Añadir a…', async x => { await surco.listAdd(x, l.ids); toast(`Añadidas a «${x}»`); reload(); }) },
    ...(fija ? [] : [{ label: l.album ? 'Pasar a Listas' : 'Pasar a Álbumes', icon: 'disco', run: () => { surco.listSet(name, { album: !l.album, folder: null }); reload(); } },
      ...(l.album ? [{ label: l.folder ? `Carpeta: ${l.folder}` : 'Mover a una carpeta', icon: 'folder', run: () => aCarpeta(l) }] : []),
      '-', { label: 'Eliminar', icon: 'trash', rojo: true, run: x => menu(x, [{ label: `Eliminar solo ${l.album ? 'el álbum' : 'la lista'}`, nota: 'Las descargadas pasan a «Sin lista»', icon: 'x', run: () => borra(false) }, { label: 'Eliminar también sus canciones', nota: 'Menos las que estén en otras listas', icon: 'trash', rojo: true, run: () => borra(true) }], `<b>¿Eliminar «${esc(name)}»?</b>`) }]),
  ], `${lcv(l)}<div><b>${esc(name)}</b><small>${nc(its.length)}</small></div>`);
  async function borra(todo) { surco.listDelete(name, todo); await reload(); if (router.cur.arg === name) router.go('library'); }
}
function infoLista(name) {
  const l = listOf(name); let cv = l.cover, alb = l.album;
  modal(`<h3>Nombre y portada</h3><button class="foto" id="iF">${lcv(l)}<span>Cambiar foto</span></button><input class="f" id="iN" value="${esc(name)}" placeholder="Nombre" maxlength="80"><input class="f" id="iD" value="${esc(l.desc)}" placeholder="Descripción (opcional)" maxlength="150"><button class="inter ${alb ? 'on' : ''}" id="iA"><span><b>Es un álbum</b><small>Se guarda en Álbumes</small></span><i></i></button>${l.cover ? '<button class="lnk" id="iQ">Quitar la foto</button>' : ''}<div class="row2"><button class="pill" id="iX">Cancelar</button><button class="pill fill" id="iS">Guardar</button></div>`, m => {
    el('iX', closeModal, m); el('iF', () => eligeFoto(320, d => { cv = d; $('.cv', m).outerHTML = cover(d, name); }), m); el('iA', () => { alb = !alb; $('#iA', m).classList.toggle('on', alb); }, m); el('iQ', () => { cv = null; $('.cv', m).outerHTML = lcv({ ...l, cover: null }); }, m);
    el('iS', async () => { surco.listSet(name, { cover: cv, album: alb, desc: $('#iD', m).value.trim() }); const n = await surco.listRename(name, $('#iN', m).value); closeModal(); if (router.cur.arg === name) router.stack[router.idx].arg = n; await reload(); router.render(true); }, m);
  });
}
/** Añadir canciones de tu biblioteca a una lista */
function elegirCanciones(name) {
  const ya = new Set(listOf(name).ids), its = orden(LIB.items, i => i.added);
  modal(`<h3>Añadir a «${esc(name)}»</h3><input class="f" id="eQ" placeholder="Buscar en tu música" autocomplete="off"><div class="opts" id="eL"></div><div class="row2"><button class="pill" id="eB">${ic('search')} Buscar nuevas</button><button class="pill fill" id="eO">Listo</button></div>`, m => {
    const pinta = () => { const q = norm($('#eQ', m).value); $('#eL', m).innerHTML = its.filter(i => !q || norm(i.song + ' ' + i.artist).includes(q)).slice(0, 80).map(i => `<button data-e="${esc(i.id)}">${cover(i.cover, i.song)}<span>${esc(i.song)}<small>${esc(i.artist)}</small></span>${ic(ya.has(i.id) ? 'check' : 'plus')}</button>`).join('') || '<div class="muted">No tienes nada con eso.</div>'; };
    pinta(); $('#eQ', m).oninput = pinta; el('eO', () => { closeModal(); reload(); }, m); el('eB', () => { closeModal(); abreBusqueda(); }, m);
    $('#eL', m).onclick = e => { const b = e.target.closest('[data-e]'); if (!b) return; const id = b.dataset.e; if (ya.has(id)) { ya.delete(id); surco.listRemove(name, id); } else { ya.add(id); surco.listAdd(name, [id]); } b.lastElementChild.outerHTML = ic(ya.has(id) ? 'check' : 'plus'); };
  });
}
Pages.editar = name => {
  const l = listOf(name); if (!l) return Pages.list(name); let ids = itemsOf(l.ids).map(i => i.id);
  return { html: `<h1>Editar «${esc(name)}»</h1><p class="muted">Arrastra desde las rayas para ordenar.</p><div id="oL">${ids.map(i => { const s = BY.get(i); return `<div class="or" data-o="${esc(i)}"><button class="ibtn" data-x aria-label="Quitar">${ic('x')}</button>${cover(s.cover, s.song)}<div><b>${esc(s.song)}</b><small>${esc(s.artist)}</small></div><span class="asa">${ic('asa')}</span></div>`; }).join('')}</div>`,
    bind: v => { const c = $('#oL', v), guarda = () => { ids = [...c.children].map(x => x.dataset.o); surco.listSet(name, { ids }); };
      const enlaza = () => ordenable(c, (a, b) => { const h = [...c.children], x = h[a]; b > a ? h[b].after(x) : h[b].before(x); guarda(); }); enlaza();
      v.ontouchstart = v.ontouchmove = v.ontouchend = null; v.onclick = e => { const x = e.target.closest('[data-x]'); if (x) { x.closest('.or').remove(); guarda(); } }; } };
};
const suelta = (clave, t, its, src) => paginaCanciones({ clave, its, label: t, src, cab: `<h1>${t}</h1><div class="meta">${nc(its.length)}${cSecs(its) ? ' · ' + larga(cSecs(its)) : ''}</div>`, chips: its.length ? chip('cSel', 'check', 'Seleccionar') : '' });
Pages.loose = () => suelta('loose', 'Canciones sin lista', orden(itemsOf(LIB.loose), i => i.added), 'loose');
Pages.all = () => suelta('all', 'Todas las canciones', orden(LIB.items, i => i.added), 'all');
Pages.descargadas = () => suelta('desc', 'Descargadas', orden(LIB.items.filter(i => i.local), i => i.added), 'desc');

// ============================================================ Biblioteca
let seccion = 0;
const ORD = ['Recientes', 'Nombre', 'Más escuchadas'];
const ordena = ls => { const o = surco.ls.get('orden', 0); return o === 1 ? [...ls].sort((a, b) => a.name.localeCompare(b.name, 'es')) : orden(ls, o === 2 ? cEscuchas : l => Math.max(cUltima(l), l.c || 0)); };
Pages.library = () => {
  const fav = listOf('Favoritas'), L = [...(fav ? [fav] : []), ...ordena(LIB.lists.filter(l => !l.album && l !== fav))], A = ordena(LIB.lists.filter(l => l.album)), re = surco.ls.get('rejilla', false), o = surco.ls.get('orden', 0);
  const una = re ? listCard : filaLista, esp = (go, i, t, n) => re ? `<button class="card" data-go="${go}"><div class="cv ico">${ic(i)}</div><b>${t}</b><small>${nc(n)}</small></button>` : `<button class="fila" data-go="${go}"><div class="cv ico">${ic(i)}</div><div><b>${t}</b><small>${nc(n)}</small></div></button>`;
  const cs = [...new Set(A.map(l => l.folder).filter(Boolean))].sort(), carp = f => { const x = A.filter(l => l.folder === f), cv = mosaic(x.map(l => l.cover || BY.get(l.ids[0])?.cover), f); return re ? `<button class="card" data-carpeta="${esc(f)}">${cv}<b>${esc(f)}</b><small>Carpeta · ${x.length} álbumes</small></button>` : `<button class="fila" data-carpeta="${esc(f)}">${cv}<div><b>${esc(f)}</b><small>Carpeta · ${x.length} álbumes</small></div></button>`; };
  let c = '';
  if (seccion === 0) c = L.slice(0, 1).map(una).join('') + esp('all', 'disco', 'Todas las canciones', LIB.items.length) + (LIB.loose.length ? esp('loose', 'folder', 'Canciones sin lista', LIB.loose.length) : '') + L.slice(1).map(una).join('');
  if (seccion === 1) c = cs.map(carp).join('') + A.filter(l => !l.folder).map(una).join('') || '<div class="empty"><b>Aún no hay álbumes</b>Abre un álbum desde Buscar y guárdalo, o pasa una lista a Álbumes desde su menú.</div>';
  if (seccion === 2) c = artistas().map(a => re ? cArtista(a) : `<button class="fila red" data-ar="${esc(a.n)}">${cover(a.pic, a.n)}<div><b>${esc(a.n)}</b><small>Artista · ${nc(a.its.length)}</small></div></button>`).join('') || '<div class="empty"><b>Aún no hay artistas</b></div>';
  return { html: `<div class="barra">${boton()}<h1>Tu biblioteca</h1><button class="ibtn" id="bBus" aria-label="Buscar en tu música">${ic('search')}</button><button class="ibtn" id="bMas" aria-label="Crear">${ic('plus')}</button></div>
      <div class="chips">${['Listas', 'Álbumes', 'Artistas'].map((t, i) => `<button class="chip ${seccion === i ? 'on' : ''}" data-s="${i}">${t}</button>`).join('')}<button class="chip" data-go="descargadas">Descargadas</button></div>
      <div class="ord"><button id="bOrd">${ic('orden')} ${ORD[o]}</button><button id="bRe" aria-label="Cambiar vista">${ic(re ? 'filas' : 'rejilla')}</button></div><div class="${re && !c.includes('empty') ? 'grid' : ''}">${c}</div>`,
    bind: v => { bindCards(v); $$('[data-s]', v).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); seccion = +b.dataset.s; router.render(); })); el('bBus', () => router.go('mia'), v); el('bMas', crear, v); el('bRe', () => { surco.ls.set('rejilla', !re); router.render(true); }, v);
      el('bOrd', e => menu(e, ORD.map((t, i) => ({ label: t, on: i === o, run: () => { surco.ls.set('orden', i); router.render(true); } })), '<b>Ordenar por</b>'), v); } };
};
Pages.carpeta = f => { const A = LIB.lists.filter(l => l.folder === f); return { html: `<h1>${esc(f)}</h1><div class="acc"><button class="pill" id="kN">${ic('edit')} Cambiar nombre</button><button class="pill" id="kX">${ic('x')} Deshacer carpeta</button></div>${A.length ? `<div class="grid">${A.map(listCard).join('')}</div>` : '<div class="empty"><b>Carpeta vacía</b></div>'}`,
  bind: v => { bindCards(v); el('kN', () => ask('Nombre de la carpeta', f, async n => { A.forEach(l => surco.listSet(l.name, { folder: n })); router.stack[router.idx].arg = n; await reload(); }), v); el('kX', async () => { A.forEach(l => surco.listSet(l.name, { folder: null })); await reload(); router.back(); }, v); } }; };
function aCarpeta(l) {
  const cs = [...new Set(LIB.lists.map(x => x.folder).filter(Boolean))].sort(), pon = async f => { surco.listSet(l.name, { folder: f }); await reload(); };
  menu(new Event('x'), [{ label: 'Nueva carpeta…', icon: 'plus', run: () => ask('Nombre de la carpeta', '', pon) }, ...cs.map(f => ({ label: f, icon: 'folder', on: f === l.folder, run: () => pon(f) })), ...(l.folder ? [{ label: 'Sacar de la carpeta', icon: 'x', run: () => pon(null) }] : [])], '<b>Mover a…</b>');
}
Pages.mia = () => {
  if (busca.n !== 'mia') busca = { n: 'mia', t: '' };
  return { html: `<label class="filtro">${ic('search')}<input id="fil" placeholder="Canciones, artistas o listas" value="${esc(busca.t)}" autocomplete="off" autocorrect="off" spellcheck="false"></label><div id="mR"></div>`,
    bind: v => { const p = () => { const q = norm(busca.t), r = $('#mR', v); if (!q) { r.innerHTML = '<div class="empty">Busca en lo que tienes guardado.</div>'; return; }
      const ls = LIB.lists.filter(l => norm(l.name).includes(q)), its = LIB.items.filter(i => norm(i.song + ' ' + i.artist).includes(q)).slice(0, 60), rows = its.map(it => ({ it })), t = trackTable(rows, { rows, play: i => play(its.map(qFromItem), i, 'Búsqueda') });
      r.innerHTML = ls.map(filaLista).join('') + (its.length ? t.html : '') || `<div class="empty">No tienes nada con «${esc(busca.t)}».</div>`; if (its.length) t.bind(r); };
      bindCards(v); $('#fil', v).oninput = e => { busca.t = e.target.value; p(); calientaVista(); }; p(); } };
};
function crear(e) {
  menu(e, [
    { label: 'Lista', nota: 'Junta canciones a tu gusto', icon: 'lib', run: () => ask('Nueva lista', '', async n => { const x = await surco.listCreate(n); await reload(); router.go('list', x); }) },
    { label: 'Álbum', nota: 'Una lista que se guarda en Álbumes', icon: 'disco', run: () => ask('Nuevo álbum', '', async n => { const x = await surco.listCreate(n, true); await reload(); router.go('list', x); }) },
    { label: 'Importar de Spotify', nota: 'Una playlist, varias o toda tu cuenta', icon: 'share', run: () => router.go('spotify') },
    { label: 'Descargar de YouTube', nota: 'Con un enlace o por el nombre', icon: 'down', run: () => router.go('downloads') },
    { label: 'Añadir archivos de música', nota: 'Desde Archivos, iCloud o Drive', icon: 'folder', run: eligeMusica },
    { label: 'Traer mis listas', nota: 'Del Surco de iPhone, Android o PC', icon: 'cloud', run: eligeDatos },
  ], '<b>Crear</b>');
}

// ============================================================ Buscar
const COL = ['#0E6B57', '#3048A8', '#8A2438', '#2A6FC0', '#5A4058', '#1B7A5E', '#A8560F', '#7A5C99', '#C0401A', '#44738A', '#3D7D22', '#983090'];
const losa = (t, img, i, at, ico) => `<button class="losa" style="background:${COL[i % COL.length]}" ${at}><b>${esc(t)}</b>${ico ? `<span class="im">${ic(ico)}</span>` : img ? `<span class="im" style="background-image:url('${esc(img)}')"></span>` : ''}</button>`;
function abreBusqueda() { router.go('searchQ', ''); $('#searchBox').classList.remove('hidden'); $('#q').value = ''; $('#q').focus(); }
Pages.search = () => {
  // se enseña lo guardado al momento y se renueva por detrás una vez al día
  const k = surco.ls.get('buscar', {}), g = k.g, pl = k.pl;
  if ((!g || Date.now() - k.t > DIA) && navigator.onLine && !Pages.search.va) { Pages.search.va = true; Promise.all([dz('genre'), dz('chart/0/playlists?limit=12')]).then(([a, b]) => { if (a?.data) { surco.ls.set('buscar', { t: Date.now(), g: { data: a.data.map(({ id, name, picture_medium, picture_big }) => ({ id, name, picture_medium, picture_big })) }, pl: { data: (b?.data || []).map(({ id, title, picture_big, picture_xl }) => ({ id, title, picture_big, picture_xl })) } }); if (router.cur.page === 'search') router.render(true); } }).finally(() => { Pages.search.va = false; }); }
  const cab = `<div class="barra">${boton()}<h1>Buscar</h1></div><button class="caja" id="bCaja">${ic('search')} ¿Qué te apetece escuchar?</button>`;
  const gs = (g?.data || []), ps = pl?.data || [], des = surco.ls.get('descubre', null);
  const html = cab + `<div class="losas">${losa('Novedades', surco.ls.get('novedades', { s: [] }).s[0]?.cover, 7, 'data-go="novedades"', surco.ls.get('novedades', { s: [] }).s[0] ? '' : 'sparkle')}${losa('Descubrir', des?.items[0]?.cover, 0, 'data-go="descubrir"', des?.items[0] ? '' : 'disco')}${losa('Algo como…', null, 1, 'data-go="como"', 'radio')}${losa('Importar de Spotify', null, 9, 'data-go="spotify"', 'share')}</div>`
    + (!g ? navigator.onLine ? '' : '<div class="empty"><b>Sin conexión</b>Lo que tienes descargado está en tu biblioteca.</div>' : (ps.length ? `<h2>Para empezar</h2><div class="row altas">${ps.map(p => `<button class="alta" data-pl="${p.id}" style="background-image:url('${esc(p.picture_xl || p.picture_big)}')"><b>${esc(p.title)}</b></button>`).join('')}</div>` : '')
    + `<h2>Explorar todo</h2><div class="losas">${gs.map((x, i) => losa(x.id ? x.name : 'Lo más escuchado', x.picture_medium, i, `data-g="${x.id}"`)).join('')}</div>`);
  return { html, bind: v => { bindCards(v); const o = v.onclick; el('bCaja', e => { e.stopPropagation(); abreBusqueda(); }, v);
    v.onclick = e => { const p = e.target.closest('[data-pl]'), x = e.target.closest('[data-g]');
      if (p) { const d = ps.find(y => y.id === +p.dataset.pl); return router.go('dzlist', { t: d.title, c: d.picture_big, r: `playlist/${d.id}/tracks?limit=100` }); }
      if (x) { const d = gs.find(y => y.id === +x.dataset.g); return router.go('dzlist', { t: d.id ? d.name : 'Lo más escuchado', c: d.picture_big, r: `chart/${d.id}/tracks?limit=50`, g: d.id }); } o(e); }; } };
};
/** Una lista de internet: suena al tocar y se puede guardar entera */
function paginaRed({ t, c, sub, songs, src, extra = '' }) {
  const rows = songs.map(s => ({ s })), qs = () => songs.map(qFromSong), tt = trackTable(rows, { rows, play: i => play(qs(), i, t, src) });
  return { html: `<div class="hero">${cover(c || songs[0]?.cover, t)}<div><h1>${esc(t)}</h1><div class="meta">${sub ? esc(sub) + '<br>' : ''}${nc(songs.length)}</div></div></div>${songs.length ? acciones() + `<div class="chips centro">${chip('rG', 'plus', 'Guardar todas en una lista')}</div>` + tt.html : '<div class="empty"><b>No hay nada que enseñar</b></div>'}${extra}`,
    bind: v => { bindCards(v); tt.bind(v); if (songs.length) bindAcciones(v, qs, t, src); el('rG', () => pickList('Guardar en…', async l => { for (const s of songs) { if (CFG.saveMode === 'download') surco.download({ ...s, list: l }); else surco.cloudAdd(s, l); } await reload(); toast(`${nc(songs.length)} en «${l}»`); }), v); } };
}
Pages.dzlist = async a => {
  const [r, ar] = await Promise.all([dz(a.r), a.g ? dz(`genre/${a.g}/artists`) : null]), as = (ar?.data || []).slice(0, 20);
  return paginaRed({ t: a.t, c: a.c, songs: (r?.data || []).map(dzSong), src: 'dz:' + a.r, extra: as.length ? `<h2>Artistas</h2><div class="row">${as.map(x => `<button class="card round" data-ar="${esc(x.name)}">${cover(x.picture_medium, x.name)}<b>${esc(x.name)}</b></button>`).join('')}</div>` : '' });
};
// búsquedas recientes
function busco(k, x) { const e = { k, song: x.song, artist: x.artist || '', cover: x.cover || null, video: x.video || null, id: x.id || null }, id = e => e.k + norm(e.artist) + '|' + norm(e.song); if (k === 'q' && x.song.length < 2) return; surco.ls.set('busquedas', [e, ...surco.ls.get('busquedas', []).filter(o => id(o) !== id(e))].slice(0, 30)); }
function recientesBusqueda() {
  const l = surco.ls.get('busquedas', []); if (!l.length) return { html: '<div class="empty">Busca artistas, canciones o álbumes.</div>' };
  return { html: `<h2>Búsquedas recientes <a id="bT">Borrar todo</a></h2>${l.map((e, i) => `<div class="fila ${e.k === 'ar' ? 'red' : ''}" data-b="${i}">${e.k === 'q' ? `<div class="cv ico">${ic('reloj')}</div>` : cover(e.cover, e.song)}<div><b>${esc(e.song)}</b><small>${{ q: 'Búsqueda', s: 'Canción · ' + esc(e.artist), al: 'Álbum · ' + esc(e.artist), ar: 'Artista' }[e.k]}</small></div><button class="ibtn" data-bx="${i}" aria-label="Quitar">${ic('x')}</button></div>`).join('')}`,
    bind: v => { v.ontouchstart = null; v.onclick = e => { if (e.target.closest('#bT')) { surco.ls.set('busquedas', []); return router.render(); } const x = e.target.closest('[data-bx]'); if (x) { l.splice(+x.dataset.bx, 1); surco.ls.set('busquedas', l); return router.render(true); }
      const b = e.target.closest('[data-b]'); if (!b) return; const h = l[+b.dataset.b]; if (h.k === 'q') { $('#q').value = h.song; router.stack[router.idx].arg = h.song; router.render(); } else if (h.k === 's') playRadio(h); else if (h.k === 'al') router.go('album', h.id); else router.go('artist', h.id); };
      $$('[data-b]', v).forEach(b => { const h = l[+b.dataset.b]; if (h.k === 's') b._q = () => h; }); calienta(l.filter(h => h.k === 's').slice(0, 4), 2); } };
}

// ============================================================ novedades y descubrir (Deezer)
const enViernes = () => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() - 5 + 7) % 7); return d; }, iso = d => surco.dia(d).replace(/(....)(..)(..)/, '$1-$2-$3');
async function novedades() {
  const sem = iso(enViernes()), g = surco.ls.get('novedades', null); if ((g && g.w === sem) || novedades.va || !navigator.onLine || !LIB.items.length) return;
  novedades.va = true;
  try {
    const d0 = enViernes(); d0.setDate(d0.getDate() - 27); const desde = iso(d0), albs = [], vistos = new Set(), ids = [];
    const junta = async (id, n) => { for (const a of (await dz(`artist/${id}/albums?limit=100`))?.data || []) if (a.release_date >= desde && a.record_type !== 'compile' && !vistos.has(a.id)) { vistos.add(a.id); albs.push({ ...a, n }); } };
    for (const a of artistas().slice(0, 25)) { const id = await Similar.artistId(a.n, ''); if (id && !ids.includes(id)) { ids.push(id); await junta(id, a.n); } }
    if (albs.length < 6) for (const id of ids.slice(0, 6)) { for (const r of ((await dz(`artist/${id}/related?limit=5`))?.data || [])) if (!ids.includes(r.id)) { ids.push(r.id); await junta(r.id, r.name); } if (albs.length >= 12) break; }
    const out = [], ya = new Set();
    for (const a of albs.sort((x, y) => y.release_date.localeCompare(x.release_date))) {
      if (out.length >= 30) break; let ts = (await dz(`album/${a.id}/tracks?limit=50`))?.data || []; if (a.record_type === 'album') ts = orden(ts, t => t.rank || 0);
      let n = 0; for (const t of ts) { if (n >= 3 || out.length >= 30) break; const s = { ...dzSong(t), cover: a.cover_big || a.cover_medium, album: a.title, albumId: a.id }; s.artist = s.artist || a.n; const k = norm(s.artist + s.song); if (!ya.has(k)) { ya.add(k); out.push(s); n++; } }
    }
    if (out.length) { surco.ls.set('novedades', { w: sem, s: out }); avisa('nov' + sem, 'Ya están las novedades del viernes de tus artistas', 'novedades'); if (router.cur.page === 'home' || router.cur.page === 'novedades') router.render(true); }
  } finally { novedades.va = false; }
}
Pages.novedades = () => { novedades(); const g = surco.ls.get('novedades', { s: [] }); return g.s.length ? paginaRed({ t: 'Novedades del viernes', sub: 'Lo último de los artistas que más escuchas. Cambia cada viernes.', songs: g.s, src: 'novedades' }) : { html: '<h1>Novedades del viernes</h1><div class="empty">Preparando las novedades de tus artistas… Tarda un poco la primera vez.</div>' }; };
/** El álbum más querido de un artista, evitando directos y remezclas */
async function suAlbum(id) { let b = null, bv = -1; for (const a of (await dz(`artist/${id}/albums?limit=30`))?.data || []) { let v = a.fans || 0; if (a.record_type !== 'album') v *= 0.3; if (/\b(live|en vivo|directo|remix|remixes|karaoke|instrumental|acoustic)\b/i.test(a.title)) v *= 0.2; if (v > bv) { bv = v; b = a; } } return b; }
async function parecidosA(sem, max) {
  const mis = new Set(artistas().map(a => a.k)), cand = new Map();
  for (const [i, s] of sem.entries()) for (const [j, a] of ((await dz(`artist/${s.id}/related?limit=15`))?.data || []).entries()) { if (sem.some(x => x.id === a.id)) continue; const e = cand.get(a.id) || { id: a.id, name: a.name, pic: a.picture_medium, because: s.name, tengo: mis.has(norm(a.name)), v: 0 }; e.v += (1 + 0.15 * (sem.length - i)) / (1 + j * 0.25); cand.set(a.id, e); }
  const l = orden([...cand.values()], e => e.v - (e.tengo ? 100 : 0)), out = [];
  for (const e of l) { if (out.length >= max) break; const a = await suAlbum(e.id); if (a) out.push({ ...e, album: a.title, albumId: a.id, cover: a.cover_medium }); }
  return { artistas: l, items: out };
}
async function descubre(ya) {
  const g = surco.ls.get('descubre', null); if ((!ya && g && Date.now() - g.t < DIA && g.items.length) || descubre.va || !navigator.onLine || !LIB.items.length) return;
  descubre.va = true;
  try { const sem = []; for (const a of artistas().slice(0, 6)) { const id = await Similar.artistId(a.n, ''); if (id) sem.push({ id, name: a.n }); } const r = await parecidosA(sem, 16), i = r.items.filter(x => !x.tengo).map(({ v, ...x }) => x); if (i.length) { surco.ls.set('descubre', { t: Date.now(), items: i }); if (['home', 'descubrir'].includes(router.cur.page)) router.render(true); } } finally { descubre.va = false; }
}
Pages.descubrir = () => { descubre(); const g = surco.ls.get('descubre', { items: [] }), por = new Map(); for (const i of g.items) por.set(i.because, [...(por.get(i.because) || []), i]);
  return { html: `<h1>Algo nuevo para ti</h1><div class="chips">${chip('dA', 'repeat', 'Actualizar')}<button class="chip" data-go="como">${ic('radio')} Quiero algo como…</button></div>${por.size ? [...por].map(([b, l]) => fRow('Porque escuchas ' + esc(b), l.map(cAlbum).join(''))).join('') : '<div class="empty">Buscando artistas y discos parecidos a lo que escuchas…</div>'}`, bind: v => { bindCards(v); el('dA', e => { e.stopPropagation(); toast('Actualizando…'); descubre(true); }, v); } }; };
let como = { q: '', r: null };
Pages.como = () => ({ html: `<h1>Quiero algo como…</h1><p class="muted">Escribe uno o varios artistas y te busco parecidos, con un disco para empezar.</p><form id="cF"><input class="f" id="cQ" value="${esc(como.q)}" placeholder="Radiohead, Rosalía…" enterkeyhint="search" autocomplete="off"></form><div id="cR">${como.r ? como.r : ''}</div>`,
  bind: v => { bindCards(v); $('#cF', v).onsubmit = async e => { e.preventDefault(); const q = como.q = $('#cQ', v).value.trim(); if (!q) return; $('#cQ', v).blur(); $('#cR', v).innerHTML = '<div class="empty">Buscando…</div>';
    const sem = []; for (const p of q.split(/[,;+]| y /).map(x => x.trim()).filter(x => x.length > 1).slice(0, 5)) { const a = (await dz(`search/artist?limit=5&q=${encodeURIComponent(p)}`))?.data || [], b = a.find(x => norm(x.name) === norm(p)) || a[0]; if (b) sem.push({ id: b.id, name: b.name }); }
    const r = sem.length ? await parecidosA(sem, 10) : null; como.r = r && r.items.length ? fRow('Discos para empezar', r.items.map(cAlbum).join('')) + fRow('Artistas', r.artistas.slice(0, 16).map(a => cArtista({ n: a.name, pic: a.pic })).join('')) : '<div class="empty">No encontré a ese artista.</div>'; const c = $('#cR'); if (c) c.innerHTML = como.r; }; } });

// ============================================================ importar de Spotify y descargar por enlace
let imp = null;
Pages.spotify = () => {
  const cab = `<h1>Importar de Spotify</h1><p class="muted">Pega el enlace de una playlist o un álbum público (Compartir → Copiar enlace). Si pegas varios, uno por línea, se traen todos de golpe. También vale una lista de canciones: «Artista - Canción».</p><textarea class="f" id="sT" rows="3" placeholder="https://open.spotify.com/playlist/…">${esc(imp ? imp.txt : '')}</textarea><button class="pill fill ancho" id="sL">Leer canciones</button>`;
  const t = imp && imp.canciones ? trackTable(imp.canciones.map(s => ({ s })), { rows: [], play: i => play(imp.canciones.map(qFromSong), i, imp.nombre) }) : null;
  return { html: cab.replace('</h1>', `</h1><button class="ancha" id="sTodo" style="margin-bottom:18px"><div class="cv ico" style="width:52px;height:52px">${ic('sparkle')}</div><span><b>Traer todo mi Spotify</b><small>Playlists, me gusta y todas tus escuchas</small></span></button>`) + (imp && imp.err ? `<div class="empty">${esc(imp.err)}</div>` : '') + (t ? `<div class="hero">${cover(imp.cover, imp.nombre)}<div><div class="meta">${nc(imp.canciones.length)}</div></div></div><input class="f" id="sN" value="${esc(imp.nombre)}" placeholder="Nombre de la lista">${imp.cortada ? '<p class="muted">Spotify solo enseña las 100 primeras. Para el resto, pega la lista en texto (la que saca tu Exportador).</p>' : ''}<button class="pill fill ancho" id="sC">Crear la lista sin descargar</button><button class="pill ancho" id="sD">${ic('down')} Crearla y descargarla</button>${t.html}` : ''),
    bind: v => { v.onclick = null; if (t) t.bind(v);
      el('sTodo', () => router.go('spotifyTodo'), v);
      el('sL', async () => { const txt = $('#sT', v).value.trim(); if (!txt) return; $('#sT', v).blur(); const us = enlacesDe(txt); if (us.length > 1) return variosEnlaces(us.slice(0, 60)); imp = { txt };
        if (/open\.spotify\.com|spotify:/.test(txt) && !/\n.+\n/.test(txt)) { toast('Leyendo…'); try { imp = { txt, ...(await surco.spotify(txt)) }; } catch (e) { imp.err = e.message; } }
        else { const c = txt.split('\n').map(x => x.trim().replace(/^\d+[.)]\s*/, '')).filter(x => x.length > 1 && !/^http/.test(x)).map(x => { const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(x); return m ? { artist: m[1], song: m[2] } : { artist: '', song: x }; }); if (c.length) Object.assign(imp, { nombre: 'Importada', canciones: c }); else imp.err = 'No encontré canciones en el texto.'; }
        router.render(); }, v);
      const hacer = async baja => { const n = await surco.listCreate($('#sN', v).value, imp.album); for (const s of imp.canciones) baja ? surco.download({ ...s, list: n }) : surco.cloudAdd(s, n); if (imp.cover && /^https:/.test(imp.cover)) surco.listSet(n, { cover: imp.cover }); imp = null; await reload(); toast(`Lista «${n}» creada`); router.go('list', n); };
      el('sC', () => hacer(false), v); el('sD', () => hacer(true), v); } };
};
Pages.downloads = () => ({
  html: `<h1>Descargas</h1><form class="linea" id="dF"><input class="f" id="dQ" placeholder="Enlace de YouTube o nombre" autocomplete="off" autocapitalize="none" enterkeyhint="go"><button class="pill fill">Buscar</button></form><div id="dR"></div><div id="dJ">${trabajos()}</div>`,
  bind: v => { v.onclick = null; $('#dF', v).onsubmit = async e => { e.preventDefault(); const t = $('#dQ', v).value.trim(); if (!t) return; $('#dQ', v).blur(); const r = $('#dR', v); if (!surco.conectado()) { r.innerHTML = '<div class="empty">Para descargar hace falta estar conectado al servidor.</div>'; return; }
    r.innerHTML = '<div class="empty">Buscando…</div>'; const id = (/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/.exec(t) || [])[1]; let l = await surco.ytSearch(id || t); if (id) l = l.filter(x => x.id === id);
    if (!l.length) { r.innerHTML = '<div class="empty">No encontré ese vídeo.</div>'; return; }
    const rows = l.slice(0, 10).map(x => ({ s: { song: x.song, artist: x.artist, cover: x.thumb, video: x.id, secs: x.secs } })), tt = trackTable(rows, { rows, play: i => playRadio(rows[i].s) }); r.innerHTML = '<p class="muted">Toca para oírla o dale a la flecha para descargarla.</p>' + tt.html; tt.bind(r);
    $$('[data-a=save]', r).forEach((b, i) => { b.innerHTML = ic('down'); b.onclick = ev => { ev.stopPropagation(); pickList('Descargar en…', x => { surco.download({ ...rows[i].s, list: x }); toast('Descargando…'); }); }; }); }; },
});
const trabajos = () => JOBS.length ? JOBS.map(j => `<div class="set job"><div><b>${esc(j.title)}</b><small>${esc(j.status)}${j.p > 0 && j.p < 1 ? ' · ' + Math.round(j.p * 100) + ' %' : ''}</small><div class="pb"><i style="width:${Math.round((j.p || 0) * 100)}%"></i></div></div></div>`).join('') : '<div class="empty"><b>No hay descargas en marcha</b>Lo que descargues suena sin internet y está en Biblioteca → Descargadas.</div>';

// ============================================================ recientes, avisos y estadísticas
Pages.recientes = () => {
  const its = orden(LIB.items.filter(ultima), ultima).slice(0, 80), hoy = new Date().toDateString(), ayer = new Date(Date.now() - DIA).toDateString(), g = new Map();
  for (const i of its) { const d = new Date(ultima(i)), k = d.toDateString() === hoy ? 'Hoy' : d.toDateString() === ayer ? 'Ayer' : d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }); g.set(k, [...(g.get(k) || []), i]); }
  const ts = [...g].map(([k, l]) => { const rows = l.map(it => ({ it })); return [k, trackTable(rows, { rows, play: i => play(l.map(qFromItem), i, 'Recientes') })]; });
  return { html: '<h1>Recientes</h1>' + (ts.map(([k, t]) => `<h2 class="cap">${esc(k)}</h2>${t.html}`).join('') || '<div class="empty">Lo que escuches de tu biblioteca aparecerá aquí.</div>'), bind: v => { v.onclick = null; ts.forEach(([, t]) => t.bind(v)); } };
};
Pages.avisos = () => { const l = avisos(); surco.ls.set('avisos', l.map(a => ({ ...a, leido: true }))); setTimeout(pintaAvatar);
  return { html: `<h1>Tus avisos</h1>${l.map(a => `<button class="fila" ${a.page ? `data-go="${a.page}"` : ''}><div class="cv ico">${ic('aviso')}</div><div><b class="lib">${esc(a.txt)}</b><small>${new Date(a.t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}</small></div></button>`).join('') || '<div class="empty"><b>No hay avisos</b>Aquí te diré cuando haya novedades de tus artistas o falle una descarga.</div>'}`, bind: bindCards }; };
const horas = ms => { const h = ms / 36e5; return h >= 10 ? Math.round(h) + ' h' : h >= 1 ? h.toFixed(1).replace('.', ',') + ' h' : Math.round(ms / 6e4) + ' min'; };
function estadisticas() {
  const H = surco.historial(), r = { total: 0, n: 0, hs: Array(24).fill(0), sem: [], ant: 0, desc: 0, salta: null, combo: null, racha: 0, mejor: 0 }, ahora = Date.now(), hace = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; }, dd = d => H.d[surco.dia(d)] || [0, 0];
  for (const it of LIB.items) { const a = H.t[it.id], p = plays(it); r.n += p; r.total += a && a[5] ? a[5] : p * (it.secs || 200) * 850; if (!a) continue; a[4].forEach((x, i) => { r.hs[i] += x; }); if (a[3] && ahora - a[3] < 30 * DIA && a[0]) r.desc++; if (a[2] >= 3 && (!r.salta || a[2] > r.salta[1])) r.salta = [it, a[2]]; }
  for (let i = 6; i >= 0; i--) r.sem.push([i ? 'DLMXJVS'[hace(i).getDay()] : 'Hoy', dd(hace(i))[1]]); for (let i = 7; i < 14; i++) r.ant += dd(hace(i))[1];
  r.semana = r.sem.reduce((a, x) => a + x[1], 0); let i = dd(hace(0))[0] ? 0 : 1; while (dd(hace(i))[0]) { r.racha++; i++; }
  const ds = Object.keys(H.d).filter(k => H.d[k][0]).sort(); r.dias = ds.length; let run = 0, pv = null; for (const k of ds) { const t = Date.UTC(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6)); run = pv && t - pv === DIA ? run + 1 : 1; r.mejor = Math.max(r.mejor, run); pv = t; }
  for (const [k, n] of Object.entries(H.x)) { const [a, b] = k.split('>').map(x => BY.get(x)); if (n >= 2 && a && b && (!r.combo || n > r.combo[2])) r.combo = [a, b, n]; }
  r.hora = Math.max(...r.hs) ? r.hs.indexOf(Math.max(...r.hs)) : -1; return r;
}
Pages.stats = () => {
  const s = estadisticas(); if (!s.n) return { html: '<h1>Así escuchas</h1><div class="empty"><b>Aún no hay escuchas</b>Pon música y aquí verás cuánto escuchas, tus rachas y tus favoritas. Si importas los datos de tu otro Surco, aparecerá también.</div>' };
  const mx = Math.max(1, ...s.sem.map(x => x[1])), hm = Math.max(1, ...s.hs), d = s.ant ? (s.semana - s.ant) / s.ant * 100 : null, top = orden(LIB.items.filter(plays), i => plays(i) + ultima(i) / 1e14).slice(0, 5), rows = top.map(it => ({ it })), t = trackTable(rows, { rows, play: i => play(top.map(qFromItem), i, 'Tus canciones top') });
  const ar = artistas().filter(a => a.p).sort((a, b) => b.p - a.p).slice(0, 8), ls = orden(LIB.lists.filter(cEscuchas), cEscuchas).slice(0, 3), per = s.hora < 0 ? '' : s.hora >= 5 && s.hora < 12 ? 'Madrugador' : s.hora >= 12 && s.hora < 18 ? 'De sobremesa' : s.hora >= 18 && s.hora < 22 ? 'De tarde' : 'Noctámbulo';
  const cu = [s.combo && ['queue', 'Tu combo', `Después de «${s.combo[0].song}» sueles poner «${s.combo[1].song}» (${s.combo[2]} veces).`], s.salta && ['next', 'La que más te saltas', `«${s.salta[0].song}», ${s.salta[1]} veces.`], s.mejor > 1 && ['stats', 'Tu mejor racha', `${s.mejor} días seguidos con música.`], s.desc && ['sparkle', 'Descubrimientos', `${nc(s.desc)} han sonado por primera vez este mes.`], s.dias && ['reloj', 'Días con música', `${s.dias} ${s.dias === 1 ? 'día' : 'días'} desde que Surco lleva la cuenta.`]].filter(Boolean);
  return { html: `<h1>Así escuchas</h1><div class="tarj"><small>ESTA SEMANA</small><strong>${horas(s.semana)}</strong><span>${d == null ? 'de música en los últimos 7 días' : Math.abs(d) < 5 ? 'Más o menos como la semana pasada' : `Un ${Math.round(Math.abs(d))} % ${d > 0 ? 'más' : 'menos'} que la semana pasada`}</span></div>
      <div class="tres"><div><strong>${s.n}</strong><small>escuchas</small></div><div><strong>${s.racha}</strong><small>${s.racha === 1 ? 'día' : 'días'} de racha</small></div><div><strong>${horas(s.total)}</strong><small>en total</small></div></div>
      <h2>Tu semana</h2><div class="barras">${s.sem.map(([l, v], i) => `<div class="${i === 6 ? 'hoy' : ''}"><small>${v ? horas(v) : ''}</small><i style="height:${Math.max(4, v / mx * 100)}px"></i><b>${l}</b></div>`).join('')}</div>
      ${s.hora >= 0 ? `<h2>Tus horas</h2><p class="muted">${per} · sobre todo a las ${s.hora}:00</p><div class="hrs">${s.hs.map((v, i) => `<i class="${i === s.hora ? 'hoy' : ''}" style="height:${Math.max(4, v / hm * 54)}px"></i>`).join('')}</div><div class="ejes"><small>0 h</small><small>6 h</small><small>12 h</small><small>18 h</small><small>23 h</small></div>` : ''}
      <h2>Tus canciones top</h2>${t.html}${ar.length ? fRow('Tus artistas top', ar.map(a => `<button class="card round" data-ar="${esc(a.n)}">${cover(a.pic, a.n)}<b>${esc(a.n)}</b><small>${a.p} escuchas</small></button>`).join('')) : ''}${ls.length ? `<h2>Lo que más pones</h2>${ls.map(filaLista).join('')}` : ''}
      ${cu.length ? `<h2>Curiosidades</h2>${cu.map(([i, a, b]) => `<div class="set"><div class="cv ico">${ic(i)}</div><div><b>${a}</b><small>${esc(b)}</small></div></div>`).join('')}` : ''}<p class="muted small centro">Las escuchas cuentan a partir de 30 segundos y solo las ves tú.</p>`,
    bind: v => { bindCards(v); t.bind(v); } };
};

// ============================================================ configuración
let admin = { t: 0, d: null };
Pages.settings = async () => {
  CFG = surco.cfgGet();
  const y = surco.yo(), c = surco.srv(), e = await Promise.race([surco.espacio(), sleep(150).then(() => ({ canciones: LIB.items.filter(i => i.local).length, bytes: 0 }))]), hoy = new Date().toISOString().slice(0, 10);
  const adm = y && y.admin && c.base ? admin.d : null;
  // lo del administrador se pide aparte, para que la página salga al momento
  if (y && y.admin && c.base && Date.now() - admin.t > 4000) { admin.t = Date.now(); surco.pide('/api/admin/todo').then(d => { admin = { t: Date.now(), d }; if (router.cur.page === 'settings') router.render(true); }).catch(() => {}); }
  const via = c.via === 'túnel' ? 'Conectado por el túnel de reserva' : c.via === 'directa' ? 'Conectado directamente a casa' : 'Conectado';
  const hace = c.sinc ? new Date(c.sinc).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  return {
    html: `<h1>Configuración</h1>
      <div class="set">${avatar()}<div><b>${y ? esc(y.nombre) : 'Sin cuenta'}</b><small>${y ? (hace ? 'Listas al día: ' + hace : 'Tus listas se guardan en tu cuenta') : 'Tu música está solo en este móvil'}</small></div>
        ${y ? '<button class="pill" id="sSal">Salir</button>' : '<button class="pill fill" id="sEnt">Entrar</button>'}</div>
      <div class="set col"><div><b><i class="punto ${c.base ? 'ok' : ''}"></i>Servidor</b><small>${c.base ? via : c.hay ? 'No se puede conectar ahora. Lo descargado suena igual' : 'Todavía no está puesto en marcha'}</small></div><div class="dos">${c.hay ? '<button class="pill" id="sRec">Probar conexión</button>' : ''}<button class="pill ${c.base ? '' : 'fill'}" id="sDir">Cambiar servidor</button></div></div>
      <div class="set col"><div><b>Al guardar canciones</b><small>Descargadas suenan sin internet; sin descargar no ocupan espacio.</small></div><div class="seg"><button data-m="cloud" class="${CFG.saveMode !== 'download' ? 'on' : ''}">Sin descargar</button><button data-m="download" class="${CFG.saveMode === 'download' ? 'on' : ''}">Descargarlas</button></div></div>
      <div class="set col"><div><b>Calidad de las descargas</b><small>${['La original de YouTube · 1 MB por minuto', '0,7 MB por minuto', '0,5 MB por minuto'][CFG.calidad || 0]}</small></div><div class="seg">${['Alta', 'Normal', 'Ahorro'].map((t, i) => `<button data-cal="${i}" class="${(CFG.calidad || 0) === i ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      <button class="set inter ${CFG.ahorro ? '' : 'on'}" id="sPre"><span><b>Precargar canciones</b><small>Prepara las que ves en pantalla para que suenen al instante. Gasta más datos.</small></span><i></i></button>
      <div class="set"><div><b>Precargadas</b><small>${mb(surco.cacheBytes())} de 500 MB. Se renuevan solas.</small></div><button class="pill" id="sVac">Vaciar</button></div>
      <details class="set col"><summary><b>Velocidad</b><small>Lo que tardan en sonar las últimas</small></summary>${TIEMPOS.map(([a, m, t]) => `<div class="vel"><span>${esc(a)}</span><small>${m} · ${(t / 1000).toFixed(2).replace('.', ',')} s</small></div>`).join('') || '<small>Pon una canción y vuelve aquí.</small>'}</details>
      <div class="set col"><div><b>Música en este móvil</b><small>${e.canciones} canciones · ${mb(e.bytes)}. Si borras la app se pierden las descargas.</small></div><button class="pill" id="sFil">${ic('plus')} Añadir archivos</button></div>
      <div class="set col"><div><b>Tus listas en un archivo</b><small>Para traerlas del Surco de iPhone, Android o PC, o llevártelas. Impórtalo una sola vez para no duplicar escuchas.</small></div><div class="dos"><button class="pill" id="dImp">Importar</button><button class="pill" id="dExp">Exportar</button></div></div>
      ${y ? `<div class="set"><div><b>Contraseña</b></div><button class="pill" id="sCla">Cambiar</button></div>` : ''}
      ${adm ? `<h2>Administrar</h2><div class="set col"><div><b>Invitar a un amigo</b><small>Le llega un mensaje con los pasos y, al entrar, ya sois amigos.</small></div><button class="pill fill" id="aInv">Crear invitación</button></div>
        <div class="set col"><div><b>Cuentas (${adm.usuarios.length})</b></div>${adm.usuarios.map(u => `<div class="us"><span>${esc(u.nombre)}${u.admin ? ' · admin' : ''}<small>${u.visto ? 'Última vez: ' + new Date(u.visto).toLocaleDateString('es-ES') : 'Sin sesión abierta'}</small></span><button class="ibtn" data-us="${esc(u.id)}">${ic('more')}</button></div>`).join('')}</div>
        <div class="set col"><div><b>Copia de seguridad</b><small>Cuentas y listas de todos. Guárdala fuera del servidor, y no la compartas. En el servidor hay ${adm.audio.canciones} canciones preparadas (${mb(adm.audio.bytes)}).</small></div><button class="pill" id="aCop">Descargar copia</button></div>` : ''}
      <div class="muted small pie">Surco web ${surco.VERSION} · ${screen.width}×${screen.height} / ${innerWidth}×${innerHeight}</div>`,
    bind: v => {
      v.onclick = null;
      const cl = (id, f) => { const b = $('#' + id, v); if (b) b.onclick = f; };
      const dir = () => { ask('Servidor nuevo (el nombre de DuckDNS o la dirección)', '', async t => {
        const [u, cod] = t.replace(/\s+/g, '').split('#'); toast('Conectando…');
        try {
          let ok = await surco.setServidor(u);
          for (let k = 0; !ok && k < 2; k++) { toast('Sigo intentándolo…'); await sleep(2500); ok = await surco.conecta(); }   // el nombre tarda un poco en apuntar a la dirección nueva
          if (ok && cod && !surco.yo()) { surco.setInvitacion(cod); surco.setSolo(null); return location.reload(); }
          toast(ok ? 'Conectado al servidor nuevo' : 'Guardado, pero no responde. ¿Está encendido?');
        } catch (x) { toast(x.message); } router.render(true); }); };
      cl('sEnt', () => { surco.setSolo(null); location.reload(); });
      cl('sSal', () => confirmBox('¿Salir de tu cuenta?', 'Tus listas se quedan guardadas en ella.', 'Salir', async () => { audio.pause(); await surco.sal(); location.reload(); }));
      cl('sRec', async () => { if (!c.hay) return dir(); toast('Conectando…'); toast(await surco.conecta() ? 'Conectado' : 'No responde'); router.render(true); });
      cl('sDir', dir); cl('sFil', eligeMusica); cl('dImp', eligeDatos);
      cl('dExp', () => comparte(`Surco-datos-${hoy}.json`, surco.dataExport()));
      cl('sCla', () => modal(`<h3>Cambiar contraseña</h3><input class="f" id="c1" type="password" placeholder="La actual" autocomplete="current-password"><input class="f" id="c2" type="password" placeholder="La nueva (8 o más)" autocomplete="new-password"><div class="row2"><button class="pill" id="cNo">Cancelar</button><button class="pill fill" id="cOk">Cambiar</button></div>`, m => {
        $('#cNo', m).onclick = closeModal;
        $('#cOk', m).onclick = async () => { try { const viejo = $('#c1', m).value, nueva = $('#c2', m).value; await surco.pide('/api/clave', { vieja: viejo, nueva }); await surco.entra({ nombre: y.nombre, pass: nueva }); closeModal(); toast('Contraseña cambiada'); } catch (x) { toast(x.message); } };
      }));
      cl('aInv', invita);
      cl('aCop', async () => { try { const o = await surco.pide('/api/admin/copia', null, 60000); modal(`<h3>Copia lista</h3><div class="muted">Elige dónde guardarla.</div><div class="row2"><button class="pill fill" id="gC">Guardar</button></div>`, m => { $('#gC', m).onclick = () => { closeModal(); comparte(`surco-copia-${hoy}.json`, o); }; }); } catch (x) { toast(x.message); } });
      $$('[data-us]', v).forEach(b => b.onclick = ev => { const id = b.dataset.us; menu(ev, [
        { label: 'Ponerle otra contraseña', icon: 'edit', run: () => ask('Contraseña nueva para ' + id, '', async n => { try { await surco.pide('/api/admin/clave', { id, nueva: n }); toast('Cambiada: ya puede entrar con ella'); } catch (x) { toast(x.message); } }) },
        ...(id === y.nombre.toLowerCase() ? [] : [{ label: 'Borrar la cuenta', icon: 'trash', run: () => confirmBox('¿Borrar a ' + id + '?', 'Se borran su cuenta y sus listas del servidor. No se puede deshacer.', 'Borrar', async () => { try { await surco.pide('/api/admin/borrar', { id }); router.render(true); } catch (x) { toast(x.message); } }) }])]); });
      $$('[data-cal]', v).forEach(b => b.onclick = () => { surco.cfgSet({ calidad: +b.dataset.cal }); router.render(true); });
      cl('sPre', () => { surco.cfgSet({ ahorro: !CFG.ahorro }); router.render(true); });
      cl('sVac', async () => { await surco.cacheVacia(); Cal.hechas.clear(); router.render(true); });
      $$('[data-m]', v).forEach(b => b.onclick = () => { surco.cfgSet({ saveMode: b.dataset.m }); router.render(true); });
    },
  };
};
surco.on('conexion', () => { if (router.cur && router.cur.page === 'settings' && $('#modal').classList.contains('hidden')) router.render(true); });


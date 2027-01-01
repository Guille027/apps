// Surco web — páginas: Inicio, Buscar, Biblioteca, listas, el panel del perfil, estadísticas y ajustes.
'use strict';
const DIA = 864e5;
const plays = it => it.oida ? it.n : LIB.plays[it.id] || 0;
const ultima = it => it.oida ? it.t : LIB.recentT[it.id] || 0;
const orden = (a, f) => [...a].sort((x, y) => f(y) - f(x));
const cEscuchas = l => l.ids.reduce((s, i) => s + (LIB.plays[i] || 0), 0);
const cUltima = l => l.ids.reduce((s, i) => Math.max(s, LIB.recentT[i] || 0), 0);
const cSecs = its => its.reduce((s, i) => s + (i.secs || 0), 0);
const cadaDia = (k, n) => { let x = 0; for (const c of new Date().toDateString() + k) x = (x * 31 + c.charCodeAt(0)) >>> 0; return n ? x % n : x; };
/** Azar que no cambia en todo el día */
function dado(k) { let x = cadaDia(k); return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
const barajar = (a, az) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(az() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ============================================================ perfil: foto y panel lateral
const claveFoto = () => 'foto:' + (surco.yo() ? surco.yo().nombre.toLowerCase() : '');
const avatar = (cls = '') => { const f = surco.ls.get(claveFoto(), null); return f ? `<span class="ava ${cls}" style="background-image:url('${f}')"></span>` : `<span class="ava ${cls}">${Arte.cara(surco.yo()?.nombre || 'Surco')}</span>`; };
const hayAviso = () => avisos().some(a => !a.leido);
const boton = () => `<button class="bava" aria-label="Tu perfil y ajustes">${avatar()}</button>`;
const campana = () => { const n = avisos().filter(a => !a.leido).length; return `<button class="ib cam" data-go="avisos" aria-label="Avisos${n ? `, ${n} sin leer` : ''}">${ic('aviso')}${n ? `<em class="num">${n}</em>` : ''}</button>`; };
function pintaAvatar() { $$('.bava').forEach(b => { const n = document.createElement('div'); n.innerHTML = boton(); if (b.innerHTML !== n.firstChild.innerHTML) b.innerHTML = n.firstChild.innerHTML; }); $$('.cam').forEach(b => { const n = document.createElement('div'); n.innerHTML = campana(); b.innerHTML = n.firstChild.innerHTML; }); $('#navPto').classList.toggle('hidden', !(sinLeer() || Soc.tePiden.length)); }
document.addEventListener('click', e => { if (e.target.closest('.bava')) { e.stopPropagation(); abreLado(); } }, true);

const avisos = () => surco.ls.get('avisos', []);
function avisa(id, txt, page) { const l = avisos(); if (l.some(a => a.id === id)) return; surco.ls.set('avisos', [{ id, txt, page, t: Date.now() }, ...l].slice(0, 30)); pintaAvatar(); }
surco.on('dl:fallo', t => avisa('dl' + t, `No se pudo descargar «${t}»`, 'downloads'));

/** Lo que el DJ tiene hoy entre manos: dos de tus artistas, distintos cada día */
function djHoy() { const a = barajar(artistas(true).filter(x => x.n && x.n.length < 15).slice(0, 14), dado('djhoy')).slice(0, 2).map(x => esc(x.n)); return a.length > 1 ? `Hoy mezcla ${a[0]} con ${a[1]}` : 'Una voz presenta tus canciones'; }
function abreLado() {
  const y = surco.yo(), otras = surco.otras(), op = (i, t, p, x = '') => `<button class="op" data-ir="${p}">${ic(i)}<span class="txt">${t}</span>${x}</button>`;
  $('#lado').innerHTML = `<button class="quien" data-ir="perfil">${avatar('xl')}<span><b class="rotulo">${esc(y ? y.nombre : 'Sin cuenta')}</b><small>Ver perfil</small></span></button>
    ${op('reloj', 'Historial', 'recientes')}${JOBS.length ? op('down', 'Bajando ahora', 'downloads', `<em class="num">${JOBS.length}</em>`) : ''}${op('gear', 'Ajustes', 'settings')}
    <hr>${otras.map((c, i) => `<button class="op" data-cta="${i}"><span class="ava">${Arte.cara(c.nombre)}</span><span class="txt">${esc(c.nombre)}<small>Cambiar a esta cuenta</small></span></button>`).join('')}
    <button class="op" id="lMas">${ic(y ? 'mas-amigo' : 'persona')}<span class="txt">${y ? 'Añadir otra cuenta' : 'Entrar o crear cuenta'}${y ? '' : '<small>Para buscar, descargar y sincronizar</small>'}</span></button>`;
  if (LIB.items.some(plays)) { const [n, u] = horas(estadisticas().semana).split(/\s/); $('#lado .quien').insertAdjacentHTML('afterend', `<button class="semana" data-ir="stats"><small>En los últimos 7 días</small><b class="cifra">${n}<em>${u === 'h' ? (n === '1' ? 'hora' : 'horas') : 'minutos'}</em></b><span class="mas1">Ver estadísticas${ic('right')}</span></button>`); }
  const mios = LIB.items.some(plays) ? artistas().slice(0, 3) : []; if (mios.length > 2) $('#lado').insertAdjacentHTML('beforeend', `<div class="mios"><p class="rotulito"><span>Los que más suenan</span></p><div class="malla tres1">${mios.map(a => `<button class="ficha red" data-arL="${esc(a.n)}">${cover(CARAS[norm(a.n)] || a.cara, a.n)}<b>${esc(a.n)}</b></button>`).join('')}</div></div>`);
  $('#lado').classList.add('on'); $('#veloLado').classList.add('on');
  $('#lado').onclick = e => {
    const c = e.target.closest('[data-cta]'); if (c) { audio.pause(); return surco.cambiaCuenta(otras[+c.dataset.cta]); }
    if (e.target.closest('#lMas')) { audio.pause(); return surco.otraCuenta(); }
    const z = e.target.closest('[data-arL]'); if (z) { cierraLado(); return router.go('artistName', z.dataset.arl); }
    const b = e.target.closest('[data-ir]'); if (b) { cierraLado(); router.go(b.dataset.ir); }
  };
}
function cierraLado() { $('#lado').style.transform = ''; $('#lado').classList.remove('on'); $('#veloLado').classList.remove('on'); }
$('#veloLado').onclick = cierraLado;
(() => { let g = null; const l = $('#lado'); l.addEventListener('touchstart', e => { g = { x: e.touches[0].clientX, y: e.touches[0].clientY, d: 0, on: 0 }; }, { passive: true });
  l.addEventListener('touchmove', e => { if (!g) return; const d = e.touches[0].clientX - g.x, y = Math.abs(e.touches[0].clientY - g.y); if (!g.on) { if (y > 10) { g = null; return; } if (d > -10) return; g.on = 1; l.style.transition = 'none'; } e.preventDefault(); g.d = Math.min(0, d); l.style.transform = `translateX(${g.d}px)`; }, { passive: false });
  l.addEventListener('touchend', () => { l.style.transition = ''; if (g && g.on) { if (g.d < -70) cierraLado(); else l.style.transform = ''; } g = null; }); })();

Pages.perfil = () => {
  const y = surco.yo(), ar = artistas().filter(a => a.p > 0), ls = LIB.lists.filter(l => l.ids.length && !l.album), top = orden(LIB.items.filter(plays), plays).slice(0, 5), rows = top.map(it => ({ it }));
  return { campo: true, der: `<button class="ib" id="pAj" aria-label="Ajustes">${ic('gear')}</button>`, html: `<div class="campo lado"><button id="pFoto" aria-label="Cambiar la foto" class="foto">${avatar('gigante')}<span>${ic('camara')}</span></button><div><h1 class="largo">${esc(y ? y.nombre : 'Sin cuenta')}</h1><p class="datos">${nc(LIB.items.length)}, ${mil(LIB.lists.length)} listas y ${mil(ar.length)} artistas</p></div></div>
      ${top.length ? bloque('Lo que más pones', trackTable(rows, { puesto: true, play: i => play(top.map(qFromItem), i, 'Lo que más pones') }).html, { ir: 'stats' }) : ''}${ar.length ? bloque('Tus artistas', tira(ar.slice(0, 12).map(a => fichaArtista(a.n, a.cara)).join(''), 'chica')) : ''}${ls.length ? bloque('Tus listas', orden(ls, cEscuchas).slice(0, 6).map(filaLista).join(''), { ir: 'library' }) : ''}`,
    bind: v => { bindCards(v); buscaCaras(ar.slice(0, 12).map(a => a.n)); el('pAj', () => router.go('settings')); el('pFoto', () => eligeFoto(200, d => { surco.ls.set(claveFoto(), d); subeFoto(); pintaAvatar(); router.render(true); })); } };
};
/** Foto del carrete, recortada en cuadrado y pequeña */
function eligeFoto(n, ok) {
  const i = $('#fFoto'); i.value = '';
  i.onchange = () => {
    const f = i.files[0]; if (!f) return; const u = URL.createObjectURL(f), im = new Image();
    im.onload = () => { const l = Math.min(im.width, im.height), c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').drawImage(im, (im.width - l) / 2, (im.height - l) / 2, l, l, 0, 0, n, n); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.8)); };
    im.onerror = () => toast('Esa foto no se puede abrir'); im.src = u;
  };
  i.click();
}

// ============================================================ piezas
const deLista = l => l.album && l.ids.length ? deQuien(l) : `${l.junta ? 'Entre varios, ' : ''}${nc(l.ids.length)}`;
const ONDAS = '<span class="ondas"><i></i><i></i><i></i></span>', suenaDe = n => P.source === 'list:' + n;
const filaLista = l => `<button class="fila ${suenaDe(l.name) ? 'playing' : ''}" data-l="${esc(l.name)}">${suenaDe(l.name) ? lcv(l).replace(/<\/span>$/, ONDAS + '</span>') : lcv(l)}<span class="txt"><b>${esc(l.name)}</b><small>${deLista(l)}</small></span></button>`;
/** De quién es un disco: el artista que más sale en él */
const deQuien = l => { const m = new Map(); for (const i of itemsOf(l.ids)) { const a = Lyrics.cleanArtist(i.artist); if (a) m.set(a, (m.get(a) || 0) + 1); } const [a, n] = [...m].sort((x, y) => y[1] - x[1])[0] || []; return a && n >= l.ids.length / 2 ? a : 'Varios artistas'; };
const fichaLista = l => `<button class="ficha" data-l="${esc(l.name)}">${lcv(l)}<b>${esc(l.name)}</b><small>${l.album && l.ids.length ? esc(deQuien(l)) : nc(l.ids.length)}</small></button>`;
const fichaCancion = it => { const { t, a } = partes(it); return `<button class="ficha" data-it="${esc(it.id)}">${cover(it.cover, it.song)}<b>${esc(t)}</b><small>${esc(a || 'Desconocido')}</small></button>`; };
const fichaDisco = r => `<button class="ficha" data-al="${r.albumId}">${cover(r.cover || r.pic, r.album || r.name)}<b>${esc(r.album || r.name)}</b><small>${esc(r.name)}</small></button>`;
/** Interruptor de varias posiciones */
const seg = (k, ops, a) => `<div class="seg">${ops.map((t, i) => `<button data-${k}="${i}" class="${i === a ? 'on' : ''}" aria-pressed="${i === a}">${t}</button>`).join('')}</div>`;
/** Tus artistas, por lo que los escuchas */
function artistas(todo) {
  const G = todo ? artistas.g = artistas.g || {} : artistas, I = todo ? gusto() : LIB.items;
  const c = I.filter(i => i.cover).length + '/' + (todo ? Oidas.ver : 0); if (G.lib === LIB && G.i === I && G.c === c) return G.v;
  const m = new Map();
  for (const it of I) { const n = Lyrics.cleanArtist(it.artist), k = norm(n); if (k.length < 2) continue; const e = m.get(k) || { n, k, its: [], p: 0, pic: null }; e.its.push(it); e.p += plays(it); if (!e.pic && it.cover && !esYt(it.cover)) e.pic = it.cover; m.set(k, e); }
  G.lib = LIB; G.i = I; G.c = c; G.v = [...m.values()].sort((a, b) => b.p * 3 + b.its.length - a.p * 3 - a.its.length);
  for (const a of G.v) Object.defineProperty(a, 'cara', { get() { return CARAS[a.k] || a.pic; } }); return G.v;
}
// ---------- la estantería: cada lista o disco, un lomo. Al tocarlo sale de la fila y enseña la portada
const ABIERTO = {}, EST = {};
function colorLomo(l) {
  if (l.name === 'Favoritas' && !l.cover) return '--lc:#F2C4CE;--lt:#7A1E33';
  const a = deArte(l.cover); if (a || esSobre(l)) { const p = a ? Arte.PAL[a.pal % 12] : Arte.pal(l.name); return `--lc:${p[0]};--lt:${p[1]}`; }
  return null;
}
/** Un disco lleva el color de su portada, más claro o más oscuro según le toque: así no hay dos vecinos iguales */
function tonoLomo(nombre, t, claro) {
  if (!t) return '--lc:var(--s3);--lt:var(--t1)'; const c = (L, C) => `oklch(${L} ${(C * t.k).toFixed(3)} ${t.h})`;
  return [[c(0.44, 0.13), '#FBF1E4'], [c(0.6, 0.155), '#17100E'], [c(0.82, 0.115), c(0.24, 0.07)], [c(0.29, 0.075), c(0.86, 0.12)]].map(([x, y]) => `--lc:${x};--lt:${y}`)[claro ? 1 + Arte.num(nombre) % 2 : Arte.num(nombre) % 4];
}
const urlDe = l => l.cover && l.cover !== 'mosaico' && !deArte(l.cover) ? l.cover : portadaDe(l);
const deLibre = l => ({ k: l.name, n: l.name, s: l.album ? deQuien(l) : deLista(l), col: colorLomo(l), url: urlDe(l), pie: esSobre(l) ? Arte.sobre(l.name) : '', a: l.album ? deQuien(l) : '', cv: lcv(l), at: `data-l="${esc(l.name)}"`, rot: `<button class="txt una" data-abre="${esc(l.name)}"><b>${esc(l.name)}</b><small>${l.album ? esc(deQuien(l)) : deLista(l)}</small></button>`, pon: `data-suena="${esc(l.name)}"` });
const deDeezer = (x, sub) => ({ k: 'al' + x.id, n: x.title, s: sub, a: sub, url: x.cover_medium, cv: cover(x.cover_medium, x.title), at: `data-al="${x.id}"`, rot: `<button class="txt una" data-al="${x.id}"><b>${esc(x.title)}</b><small>${esc(sub)}</small></button>`, pon: `data-ponal="${x.id}"` });
/** El cuerpo más grande al que un título cabe entero en su lomo */
const midelo = (() => { const m = new Map(); let x = null; return (t, largo) => { const k = t + largo; if (m.has(k)) return m.get(k); x = x || document.createElement('canvas').getContext('2d'); x.font = '840 100px SurcoE'; const w = x.measureText(t).width / 100, s = Math.max(12, Math.min(22, Math.floor((largo - 22) / w * 2) / 2)); if (document.fonts.check('840 100px SurcoE')) m.set(k, s); return s; }; })();
const grueso = n => [40, 46, 38, 44][Arte.num(n) >>> 6 & 3];
const lomo = (i, on, extra = 0) => {
  const pie = i.pie || (i.url ? `<img src="${esc(i.url)}" alt="" loading="lazy">` : ''), L = pie ? 98 : 152, g = grueso(i.n) + (i.a ? 4 : 0) + extra;
  return `<button class="lomo ${on ? 'on' : ''} ${i.a ? 'dos2' : ''}" ${i.at} data-k="${esc(i.k)}"${i.col ? '' : ` data-url="${esc(i.url || '')}"`} aria-expanded="${on}" aria-label="${esc(i.n)}" style="${i.col || tonoLomo(i.n, Tinte.sabe(i.url))};--gr:${g.toFixed(1)}px">${pie ? `<span class="pie1">${pie}</span>` : ''}<span class="canto"><b style="font-size:${Math.min(i.a ? 19 : 22, midelo(i.n, L))}px">${esc(i.n)}</b>${i.a ? `<small>${esc(i.a)}</small>` : ''}</span>${i.cv}<span class="redondo peq" ${i.pon} role="button" aria-label="Reproducir ${esc(i.n)}">${ic('play')}</span></button>`;
};
function estante(k, its) {
  EST[k] = new Map(its.map(i => [i.k, i])); const ab = EST[k].get(ABIERTO[k]) || its[0];
  return `<div class="estante" data-est="${esc(k)}"><div class="balda">${its.map(i => lomo(i, i === ab)).join('')}</div><div class="rotB">${ab.rot}</div></div>`;
}
/** Varias baldas, una debajo de otra, como en un mueble: cada una se llena con lo que cabe */
function baldas(k, its) {
  const an = Math.min(innerWidth, 560) - 40, ls = [[]]; let x = 0; const ws = [];
  for (const i of its) { const g = grueso(i.n) + (i.a ? 4 : 0), w = !ls[ls.length - 1].length && ls.length === 1 ? 158 : g; if (x + w > an) { ws.push(x - 4); ls.push([i]); x = g + 4; } else { ls[ls.length - 1].push(i); x += w + 4; } } ws.push(x - 4);
  // las baldas llenas acaban justo en el margen; en la última, el que cierra se queda recostado
  return `<div class="mueble">${ls.map((l, n) => { const c = k + n; EST[c] = new Map(l.map(i => [i.k, i])); const ab = EST[c].get(ABIERTO[c]) || (n ? null : l[0]), ult = n === ls.length - 1, mas = ult ? 0 : Math.max(0, an - ws[n]) / Math.max(1, l.length - (n ? 0 : 1)); return `<div class="estante ${ult && l.length > 1 && an - ws[n] > 26 ? 'cojea' : ''}" data-est="${c}"><div class="balda">${l.map(i => lomo(i, i === ab, n || i !== l[0] ? mas : 0)).join('')}</div><div class="rotB">${ab ? ab.rot : ''}</div></div>`; }).join('')}</div>`;
}
function abreLomo(b) {
  toque(); const e = b.closest('.estante'), k = e.dataset.est, i = EST[k]?.get(b.dataset.k), c = b.parentElement; if (!i) return; ABIERTO[k] = i.k;
  for (const y of $$('.lomo.on', e.closest('.mueble') || e)) { const z = y.closest('.estante'); if (z !== e) { delete ABIERTO[z.dataset.est]; $('.rotB', z).innerHTML = ''; } y.classList.remove('on'); y.setAttribute('aria-expanded', 'false'); }
  b.classList.add('on'); b.setAttribute('aria-expanded', 'true'); $('.rotB', e).innerHTML = i.rot;
  const n = [...c.children].slice(0, [...c.children].indexOf(b)).reduce((s, x) => s + parseFloat(x.style.getPropertyValue('--gr')) + 4, 0); c.scrollTo({ left: Math.max(0, n + 100 - c.clientWidth / 2), behavior: quieto.matches ? 'auto' : 'smooth' });
}
/** Los colores que aún no se conocen se miran según se ven */
function tineLomos(v) {
  const f = b => { if (!b.dataset.url || !b.style.getPropertyValue('--lc').startsWith('var')) return; Tinte.deUrl(b.dataset.url).then(t => { if (t) { const [x, y] = tonoLomo(b.getAttribute('aria-label'), t, b.dataset.claro).split(';').map(z => z.split(/:(.*)/)[1]); b.style.setProperty('--lc', x); b.style.setProperty('--lt', y); } }); };
  const es = $$('.lomo[data-url], .lomoD[data-url]', v); if (!es.length) return; if (!window.IntersectionObserver) return es.forEach(f);
  const o = new IntersectionObserver(x => x.forEach(i => { if (i.isIntersecting) { o.unobserve(i.target); f(i.target); } }), { root: $('#view'), rootMargin: '200px' }); es.forEach(e => o.observe(e));
}
/** Reproducir un disco de internet sin entrar en él */
async function ponAlbum(id) { const al = await dz(`album/${id}`), s = (al?.tracks?.data || []).map(x => ({ ...dzSong(x), cover: al.cover_medium, albumId: id })); if (s.length) play(s.map(qFromSong), 0, al.title, 'album:' + id); else toast('No se ha podido cargar el disco'); }

/** Lo que se toca en cualquier página: listas, discos, artistas, canciones sueltas… */
function bindCards(v) {
  let tl = 0;
  v.ontouchstart = e => { const l = e.target.closest('[data-l]'); clearTimeout(tl); if (l) tl = setTimeout(() => { largo = Date.now(); toque(); listMenu(e, l.dataset.l); }, 480); };
  v.ontouchmove = v.ontouchend = () => clearTimeout(tl);
  v.onclick = e => {
    if (Date.now() - largo < 700 || e.target.closest('.tr[data-i]')) return;
    const lm = e.target.closest('.lomo'); if (lm && !lm.classList.contains('on')) return abreLomo(lm);
    const d = (k, f) => { const x = e.target.closest(`[data-${k}]`); if (x) { f(x.dataset[k], x); return true; } };
    d('invita', () => anadeAlguien()) || d('suena', n => { toque(); P.source === 'list:' + n && P.cur ? toggle() : playList(n); }) || d('ponal', id => { toque(); P.source === 'album:' + id && P.cur ? toggle() : ponAlbum(+id); }) || d('abre', n => router.go('list', n)) || d('ya', k => ({ nov: () => { const s = novOrden()?.s || []; play(s.map(qFromSong), 0, 'Novedades del viernes', 'novedades'); } })[k]?.()) || d('go', p => router.go(p)) || d('mix', n => router.go('mix', n === 'semanal' ? n : +n)) || d('l', n => router.go('list', n)) || d('carpeta', n => router.go('carpeta', n)) || d('ar', n => router.go('artistName', n)) || d('al', n => router.go('album', +n)) || d('am', n => router.go('amigo', n))
      || d('it', (id, x) => { const ids = $$('[data-it]', x.parentElement).map(y => y.dataset.it), t = x.closest('.bl')?.querySelector('h2')?.textContent; play(itemsOf(ids).map(qFromItem), ids.indexOf(id), t || 'Inicio'); });
  };
}

// ============================================================ Inicio
const saludo = h => h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
Pages.home = () => {
  const h = new Date().getHours(), cab = `<div class="barra">${boton()}<h1>${saludo(h)}</h1>${campana()}</div>`;
  if (!gusto().length) setTimeout(() => Oidas.junta(), 800);   // puede que en otro aparato, o de antes, sí haya algo
  if (!gusto().length) return { html: cab + vacio('empieza', 'Pon el primer disco', surco.local || surco.srv().hay ? 'Busca una canción y guárdala, o tráete lo que ya escuchas en Spotify.' : 'Trae las canciones que tengas en el iPhone o tus listas de otro Surco.', `<button class="bt pri" data-go="${surco.local || surco.srv().hay ? 'search' : 'library'}" ${surco.srv().hay ? '' : 'id="eFiles"'}>${surco.srv().hay ? 'Buscar música' : 'Añadir archivos'}</button><button class="bt sec" data-go="spotifyTodo">Traer de Spotify</button><button class="lnk" id="eImp">Importar datos de otro Surco</button>`),
    bind: v => { bindCards(v); el('eImp', e => { e.stopPropagation(); eligeDatos(); }); el('eFiles', e => { e.stopPropagation(); eligeMusica(); }); } };
  const con = LIB.lists.filter(l => l.ids.length), porUso = orden(con, l => (P.source === 'list:' + l.name ? 9e15 : 0) + (cUltima(l) || l.c || 0)), mx = mixes(), ahora = Date.now();
  const fav = listOf('Favoritas'), amano = porUso.slice(0, 14); if (fav?.ids.length && !amano.includes(fav)) amano.splice(3, 0, fav);
  // si lo primero de la estantería es naranja, el DJ se pone de mostaza: dos bloques iguales seguidos no
  const deNaranja = /#E9512E|#EE5530/i.test(amano[0] ? colorLomo(amano[0]) || '' : '');
  let x = cab + `<button class="djf ${deNaranja ? 'mostaza' : ''}" id="hDj"><b class="rotulo">Modo DJ</b><small>${djHoy()}</small><svg class="gato" viewBox="14 8 116 96" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${Arte.gato}</svg><span class="redondo">${ic('play')}</span></button>${amano.length > 2 ? bloque('Lo último que has puesto', tira(amano.map(fichaLista).join(''), 'chica'), { ir: 'library' }) : amano.map(filaLista).join('')}`;
  const vivos = Soc.amigos.filter(a => a.ult?.[0]).slice(0, 12); if (vivos.length) x += bloque('Tus amigos', tira(orden(vivos, a => (a.suena ? 1e15 : 0) + a.ult[0].t).map(vivo).join('') + hueco(), 'vivos'), { ir: 'amigos' });
  const fus = Juntos.fus.filter(f => f.canciones.length);
  const sem = Semanal.hay(), nov = novOrden(); if (mx.length || fus.length || sem || nov?.s.length) x += bloque(sem || nov?.s.length ? 'Hecho para ti' : 'Mixes de hoy', tira((sem ? Semanal.ficha() : '') + (nov?.s.length ? fichaRadar(nov.s) : '') + fus.map(fichaFusion).join('') + mx.map(m => { const p = Arte.PAL[arteMix(m).pal]; return `<button class="ficha" data-mix="${m.n}" aria-label="${esc(m.nom)}"><span class="papel" style="background:${p[0]};color:${p[1]}">${mixTile(m)}<b>${esc(m.quien)}</b></span><small class="dos">${esc(m.corto)}</small></button>`; }).join('')));
  const pun = i => plays(i) * Math.pow(0.5, (ahora - ultima(i)) / (30 * DIA)), top = orden(fondo().filter(i => plays(i) >= 2), pun).slice(0, 5), qi = r => qDe(deGusto(r));
  if (top.length > 2) { const rows = top.map(deGusto); const n1 = partes(top[0]); x += bloque('Tus más escuchadas', `<div class="uno"><button class="uno1" id="hUno"><b class="cifra">1</b>${cover(hd(top[0].cover), top[0].song)}<span class="txt"><b class="rotulo">${esc(n1.t)}</b><small>${esc(n1.a)}</small></span></button><button class="ib" id="hUnoM" aria-label="Más opciones">${ic('more')}</button></div>` + trackTable(rows.slice(1), { puesto: true, desde: 2, play: i => play(top.map(qi), i + 1, 'Tus más escuchadas') }).html, LIB.items.length ? { ir: 'stats' } : {}); }
  const des = surco.ls.get('descubre', null); if (des?.items.length) x += bloque('Discos por descubrir', tira(des.items.slice(0, 10).map(fichaDisco).join(''), 'media'), { ir: 'descubrir' });
  const rec = sugiere(con, h); if (rec) x += `<section class="bl"><div class="banda tinte espejo" data-abre="${esc(rec.l.name)}" data-tlista="${esc(rec.l.name)}"><span class="conBoton">${conDisco(lcv(rec.l))}<button class="redondo peq" data-suena="${esc(rec.l.name)}" aria-label="Reproducir ${esc(rec.l.name)}">${ic('play')}</button></span><button class="txt"><small style="margin:0 0 6px">${rec.t}</small><b class="rotulo">${esc(rec.l.name)}</b><small>${esc(rec.s)}</small></button></div></section>`;
  const mias = porUso.filter(l => !l.album && l !== fav).slice(6, 16); if (mias.length > 2) x += bloque('Más de tus listas', tira(mias.map(fichaLista).join('')), { ir: 'library' });
  const olv = barajar(orden(LIB.items.filter(i => plays(i) >= 2 && gusta(i) && ahora - ultima(i) > 21 * DIA), plays).slice(0, 15), dado('olv')).slice(0, 8); if (olv.length > 2) x += bloque('Hace tiempo que no suenan', tira(olv.map(fichaCancion).join(''), 'chica'));
  if (LIB.items.length < 12) { const oi = gusto().filter(i => i.oida && !i.r && !top.includes(i)).slice(0, 6); if (oi.length) x += bloque('Lo último que has oído', trackTable(oi.map(deGusto), { play: i => play(oi.map(qi), i, 'Lo último que has oído') }).html); }
  if (!LIB.items.length) x += '<div style="padding:4px 20px 28px"><button class="bt sec" data-go="spotifyTodo">Traer de Spotify</button></div>';
  const nue = orden(LIB.items, i => i.added).slice(0, 4), nr = nue.map(it => ({ it })); if (nr.length) x += bloque('Recién añadidas', trackTable(nr, { play: i => play(orden(LIB.items, i => i.added).slice(0, 100).map(qFromItem), i, 'Recién añadidas') }).html, { ir: 'all' });
  setTimeout(async () => { await Oidas.junta(); await Semanal.haz(); await novedades().catch(() => {}); descubre(); }, 1500);   // de uno en uno: Deezer corta si se le pide mucho a la vez
  return { html: x, bind: v => { bindCards(v); tineBandas(v); tineLomos(v); el('hUnoM', e => songMenu(e, deGusto(top[0]), {})); el('hUno', () => { toque(); play(top.map(qi), 0, 'Tus más escuchadas'); }); el('hDj', e => { e.stopPropagation(); DJ.empieza(); }); } };
};
/** Una lista para ahora mismo: la que sueles poner a esta hora o una que tienes olvidada */
function sugiere(ls, h) {
  if (!ls.length) return null; const H = surco.historial().t, ahora = Date.now(); let best = null, bv = 0;
  for (const l of ls) { let v = 0; for (const i of l.ids) { const a = H[i]; if (a) v += a[4][(h + 23) % 24] + 2 * a[4][h] + a[4][(h + 1) % 24]; } v /= Math.sqrt(l.ids.length); if (v > bv) { bv = v; best = l; } }
  const old = orden(ls.filter(l => cEscuchas(l) >= 3 && ahora - cUltima(l) >= 14 * DIA), cEscuchas)[0];
  if (old && (!best || cadaDia('s', 2))) return { l: old, t: 'Hace mucho que no la pones', s: 'La última vez fue el ' + new Date(cUltima(old)).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) };
  if (best) return { l: best, t: h < 6 ? 'Para esta madrugada' : h < 13 ? 'Para esta mañana' : h < 21 ? 'Para esta tarde' : 'Para esta noche', s: 'Es la que más sueles poner a estas horas' };
  return null;
}

/** Cada banda lleva el color de su disco */
function tineBandas(v) { for (const b of $$('[data-pal]', v)) Tinte.pon(b, tinteContra(Arte.PAL[+b.dataset.pal])); for (const b of $$('[data-tinte]', v)) tinteDe(b.dataset.tinte).then(t => t && Tinte.pon(b, t)); for (const b of $$('[data-tlista]', v)) { const l = listOf(b.dataset.tlista); if (l) tinteLista(l).then(t => t && Tinte.pon(b, t)); } }

// ============================================================ Mixes de cada día: 15 tuyas + 15 nuevas parecidas
function mixes() {
  const hoy = new Date().toDateString(), I = fondo(), solo = LIB.items.length < 30, cn = LIB.items.length + '-' + surco.noGustan().size + (solo ? '+' + Math.floor((I.length - LIB.items.length) / 6) : '');
  if (mixes.k === hoy && mixes.n === cn) return mixes.v;
  const az = dado('mix'), usados = new Set(), out = [];
  if (I.length >= 12) for (const a of artistas(solo).slice(0, 14)) {
    if (out.length >= 6) break; if (usados.has(a.k)) continue;
    const mios = new Set(a.its.map(i => i.id)), cerca = new Map();
    for (const l of LIB.lists) { const c = l.ids.filter(i => mios.has(i)).length; if (c) for (const i of l.ids) if (!mios.has(i)) cerca.set(i, (cerca.get(i) || 0) + c / l.ids.length); }
    const otras = [...cerca.entries()].sort((p, q) => q[1] - p[1]).slice(0, 50).map(e => BY.get(e[0])).filter(Boolean);
    const its = barajar([...barajar(a.its.filter(gusta), az).slice(0, 7), ...barajar(otras.filter(gusta), az).slice(0, 8)], az); if (its.length < (solo ? 3 : 6)) continue;
    const de = [...new Set([a.n, ...its.map(i => Lyrics.cleanArtist(i.artist)).filter(Boolean)])].slice(0, 4); de.slice(0, 2).forEach(n => usados.add(norm(n)));
    out.push({ n: out.length, nom: 'Mix de ' + a.n, quien: a.n, de: de.length < 2 ? 'Con artistas parecidos' : 'Con ' + de.slice(1).join(', ').replace(/, ([^,]*)$/, ' y $1'), corto: de.length < 2 ? 'Con artistas parecidos' : 'Con ' + de.slice(1, 3).join(de.length > 3 ? ', ' : ' y ') + (de.length > 3 ? ' y más' : ''), its, sem: a.k + cadaDia('funda' + a.k) });
  }
  mixes.k = hoy; mixes.n = cn; return mixes.v = out;
}
const arteMix = m => ({ pal: (Arte.num('mixes' + new Date().toDateString()) + m.n * 5) % 12, fig: (Arte.num('f' + new Date().toDateString()) + m.n * 3) % 10 });
const mixTile = m => `<span class="cv">${Arte.svg(m.sem, arteMix(m))}</span>`;
async function nuevasMix(m) {
  const hoy = new Date().toDateString(); let g = surco.ls.get('mixnuevas', null) || {}; if (g.dia !== hoy) g = { dia: hoy, m: {} };
  if (g.m[m.n]) return g.m[m.n];
  const tengo = new Set(gusto().map(i => norm(i.song))), mis = new Set(artistas(true).map(a => a.k)), az = dado('nm' + m.n), cnt = new Map();
  for (const it of m.its) { const n = Lyrics.cleanArtist(it.artist); if (norm(n)) cnt.set(n, (cnt.get(n) || 0) + 1 + plays(it)); }
  const rel = [];
  for (const [n] of [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 4)) { const id = await Similar.artistId(n, ''); if (id) for (const a of (await dz(`artist/${id}/related?limit=12`))?.data || []) if (!mis.has(norm(a.name)) && !rel.some(r => r.id === a.id)) rel.push(a); }
  const out = [];
  for (const a of barajar(rel, az).slice(0, 15)) { const t = ((await dz(`artist/${a.id}/top?limit=8`))?.data || []).map(dzSong).find(s => !tengo.has(norm(s.song)) && gusta(s)); if (t) { tengo.add(norm(t.song)); out.push(t); } }
  if (out.length) { g = surco.ls.get('mixnuevas', null) || {}; if (g.dia !== hoy) g = { dia: hoy, m: {} }; g.m[m.n] = out; surco.ls.set('mixnuevas', g); }
  return out;
}
/** La página de una lista que hace Surco cada semana: el descubrimiento del lunes y el radar del viernes */
function hechaParaTi({ nom, src, l, p, art, dia, datos, espera }) {
  const rows = l.map(s => { const y = mia(s); return y ? { it: y } : { s }; }), qs = () => rows.map(qDe);
  const guarda = () => ask('Guardar como lista', nom + ' del ' + dia.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }), async x => { const n = await surco.listCreate(x); for (const r of rows) r.it ? await surco.listAdd(n, [r.it.id]) : surco.cloudAdd(r.s, n); await reload(); router.go('list', n); }, { si: 'Guardar' });
  return { campo: true, tinte: Promise.resolve(tinteContra(p)), der: l.length ? `<button class="ib" id="aMas" aria-label="Más opciones">${ic('more')}</button>` : '', html: `${partida({ t: nom, pal: p, art, datos, acc: l.length ? mandos([['aSave', 'guardar', 'Guardar como lista']]) : '' })}${l.length ? trackTable(rows, { play: i => play(qs(), i, nom, src) }).html : `<p class="apagado" id="semE" style="padding:28px 20px">${espera}</p>`}`,
    bind: v => { bindCards(v); if (!l.length) return; bindMandos(qs, nom, src); el('aSave', guarda);
      el('aMas', e => menu(e, [{ label: 'Guardar como lista', icon: 'guardar', run: guarda }, { label: 'Añadir a la cola', icon: 'cola', run: () => { addCola(qs()); toast('Añadido a la cola'); } }, { label: 'Enviar a un amigo', icon: 'avion', run: () => eligeAmigo(a => mandaSueltas(a, nom, rows.map(r => r.it || r.s))) }], { cv: art, t: nom, s: nc(rows.length) })); } };
}
/** Pide varias cosas a la vez, de cuatro en cuatro; lo que falle queda en null */
const cada = async (l, f, n = 4) => { const o = Array(l.length); let k = 0; await Promise.all(Array.from({ length: n }, async () => { while (k < l.length) { const i = k++; try { o[i] = await f(l[i], i); } catch { o[i] = null; } } })); return o; };
// ============================================================ Descubrimiento semanal: treinta que no has oído, nuevas cada lunes
/** La lista de esta semana, la haya hecho este aparato u otro tuyo: así en todos sale la misma */
const deSemana = (k, vale) => { const r = surco.ls.get('rehaz', 0); return surco.semanaDe(k, x => vale(x) && x.ts > r); };
const radarDe = () => deSemana('novedades', x => x.w === iso(enViernes())) || surco.semanaDe('novedades');
/** Se hizo cuando casi no te conocía y ya hay bastante más de donde tirar: toca rehacerla sin esperar a la semana que viene */
const crecio = g => g.n != null && g.n < 40 && gusto().length >= Math.max(g.n + 8, g.n * 1.5);
const Semanal = {
  N: 30, va: null, NO: /\b(live|en vivo|en directo|directo|remix|rmx|mix|karaoke|instrumental|acoustic|acustic[oa]|demo|sped up|slowed|version|edit|cover|mash ?up|tribute|intro|interlude|skit)\b/,
  /** En directo, remezclada, acústica…: lo dice lo que va entre paréntesis o tras un guion */
  rara(t) { return this.NO.test(norm((String(t || '').match(/[([].*$|\s-\s.*$/) || [''])[0])); },
  lunes() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; },
  id() { const d = this.lunes(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); },
  get g() { return deSemana('semanal', x => x.sem === this.id()) || { ...surco.semanaDe('semanal'), sem: null }; },
  /** Las de esta semana, o [] si aún no están */
  ya() { const g = this.g; return g.sem === this.id() ? g.s.filter(gusta) : []; },
  hay() { return artistas(true).length >= 3 && (this.ya().length > 0 || navigator.onLine !== false); },
  arte() { const p = Arte.num('semanal' + this.id()); return { pal: p % 12, fig: [0, 3, 7, 9, 1, 6][(p >>> 8) % 6] }; },
  tile() { return `<span class="cv">${Arte.svg('semanal' + this.id(), this.arte())}</span>`; },
  ficha() { const p = Arte.PAL[this.arte().pal], s = this.ya(); return `<button class="ficha" data-mix="semanal" aria-label="Descubrimiento semanal"><span class="papel" style="background:${p[0]};color:${p[1]}">${this.tile()}<b class="semT">Descubrimiento semanal</b></span><small class="dos">${s.length || 30} canciones que no has oído</small></button>`; },
  haz() { return this.va = this.va || this.busca().catch(() => []).finally(() => { this.va = null; }); },
  async busca() {
    const g = this.g, sem = this.id(); if (g.sem === sem && g.s.length >= 10 && !crecio(g)) return this.ya(); if (artistas(true).length < 3 || navigator.onLine === false) return [];
    // la misma semana sale lo mismo en todos tus aparatos
    let x = Arte.num(sem + (surco.yo()?.nombre || '')); const az = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
    const as = artistas(true), mios = new Set(as.map(a => a.k)), hoy = this.lunes().getTime(), peso = a => a.its.reduce((s, i) => s + plays(i) * Math.pow(0.5, Math.max(0, hoy - ultima(i)) / (45 * DIA)), 0) * 3 + Math.sqrt(a.its.length);
    const oidas = new Set([...gusto().map(Oidas.k), ...Oidas.v, ...(g.antes || []), ...(g.s || []).map(Oidas.k)]), titulos = new Set(gusto().map(i => norm(i.song)));
    // de quién se parte: ocho de los que más pones últimamente, distintos cada semana
    const sems = orden(as, peso).slice(0, 24).map((a, i) => [a, Math.pow(az(), 1 / (24 - i))]).sort((p, q) => q[1] - p[1]).slice(0, 8).map(p => p[0]);
    const ids = await cada(sems, a => Similar.artistId(a.n, a.its[0]?.song || '')), rel = await cada(ids, id => id ? dz(`artist/${id}/related?limit=20`) : null);
    // quién se parece a varios de los tuyos va por delante
    const cand = new Map(); rel.forEach((r, i) => (r?.data || []).forEach((a, j) => { const k = norm(a.name); if (mios.has(k) || ids.includes(a.id)) return; const e = cand.get(a.id) || { id: a.id, n: a.name, v: 0, por: sems[i].n }; e.v += 1 - j / 30; cand.set(a.id, e); }));
    const nuevos = orden([...cand.values()], a => a.v * (0.6 + az() * 0.8)).slice(0, this.N + 12);
    const vale = s => s.song && gusta(s) && !oidas.has(Oidas.k(s)) && !titulos.has(norm(s.song)) && s.secs > 75 && s.secs < 600;
    const una = (l, hasta) => { const v = l.filter(vale).slice(0, hasta); return v[Math.floor(az() * v.length)]; }, tops = async (l, n) => (await cada(l, id => id ? dz(`artist/${id}/top?limit=${n}`) : null)).map(r => (r?.data || []).filter(o => !this.rara(o.title)).map(dzSong));
    const out = [], mete = s => { if (!s || out.some(o => norm(o.artist) === norm(s.artist) || norm(o.song) === norm(s.song))) return; out.push(s); };
    // unas pocas son de artistas que ya te gustan, pero que nunca has puesto
    const suyas = (await tops(ids, 40)).map(l => una(l.filter((_, i) => i > 1), 12)).filter(Boolean).slice(0, 6), deNuevos = await tops(nuevos.map(a => a.id), 10);
    deNuevos.forEach((l, i) => { const s = una(l.filter(s => norm(s.artist) === norm(nuevos[i].n)), 4); if (s) s.por = nuevos[i].por; if (out.length < this.N - suyas.length) mete(s); });
    suyas.forEach((s, i) => { if (s) { const n = out.length; mete(s); if (out.length > n) out.splice(Math.min(n, 4 + i * 5), 0, out.pop()); } });
    if (out.length < 10) return out;
    surco.semanaPon('semanal', { sem, n: gusto().length, s: out, antes: [...(g.antes || []), ...(g.s || []).map(Oidas.k)].slice(-300) });
    if (router.cur.page === 'home' || (router.cur.page === 'mix' && router.cur.arg === 'semanal')) router.render(true);
    return out;
  },
  pagina() {
    const l = this.ya(), dentro = () => router.cur.page === 'mix' && router.cur.arg === 'semanal';
    if (!l.length) this.haz().then(o => { if (o.length < 10 && dentro()) { const e = $('#semE'); if (e) e.textContent = navigator.onLine === false ? 'Sin conexión. Prueba luego.' : 'Aún no te conozco lo suficiente. Escucha canciones de unos cuantos artistas y vuelve.'; } });
    return hechaParaTi({ nom: 'Descubrimiento semanal', src: 'mix:semanal', l, p: Arte.PAL[this.arte().pal], art: this.tile(), dia: this.lunes(), datos: l.length ? `${l.length} canciones que no has oído, por lo que sueles poner. Cambia cada lunes.` : 'Cambia cada lunes.', espera: 'Buscando canciones para ti…' });
  },
};
Pages.mix = n => {
  if (n === 'semanal') return Semanal.pagina();
  const m = mixes()[n]; if (!m) return { html: vacio('mix', 'Este mix ya ha cambiado', 'Cada día salen mixes nuevos en Inicio.') };
  const g = surco.ls.get('mixnuevas', null) || {}, nue = ((g.dia === new Date().toDateString() && g.m[n]) || []).filter(gusta), rows = [], its = m.its.map(i => i.oida ? mia(i) || i : BY.get(i.id)).filter(Boolean);
  for (let i = 0; i < Math.max(its.length, nue.length); i++) { if (its[i]) rows.push(deGusto(its[i])); if (nue[i]) { const ya = mia(nue[i]); rows.push(ya ? { it: ya } : { s: nue[i], nueva: true }); } }
  const qs = () => rows.map(qDe), src = 'mix:' + n;
  if (!nue.length) nuevasMix(m).then(o => { if (o.length && router.cur.page === 'mix' && router.cur.arg === n) router.render(true); });
  const guarda = () => ask('Guardar como lista', m.nom, async x => { const l = await surco.listCreate(x); for (const r of rows) r.it ? await surco.listAdd(l, [r.it.id]) : surco.cloudAdd(r.s, l); await reload(); router.go('list', l); }, { si: 'Guardar' });
  return { campo: true, tinte: Promise.resolve(tinteContra(Arte.PAL[arteMix(m).pal])), der: `<button class="ib" id="aMas" aria-label="Más opciones">${ic('more')}</button>`, html: `${partida({ t: m.quien, pal: Arte.PAL[arteMix(m).pal], antes: '<small class="sobreT">Mix de</small>', art: mixTile(m), datos: `${esc(m.de)}${nue.length ? `, y ${nue.length} nuevas para ti` : ''}. Cambia cada día.`, acc: mandos([['aSave', 'guardar', 'Guardar como lista']]) })}${trackTable(rows, { play: i => play(qs(), i, m.nom, src) }).html}`,
    bind: v => { bindCards(v); bindMandos(qs, m.nom, src); el('aSave', guarda);
      el('aMas', e => menu(e, [{ label: 'Guardar como lista', icon: 'guardar', run: guarda }, { label: 'Añadir a la cola', icon: 'cola', run: () => { addCola(qs()); toast('Mix añadido a la cola'); } }, { label: 'Enviar a un amigo', icon: 'avion', run: () => eligeAmigo(a => mandaSueltas(a, m.nom, rows.map(r => r.it || r.s))) }], { cv: mixTile(m), t: m.nom, s: nc(rows.length) })); } };
};

// ============================================================ una lista
const Sel = { on: false, ids: new Set() };
let busca = { n: null, t: '', on: false };
function cierraSel() { if (!Sel.on) return; Sel.on = false; Sel.ids.clear(); $('#selBar').classList.add('hidden'); }
function pintaSel(its, name) {
  const b = $('#selBar'), n = Sel.ids.size, sel = () => its.filter(i => Sel.ids.has(i.id)), fin = () => { cierraSel(); reload(); }, nube = sel().filter(i => i.cloud);
  const ac = (id, i, t, r) => `<button data-s="${id}" class="${r ? 'rojo' : ''}">${ic(i)}${t}</button>`;
  b.classList.remove('hidden');
  b.innerHTML = `<div class="scab"><button data-s="no">Cancelar</button><b>${n ? nc(n) : 'Elige canciones'}</b><button data-s="todas">${n === its.length ? 'Ninguna' : 'Todas'}</button></div><div class="sac ${n ? '' : 'no'}">${ac('mas', 'plus', 'Añadir')}${ac('cola', 'cola', 'A la cola')}${name ? ac('quitar', 'x', 'Quitar') : ''}${nube.length ? ac('bajar', 'down', 'Descargar') : ''}${ac('borrar', 'trash', 'Borrar', 1)}</div>`;
  b.onclick = e => {
    const x = e.target.closest('[data-s]'); if (!x) return; const k = x.dataset.s, s = sel(), ids = s.map(i => i.id);
    if (k === 'no') { cierraSel(); return router.render(true); }
    if (k === 'todas') { Sel.ids = n === its.length ? new Set() : new Set(its.map(i => i.id)); return router.render(true); }
    if (!n) return;
    if (k === 'mas') menu(e, [{ label: 'Añadir a otra lista', icon: 'plus', run: () => pickList(`Añadir ${nc(n)}`, async l => { await surco.listAdd(l, ids); toast(`${nc(n)} en ${l}`); fin(); }) }, name && { label: 'Mover a otra lista', nota: `Se quitan de ${name}`, icon: 'folder', run: () => pickList(`Mover ${nc(n)}`, async l => { if (l === name) return; await surco.listAdd(l, ids); surco.listSet(name, { ids: listOf(name).ids.filter(i => !ids.includes(i)) }); toast(`Movidas a ${l}`); fin(); }) }], nc(n));
    if (k === 'cola') { addCola(s.map(qFromItem)); toast(nc(n) + ' a la cola'); fin(); }
    if (k === 'quitar') { const antes = [...listOf(name).ids]; surco.listSet(name, { ids: antes.filter(i => !ids.includes(i)) }); toast(`Quitadas de ${name}`, () => { surco.listSet(name, { ids: antes }); reload(); }); fin(); }
    if (k === 'bajar') { nube.forEach(downloadCloud); toast('Descargando ' + nc(nube.length)); fin(); }
    if (k === 'borrar') confirmBox(`¿Borrar ${nc(n)}?`, 'Se quitan de todas tus listas y se borran sus descargas.', 'Borrar', async () => { for (const i of ids) await surco.songDelete(i); fin(); });
  };
}
/** Página de canciones de tu biblioteca, con buscador y selección */
function paginaCanciones({ clave, its, cab, extras = '', label, src, name, pie = '', bind, tinte, campo, der = '', nada, antes = '', ctx: mas = {} }) {
  if (busca.n !== clave) busca = { n: clave, t: '', on: false };
  const ctx = { list: name, play: i => play(vis().map(qFromItem), i, label, src), sel: Sel.on ? Sel.ids : null, ...mas,
    elige: (it, f) => { toque(); Sel.ids.has(it.id) ? Sel.ids.delete(it.id) : Sel.ids.add(it.id); f.classList.toggle('si', Sel.ids.has(it.id)); pintaSel(its, name); },
    onLong: it => { Sel.on = true; Sel.ids = new Set([it.id]); router.render(true); } };
  const vis = () => { const q = norm(busca.t); return q ? its.filter(i => norm(i.song + ' ' + i.artist).includes(q)) : its; };
  const tabla = () => { const l = vis(); return l.length ? trackTable(l.map(it => ({ it, quien: mas.quien ? mas.quien(it) : '' })), ctx).html : its.length ? `<p class="nota centro" style="padding:28px 0">Aquí no hay nada con «${esc(busca.t)}».</p>` : nada || vacio(clave, 'Aún no hay canciones', 'Búscalas y guárdalas aquí, o añade de las que ya tienes.'); };
  const n0 = ttN;
  return { campo, tinte, der: (its.length ? `<button class="ib" id="bFil" aria-label="Buscar aquí">${ic('search')}</button>` : '') + der,
    html: `${cab}${extras}<label class="filtro ${busca.on ? '' : 'hidden'}">${ic('search')}<input id="fil" type="search" placeholder="Buscar aquí" value="${esc(busca.t)}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"></label>${Sel.on ? '' : antes}<div id="tabla">${tabla()}</div>${pie}`,
    bind: v => {
      bindCards(v); bindMandos(() => its.map(qFromItem), label, src); const f = $('#fil');
      el('bFil', () => { busca.on = !busca.on; if (!busca.on && busca.t) { busca.t = f.value = ''; ttN = n0; $('#tabla').innerHTML = tabla(); } f.parentElement.classList.toggle('hidden', !busca.on); if (busca.on) { f.focus(); v.scrollTo({ top: Math.max(0, f.parentElement.offsetTop - $('#top').offsetHeight - 10), behavior: 'smooth' }); } });
      f.oninput = () => { busca.t = f.value; ttN = n0; $('#tabla').innerHTML = tabla(); }; f.onkeydown = e => { if (e.key === 'Enter') f.blur(); };
      if (Sel.on) pintaSel(its, name); bind && bind(v);
    } };
}
const empiezaSel = () => { Sel.on = true; Sel.ids.clear(); router.render(true); };
Pages.list = name => {
  const l = listOf(name); if (!l) return { html: vacio('lista', 'Esa lista ya no existe') };
  const its = itemsOf(l.ids), nube = its.filter(i => i.cloud), recs = LIB.recs[name] || [], fija = name === 'Favoritas', hecho = its.length && !nube.length;
  const pie = its.length ? `${recs.length ? bloque('Pegan con esta lista', trackTable(recs.map(s => ({ s })), { play: i => play(recs.map(qFromSong), i, 'Pegan con ' + name), boton: { i: 'plus', t: 'Añadir a la lista', f: async r => { await surco.recsSet(name, (LIB.recs[name] || []).filter(x => x !== r.s)); await saveSong(r.s, name); await reload(); } } }).html) : ''}<div class="row2" style="margin-top:22px">${l.album ? '' : `<button class="bt sec" id="cAdd">${ic('plus')}Añadir</button>`}<button class="bt sec" id="lRec">${recs.length ? 'Otras cinco' : 'Ver sugerencias'}</button></div>` : '';
  return paginaCanciones({ clave: 'l:' + name, its, name, label: name, src: 'list:' + name, pie, campo: true, tinte: tinteLista(l), der: `<button class="ib" id="lMore" aria-label="Más opciones">${ic('more')}</button>`, ctx: { quien: quienPuso(l), ...(l.album ? { num: deQuien(l) } : {}) },
    cab: l.album ? `<div class="campo"><button id="lInfo" aria-label="Cambiar el nombre o la portada">${conFunda(l)}</button><h1 class="${name.length > 20 ? 'largo' : ''}">${esc(name)}</h1><p class="datos">${its.length ? `<button data-ar="${esc(deQuien(l))}"><b>${esc(deQuien(l))}</b></button><br>` : ''}${nc(its.length)}${cSecs(its) ? ', ' + larga(cSecs(its)) : ''}</p>${its.length ? mandos([['lDl', hecho ? 'bajada' : 'down', hecho ? 'Descargada' : 'Descargar', hecho]]) : ''}</div>`
      : partida({ t: name, art: lcv(l), pal: deArte(l.cover) ? Arte.PAL[deArte(l.cover).pal % 12] : esSobre(l) ? Arte.pal(l.name) : null, id: 'lInfo', datos: `${nc(its.length)}${cSecs(its) ? '<br>' + larga(cSecs(its)) : ''}`, acc: its.length ? mandos([['lDl', hecho ? 'bajada' : 'down', hecho ? 'Descargada' : 'Descargar', hecho]]) : '', debajo: l.junta ? `<button class="gente" id="lGente">${avas(l.junta.miembros)}<span>${esc(l.junta.miembros.length > 1 ? nombres(l.junta.miembros.map(u => u.id === yoId() ? 'tú' : u.nombre).sort((a, b) => (a === 'tú') - (b === 'tú'))) : 'Esperando a tus amigos')}</span></button>` : '' }) + (l.desc ? `<p class="desc">${esc(l.desc)}</p>` : ''),
    antes: its.length && its.length < 9 && !l.album ? `<button class="fila suma" id="cAdd1"><span class="porllenar">${ic('plus')}</span><span class="txt"><b>Añadir canciones</b></span></button>` : '',
    nada: vacio('l:' + name, 'Aún está vacía', 'Añade canciones de tu biblioteca o busca nuevas.', '<button class="bt pri" id="cAdd2">Añadir canciones</button>'),
    bind: () => {
      el('lDl', () => { if (!nube.length) return toast('Ya están todas descargadas'); nube.forEach(downloadCloud); toast('Descargando ' + nc(nube.length)); });
      el('lGente', () => juntaMenu(l)); el('lMore', e => listMenu(e, name)); el('cAdd', () => elegirCanciones(name)); el('cAdd1', () => elegirCanciones(name)); el('cAdd2', () => elegirCanciones(name)); el('lRec', () => recommend(name)); el('lInfo', () => infoLista(name));
    } });
};
/** Pasar una lista a un amigo o hacerla entre varios */
function conAmigos(l) {
  menu(null, [{ label: 'Hacerla entre varios', nota: 'Tus amigos ven los cambios y pueden añadir canciones', icon: 'amigos', run: () => comparteCon(l) }, { label: 'Enviar una copia', nota: 'Le llega a un amigo por mensaje', icon: 'avion', run: () => l.ids.length ? eligeAmigo(a => mandaLista(a, l)) : toast('Está vacía') }, { label: 'Compartir como texto', nota: 'Para WhatsApp o donde quieras', icon: 'share', run: () => comparteLista(l) }], { cv: lcv(l), t: l.name, s: nc(l.ids.length) });
}
function comparteLista(l) {
  const t = `${l.name}\n\n` + itemsOf(l.ids).slice(0, 200).map((s, i) => `${i + 1}. ${s.artist ? s.artist + ' - ' : ''}${s.song}`).join('\n');
  navigator.share ? navigator.share({ text: t }).catch(() => {}) : navigator.clipboard.writeText(t).then(() => toast('Copiada'));
}
function listMenu(e, name) {
  const l = listOf(name); if (!l) return; const its = itemsOf(l.ids), nube = its.filter(i => i.cloud), fija = name === 'Favoritas', abierta = router.cur.page === 'list' && router.cur.arg === name;
  menu(e, [
    ...(abierta ? [] : [{ label: 'Reproducir', icon: 'play', run: () => playList(name) }, { label: 'Aleatorio', icon: 'shuffle', run: () => playList(name, true) }]),
    { label: 'Añadir canciones', icon: 'plus', run: () => elegirCanciones(name) },
    its.length && { label: 'Añadir a la cola', icon: 'cola', run: () => { addCola(its.map(qFromItem)); toast('Añadida a la cola'); } },
    !abierta && nube.length && { label: 'Descargar', nota: `Faltan ${nube.length}`, icon: 'down', run: () => { nube.forEach(downloadCloud); toast('Descargando ' + nc(nube.length)); } },
    l.junta && { label: 'Quién está', nota: 'Invitar a más o dejar de compartirla', icon: 'amigos', run: () => juntaMenu(l) }, { label: l.junta ? 'Enviar una copia' : 'Con amigos', nota: l.junta ? '' : 'Hacerla entre varios o enviarla', icon: l.junta ? 'avion' : 'mas-amigo', run: () => l.junta ? eligeAmigo(a => mandaLista(a, l)) : conAmigos(l) }, '-',
    !fija && { label: 'Nombre y portada', icon: 'edit', run: () => infoLista(name) },
    fija && { label: 'Cambiar la portada', icon: 'edit', run: () => infoLista(name) },
    its.length && { label: 'Ordenar y quitar', icon: 'asa', run: () => router.go('editar', name) },
    its.length && abierta && { label: 'Elegir varias', icon: 'check', run: empiezaSel },
    its.length && { label: 'Copiar a otra lista', icon: 'alista', run: () => pickList(`Copiar ${name}`, async x => { await surco.listAdd(x, l.ids); toast(`Copiadas a ${x}`); reload(); }) },
    !fija && { label: l.album ? 'Pasar a Listas' : 'Pasar a Discos', icon: 'disco', run: () => { surco.listSet(name, { album: !l.album, folder: null }); toast(l.album ? 'Ahora está en Listas' : 'Ahora está en Discos'); reload(); } },
    l.album && { label: l.folder ? `Carpeta: ${l.folder}` : 'Guardar en una carpeta', icon: 'folder', run: () => aCarpeta(l) },
    ...(fija ? [] : ['-', { label: l.album ? 'Quitar de tu biblioteca' : 'Borrar la lista', icon: 'trash', rojo: true, run: () => l.junta ? confirmBox(`¿Borrar ${name}?`, l.junta.de === yoId() ? 'La borras para todos los que están en ella.' : 'Desaparece de tu biblioteca. Los demás la siguen teniendo.', 'Borrar', () => borra(false)) : menu(null, [{ label: l.album ? 'Quitar solo el disco' : 'Borrar solo la lista', nota: 'Las canciones descargadas se quedan', icon: 'x', run: () => borra(false) }, { label: 'Borrar también sus canciones', nota: 'Menos las que estén en otras listas', icon: 'trash', rojo: true, run: () => borra(true) }], `¿Borrar ${name}?`) }]),
  ], { cv: lcv(l), t: name, s: deLista(l) });
  async function borra(todo) { surco.listDelete(name, todo); await reload(); toast(l.album ? 'Quitado de tu biblioteca' : 'Lista borrada'); if (abierta) router.idx > 0 ? router.back() : router.go('library'); }
}
/** Nombre, descripción y portada: una foto, un dibujo o las de sus canciones */
function infoLista(name) {
  const l = listOf(name), fija = name === 'Favoritas'; let cv = l.cover;
  const ve = () => { $('#iF .cv').outerHTML = lcv({ ...l, cover: cv }); $$('#iTipo button').forEach((b, i) => b.classList.toggle('on', i === (!cv ? 2 : cv === 'mosaico' ? 3 : deArte(cv) ? 1 : 0))); };
  modal(`<h3>${fija ? 'Portada' : 'Nombre y portada'}</h3><button class="foto" id="iF" aria-label="Elegir una foto">${lcv(l)}<span>${ic('camara')}</span></button><div class="extras tres3" id="iTipo"><button id="iFo">${ic('camara')}Foto</button><button id="iDi">${ic('arte')}Dibujo</button><button id="iCa">${ic(fija ? 'heart' : 'disco')}${fija ? 'Corazón' : l.album ? 'La suya' : 'Funda'}</button><button id="iMo">${ic('rejilla')}Mosaico</button></div>${fija ? '' : `<input class="f" id="iN" value="${esc(name)}" placeholder="Nombre" maxlength="80" autocomplete="off"><input class="f" id="iD" value="${esc(l.desc)}" placeholder="Descripción" maxlength="150" autocomplete="off">`}<div class="row2"><button class="bt sec" id="iX">Cancelar</button><button class="bt pri" id="iS">Guardar</button></div>`, m => {
    ve(); el('iX', closeModal); $('#iF').onclick = $('#iFo').onclick = () => eligeFoto(400, d => { cv = d; ve(); });
    el('iDi', () => { const a = deArte(cv); cv = `arte:${Math.floor(Math.random() * Arte.FIG.length)}.${a ? (a.pal + 1 + Math.floor(Math.random() * (Arte.PAL.length - 1))) % Arte.PAL.length : Math.floor(Math.random() * Arte.PAL.length)}`; toque(); ve(); });
    el('iCa', () => { cv = null; ve(); }); el('iMo', () => { cv = 'mosaico'; ve(); });
    el('iS', async () => { surco.listSet(name, { cover: cv, ...(fija ? {} : { desc: $('#iD').value.trim() }) }); const n = fija ? name : await surco.listRename(name, $('#iN').value); closeModal(); if (router.cur.arg === name) router.cur.arg = n; await reload(); router.render(true); });
  });
}
/** Añadir a una lista canciones que ya tienes */
function elegirCanciones(name) {
  const ya = new Set(listOf(name).ids), its = orden(LIB.items, i => i.added);
  modal(`<h3>Añadir a ${esc(name)}</h3><label class="filtro">${ic('search')}<input id="eQ" type="search" placeholder="Buscar en tu biblioteca" autocomplete="off" autocorrect="off"></label><div class="opts" id="eL"></div><div class="row2"><button class="bt sec" id="eB">Buscar nuevas</button><button class="bt pri" id="eO">Listo</button></div>`, m => {
    const marca = id => ic(ya.has(id) ? 'check' : 'plus').replace('class="i"', `class="i ${ya.has(id) ? 'si' : ''}"`);
    const pinta = () => { const q = norm($('#eQ').value); $('#eL').innerHTML = its.filter(i => !q || norm(i.song + ' ' + i.artist).includes(q)).slice(0, 80).map(i => `<button class="fila" data-e="${esc(i.id)}">${cover(i.cover, i.song)}<span class="txt"><b>${esc(i.song)}</b><small>${esc(i.artist)}</small></span>${marca(i.id)}</button>`).join('') || `<p class="nota centro" style="padding:20px 0">No tienes nada con ese nombre.</p>`; };
    pinta(); $('#eQ').oninput = pinta; el('eO', () => { closeModal(); reload(); }); el('eB', () => { closeModal(); abreBusqueda(); });
    $('#eL').onclick = e => { const b = e.target.closest('[data-e]'); if (!b) return; const id = b.dataset.e; toque(); if (ya.has(id)) { ya.delete(id); surco.listRemove(name, id); } else { ya.add(id); surco.listAdd(name, [id]); } b.lastElementChild.outerHTML = marca(id); };
  });
}
/** Cinco canciones que pegan con la lista (de la radio de Deezer de sus artistas) */
async function recommend(name) {
  const l = listOf(name); if (!l) return; const its = itemsOf(l.ids), counts = new Map(), sample = new Map();
  for (const it of its) { const a = Lyrics.cleanArtist(it.artist), k = norm(a); if (k.length < 2) continue; counts.set(k, (counts.get(k) || 0) + 1); if (!sample.has(k)) sample.set(k, [a, it.song]); }
  const seeds = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => sample.get(k)); if (!seeds.length) return toast('Añade antes alguna canción, para saber qué te gusta');
  toast('Buscando canciones parecidas…'); const pool = [], have = new Set(its.map(i => norm(i.song))), per = new Map(), out = [];
  for (const [a, s] of seeds) pool.push(...await Similar.radio(await Similar.artistId(a, s), 30));
  for (const r of LIB.recs[name] || []) have.add(norm(r.song));
  for (const s of pool.sort(() => Math.random() - 0.5)) { if (out.length >= 5) break; const k = norm(s.song), ak = norm(s.artist); if (have.has(k) || (per.get(ak) || 0) >= 2) continue; have.add(k); per.set(ak, (per.get(ak) || 0) + 1); out.push(s); }
  if (!out.length) return toast('No he encontrado más parecidas'); await surco.recsSet(name, out); await reload();
}
Pages.editar = name => {
  const l = listOf(name); if (!l) return Pages.list(name);
  return { html: `<h1>Ordenar ${esc(name)}</h1><p class="nota" style="margin:10px 0 14px">Arrastra desde las rayas. Los cambios se guardan solos.</p><div id="oL">${itemsOf(l.ids).map(s => `<div class="or" data-o="${esc(s.id)}"><button class="ib" data-x aria-label="Quitar">${ic('x')}</button>${cover(s.cover, s.song)}<span class="txt"><b>${esc(s.song)}</b><small>${esc(s.artist)}</small></span><span class="asa">${ic('asa')}</span></div>`).join('')}</div>`, tinte: tinteLista(l), der: '<button class="ib on" id="oOk" aria-label="Listo">' + ic('check') + '</button>',
    bind: v => { const c = $('#oL'), guarda = () => surco.listSet(name, { ids: [...c.children].map(x => x.dataset.o) }); el('oOk', () => router.back());
      ordenable(c, (a, b) => { const h = [...c.children], x = h[a]; b > a ? h[b].after(x) : h[b].before(x); guarda(); });
      v.onclick = e => { const x = e.target.closest('[data-x]'); if (x) { x.closest('.or').remove(); guarda(); } }; } };
};
const suelta = (clave, t, its, src, extra = {}) => paginaCanciones({ clave, its, label: t, src, cab: `<h1>${t}</h1><p class="nota" style="margin:8px 0 0">${nc(its.length)}${cSecs(its) ? ', ' + larga(cSecs(its)) : ''}</p>${its.length ? mandos([['cSel', 'check', 'Elegir varias']]) : ''}`, bind: () => el('cSel', empiezaSel), ...extra });
Pages.loose = () => suelta('loose', 'Canciones sin lista', orden(itemsOf(LIB.loose), i => i.added), 'loose');
Pages.all = () => suelta('all', 'Todas las canciones', orden(LIB.items, i => i.added), 'all');
Pages.descargadas = () => suelta('desc', 'Descargadas', orden(LIB.items.filter(i => i.local), i => i.added), 'desc', { nada: vacio('descargas', 'Nada descargado', 'Lo que descargues suena sin internet y sin gastar datos.') });

// ============================================================ Biblioteca
let seccion = 0;
const ORD = ['Lo último que has puesto', 'Por nombre', 'Lo que más pones'];
const ORDA = ['Los que más pones', 'Por nombre'];
const sinSig = n => n.replace(/^[^\p{L}\p{N}]+/u, '') || n;
const ordena = (ls, o = surco.ls.get('orden', 0)) => { return o === 1 ? [...ls].sort((a, b) => sinSig(a.name).localeCompare(sinSig(b.name), 'es')) : orden(ls, o === 2 ? cEscuchas : l => (P.cur && suenaDe(l.name) ? 9e15 : 0) + Math.max(cUltima(l), l.c || 0)); };
Pages.library = () => {
  const fav = listOf('Favoritas'), L = ordena(LIB.lists.filter(l => !l.album && l !== fav)), oD = surco.ls.get('ordenD', 1), A = ordena(LIB.lists.filter(l => l.album), oD), pref = surco.ls.get('rejilla5', raiz.classList.contains('pc') ? [1, 1, 1] : [0, 1, 0]), re = !!pref[seccion], o = seccion === 1 ? oD : surco.ls.get('orden', 0), una = re ? fichaLista : filaLista;
  const cs = [...new Set(A.map(l => l.folder).filter(Boolean))].sort(), carp = f => { const x = A.filter(l => l.folder === f), cv = mosaic(x.map(l => l.cover || BY.get(l.ids[0])?.cover), f), n = `${x.length} ${x.length === 1 ? 'disco' : 'discos'}`; return re ? `<button class="ficha" data-carpeta="${esc(f)}">${cv}<b>${esc(f)}</b><small>Carpeta, ${n}</small></button>` : `<button class="fila" data-carpeta="${esc(f)}">${cv}<span class="txt"><b>${esc(f)}</b><small>Carpeta, ${n}</small></span></button>`; };
  const ord = `<div class="ord"><button id="bOrd">${ic('orden')}${ORD[o]}</button><button id="bRe" aria-label="${re ? 'Ver en filas' : 'Ver en cuadrícula'}">${ic(re ? 'filas' : 'rejilla')}</button></div>`, caja = h => re ? `<div class="malla">${h}</div>` : h;
  let c = '';
  if (seccion === 0) c = `<div class="fijas"><button class="fija rosa" data-l="Favoritas">${Arte.tarjeta('corazon')}<b>Favoritas</b><small>${nc(fav ? fav.ids.length : 0)}</small></button><button class="fija azul" data-go="all">${Arte.tarjeta('disco')}<b>Todas</b><small>${nc(LIB.items.length)}</small></button></div>` + (L.length || LIB.loose.length ? ord + caja(L.map(una).join('') + (LIB.loose.length && !re ? `<button class="fila" data-go="loose">${cuadro('folder')}<span class="txt"><b>Sin lista</b><small>${nc(LIB.loose.length)}</small></span></button>` : '')) : vacio('listas', 'Haz tu primera lista', 'Junta canciones a tu gusto, solo o con tus amigos.', '<button class="bt pri" id="cLista">Nueva lista</button>'));
  const nuevaC = re ? `<button class="ficha nuevaC" id="bCarp">${cuadro('plus')}<b>Nueva carpeta</b><small>Ordena tus discos</small></button>` : `<button class="fila" id="bCarp">${cuadro('plus')}<span class="txt"><b>Nueva carpeta</b><small>Ordena tus discos</small></span></button>`;
  if (seccion === 1) c = A.length ? ord + caja(cs.map(carp).join('') + nuevaC + A.filter(l => !l.folder).map(una).join('')) : vacio('discos', 'Aún no hay discos', 'Abre un disco desde Buscar y dale a Guardar.', '<button class="bt pri" data-go="search">Buscar discos</button>');
  if (seccion === 2) { const ar = artistas(); const oa = surco.ls.get('ordenA', 0); c = ar.length ? `<div class="ord"><button id="bOrA">${ic('orden')}${ORDA[oa]}</button><button id="bRe" aria-label="Cambiar vista">${ic(re ? 'filas' : 'rejilla')}</button></div>` + caja((oa ? [...ar].sort((a, b) => a.n.localeCompare(b.n, 'es')) : ar).slice(0, 300).map((a, i) => re ? fichaArtista(a.n, a.cara) : `<button class="fila red" data-ar="${esc(a.n)}">${oa ? '' : `<span class="puesto">${i + 1}</span>`}${cover(a.cara, a.n)}<span class="txt"><b>${esc(a.n)}</b><small>${oa ? nc(a.its.length) : a.p ? `${mil(a.p)} ${a.p === 1 ? 'escucha' : 'escuchas'}` : 'Sin escuchar'}</small></span></button>`).join('')) : vacio('artistas', 'Aún no hay artistas', 'Saldrán aquí según guardes canciones.'); }
  if (seccion === 3) { const its = orden(LIB.items.filter(i => i.local), i => i.added), rows = its.map(it => ({ it })); c = its.length ? mandos() + trackTable(rows, { play: i => play(its.map(qFromItem), i, 'Descargadas', 'desc') }).html : vacio('descargas', 'Nada descargado', 'Lo que descargues suena sin internet y sin gastar datos. Abre una lista y dale a Descargar.'); }
  return { html: `<div class="barra">${boton()}<h1>Biblioteca</h1><button class="ib" id="bBus" aria-label="Buscar en tu biblioteca">${ic('search')}</button><button class="ib" id="bMas" aria-label="Crear o traer">${ic('plus')}</button></div>${seg('s', ['Listas', 'Discos', 'Artistas', 'Descargas'], seccion)}${c}`,
    bind: v => { if (seccion === 2) buscaCaras(artistas().slice(0, 120).map(a => a.n)); bindCards(v); tineLomos(v); const oc = v.onclick; v.onclick = e => { const s = e.target.closest('[data-s]'); if (!s) return oc(e); toque(); seccion = +s.dataset.s; router.render(true); v.scrollTop = 0; };
      if (seccion === 3) bindMandos(() => orden(LIB.items.filter(i => i.local), i => i.added).map(qFromItem), 'Descargadas', 'desc');
      el('bBus', () => { busca = { n: 'mia', t: '' }; router.go('mia'); }); el('bMas', crear); el('bCarp', nuevaCarpeta); el('cLista', e => { e.stopPropagation(); nuevaLista(); }); el('bRe', () => { pref[seccion] = re ? 0 : 1; surco.ls.set('rejilla5', pref); router.render(true); });
      el('bOrA', e => menu(e, ORDA.map((t, i) => ({ label: t, on: i === surco.ls.get('ordenA', 0), run: () => { surco.ls.set('ordenA', i); router.render(true); } })), 'Ordenar'));
      el('bOrd', e => menu(e, ORD.map((t, i) => ({ label: t, on: i === o, run: () => { surco.ls.set(seccion === 1 ? 'ordenD' : 'orden', i); router.render(true); } })), 'Ordenar')); } };
};
Pages.carpeta = f => { const A = LIB.lists.filter(l => l.folder === f); return { html: `<h1>${esc(f)}</h1><p class="nota" style="margin:8px 0 20px">${A.length} ${A.length === 1 ? 'disco' : 'discos'}</p><button class="bt sec" id="kA" style="margin-bottom:20px">${ic('plus')}Añadir o quitar discos</button>${A.length ? `<div class="malla">${A.map(fichaLista).join('')}</div>` : vacio(f, 'Carpeta vacía')}`, der: `<button class="ib" id="kM" aria-label="Más opciones">${ic('more')}</button>`,
  bind: v => { bindCards(v); el('kA', () => llenaCarpeta(f)); el('kM', e => menu(e, [{ label: 'Cambiar el nombre', icon: 'edit', run: () => ask('Nombre de la carpeta', f, async n => { A.forEach(l => surco.listSet(l.name, { folder: n })); router.cur.arg = n; await reload(); }) }, { label: 'Deshacer la carpeta', nota: 'Los discos se quedan en Discos', icon: 'x', run: async () => { A.forEach(l => surco.listSet(l.name, { folder: null })); await reload(); router.back(); } }], f)); } }; };
/** Marcar de una vez los discos que van en una carpeta */
function llenaCarpeta(f, alAcabar) {
  const A = LIB.lists.filter(l => l.album).sort((a, b) => a.name.localeCompare(b.name, 'es')), s = new Set(A.filter(l => l.folder === f).map(l => l.name));
  modal(`<h3>${esc(f)}</h3><label class="filtro">${ic('search')}<input id="kQ" type="search" placeholder="Buscar un disco" autocomplete="off" autocorrect="off"></label><div class="opts" id="kL"></div><button class="bt pri ancho" id="kO">Listo</button>`, () => {
    const pinta = () => { const q = norm($('#kQ').value); $('#kL').innerHTML = A.filter(l => !q || norm(l.name + ' ' + deQuien(l)).includes(q)).map(l => `<button class="fila ${s.has(l.name) ? 'si' : ''}" data-k="${esc(l.name)}" aria-pressed="${s.has(l.name)}">${lcv(l)}<span class="txt"><b>${esc(l.name)}</b><small>${esc(l.folder && l.folder !== f ? 'Ahora en ' + l.folder : deQuien(l))}</small></span><span class="marca" style="margin:0">${ic('check')}</span></button>`).join('') || '<p class="nota centro" style="padding:20px 0">Ningún disco con ese nombre.</p>'; };
    pinta(); $('#kQ').oninput = pinta;
    $('#kL').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; const n = b.dataset.k; toque(); s.has(n) ? s.delete(n) : s.add(n); b.classList.toggle('si', s.has(n)); b.setAttribute('aria-pressed', s.has(n)); };
    el('kO', async () => { closeModal(); for (const l of A) { if (s.has(l.name) && l.folder !== f) surco.listSet(l.name, { folder: f }); else if (!s.has(l.name) && l.folder === f) surco.listSet(l.name, { folder: null }); } await reload(); if (alAcabar) alAcabar(s.size); });
  });
}
const nuevaCarpeta = () => ask('Nueva carpeta', '', f => { f = f.trim(); if (f) setTimeout(() => llenaCarpeta(f, n => toast(n ? `Carpeta ${f} creada` : 'Una carpeta sin discos no se guarda')), 260); }, { pista: 'Rap, para el coche…', si: 'Elegir discos' });
function aCarpeta(l) {
  const cs = [...new Set(LIB.lists.map(x => x.folder).filter(Boolean))].sort(), pon = async f => { surco.listSet(l.name, { folder: f }); toast(f ? `Guardado en ${f}` : 'Fuera de la carpeta'); await reload(); };
  menu(null, [{ label: 'Nueva carpeta', icon: 'plus', run: () => ask('Nueva carpeta', '', pon, { pista: 'Ponle un nombre', si: 'Crear' }) }, ...cs.map(f => ({ label: f, icon: 'folder', on: f === l.folder, run: () => pon(f) })), l.folder && { label: 'Sacar de la carpeta', icon: 'x', run: () => pon(null) }], 'Guardar en una carpeta');
}
Pages.mia = () => {
  if (busca.n !== 'mia') busca = { n: 'mia', t: '' };
  const res = () => { const q = norm(busca.t); ttN = 0; if (!q) return vacio('mia', 'Busca en tu biblioteca', 'Por canción, artista o lista.');
    const ls = LIB.lists.filter(l => norm(l.name).includes(q)), its = enMiMusica(busca.t); return ls.map(filaLista).join('') + (its.length ? trackTable(its.map(it => ({ it })), { play: i => play(its.map(qFromItem), i, 'Tu biblioteca') }).html : '') || `<p class="nota centro" style="padding:34px 0">No tienes nada con «${esc(busca.t)}».</p>`; };
  return { titulo: 'Tu biblioteca', html: `<label class="filtro grande1">${ic('search')}<input id="fil" type="search" placeholder="Canciones, artistas o listas" value="${esc(busca.t)}" autocomplete="off" autocorrect="off" spellcheck="false"></label><div id="mR">${res()}</div>`,
    bind: v => { bindCards(v); const f = $('#fil'); f.oninput = () => { busca.t = f.value; $('#mR').innerHTML = res(); calientaVista(); }; if (!busca.t) f.focus(); } };
};
const nuevaLista = () => ask('Nueva lista', '', async n => { const x = await surco.listCreate(n); await reload(); router.go('list', x); }, { pista: 'Ponle un nombre', si: 'Crear' });
function crear(e) {
  menu(e, [
    { label: 'Nueva lista', nota: 'Junta canciones a tu gusto', icon: 'lib', run: nuevaLista },
    { label: 'Lista entre varios', nota: 'Tus amigos también añaden', icon: 'amigos', run: () => ask('Lista entre varios', '', async n => { const x = await surco.listCreate(n); await reload(); router.go('list', x); comparteCon(listOf(x)); }, { pista: 'Ponle un nombre', si: 'Crear' }) },
    { label: 'Fusión', nota: 'Mezcla tu música con la de un amigo', icon: 'fusion', run: () => nuevaFusion() }, '-',
    { label: 'Traer de Spotify', nota: 'Una lista, varias o toda tu cuenta', icon: 'share', run: () => router.go('spotify') },
    { label: 'Descargar de YouTube', nota: 'Con un enlace o por el nombre', icon: 'down', run: () => router.go('downloads') },
    { label: 'Añadir archivos de música', nota: 'Desde Archivos, iCloud o Drive', icon: 'archivo', run: eligeMusica },
    { label: 'Importar datos de otro Surco', nota: 'Del iPhone, Android o PC', icon: 'cloud', run: eligeDatos },
  ], 'Añadir a tu biblioteca');
}

// ============================================================ Buscar
/** Los géneros de Deezer, por su número: el nombre lo manda en el idioma que quiere */
const GEN = { 132: 'Pop', 116: 'Rap', 122: 'Reguetón', 152: 'Rock', 113: 'Dance', 165: 'R&B', 85: 'Alternativa', 106: 'Electrónica', 197: 'Latina', 129: 'Jazz', 464: 'Metal', 169: 'Soul y funk', 67: 'Salsa', 144: 'Reggae', 173: 'Cine y juegos', 98: 'Clásica', 71: 'Cumbia', 466: 'Folk', 153: 'Blues', 84: 'Country', 65: 'Mexicana', 75: 'Brasileña', 186: 'Cristiana', 2: 'Africana', 16: 'Asiática', 81: 'India', 95: 'Infantil' }, ORDG = [132, 116, 122, 152, 113, 165, 85, 106, 197, 129, 464, 169, 67, 144, 173, 98, 71, 466, 153, 84, 65, 75, 186, 2, 16, 81, 95];
const losa = (t, i, at) => { const p = Arte.PAL[i % 12]; return `<button class="losa" style="background:${p[0]};color:${p[1]}" ${at}>${Arte.genero(t, i)}<b>${esc(t).replace('/', '/<wbr>')}</b></button>`; };
let mas_ = false;
function abreBusqueda(q = '') { router.go('searchQ', q); $('#q').value = q; if (!q) $('#q').focus(); }
Pages.search = () => {
  // se enseña lo guardado al momento y se renueva por detrás una vez al día
  const k = surco.ls.get('buscar', {}), g = k.g, gs = (g?.data || []).filter(x => x.id).map(x => ({ ...x, name: GEN[x.id] || x.name })).sort((x, y) => (ORDG.indexOf(x.id) + 1 || 99) - (ORDG.indexOf(y.id) + 1 || 99)), ps = k.pl?.data || [];
  if ((!g || Date.now() - k.t > DIA) && navigator.onLine && !Pages.search.va) { Pages.search.va = true; Promise.all([dz('genre'), dz('chart/0/playlists?limit=12')]).then(([a, b]) => { if (a?.data) { surco.ls.set('buscar', { t: Date.now(), g: { data: a.data.map(({ id, name, picture_big }) => ({ id, name, picture_big })) }, pl: { data: (b?.data || []).map(({ id, title, picture_big }) => ({ id, title, picture_big })) } }); if (router.cur.page === 'search') router.render(true); } }).finally(() => { Pages.search.va = false; }); }
  const at = (t, ir, i) => `<button data-go="${ir}"><i>${Arte.sello(i)}</i>${t}</button>`;
  return { html: `<div class="barra">${boton()}<h1>Buscar</h1></div><div class="cajaW"><button class="caja" id="bCaja">${ic('search')}Canciones, artistas o géneros</button><button id="bOye" class="oyeB" aria-label="¿Qué canción está sonando?">${ic('onda')}</button></div><div class="atajos">${at('Novedades', 'novedades', 0)}${at('Descubrir', 'descubrir', 1)}${at('Parecidos', 'como', 2)}${at('Éxitos', 'exitos', 3)}</div>`
    + (gs.length ? bloque('Por géneros', `<div class="losas">${gs.slice(0, mas_ ? 60 : 8).map((x, i) => losa(x.name, i, `data-g="${x.id}"`)).join('')}</div>${gs.length > 8 && !mas_ ? '<button class="bt sec ancho" id="bGen" style="margin-top:14px">Ver todos los géneros</button>' : ''}`) : navigator.onLine ? '' : vacio('sinred', 'Sin internet', 'Lo que tienes descargado está en tu biblioteca.'))
    + (ps.length ? bloque('Listas del momento', tira(ps.map((p, i) => `<button class="ficha" data-pl="${p.id}" aria-label="${esc(p.title)}">${cartel(p.title, i * 5 + 2)}</button>`).join(''))) : ''),
    bind: v => { bindCards(v); const o = v.onclick; el('bCaja', e => { e.stopPropagation(); abreBusqueda(); }); el('bOye', e => { e.stopPropagation(); Oreja.abre(); }); el('bGen', e => { e.stopPropagation(); mas_ = true; router.render(true); });
      v.onclick = e => { const p = e.target.closest('[data-pl]'), x = e.target.closest('[data-g]');
        if (e.target.closest('[data-go=exitos]')) return router.go('dzlist', { t: 'Éxitos', r: 'chart/0/tracks?limit=100' });
        if (p) { const d = ps.find(y => y.id === +p.dataset.pl); return router.go('dzlist', { t: d.title, i: ps.indexOf(d) * 5 + 2, r: `playlist/${d.id}/tracks?limit=100` }); }
        if (x) { const d = gs.find(y => y.id === +x.dataset.g); return router.go('dzlist', { t: d.name, k: gs.indexOf(d), c: d.picture_big, r: `chart/${d.id}/tracks?limit=50`, g: d.id }); } o(e); }; } };
};
/** Una lista de internet: suena al tocar y se puede guardar entera */
function paginaRed({ t, c, sub, songs, src, extra = '', cv, tinte, pal, sinN }) {
  const qs = () => songs.map(qFromSong), f = c || songs[0]?.cover;
  return { campo: true, tinte: tinte || tinteDe(f, t), der: songs.length ? `<button class="ib" id="rM" aria-label="Más opciones">${ic('more')}</button>` : '', html: `${partida({ t, pal, art: cv || cover(hd(f), t), datos: `${sub ? esc(sub) + '. ' : ''}${sinN ? (cSecs(songs) ? larga(cSecs(songs)) : '') : nc(songs.length) + (cSecs(songs) ? ', ' + larga(cSecs(songs)) : '')}`, acc: songs.length ? mandos([['rG', 'guardar', 'Guardar como lista']]) : '' })}${songs.length ? trackTable(songs.map(s => ({ s })), { play: i => play(qs(), i, t, src) }).html : vacio(t, 'No hay nada que enseñar', navigator.onLine ? '' : 'Ahora mismo no hay internet.')}${extra}`,
    bind: v => { bindCards(v); bindMandos(qs, t, src); const g = baja => pickList(baja ? 'Descargar en' : 'Guardar en', async l => { for (const s of songs) baja || CFG.saveMode === 'download' ? surco.download({ ...s, list: l }) : surco.cloudAdd(s, l); await reload(); toast(`${nc(songs.length)} en ${l}`); });
      el('rG', () => g(false)); el('rM', e => menu(e, [{ label: 'Guardar en una lista', icon: 'guardar', run: () => g(false) }, { label: 'Descargar', icon: 'down', run: () => g(true) }, { label: 'Añadir a la cola', icon: 'cola', run: () => { addCola(qs()); toast('Añadidas a la cola'); } }, { label: 'Enviar a un amigo', icon: 'avion', run: () => eligeAmigo(a => mandaSueltas(a, t, songs)) }], { cv: cv || cover(f, t), t, s: nc(songs.length) })); } };
}
Pages.dzlist = async a => {
  const [r, ar] = await Promise.all([dz(a.r), a.g ? dz(`genre/${a.g}/artists`) : null]), as = (ar?.data || []).slice(0, 20);
  return paginaRed({ t: a.t, c: a.g ? null : a.c, cv: a.i != null ? cartel(a.t, a.i) : a.g ? cartel(a.t, a.k ?? a.g, true) : null, songs: (r?.data || []).map(dzSong), src: 'dz:' + a.r, extra: as.length ? bloque('Artistas', tira(as.map(x => fichaArtista(x.name, x.picture_medium)).join(''), 'chica')) : '' });
};
/** Un género entero, como una lista: lo más conocido primero, y debajo sus discos y sus artistas */
const cartelDe = nom => cartel('', Arte.num(norm(nom))).replace('<b></b>', '');   // sin letras: el nombre ya va al lado
Pages.genero = async q => {
  const x = Genero.entiende(q), r = x && await Genero.trae(x).catch(() => null), nom = x?.nom || q; if (!r) return paginaRed({ t: nom, cv: cartelDe(nom), songs: [] });
  return paginaRed({ t: nom, cv: cartelDe(nom), songs: r.songs, src: 'gen:' + x.k, extra: (r.albums.length ? bloque('Discos', tira(r.albums.slice(0, 20).map(a => fichaAlbum({ ...a, title: sinCola(a.title) }, a.artist.name)).join(''))) : '') + (r.artists.length ? bloque('Artistas', tira(r.artists.slice(0, 20).map(a => fichaArtista(a.name, a.picture_medium)).join(''), 'chica')) : '') });
};
// búsquedas recientes
function busco(k, x) { const e = { k, song: x.song, artist: x.artist || '', cover: x.cover || null, video: x.video || null, id: x.id || null }, id = e => e.k + norm(e.artist) + '|' + norm(e.song); if (k === 'q' && x.song.length < 2) return; surco.ls.set('busquedas', [e, ...surco.ls.get('busquedas', []).filter(o => id(o) !== id(e))].slice(0, 30)); }
function recientesBusqueda() {
  const l = surco.ls.get('busquedas', []); if (!l.length) return { html: vacio('busca', '¿Qué te apetece?', 'Una canción, un artista o un género, como «rock español».') };
  return { html: `<section class="bl"><header><h2>Últimas búsquedas</h2><button id="bT">Borrar</button></header>${l.map((e, i) => `<div class="fila toca ${e.k === 'ar' ? 'red' : ''}" data-b="${i}">${e.k === 'q' ? cuadro('search') : cover(e.cover, e.song)}<span class="txt"><b>${esc(e.song)}</b>${e.k === 'q' ? '' : `<small>${{ s: esc(e.artist), al: 'Disco de ' + esc(e.artist), ar: 'Artista' }[e.k]}</small>`}</span><button class="ib" data-bx="${i}" aria-label="Quitar">${ic('x')}</button></div>`).join('')}</section>`,
    bind: v => { v.onclick = e => { if (e.target.closest('#bT')) { surco.ls.set('busquedas', []); return router.render(); } const x = e.target.closest('[data-bx]'); if (x) { l.splice(+x.dataset.bx, 1); surco.ls.set('busquedas', l); return router.render(true); }
      const b = e.target.closest('[data-b]'); if (!b) return; const h = l[+b.dataset.b]; if (h.k === 'q') { $('#q').value = h.song; router.cur.arg = h.song; router.render(); } else if (h.k === 's') playRadio(h); else if (h.k === 'al') router.go('album', h.id); else router.go('artist', h.id); };
      $$('[data-b]', v).forEach(b => { const h = l[+b.dataset.b]; if (h.k === 's') b._q = () => h; }); calienta(l.filter(h => h.k === 's').slice(0, 4), 2); } };
}

// ============================================================ novedades y descubrir (Deezer)
const enViernes = () => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() - 5 + 7) % 7); return d; }, iso = d => surco.dia(d).replace(/(....)(..)(..)/, '$1-$2-$3');
/** El radar: lo que han sacado en las cuatro últimas semanas los artistas que escuchas, y algo de otros que se les parecen */
async function novedades() {
  const sem = iso(enViernes()), g = radarDe(); if ((g?.w === sem && g.ts > surco.ls.get('rehaz', 0) && !crecio(g)) || novedades.va || !navigator.onLine || !gusto().length) return;
  novedades.va = true;
  try {
    const d0 = enViernes(); d0.setDate(d0.getDate() - 27); const desde = iso(d0), hasta = iso(new Date()), as = artistas(true).slice(0, 40), mios = new Set(artistas(true).map(a => a.k)), vistos = new Set();
    const discos = async (id, n, nuevo) => ((await dz(`artist/${id}/albums?limit=100`))?.data || []).filter(a => a.release_date >= desde && a.release_date <= hasta && a.record_type !== 'compile' && !/\b(live|en vivo|en directo|remix|remixes|remixed|karaoke|instrumental|instrumentals|sped up|slowed)\b/.test(norm(a.title)) && !vistos.has(a.id) && vistos.add(a.id)).sort((x, y) => y.release_date.localeCompare(x.release_date)).slice(0, nuevo ? 1 : 3).map(a => ({ ...a, n, nuevo }));
    const ids = await cada(as, a => Similar.artistId(a.n, a.its[0]?.song || '')), suyos = (await cada(ids, (id, i) => id && ids.indexOf(id) === i ? discos(id, as[i].n) : [])).flatMap(x => x || []);
    const cand = new Map(); (await cada(ids.filter(Boolean).slice(0, 12), id => dz(`artist/${id}/related?limit=20`))).forEach(r => (r?.data || []).forEach((a, j) => { if (mios.has(norm(a.name)) || ids.includes(a.id)) return; const e = cand.get(a.id) || { id: a.id, n: a.name, v: 0 }; e.v += 1 - j / 20; cand.set(a.id, e); }));
    // si los tuyos han sacado poco, se mira a más parecidos
    const cola = orden([...cand.values()], a => a.v), otros = [], faltan = Math.max(8, 26 - suyos.length);
    while (cola.length && otros.length < faltan) otros.push(...(await cada(cola.splice(0, 24), a => discos(a.id, a.n, true))).flatMap(x => x || []));
    const saca = async a => { let ts = (await dz(`album/${a.id}/tracks?limit=50`))?.data || []; if (a.record_type === 'album') ts = orden(ts, t => t.rank || 0); return ts.filter(t => t.duration > 60 && !Semanal.rara(t.title)).map(t => { const s = { ...dzSong(t), cover: a.cover_medium || a.cover_big, album: a.title, albumId: a.id, sale: a.release_date }; s.artist = s.artist || a.n; if (a.nuevo) s.nuevo = 1; return s; }).filter(s => !mia(s) && gusta(s)).slice(0, a.nuevo ? 1 : a.record_type === 'album' ? 3 : 1); };
    const ya = new Set(), junta = (l, max) => { const o = [], por = new Map(); for (const s of l) { const k = norm(partes(s).t) + '|' + norm(Lyrics.cleanArtist(s.artist)), n = por.get(norm(Lyrics.cleanArtist(s.artist))) || 0; if (o.length >= max || ya.has(k) || n >= 3) continue; ya.add(k); por.set(norm(Lyrics.cleanArtist(s.artist)), n + 1); o.push(s); } return o; };
    const de = junta((await cada(suyos.slice(0, 40), saca)).flatMap(x => x || []), 30), mas = junta((await cada(otros.slice(0, 30), saca)).flatMap(x => x || []), Math.max(6, 30 - de.length)), out = [...de.slice(0, 30 - Math.min(6, mas.length)), ...mas].slice(0, 30);
    if (out.length) { surco.semanaPon('novedades', { w: sem, n: gusto().length, s: out }); if (g?.w !== sem) avisa('nov' + sem, 'Ya está tu Radar de novedades de esta semana', 'novedades'); if (router.cur.page === 'home' || router.cur.page === 'novedades') router.render(true); }
    return out;
  } finally { novedades.va = false; }
}
/** Primero lo de los artistas que más pones, sin juntar dos del mismo disco, y cada cuatro uno que no conoces */
function novOrden() {
  const g0 = radarDe(); if (!g0?.s.length) return g0; const g = { ...g0, s: g0.s.filter(gusta) };
  const p = new Map(artistas(true).map(a => [a.k, a.p])), v = new Map(), l = orden(g.s.filter(s => !s.nuevo), s => p.get(norm(Lyrics.cleanArtist(s.artist))) || 0).map(s => { const k = s.albumId || s.album, n = v.get(k) || 0; v.set(k, n + 1); return [n, s]; }).sort((a, b) => a[0] - b[0]).map(x => x[1]), otros = g.s.filter(s => s.nuevo);
  g.s = []; while (l.length || otros.length) { g.s.push(...l.splice(0, l.length ? 3 : 0)); if (otros.length) g.s.push(otros.shift()); } return g;
}
const palViernes = () => Math.floor(enViernes() / (7 * DIA)) * 5 % 12, fundaViernes = al => `<span class="cv" style="background:${Arte.PAL[palViernes()][al ? 1 : 0]}">${Arte.fecha(enViernes(), palViernes(), al)}</span>`;
function fichaRadar(l) { const p = Arte.PAL[palViernes()], n = [...new Set(l.map(s => s.artist))].slice(0, 2); return `<button class="ficha" data-go="novedades" aria-label="Radar de novedades"><span class="papel" style="background:${p[1]};color:${p[0]}">${fundaViernes(true)}<b>Radar de novedades</b></span><small class="dos">Lo nuevo de ${esc(n.map(nb).join(', '))} y más</small></button>`; }
Pages.novedades = () => {
  if (!gusto().length) return { html: vacio('novedades', 'Aún no sé qué te gusta', 'Escucha unas cuantas canciones y cada viernes tendrás aquí lo nuevo de tus artistas.', '<button class="bt pri" data-go="search">Buscar música</button>'), bind: bindCards };
  const l = novOrden()?.s || [], di = t => { const e = $('#semE'); if (e && router.cur.page === 'novedades') e.textContent = t; };
  novedades().then(o => { if (o && !o.length) di('Tus artistas no han sacado nada estas semanas. El viernes vuelvo a mirar.'); else if (!l.length && !navigator.onLine) di('Sin conexión. Prueba luego.'); }, () => di('No he podido mirar ahora. Prueba luego.'));
  return hechaParaTi({ nom: 'Radar de novedades', src: 'novedades', l, p: Arte.PAL[palViernes()], art: fundaViernes(true), dia: enViernes(), datos: l.length ? 'Lo último de los artistas que escuchas y de otros parecidos. Cambia cada viernes.' : 'Cambia cada viernes.', espera: 'Mirando qué han sacado tus artistas. La primera vez tarda un poco.' });
};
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
  const g = surco.ls.get('descubre', null); if ((!ya && g && Date.now() - g.t < DIA && g.items.length) || descubre.va || !navigator.onLine || !gusto().length) return;
  descubre.va = true;
  try { const sem = []; for (const a of artistas(true).slice(0, 6)) { const id = await Similar.artistId(a.n, ''); if (id) sem.push({ id, name: a.n }); } const r = await parecidosA(sem, 16), i = r.items.filter(x => !x.tengo).map(({ v, ...x }) => x); if (i.length) { surco.ls.set('descubre', { t: Date.now(), items: i }); if (['home', 'descubrir'].includes(router.cur.page)) router.render(true); } } finally { descubre.va = false; }
}
Pages.descubrir = () => { descubre(); const g = surco.ls.get('descubre', null) || { items: [] }, por = new Map(); for (const i of g.items) por.set(i.because, [...(por.get(i.because) || []), i]);
  return { html: `<h1>Descubrir</h1><p class="nota" style="margin:10px 0 26px">Discos para empezar con artistas que aún no tienes.</p>${por.size ? [...por].map(([b, l]) => bloque('Si te gusta ' + esc(b), tira(l.map(fichaDisco).join(''), 'media'))).join('') : LIB.items.length ? huesos.fichas(3) + '<div style="height:34px"></div>' + huesos.fichas(3) : vacio('descubrir', 'Aún no sé qué te gusta', 'Guarda unas cuantas canciones y vuelve.')}`, der: `<button class="ib" id="dA" aria-label="Buscar otros">${ic('repeat')}</button>`, bind: v => { bindCards(v); el('dA', () => { toast('Buscando otros…'); descubre(true); }); } }; };
const como = { q: '', r: null };
Pages.como = q0 => ({ html: `<h1>Parecidos a…</h1><p class="nota" style="margin:10px 0 18px">Escribe uno o varios artistas y te busco otros por el estilo, con un disco para empezar.</p><form id="cF"><label class="filtro grande1">${ic('search')}<input id="cQ" type="search" value="${esc(como.q)}" placeholder="Radiohead, Rosalía" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false"></label></form><div id="cR">${como.r || (artistas().length ? bloque('Empieza por uno de los tuyos', `<div class="malla tres1">${artistas().slice(0, 9).map(a => `<button class="ficha red" data-como="${esc(a.n)}">${cover(a.cara, a.n)}<b>${esc(a.n)}</b></button>`).join('')}</div>`) : '')}</div>`,
  bind: v => { bindCards(v); buscaCaras(artistas().slice(0, 9).map(a => a.n)); const f = $('#cF'), o = v.onclick; $('#cQ').oninput = () => { clearTimeout(como.t); if ($('#cQ').value.trim().length > 2) como.t = setTimeout(() => { if (router.cur.page === 'como') busca1(); }, 900); }; v.onclick = e => { const a = e.target.closest('[data-como]'); if (!a) return o(e); toque(); $('#cQ').value = [...new Set([...$('#cQ').value.split(',').map(x => x.trim()).filter(Boolean), a.dataset.como])].join(', '); f.requestSubmit(); }; f.onsubmit = e => { e.preventDefault(); $('#cQ').blur(); clearTimeout(como.t); busca1(); }; const busca1 = async () => { const q = $('#cQ').value.trim(); if (!q || (q === como.q && como.r)) return; como.q = q; const n = como.n = (como.n || 0) + 1; $('#cR').innerHTML = huesos.fichas(3);
    const sem = []; for (const p of q.split(/[,;+]| y /).map(x => x.trim()).filter(x => x.length > 1).slice(0, 5)) { const a = (await dz(`search/artist?limit=5&q=${encodeURIComponent(p)}`))?.data || [], b = a.find(x => norm(x.name) === norm(p)) || a[0]; if (b) sem.push({ id: b.id, name: b.name }); }
    const r = sem.length ? await parecidosA(sem, 10) : null; como.r = r && r.items.length ? bloque('Discos para empezar', tira(r.items.map(fichaDisco).join(''), 'media')) + bloque('Artistas', tira(r.artistas.slice(0, 16).map(a => fichaArtista(a.name, a.pic)).join(''), 'chica')) : vacio(q, 'No lo encuentro', 'Comprueba que el nombre esté bien escrito.'); const c = $('#cR'); if (c && n === como.n) c.innerHTML = como.r; }; if (q0 && !como.r) f.requestSubmit(); } });

// ============================================================ traer de Spotify con enlaces, y descargar por enlace
let imp = null;
Pages.spotify = () => {
  const c = imp && imp.canciones;
  return { html: `<h1>Traer de Spotify</h1><button class="junto" id="sTodo" style="margin:18px 0 28px"><span class="txt"><b class="rotulo">Todo de una vez</b><small>Listas, me gusta y todo lo que has escuchado, con el archivo que te da Spotify.</small></span>${ic('right')}</button>
      <h2>O pega enlaces</h2><p class="nota" style="margin:8px 0 14px">De listas o discos públicos, uno por línea. También vale el texto de las canciones: «Artista - Canción».</p><textarea class="f" id="sT" rows="3" placeholder="https://open.spotify.com/playlist/…">${esc(imp ? imp.txt : '')}</textarea><button class="bt ${c ? 'sec' : 'pri'} ancho" id="sL" style="margin-top:12px">Leer canciones</button>
      ${imp && imp.err ? `<p class="err" style="padding:16px 4px">${esc(imp.err)}</p>` : ''}${c ? `<section class="bl"><div class="grande">${conDisco(cover(imp.cover, imp.nombre))}<span class="txt"><b class="rotulo">${esc(imp.nombre)}</b><small>${nc(c.length)}</small></span></div>${imp.cortada ? '<p class="nota" style="margin-top:16px">Spotify solo enseña las 100 primeras con el enlace. Para tenerla entera, usa «Todo de una vez».</p>' : ''}<input class="f" id="sN" value="${esc(imp.nombre)}" placeholder="Nombre de la lista" style="margin:20px 0 12px"><button class="bt pri ancho" id="sC">Crear la lista</button><button class="bt sec ancho" id="sD" style="margin:10px 0 18px">Crearla y descargarla</button>${trackTable(c.map(s => ({ s })), { play: i => play(c.map(qFromSong), i, imp.nombre) }).html}</section>` : ''}`,
    bind: () => {
      el('sTodo', () => router.go('spotifyTodo'));
      el('sL', async () => { const txt = $('#sT').value.trim(); if (!txt) return $('#sT').focus(); $('#sT').blur(); const us = enlacesDe(txt); if (us.length > 1) return variosEnlaces(us.slice(0, 60)); imp = { txt };
        if (/open\.spotify\.com|spotify:/.test(txt) && !/\n.+\n/.test(txt)) { toast('Leyendo…'); try { imp = { txt, ...(await surco.spotify(txt)) }; } catch (e) { imp.err = e.message; } }
        else { const l = txt.split('\n').map(x => x.trim().replace(/^\d+[.)]\s*/, '')).filter(x => x.length > 1 && !/^http/.test(x)).map(x => { const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(x); return m ? { artist: m[1], song: m[2] } : { artist: '', song: x }; }); if (l.length) Object.assign(imp, { nombre: 'Importada', canciones: l }); else imp.err = 'Ahí no hay canciones.'; }
        router.render(true); });
      const hacer = async baja => { const n = await surco.listCreate($('#sN').value, imp.album); for (const s of imp.canciones) baja ? surco.download({ ...s, list: n }) : surco.cloudAdd(s, n); if (/^https:/.test(imp.cover || '')) surco.listSet(n, { cover: imp.cover }); imp = null; await reload(); toast(`Lista ${n} creada`); router.go('list', n); };
      el('sC', () => hacer(false)); el('sD', () => hacer(true)); } };
};
Pages.downloads = () => ({
  html: `<h1>Descargas</h1><form class="linea" id="dF"><input class="f" id="dQ" placeholder="Enlace de YouTube o nombre" autocomplete="off" autocapitalize="none" enterkeyhint="search"><button class="bt pri">Buscar</button></form><div id="dR"></div><div id="dJ">${trabajos()}</div>`,
  bind: v => { bindCards(v); $('#dF').onsubmit = async e => { e.preventDefault(); const t = $('#dQ').value.trim(); if (!t) return $('#dQ').focus(); $('#dQ').blur(); const r = $('#dR'); if (!surco.conectado()) { r.innerHTML = vacio('servidor', 'No hay servidor', 'Para descargar hace falta estar conectado.'); return; }
    r.innerHTML = huesos.filas(4); const id = (/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/.exec(t) || [])[1]; let l = await surco.ytSearch(id || t); if (id) l = l.filter(x => x.id === id);
    if (!l.length) { r.innerHTML = vacio(t, 'No lo encuentro', 'Comprueba el enlace o prueba con el nombre.'); return; }
    const rows = l.slice(0, 10).map(x => ({ s: { song: x.song, artist: x.artist, cover: x.thumb, video: x.id, secs: x.secs } })); ttN = 50;
    r.innerHTML = `<p class="nota" style="margin-bottom:8px">Toca para oírla, o la flecha para descargarla.</p>` + trackTable(rows, { play: i => playRadio(rows[i].s), boton: { i: 'down', t: 'Descargar', f: x => pickList('Descargar en', n => { surco.download({ ...x.s, list: n }); toast('Descargando…'); }) } }).html + '<div style="height:26px"></div>'; }; },
});
const trabajos = () => JOBS.length ? JOBS.map(j => `<div class="job"><b>${esc(j.title)}</b><small>${esc(j.status)}${j.p > 0 && j.p < 1 ? ` ${Math.round(j.p * 100)} %` : ''}</small><div class="pb"><i style="width:${Math.round((j.p || 0) * 100)}%"></i></div></div>`).join('') : vacio('descargas', 'No hay nada bajando', 'Lo que descargues suena sin internet. Está en Biblioteca, en Descargas.');

// ============================================================ recientes, avisos y estadísticas
Pages.recientes = () => {
  const its = orden(LIB.items.filter(ultima), ultima).slice(0, 80), hoy = new Date().toDateString(), ayer = new Date(Date.now() - DIA).toDateString(), g = new Map();
  for (const i of its) { const d = new Date(ultima(i)), k = d.toDateString() === hoy ? 'Hoy' : d.toDateString() === ayer ? 'Ayer' : d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase()); g.set(k, [...(g.get(k) || []), i]); }
  return { html: '<h1 style="margin-bottom:26px">Historial</h1>' + ([...g].map(([k, l]) => bloque(esc(k), trackTable(l.map(it => ({ it })), { play: i => play(l.map(qFromItem), i, 'Historial') }).html)).join('') || vacio('recientes', 'Nada todavía', 'Lo que escuches de tu biblioteca saldrá aquí.')), bind: bindCards };
};
Pages.avisos = () => { const l = avisos(); surco.ls.set('avisos', l.map(a => ({ ...a, leido: true }))); setTimeout(pintaAvatar);
  return { html: `<h1 style="margin-bottom:18px">Avisos</h1>${l.map(a => `<button class="fila" ${a.page ? `data-go="${a.page}"` : ''}>${cuadro(/^dl/.test(a.id) ? 'down' : /^am/.test(a.id) ? 'amigos' : /^nov/.test(a.id) ? 'viernes' : 'aviso')}<span class="txt"><b class="libre">${esc(a.txt)}</b><small>${new Date(a.t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}</small></span></button>`).join('') || vacio('avisos', 'Todo al día', 'Aquí verás las novedades de tus artistas, las peticiones de amistad y si falla alguna descarga.')}`, bind: bindCards }; };
const horas = ms => { const h = ms / 36e5; return h >= 10 ? mil(Math.round(h)) + ' h' : h >= 1 ? h.toFixed(1).replace('.', ',') + ' h' : Math.round(ms / 6e4) + ' min'; };
function estadisticas() {
  const H = surco.historial(), r = { total: 0, n: 0, hs: Array(24).fill(0), sem: [], ant: 0, desc: 0, salta: null, combo: null, racha: 0, mejor: 0 }, ahora = Date.now(), hace = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; }, dd = d => H.d[surco.dia(d)] || [0, 0];
  for (const it of LIB.items) { const a = H.t[it.id], p = plays(it); r.n += p; r.total += a && a[5] ? a[5] : p * (it.secs || 200) * 850; if (!a) continue; a[4].forEach((x, i) => { r.hs[i] += x; }); if (a[3] && ahora - a[3] < 30 * DIA && a[0]) r.desc++; if (a[2] >= 3 && (!r.salta || a[2] > r.salta[1])) r.salta = [it, a[2]]; }
  for (let i = 6; i >= 0; i--) r.sem.push([i ? 'DLMXJVS'[hace(i).getDay()] : 'Hoy', dd(hace(i))[1]]); for (let i = 7; i < 14; i++) r.ant += dd(hace(i))[1];
  r.deDia = [6, 5, 4, 3, 2, 1, 0].map(n => { const a = hace(n).setHours(0, 0, 0, 0), b = hace(n).setHours(24, 0, 0, 0); let m = null; for (const it of LIB.items) { const u = ultima(it); if (it.cover && u >= a && u < b && (!m || plays(it) > plays(m))) m = it; } return m; });
  r.semana = r.sem.reduce((a, x) => a + x[1], 0); let i = dd(hace(0))[0] ? 0 : 1; while (dd(hace(i))[0]) { r.racha++; i++; }
  const ds = Object.keys(H.d).filter(k => H.d[k][0]).sort(); r.dias = ds.length; let run = 0, pv = null; for (const k of ds) { const t = Date.UTC(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6)); run = pv && t - pv === DIA ? run + 1 : 1; r.mejor = Math.max(r.mejor, run); pv = t; }
  for (const [k, n] of Object.entries(H.x)) { const [a, b] = k.split('>').map(x => BY.get(x)); if (n >= 2 && a && b && (!r.combo || n > r.combo[2])) r.combo = [a, b, n]; }
  r.hora = Math.max(...r.hs) ? r.hs.indexOf(Math.max(...r.hs)) : -1; return r;
}
/** Cada día es un lomo: el color y un trozo de la portada de lo que más pusiste de lo de ese día */
const barra = (s, i, h) => { const it = s.deDia[i]; return h < 44 || !it?.cover ? `<i style="height:${Math.max(4, h)}px"></i>` : `<i class="lomoD" aria-label="${esc(it.song)}" data-url="${esc(it.cover)}" style="height:${h}px;${tonoLomo(it.song, Tinte.sabe(it.cover), 1)}" data-claro="1"><img src="${esc(it.cover)}" alt=""></i>`; };
Pages.stats = () => {
  const s = estadisticas(); if (!s.n) return { html: vacio('stats', 'Aún no hay escuchas', 'Pon música y aquí verás cuánto escuchas, tus rachas y tus favoritas.') };
  const mx = Math.max(1, ...s.sem.map(x => x[1])), hm = Math.max(1, ...s.hs), d = s.ant ? (s.semana - s.ant) / s.ant * 100 : null, top = orden(LIB.items.filter(plays), i => plays(i) + ultima(i) / 1e14).slice(0, 10), rows = top.map(it => ({ it }));
  const ar = artistas().filter(a => a.p).sort((a, b) => b.p - a.p).slice(0, 10), ls = orden(LIB.lists.filter(cEscuchas), cEscuchas).slice(0, 4), [num, uni] = horas(s.semana).split(' ');
  const per = s.hora < 0 ? '' : s.hora >= 5 && s.hora < 12 ? 'por las mañanas' : s.hora >= 12 && s.hora < 17 ? 'al mediodía' : s.hora >= 17 && s.hora < 22 ? 'por las tardes' : 'por las noches';
  const cu = [s.combo && ['cola', 'Tu combo', `Después de «${s.combo[0].song}» sueles poner «${s.combo[1].song}».`], s.salta && ['next', 'La que más te saltas', `«${s.salta[0].song}», ${s.salta[1]} veces.`], s.mejor > 1 && ['stats', 'Tu mejor racha', `${s.mejor} días seguidos con música.`], s.desc && ['viernes', 'Este mes has estrenado', nc(s.desc) + '.'], s.dias && ['reloj', 'Días con música', `${mil(s.dias)} desde que Surco lleva la cuenta.`]].filter(Boolean);
  const cara = top[0]; return { der: `<button class="ib" id="stC" aria-label="Compartir">${ic('share')}</button>`, html: `<h1 style="margin-bottom:18px">Tus estadísticas</h1><div class="cartel1"><span class="vin"><i>${cover(cara.cover, cara.song)}</i></span><p>En los últimos 7 días</p><b class="cifra">${num}<small>${uni === 'h' ? (num === '1' ? 'hora' : 'horas') : 'minutos'}</small></b><p>${d == null ? 'Es tu primera semana con la cuenta puesta.' : Math.abs(d) < 5 ? 'Más o menos lo mismo que la semana pasada.' : `Un ${Math.round(Math.abs(d))} % ${d > 0 ? 'más' : 'menos'} que la semana pasada.`}</p></div>
      ${bloque('Tu semana', `<div class="barras">${s.sem.map(([l, v], i) => `<div class="${i === 6 ? 'hoy' : ''}"><span>${v ? (v < 36e5 ? `${Math.round(v / 6e4)} min` : `${Math.floor(v / 36e5)} h ${String(Math.floor(v / 6e4) % 60).padStart(2, '0')}`) : ''}</span>${barra(s, i, v / mx * 128)}<b>${l}</b></div>`).join('')}</div>`)}
      ${bloque('Desde el principio', `<div class="tres"><div><b class="rotulo">${mil(s.n)}</b><small>escuchas</small></div><div><b class="rotulo">${s.racha}</b><small>${s.racha === 1 ? 'día' : 'días'} de racha</small></div><div><b class="rotulo">${horas(s.total)}</b><small>en total</small></div></div>`)}
      ${s.hora >= 0 ? bloque('Tus horas', `<div class="hrs">${s.hs.map((v, i) => `<i class="${i === s.hora ? 'hoy' : ''}" style="height:${Math.max(4, v / hm * 84)}px"></i>`).join('')}</div><div class="ejes"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div>`, { sub: `Escuchas sobre todo ${per}, a las ${s.hora}.` }) : ''}
      ${bloque('Tus canciones', trackTable(rows, { puesto: true, veces: r => plays(r.it), play: i => play(top.map(qFromItem), i, 'Tus canciones') }).html)}${ar.length ? bloque('Tus artistas', tira(ar.map(a => fichaArtista(a.n, a.cara, `${mil(a.p)} ${a.p === 1 ? 'escucha' : 'escuchas'}`)).join(''), 'chica')) : ''}${ls.length ? bloque('Tus listas', ls.map(l => `<button class="fila" data-l="${esc(l.name)}">${lcv(l)}<span class="txt"><b>${esc(l.name)}</b><small>${mil(cEscuchas(l))}\u00a0escuchas</small></span></button>`).join('')) : ''}
      ${cu.length ? bloque('Curiosidades', cu.map(([i, a, b]) => `<div class="fila">${cuadro(i)}<span class="txt"><b>${a}</b><small class="libre">${esc(b)}</small></span></div>`).join('')) : ''}<p class="firma">Una escucha cuenta a partir de 30 segundos. Solo las ves tú.</p>`, bind: v => { bindCards(v); tineLomos(v); buscaCaras(ar.map(a => a.n)); el('stC', () => Postal.semana({ num, uni, d, top, ar, s })); } };
};

// ============================================================ ajustes
const TONOS = [['Tomate', { h: 38, k: 1 }, 0], ['Mostaza', { h: 72, k: 1 }, 1], ['Botella', { h: 163, k: .7 }, 2], ['Petróleo', { h: 198, k: .85 }, 9], ['Cobalto', { h: 266, k: 1 }, 3], ['Ciruela', { h: 0, k: .85 }, 4]];
let admin = { t: 0, d: null };
/** Las que has dicho que no: para echarse atrás */
Pages.nogustan = () => { const l = [...surco.noGustan().values()], rows = l.map(s => { const y = mia(s); return y ? { it: y } : { s }; }); return { titulo: 'No me gusta', html: l.length ? `<h1>No me gusta</h1><p class="nota" style="margin:10px 0 18px">No salen en el DJ, los mixes, la radio ni las listas de la semana. Toca la equis para quitar una de aquí.</p>${trackTable(rows, { play: i => play(rows.map(qDe), i, 'No me gusta', 'nogustan'), boton: { i: 'x', t: 'Quitar de «No me gusta»', f: r => diNoGusta(r.it || r.s, false) } }).html}` : vacio('nogusta', 'Aquí no hay nada', 'Cuando una canción no te guste, toca el corazón tachado mientras suena.'), bind: bindCards }; };
Pages.settings = async () => {
  CFG = surco.cfgGet();
  const y = surco.yo(), c = surco.srv(), e = await Promise.race([surco.espacio(), sleep(150).then(() => ({ canciones: LIB.items.filter(i => i.local).length, bytes: 0 }))]), hoy = new Date().toISOString().slice(0, 10), adm = y && y.admin && c.base ? admin.d : null;
  // lo del administrador se pide aparte, para que la página salga al momento
  if (y && y.admin && c.base && Date.now() - admin.t > 4000) { admin.t = Date.now(); surco.pide('/api/admin/todo').then(d => { admin = { t: Date.now(), d }; if (router.cur.page === 'settings') router.render(true); }).catch(() => {}); }
  const via = c.via === 'túnel' ? 'Conectado' : c.via === 'directa' ? 'Conectado directamente a casa' : 'Conectado', fs = c.sinc && new Date(c.sinc), sinc = fs ? (fs.toDateString() === new Date().toDateString() ? 'hoy, ' : `el ${fs.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}, `) + hora(fs) : null;
  const llave = (id, on, t, s) => `<button class="aj ${on ? 'on' : ''}" id="${id}" role="switch" aria-checked="${on}"><span class="txt"><b>${t}</b><small>${s}</small></span><i class="llave"></i></button>`, irA = (id, i, t, s) => `<button class="aj" id="${id}">${ic(i)}<span class="txt"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span>${ic('right')}</button>`;
  return { html: `<h1>Ajustes</h1>
      <section class="grupo"><div class="aj">${avatar('gr')}<span class="txt"><b>${y ? esc(y.nombre) : 'Sin cuenta'}</b><small>${y ? (sinc ? 'Sincronizado ' + sinc.replace(/ /g, '\u00a0') : 'Tus listas se guardan en tu cuenta') : 'Tu música está solo en este móvil'}</small></span>${y ? '' : '<button class="bt pri peq" id="sEnt">Entrar</button>'}</div></section>
      <section class="grupo"><h2>Aspecto</h2><div class="aj col"><span class="txt"><b>Color</b><small>${CFG.tinte ? TONOS.find(t => t[1].h === CFG.tinte.h && t[1].k === CFG.tinte.k)?.[0] || 'Fijo' : 'Cambia con cada portada'}</small></span><div class="tintes"><button class="deldisco ${CFG.tinte ? '' : 'on'}" data-tin="-1" aria-label="El de cada disco"></button>${TONOS.map(([n, t, p], i) => `<button data-tin="${i}" class="${CFG.tinte && CFG.tinte.h === t.h && CFG.tinte.k === t.k ? 'on' : ''}" style="background:linear-gradient(156deg, ${Arte.PAL[p][0]} 50%, ${Arte.PAL[p][1]} 50%)" aria-label="${n}"></button>`).join('')}</div></div></section>
      <section class="grupo"><h2>Música</h2>
        <div class="aj col"><span class="txt"><b>Al guardar una canción</b></span>${seg('m', ['Solo guardarla', 'Descargarla'], CFG.saveMode === 'download' ? 1 : 0)}</div>
        <div class="aj col"><span class="txt"><b>Calidad de las descargas</b><small>${['1 MB', '0,7 MB', '0,5 MB'][CFG.calidad || 0]} por minuto</small></span>${seg('cal', ['Alta', 'Normal', 'Ahorro'], CFG.calidad || 0)}</div>
        ${llave('sPre', !CFG.ahorro, 'Preparar lo que ves', 'Suena al instante, pero gasta más datos')}
        <div class="aj"><span class="txt"><b>Preparadas</b><small>${mb(surco.cacheBytes())} de 500 MB. Se renuevan solas</small></span><button class="bt sec peq" id="sVac">Vaciar</button></div>${irA('sNo', 'nogusta', 'No me gusta', surco.noGustan().size ? nc(surco.noGustan().size) + ' que no te propongo' : 'Las que marques no te vuelven a salir')}</section>
      <section class="grupo"><h2>En este móvil</h2><div class="aj"><span class="txt"><b>${nc(e.canciones)} ${e.canciones === 1 ? 'descargada' : 'descargadas'}</b><small>${mb(e.bytes)}. Si borras la app, se pierden</small></span></div>${instala ? irA('sIns', 'down', 'Instalar la aplicación', 'Con su icono y a pantalla completa') : ''}${irA('sFil', 'archivo', 'Añadir archivos de música')}${irA('sSpo', 'share', 'Traer de Spotify')}${irA('dImp', 'cloud', 'Importar datos de Surco')}${irA('dExp', 'archivo', 'Exportar mis datos')}</section>
      ${adm ? `<section class="grupo"><h2>Administrar</h2>${irA('aInv', 'mas-amigo', 'Invitar a alguien', 'Le mandas un mensaje y, al entrar, ya sois amigos')}${adm.usuarios.map(u => `<div class="aj"><span class="ava">${Arte.cara(u.nombre)}</span><span class="txt"><b>${esc(u.nombre)}</b><small>${u.admin ? 'Administrador. ' : ''}${u.visto ? 'Última vez el ' + new Date(u.visto).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : 'Aún no ha entrado'}</small></span><button class="ib" data-us="${esc(u.id)}" aria-label="Opciones">${ic('more')}</button></div>`).join('')}${irA('aCop', 'servidor', 'Copia de seguridad', `Cuentas y listas de todos. Hay ${nc(adm.audio.canciones)} preparadas en el servidor (${mb(adm.audio.bytes)})`)}${irA('aDia', 'servidor', 'Diagnóstico', 'Qué le pasa al servidor, para copiarlo y mandarlo')}</section>` : ''}
      <section class="grupo"><h2>Avanzado</h2><div class="aj">${ic('servidor')}<span class="txt"><b>Servidor</b><small><i class="punto ${c.base ? 'ok' : ''}"></i>${c.base ? via : c.hay ? 'No responde. Lo descargado suena igual' : 'Todavía no está puesto en marcha'}</small></span>${c.hay && !c.base ? '<button class="bt sec peq" id="sRec">Probar</button>' : ''}<button class="bt sec peq" id="sDir">Cambiar</button></div><details><summary class="aj">${ic('velocidad')}<span class="txt"><b>Velocidad</b><small>Lo que han tardado en sonar las últimas</small></span></summary>${TIEMPOS.map(([a, m, t]) => `<div class="vel"><span class="una">${esc(a)}</span><small>${m}, ${(t / 1000).toFixed(2).replace('.', ',')} s</small></div>`).join('') || '<p class="nota" style="padding-top:10px">Pon una canción y vuelve aquí.</p>'}</details></section>${y ? `<section class="grupo"><h2>Cuenta</h2>${irA('sCla', 'llave', 'Cambiar la contraseña')}<button class="aj rojo" id="sSal">${ic('salir')}<span class="txt"><b>Cerrar sesión</b></span></button></section>` : ''}
      <p class="firma">Surco ${surco.VERSION}<br>${screen.width}×${screen.height}, ${innerWidth}×${innerHeight}<br><button id="sAni">${Anillo.on ? 'Anillo conectado' : 'Anillo'}</button></p>`,
    bind: v => {
      const dir = () => ask('Cambiar de servidor', '', async t => {
        const [u, cod] = t.replace(/\s+/g, '').split('#'); toast('Conectando…');
        try {
          let ok = await surco.setServidor(u);
          for (let k = 0; !ok && k < 2; k++) { toast('Sigo intentándolo…'); await sleep(2500); ok = await surco.conecta(); }   // el nombre tarda un poco en apuntar a la dirección nueva
          if (ok && cod && !surco.yo()) { surco.setInvitacion(cod); surco.setSolo(null); return location.reload(); }
          toast(ok ? 'Conectado al servidor nuevo' : 'Guardado, pero no responde. ¿Está encendido?');
        } catch (x) { toast(x.message); } router.render(true); }, { pista: 'Nombre de DuckDNS o dirección', si: 'Conectar' });
      el('sEnt', () => { surco.setSolo(null); location.reload(); });
      el('sSal', () => confirmBox('¿Cerrar sesión?', 'Tus listas se quedan guardadas en tu cuenta. Las canciones descargadas siguen en este móvil.', 'Cerrar sesión', async () => { audio.pause(); await surco.sal(); location.reload(); }));
      el('sRec', async () => { toast('Conectando…'); toast(await surco.conecta() ? 'Conectado' : 'No responde'); router.render(true); });
      el('sDir', dir); el('sIns', instalaYa); el('sFil', eligeMusica); el('sSpo', () => router.go('spotify')); el('dImp', eligeDatos); el('dExp', () => comparte(`Surco-datos-${hoy}.json`, surco.dataExport()));
      el('sCla', () => modal(`<h3>Cambiar la contraseña</h3><input class="f" id="c1" type="password" placeholder="La de ahora" autocomplete="current-password"><input class="f" id="c2" type="password" placeholder="La nueva (8 letras o más)" autocomplete="new-password"><div class="row2"><button class="bt sec" id="cNo">Cancelar</button><button class="bt pri" id="cOk">Cambiar</button></div>`, () => {
        el('cNo', closeModal);
        el('cOk', async () => { try { const viejo = $('#c1').value, nueva = $('#c2').value; await surco.pide('/api/clave', { vieja: viejo, nueva }); await surco.entra({ nombre: y.nombre, pass: nueva }); closeModal(); toast('Contraseña cambiada'); } catch (x) { toast(x.message); } });
      }));
      el('sAni', () => Anillo.pulsa());
      el('aInv', invita);
      el('aCop', async () => { try { const o = await surco.pide('/api/admin/copia', null, 60000); modal(`<h3>Copia lista</h3><p class="apagado">Guárdala fuera del servidor y no la compartas: lleva las cuentas de todos.</p><button class="bt pri ancho" id="gC">Guardar</button>`, () => el('gC', () => { closeModal(); comparte(`surco-copia-${hoy}.json`, o); })); } catch (x) { toast(x.message); } });
      el('aDia', async () => { toast('Mirando…'); try { const { texto } = await surco.pide('/api/admin/diagnostico', null, 40000); modal(`<h3>Diagnóstico</h3><p class="apagado">No lleva contraseñas. Cópialo entero.</p><button class="bt pri ancho" id="dgC">Copiar</button><pre class="dgT">${esc(texto)}</pre>`, () => el('dgC', async () => { try { await navigator.clipboard.writeText(texto); toast('Copiado'); } catch { toast('Mantén pulsado el texto para copiarlo'); } })); } catch (x) { toast(x.codigo === 404 ? 'Actualiza el servidor para verlo' : x.message); } });
      el('sPre', () => { surco.cfgSet({ ahorro: !CFG.ahorro }); router.render(true); }); el('sNo', () => router.go('nogustan')); el('sVac', async () => { await surco.cacheVacia(); Cal.hechas.clear(); toast('Vaciado'); router.render(true); });
      v.onclick = ev => {
        const m = ev.target.closest('[data-m]'), cal = ev.target.closest('[data-cal]'), t = ev.target.closest('[data-tin]'), us = ev.target.closest('[data-us]');
        if (m || cal || t) { toque(); surco.cfgSet(m ? { saveMode: +m.dataset.m ? 'download' : 'cloud' } : cal ? { calidad: +cal.dataset.cal } : { tinte: +t.dataset.tin < 0 ? null : TONOS[+t.dataset.tin][1] }); CFG = surco.cfgGet(); if (t) { pintaTinte(); if (P.cur) tine($('#now'), P.tinte); } router.render(true); }
        if (us) { const id = us.dataset.us; menu(ev, [
          { label: 'Ponerle otra contraseña', icon: 'llave', run: () => ask('Contraseña nueva para ' + id, '', async n => { try { await surco.pide('/api/admin/clave', { id, nueva: n }); toast('Cambiada. Ya puede entrar con ella'); } catch (x) { toast(x.message); } }) },
          id !== y.nombre.toLowerCase() && { label: 'Borrar la cuenta', icon: 'trash', rojo: true, run: () => confirmBox(`¿Borrar a ${id}?`, 'Se borran su cuenta y sus listas del servidor. No se puede deshacer.', 'Borrar', async () => { try { await surco.pide('/api/admin/borrar', { id }); admin.t = 0; router.render(true); } catch (x) { toast(x.message); } }) }], id); }
      };
    } };
};
surco.on('conexion', () => { if (router.cur && router.cur.page === 'settings' && !hayModal()) router.render(true); });

// Surco web — piezas que usa toda la interfaz: fundas, hojas que suben, ventanas, avisos y gestos.
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const raiz = document.documentElement;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, f) => `<svg class="i" aria-hidden="true"><use href="#i-${n}${f ? '-f' : ''}"/></svg>`;
const norm = Lyrics.norm;
const fmt = s => { if (!isFinite(s) || s <= 0) return '0:00'; s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const larga = s => { s = Math.round(s / 60); return (s < 60 ? s + ' min' : Math.floor(s / 60) + ' h' + (s % 60 ? ' ' + (s % 60) + ' min' : '')).replace(/ /g, '\u00a0'); };
/** 1.768.501 → 1,8 M de */
const gente = n => n >= 1e6 ? (n / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' M de' : n >= 1e4 ? mil(Math.round(n / 1e3)) + ' mil' : mil(n);
const mil = n => Number(n).toLocaleString('es-ES', { useGrouping: 'always' });
const nc = n => mil(n) + (n === 1 ? '\u00a0canción' : '\u00a0canciones');
/** Un nombre que no se parte entre dos líneas */
const nb = s => String(s).length < 22 ? String(s).replace(/ /g, '\u00a0') : String(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const el = (id, f) => { const b = document.getElementById(id); if (b) b.onclick = f; };
const quieto = matchMedia('(prefers-reduced-motion: reduce)');

/** Un golpecito en la mano al hacer algo (Android vibra; en iPhone lo da el interruptor del sistema) */
function toque() {
  try {
    if (navigator.vibrate) return void navigator.vibrate(8);
    const l = document.createElement('label'); l.ariaHidden = 'true'; l.style.display = 'none'; l.innerHTML = '<input type="checkbox" switch>'; document.head.append(l); l.click(); l.remove();
  } catch {}
}

/** Aviso corto. Con «deshaz» lleva un botón para volver atrás */
function toast(t, deshaz) {
  const e = $('#toast'); e.textContent = t; e.classList.toggle('conBoton1', !!deshaz);
  if (deshaz) { const b = document.createElement('button'); b.textContent = 'Deshacer'; b.onclick = () => { toque(); e.classList.remove('on'); deshaz(); }; e.append(b); }
  e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), deshaz ? 5000 : Math.max(2400, t.length * 55));
}

// ============================================================ fundas
const FOTOS = new Set();   // las que ya se han visto salen sin aparecer poco a poco
const esYt = u => /ytimg\.com\/vi/.test(u) && !/maxres|mqdefault/.test(u);   // traen franjas negras arriba y abajo
const foto = (u, s) => `<img src="${esc(u)}" alt="" draggable="false" data-nom="${esc(s)}" class="${esYt(u) ? 'yt ' : ''}${FOTOS.has(u) ? 'ok' : ''}"${FOTOS.has(u) ? '' : ' loading="lazy"'}>`;
const cambiaFoto = i => { const t = document.createElement('div'); t.innerHTML = Arte.svg(i.dataset.nom); i.replaceWith(t.firstChild); };
document.addEventListener('load', e => { const i = e.target; if (i.tagName === 'IMG') { if (i.naturalWidth === 120 && i.naturalHeight === 90 && i.dataset.nom && esYt(i.getAttribute('src'))) return i.dispatchEvent(new Event('error')); /* YouTube manda una foto gris cuando el vídeo ya no está */ i.classList.add('ok'); FOTOS.add(i.getAttribute('src').replace(/[?&]r=1$/, '')); } }, true);
document.addEventListener('error', e => { const i = e.target; if (i.tagName !== 'IMG' || !i.dataset.nom) return;
  // un corte de red no es una foto rota: se prueba otra vez antes de darla por perdida
  if (!i.dataset.r && !i.naturalWidth) { i.dataset.r = 1; e.stopImmediatePropagation(); setTimeout(() => { const u = i.getAttribute('src'); i.loading = 'eager'; i.src = u + (u.includes('?') ? '&' : '?') + 'r=1'; }, 1500); return; }
  setTimeout(() => i.isConnected && cambiaFoto(i)); }, true);

/** Funda cuadrada: la foto y, si no hay, un dibujo que sale del nombre */
const fundaDJ = `<svg viewBox="12 4 120 120"><rect x="-20" y="-30" width="200" height="200" fill="#EE5530"/>${Arte.gato}</svg>`, fundaDJ0 = `<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#EE5530"/><circle cx="50" cy="50" r="44" fill="none" stroke="#1A0F0D" stroke-width="1.500"/><path d="M50 22v20M50 58v20" stroke="#1A0F0D" stroke-width="0"/><text x="50" y="39" text-anchor="middle" font-size="25" fill="#1A0F0D" style="font-weight:880;font-stretch:75%">MODO</text><text x="50" y="82" text-anchor="middle" font-size="31" fill="#F7E7CE" style="font-weight:880;font-stretch:75%">DJ</text></svg>`;
const cover = (url, nombre, cls = '', dentro = '') => `<span class="cv ${cls}">${url ? foto(url, nombre || '?') : nombre === 'Modo DJ' ? fundaDJ : Arte.svg(nombre || '?')}${dentro}</span>`;
const cuadro = (ico, cls = '') => `<span class="cv icono ${cls}">${ic(ico)}</span>`;
function mosaic(urls, nombre, cls = '') {
  const u = [...new Set(urls.filter(Boolean))];
  return u.length >= 4 ? `<span class="cv cuatro ${cls}">${u.slice(0, 4).map(x => cover(x, nombre)).join('')}</span>` : cover(u[0], nombre, cls);
}
/** Funda de papel de una lista: por el agujero se ve la galleta, con la portada de una de sus canciones */
const galleta = (url, nombre) => url ? cover(url, nombre, 'gal') : `<span class="cv gal" style="background:${Arte.pal(nombre)[1]}"></span>`;
const sobre = (nombre, url, cls = '') => `<span class="cv sobre ${cls}" style="--dos:${Tinte.pareja(Arte.pal(nombre)).osc};--dcl:${Tinte.pareja(Arte.pal(nombre)).claro}">${Arte.sobre(nombre)}<i></i>${galleta(url, nombre)}</span>`;
const portadaDe = l => l.ids.slice(0, 40).map(i => BY.get(i)?.cover).find(Boolean);
/** «Canción (feat. Fulano)»: el título, limpio, y los invitados, con el artista */
const FEAT = /\s*[([]\s*(?:feat\.?|ft\.?|featuring|with|con)\s+([^)\]]+)[)\]]|\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i, BANDA = /\s*[([]\s*(?:music\s+)?(?:from|de la película|original (?:motion|score|sound))\b[^)\]]*[)\]]\s*$/i, REMASTER = /\s*[-–([]\s*(?:\d{4}\s+)?(?:digital\s+)?remaster(?:ed|izad[oa])?(?:\s+\d{4})?(?:\s+version)?\s*[)\]]?\s*$/i;
const ARTS = surco.ls.get('arts', {});   // canción → todos sus artistas (0 = solo uno)
function partes(s) {
  let t = s.song || '', a = s.artist || ''; const todos = ARTS[norm(a) + '|' + norm(t)]; if (todos) a = todos; const m = FEAT.exec(t);
  if (m) { const f = (m[1] || m[2]).trim(); t = t.replace(m[0], ' ').replace(/\s+/g, ' ').trim() || t; if (!todos && !norm(a).includes(norm(f))) a = a ? `${a}, ${f}` : f; }
  t = t.replace(BANDA, '') || t; return { t: t.replace(REMASTER, '') || t, a };
}
const deArte = c => { const m = /^arte:(\d+)\.(\d+)$/.exec(c || ''); return m ? { fig: +m[1], pal: +m[2] } : null; };
const esSobre = l => !l.cover && !l.album && l.name !== 'Favoritas';
/** Funda de una lista o un disco: la suya, el corazón de Favoritas o la de papel */
function lcv(l, cls = '') {
  const a = deArte(l.cover); if (a) return `<span class="cv ${cls}">${Arte.svg(l.name, a)}</span>`;
  if (l.cover === 'mosaico') return mosaic(l.ids.slice(0, 40).map(i => BY.get(i)?.cover), l.name, cls);
  if (l.cover) return cover(l.cover, l.name, cls);
  if (l.name === 'Favoritas') return `<span class="cv fav ${cls}">${ic('heart', true)}</span>`;
  return l.album ? cover(portadaDe(l), l.name, cls) : sobre(l.name, portadaDe(l), cls);
}
/** La funda con el disco asomando */
const conDisco = (cv, gal = '') => `<span class="conDisco"><span class="vin"><i>${gal}</i></span>${cv}</span>`;
/** Lo mismo con una lista: su nombre va impreso en la galleta */
const conFunda = l => conDisco(lcv(l), Arte.etiqueta(l.name, l.album ? deQuien(l) : nc(l.ids.length)));
/** El cuerpo más grande con el que un título cabe en ese ancho sin partir palabras */
const reparte = (() => { let x = null; return (t, ancho, max, lineas = 3) => {
  x = x || document.createElement('canvas').getContext('2d'); x.font = '850 100px SurcoE'; const ps = String(t).trim().split(/\s+/), w = ps.map(p => x.measureText(p).width / 100), sp = 0.27;
  for (let s = max; ; s--) { const l = [[]]; let a = 0, cabe = true; ps.forEach((p, i) => { const q = w[i] * s; if (q > ancho) cabe = false; if (a && a + sp * s + q > ancho) { l.push([p]); a = q; } else { l[l.length - 1].push(p); a += (a ? sp * s : 0) + q; } }); if ((cabe && l.length <= lineas) || s <= 22) return { s, l: l.map(y => y.join(' ')) }; } }; })();
const cuerpo = (...a) => reparte(...a).s;
/** El ancho de la página: el del móvil o, en el ordenador, el de la columna de en medio */
const anchoV = () => raiz.classList.contains('pc') ? $('#view').clientWidth : Math.min(innerWidth, 560);
/** Cabecera de listas, mixes y fusiones: a un lado el título y lo que se hace con ella; al otro, el dibujo hasta el borde */
function partida({ t, art, datos = '', antes = '', debajo = '', acc = '', id, max = 44, pal }) {
  const pc = raiz.classList.contains('pc'), an = anchoV(), ar = pc ? Math.min(an * 0.4, 280) : Math.min(an * 0.47, 220), s = cuerpo(t, an - (pc ? 32 : 20) - ar - 16, pc ? 76 : max); art = art.replace(/<svg(?![^>]*preserveAspectRatio)(?![^>]*class="i)/g, '<svg preserveAspectRatio="xMidYMid slice"');
  if (pal) { const c = Tinte.pareja(pal); art = art.replace(new RegExp(c.osc, 'gi'), Tinte.sube(c.campo)); }   // un punto más claro que la cabecera: el dibujo se ve entero
  return `<div class="campo partida" style="--ar:${Math.round(ar)}px"><div class="izq">${antes}<h1 style="font-size:${s}px">${esc(t)}</h1><p class="datos">${datos}</p>${debajo}${acc}</div>${id ? `<button class="art" id="${id}" aria-label="Cambiar el nombre o la portada">${art}</button>` : `<div class="art">${art}</div>`}</div>`;
}
/** Funda dibujada con el título escrito encima */
const cartel = (t, i, gen) => { const p = Arte.PAL[i % 12]; return `<span class="cv cartel" style="background:${p[0]};color:${p[1]}">${gen ? Arte.genero(t, i).replace('viewBox="0 0 170 104"', 'viewBox="66 0 104 104"') : Arte.cartel(i)}<b>${esc(t)}</b></span>`; };
const disquito = (url, nombre, gira) => `<span class="disquito ${gira ? 'gira' : ''}">${cover(url, nombre)}</span>`;

/** De un dibujo, el primero de sus colores que no sea crema */
const tintePal = p => p.map(Tinte.hex).find(t => t.k > 0.6) || Tinte.hex(p[0]);
const tinteContra = Tinte.pareja;
/** Color de una lista (el de su funda o el de su primera canción) */
function tinteLista(l) {
  const a = deArte(l.cover); if (a) return Promise.resolve(tinteContra(Arte.PAL[a.pal % Arte.PAL.length]));
  if (l.name === 'Favoritas' && !l.cover) return Promise.resolve(Tinte.pareja(['#F2C4CE', '#7A1E33']));
  if (esSobre(l)) return Promise.resolve(tinteContra(Arte.pal(l.name)));
  // de las cuatro portadas que se ven, la que más color tenga
  const us = l.cover && l.cover !== 'mosaico' ? [l.cover] : [...new Set(l.ids.slice(0, 40).map(i => BY.get(i)?.cover).filter(Boolean))].slice(0, l.album ? 1 : 4);
  return us.length ? Promise.all(us.map(Tinte.deUrl)).then(ts => ts.filter(Boolean).sort((a, b) => b.k - a.k)[0] || null) : Promise.resolve(tintePal(Arte.pal(l.name)));
}
const tinteDe = (url, nombre) => url ? Tinte.deUrl(url) : Promise.resolve(tintePal(Arte.pal(nombre || '?')));

// ============================================================ hojas: suben desde abajo y se quitan tirando de ellas
let hojaOn = null;
/** El color de lo que hay detrás: el disco si estás en el reproductor, o el de la página */
const tinteAqui = () => (!$('#now').classList.contains('off') && P.tinte) || router.tinte || null;
/** Tiñe un elemento con el color de un disco o, si no hay ninguno, con el de la casa. En Ajustes se puede dejar uno fijo */
function tine(e, t) { t = CFG.tinte || t; Tinte.pon(e, t || Tinte.BASE); e.classList.toggle('casa', !t); if (e === document.body) { const m = $('#mini'); if (m) for (const x of ['h', 'k']) m.style.setProperty(`--${x}p`, e.style.getPropertyValue('--' + x)); } }
function abreHoja(h) { tine(h, tinteAqui()); if (hojaOn && hojaOn !== h) hojaOn.classList.remove('on'); hojaOn = h; const enc = hayModal(); h.classList.toggle('encima', enc); $('#velo').classList.toggle('encima', enc); h.style.transform = ''; void h.offsetHeight; h.classList.add('on'); $('#velo').classList.add('on'); }
function cierraHoja() { if (!hojaOn) return; hojaOn.style.transform = ''; hojaOn.classList.remove('on'); hojaOn = null; $('#velo').classList.remove('on'); }
/** Tirar hacia abajo para cerrar. «puede» dice si en ese punto se puede tirar */
function tirable(caja, cierra, puede) {
  let y0 = 0, t0 = 0, d = 0, va = 0;
  caja.addEventListener('touchstart', e => { va = e.touches.length === 1 && puede(e.target) ? 1 : 0; y0 = e.touches[0].clientY; t0 = Date.now(); d = 0; }, { passive: true });
  caja.addEventListener('touchmove', e => {
    if (!va) return; d = e.touches[0].clientY - y0;
    if (va === 1) { if (d < 5) { if (d < -4) va = 0; return; } va = 2; caja.classList.add('arrastra'); }
    e.preventDefault(); caja.style.transform = `translateY(${Math.max(0, d - 5)}px)`;
  }, { passive: false });
  const fin = () => { if (va !== 2) { va = 0; return; } va = 0; caja.classList.remove('arrastra'); void caja.offsetHeight; if (d > 130 || (d > 30 && d / (Date.now() - t0) > 0.5)) { cierra(); requestAnimationFrame(() => { caja.style.transform = ''; }); } else caja.style.transform = ''; };
  caja.addEventListener('touchend', fin); caja.addEventListener('touchcancel', fin);
}
const arriba = t => { const c = t.closest('.cuerpo, .opts'); return (!c || c.scrollTop <= 0) && !t.closest('.asa, input, textarea, .slider'); };
for (const h of ['#menu', '#queue']) tirable($(h), cierraHoja, arriba);
$('#velo').onclick = () => cierraHoja();

/** Opciones. cab: texto, o { cv, t, s } para enseñar de qué son */
function menu(ev, items, cab) {
  if (ev && ev.preventDefault) { ev.preventDefault(); ev.stopPropagation(); }
  const m = $('#menu'), ops = items.filter(Boolean);
  const equis = `<button class="ib" data-cierra="1" aria-label="Cerrar">${ic('x')}</button>`, c = !cab ? '' : typeof cab === 'string' ? `<div class="hojaCab"><h2>${esc(cab)}</h2>${equis}</div>` : `<div class="hojaCab">${cab.cv || ''}<div class="txt"><b>${esc(cab.t)}</b>${cab.s ? `<small class="una">${esc(cab.s)}</small>` : ''}</div>${equis}</div>`;
  m.innerHTML = `<div class="asidero"></div>${c}<div class="cuerpo">${ops.map((it, i) => it === '-' ? '<hr>' : `<button class="op ${it.rojo ? 'rojo' : ''}" role="menuitem" data-i="${i}">${it.cv || (it.icon ? ic(it.icon, it.lleno) : '')}<span class="txt">${esc(it.label)}${it.nota ? `<small>${esc(it.nota)}</small>` : ''}</span>${it.on ? '<svg class="i si"><use href="#i-check"/></svg>' : ''}</button>`).join('')}</div>`;
  m.onclick = e => { if (e.target.closest('[data-cierra]')) return cierraHoja(); const b = e.target.closest('button[data-i]'); if (!b) return; cierraHoja(); ops[+b.dataset.i].run(e); };
  abreHoja(m); $('.cuerpo', m).scrollTop = 0;
}
const cierraMenu = cierraHoja;

/** El título de un panel, con su equis para cerrarlo (si no trae ya un «Cancelar») */
const conEquis = html => />Cancelar</.test(html) ? html : html.replace(/^<h3>(.*?)<\/h3>/, `<div class="mCab"><h3>$1</h3><button class="ib" data-cierra="1" aria-label="Cerrar">${ic('x')}</button></div>`);
/** Ventana con una pregunta o un formulario */
function modal(html, monta) {
  const m = $('#modal'); clearTimeout(modal.t);
  m.className = 'tinte'; tine(m, tinteAqui()); m.innerHTML = `<div class="box"><div class="asidero"></div>${conEquis(html)}</div>`;
  m.onclick = e => { if (e.target === m || e.target.closest('[data-cierra]')) closeModal(); };
  const b = m.firstChild; tirable(b, closeModal, t => arriba(t) && b.scrollTop <= 0);
  monta && monta(m);
}
function closeModal() {
  const m = $('#modal'); if (m.classList.contains('hidden') || m.classList.contains('fuera')) return;
  document.activeElement && m.contains(document.activeElement) && document.activeElement.blur();
  m.classList.add('fuera'); clearTimeout(modal.t); modal.t = setTimeout(() => { m.className = 'tinte hidden'; m.innerHTML = ''; }, 240);
}
const hayModal = () => !$('#modal').classList.contains('hidden') && !$('#modal').classList.contains('fuera');
document.addEventListener('keydown', e => { if (e.key === 'Escape') { cierraHoja(); closeModal(); } });

function ask(titulo, valor, ok, { pista = '', si = 'Aceptar', max = 120 } = {}) {
  modal(`<h3>${esc(titulo)}</h3><input class="f" id="askIn" value="${esc(valor || '')}" placeholder="${esc(pista)}" maxlength="${max}" autocomplete="off" spellcheck="false" enterkeyhint="done"><div class="row2"><button class="bt sec" id="askNo">Cancelar</button><button class="bt pri" id="askOk">${esc(si)}</button></div>`, m => {
    const i = $('#askIn', m); i.focus({ preventScroll: true }); i.select();
    const go = () => { const v = i.value.trim(); if (v) { closeModal(); ok(v); } else i.focus(); };
    el('askOk', go); el('askNo', closeModal);
    i.onkeydown = e => { if (e.key === 'Enter') go(); };
  });
}
function confirmBox(titulo, texto, si, ok) {
  modal(`<h3>${esc(titulo)}</h3><p class="apagado">${esc(texto)}</p><div class="row2"><button class="bt sec" id="cNo">Cancelar</button><button class="bt pri" id="cOk">${esc(si)}</button></div>`, () => { el('cOk', () => { closeModal(); ok(); }); el('cNo', closeModal); });
}
/** Aviso con un solo botón */
function cuenta(titulo, texto, si = 'Vale', ok) { modal(`<h3>${esc(titulo)}</h3><p class="apagado">${esc(texto)}</p><button class="bt pri ancho" id="okI">${esc(si)}</button>`, () => el('okI', () => { closeModal(); ok && ok(); })); }

/** Reordenar arrastrando por el asa */
function ordenable(caja, fin) {
  caja.querySelectorAll('.asa').forEach(a => { a.onpointerdown = e => {
    e.preventDefault(); e.stopPropagation(); a.setPointerCapture(e.pointerId); toque();
    const f = a.closest('.qi, .or'), hs = [...caja.children], i0 = hs.indexOf(f), h = f.offsetHeight; let i1 = i0; const y0 = e.clientY, sc = caja.closest('.cuerpo, #view'), s0 = sc ? sc.scrollTop : 0;
    f.classList.add('mueve'); hs.forEach(x => { if (x !== f) x.style.transition = 'transform .22s var(--suave)'; });
    const mueve = ev => {
      if (sc) { const r = sc.getBoundingClientRect(); if (ev.clientY < r.top + 60) sc.scrollTop -= 8; else if (ev.clientY > r.bottom - 60) sc.scrollTop += 8; }
      const dy = ev.clientY - y0 + (sc ? sc.scrollTop - s0 : 0); f.style.transform = `translateY(${dy}px) scale(1.02)`;
      i1 = Math.max(0, Math.min(hs.length - 1, i0 + Math.round(dy / h)));
      hs.forEach((x, i) => { if (x !== f) x.style.transform = i > i0 && i <= i1 ? `translateY(${-h}px)` : i < i0 && i >= i1 ? `translateY(${h}px)` : ''; });
    };
    const suelta = () => { a.removeEventListener('pointermove', mueve); f.classList.remove('mueve'); hs.forEach(x => { x.style.transform = x.style.transition = ''; }); if (i1 !== i0) fin(i0, i1); };
    a.addEventListener('pointermove', mueve); a.addEventListener('pointerup', suelta, { once: true }); a.addEventListener('pointercancel', () => { i1 = i0; suelta(); }, { once: true });
  }; });
}

// ============================================================ volver a pintar cambiando solo lo distinto (así no parpadea nada)
const claveN = n => n.nodeType === 1 ? n.id || n.dataset?.id || n.dataset?.l || n.dataset?.it || '' : '';
const igualTipo = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && claveN(a) === claveN(b);
function morfa(a, b) {
  let x = a.firstChild;
  for (const n of [...b.childNodes]) {
    if (x && !igualTipo(x, n)) {   // puede que solo se haya quitado algo de en medio
      const k = claveN(n); let y = k ? x.nextSibling : null, c = 0;
      while (y && c < 60 && !igualTipo(y, n)) { y = y.nextSibling; c++; }
      if (y && c < 60) while (x !== y) { const s = x.nextSibling; x.remove(); x = s; } else { a.insertBefore(n, x); continue; }
    }
    if (!x) { a.append(n); continue; }
    if (n.nodeType !== 1) { if (x.data !== n.data) x.data = n.data; } else if (x.nodeName === 'svg') { if (x.innerHTML !== n.innerHTML) x.replaceWith(n), x = n; }
    else {
      const im = x.nodeName === 'IMG', otra = im && x.getAttribute('src') !== n.getAttribute('src');
      for (const t of [...n.attributes]) if (!(im && t.name === 'class' && !otra) && !(im && t.name === 'loading') && x.getAttribute(t.name) !== t.value) x.setAttribute(t.name, t.value);
      for (const t of [...x.attributes]) if (!n.hasAttribute(t.name) && !(im && t.name === 'class')) x.removeAttribute(t.name);
      if (x.nodeName !== 'INPUT' && x.nodeName !== 'TEXTAREA') morfa(x, n);
    }
    x = x.nextSibling;
  }
  while (x) { const s = x.nextSibling; x.remove(); x = s; }
}

/** Botón que pasa de reproducir a pausa; con «carga» le gira un arco alrededor */
const pp = () => `<span class="pp">${ic('play')}${ic('pause')}</span><svg class="aro" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47"/></svg>`;
/** Losetas de arriba: a qué hora, siempre igual escrita */
const hora = t => new Date(t).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit' });
const vacio = (semilla, t, s = '', botones = '') => `<div class="vacio">${cover(null, semilla)}<p class="rotulo">${esc(t)}</p>${s ? `<p>${s}</p>` : ''}${botones}</div>`;
/** La pastilla de los interruptores se ajusta al botón marcado, que cada uno mide lo suyo */
function ponSeg(v) { for (const s of $$('.seg', v)) { const b = $('.on', s); if (!b) continue; if (!s.style.getPropertyValue('--w')) { s.classList.add('fija1'); requestAnimationFrame(() => requestAnimationFrame(() => s.classList.remove('fija1'))); } s.style.setProperty('--x', b.offsetLeft + 'px'); s.style.setProperty('--w', b.offsetWidth + 'px'); } }
/** Mientras llega algo de internet se ve su silueta */
const huesos = { filas: (n = 6) => Array.from({ length: n }, (_, i) => `<div class="tr"><span class="tt"><span class="hueso" style="width:50px;height:50px"></span><span class="txt"><i class="hueso l" style="display:block;width:${64 - i % 3 * 12}%"></i><i class="hueso l" style="display:block;width:${36 + i % 2 * 10}%;margin-top:9px;height:11px"></i></span></span></div>`).join(''),
  fichas: (n = 4, r) => `<div class="tira">${Array.from({ length: n }, () => `<span class="ficha"><i class="hueso ${r ? 'r' : ''}" style="display:block;aspect-ratio:1"></i><i class="hueso l" style="display:block;width:80%;margin-top:12px"></i></span>`).join('')}</div>` };

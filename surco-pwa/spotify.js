// Surco web — traer todo de Spotify: el archivo con tus datos (ZIP o JSON) o varios enlaces a la vez. Se lee aquí, en el móvil.
'use strict';
/** Los .json de un ZIP, sin librerías: se lee el índice del final y se descomprime cada uno */
async function abreZip(f) {
  const cola = new DataView(await f.slice(Math.max(0, f.size - 66000)).arrayBuffer()); let p = -1;
  for (let i = cola.byteLength - 22; i >= 0; i--) if (cola.getUint32(i, true) === 0x06054b50) { p = i; break; }
  if (p < 0) throw new Error('El ZIP está incompleto. Vuelve a descargarlo');
  const n = cola.getUint16(p + 10, true), tam = cola.getUint32(p + 12, true), ini = cola.getUint32(p + 16, true);
  const ix = new DataView(await f.slice(ini, ini + tam).arrayBuffer()), out = []; let o = 0, total = 0;
  for (let k = 0; k < n && o + 46 <= ix.byteLength; k++) {
    if (ix.getUint32(o, true) !== 0x02014b50) break;
    const met = ix.getUint16(o + 10, true), com = ix.getUint32(o + 20, true), sin = ix.getUint32(o + 24, true), ln = ix.getUint16(o + 28, true), le = ix.getUint16(o + 30, true), lc = ix.getUint16(o + 32, true), pos = ix.getUint32(o + 42, true);
    const nom = new TextDecoder().decode(new Uint8Array(ix.buffer, o + 46, ln)); o += 46 + ln + le + lc;
    if (!/\.json$/i.test(nom) || !/playlist|librar|biblioteca|history|historial|endsong/i.test(nom)) continue;
    total += sin; if (sin > 1.5e8 || total > 6e8) throw new Error('El archivo es demasiado grande');
    const cab = new DataView(await f.slice(pos, pos + 30).arrayBuffer()), d = pos + 30 + cab.getUint16(26, true) + cab.getUint16(28, true), trozo = f.slice(d, d + com);
    if (met !== 0 && met !== 8) continue;
    out.push([nom, () => met ? new Response(trozo.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : trozo.text()]);
  }
  return out;
}
/** Junta lo que haya en los archivos: listas, me gusta y escuchas */
async function leeSpotify(files, dice) {
  const r = { listas: [], gusta: [], ev: [], amp: false }, partes = [];
  for (const f of files) { if (/\.zip$/i.test(f.name) || f.type.includes('zip')) partes.push(...await abreZip(f)); else partes.push([f.name, () => f.text()]); }
  const uno = (song, artist) => ({ song: String(song || '').trim(), artist: String(artist || '').trim() });
  const simple = [];
  for (const [i, [nom, lee]] of partes.entries()) {
    dice(`Leyendo ${i + 1} de ${partes.length}…`); let o; try { o = JSON.parse(await lee()); } catch { continue; }
    if (o && Array.isArray(o.playlists)) for (const l of o.playlists) { const c = (l.items || []).map(x => x && x.track ? uno(x.track.trackName, x.track.artistName) : x && x.localTrack ? uno(x.localTrack.trackName || String(x.localTrack.uri || ''), x.localTrack.artistName) : null).filter(x => x && x.song && !x.song.startsWith('spotify:')); if (c.length) r.listas.push({ n: l.name || 'Sin título', c }); }
    if (o && Array.isArray(o.tracks)) r.gusta.push(...o.tracks.map(t => uno(t.track, t.artist)).filter(x => x.song));
    if (Array.isArray(o)) for (const e of o) {
      if (!e || typeof e !== 'object') continue;
      if ('ms_played' in e) { if (e.master_metadata_track_name) { r.amp = true; r.ev.push([Date.parse(e.ts), +e.ms_played || 0, uno(e.master_metadata_track_name, e.master_metadata_album_artist_name), e.skipped === true || e.reason_end === 'fwdbtn']); } }
      else if ('msPlayed' in e && e.trackName) simple.push([Date.parse(String(e.endTime).replace(' ', 'T') + (String(e.endTime).length < 17 ? ':00Z' : 'Z')), +e.msPlayed || 0, uno(e.trackName, e.artistName), false]);
    }
  }
  if (!r.amp) r.ev = simple;   // el ampliado ya incluye el último año
  r.ev = r.ev.filter(e => e[0] > 0 && e[2].song).sort((a, b) => a[0] - b[0]);
  if (!r.listas.length && !r.gusta.length && !r.ev.length) throw new Error('Ahí no hay datos de Spotify. Elige el ZIP que te mandaron, sin cambiarlo');
  return r;
}
/** Lo pasa al formato de datos de Surco. Las escuchas van apuntadas a «spotify», así repetirlo no las suma dos veces */
function aSurco(r, { listas, gusta, esc }) {
  const o = { surco: 1, songs: {}, lists: [], history: { t: {}, d: {}, x: {} } }, k = s => norm(s.artist) + '|' + norm(s.song), mete = s => { const c = k(s); if (c.length < 2) return null; o.songs[c] = o.songs[c] || s; return c; };
  const nombres = new Set();
  for (const l of listas) { let n = l.n; for (let i = 2; nombres.has(n); i++) n = `${l.n} (${i})`; nombres.add(n); o.lists.push({ name: n, songs: l.c.map(mete).filter(Boolean) }); }
  if (gusta && r.gusta.length) o.lists.push({ name: 'Favoritas', songs: r.gusta.map(mete).filter(Boolean) });
  if (esc && r.ev.length) {
    const t = new Map(); let ant = null;
    for (const [f, ms, s, sal] of r.ev) {
      const c = k(s), d = new Date(f), dd = surco.dia(d); let e = t.get(c); if (!e) t.set(c, e = [0, 0, 0, 0, Array(24).fill(0), 0, s]);
      const D = o.history.d[dd] = o.history.d[dd] || [0, 0]; e[5] += ms; D[1] += ms;
      if (ms >= 30000) { e[0]++; e[1] = f; e[3] = e[3] || f; e[4][d.getHours()]++; D[0]++; if (ant && ant.c !== c && f - ant.f < 20 * 60000) { const x = ant.c + '>' + c; o.history.x[x] = (o.history.x[x] || 0) + 1; } ant = { c, f }; }
      else if (sal) e[2]++;
    }
    const top = [...t].filter(e => e[1][0]).sort((a, b) => b[1][0] - a[1][0]).slice(0, 100);
    for (const [, e] of top) mete(e[6]);
    if (top.length > 9) o.lists.push({ name: 'Lo más escuchado en Spotify', songs: top.map(e => e[0]).filter(c => o.songs[c]) });
    // también cuentan las canciones que ya tenías en Surco
    for (const i of LIB.items) { const c = k(i); if (t.has(c)) o.songs[c] = o.songs[c] || { song: i.song, artist: i.artist }; }
    for (const [c, e] of t) if (o.songs[c]) o.history.t[c] = e.slice(0, 6);
    for (const x of Object.keys(o.history.x)) { const [a, b] = x.split('>'); if (o.history.x[x] < 2 || !o.songs[a] || !o.songs[b]) delete o.history.x[x]; }
  }
  return o;
}

let esp = null;   // lo leído, a la espera de que elijas
const enlacesDe = t => [...new Set(t.match(/https?:\/\/open\.spotify\.com\/\S*?(?:playlist|album)\/[A-Za-z0-9]+|spotify:(?:playlist|album):[A-Za-z0-9]+/g) || [])];
async function variosEnlaces(us) {
  let bien = 0, cort = 0; const mal = [];
  for (const [i, u] of us.entries()) {
    toast(`Trayendo ${i + 1} de ${us.length}…`);
    try { const x = await surco.spotify(u); surco.dataImport({ surco: 1, songs: Object.fromEntries(x.canciones.map((s, j) => ['c' + j, s])), lists: [{ name: x.nombre, album: x.album, songs: x.canciones.map((s, j) => 'c' + j) }] }); if (/^https:/.test(x.cover || '')) surco.listSet(surco.limpio(x.nombre), { cover: x.cover }); bien++; if (x.cortada) cort++; } catch (e) { mal.push(u); if (e.codigo === 0) { mal.push(...us.slice(i + 1)); break; } }
    await sleep(400);
  }
  await reload(); imp = mal.length ? { txt: mal.join('\n') } : null;
  modal(`<h3>${bien} ${bien === 1 ? 'lista traída' : 'listas traídas'}</h3><div class="muted">${cort ? `${cort} tenían 100 o más: de esas solo salen las 100 primeras. ` : ''}${mal.length ? `${mal.length} no se pudieron leer: suelen ser privadas. Te las dejo en la caja.` : ''}</div><div class="row2"><button class="pill fill" id="okI">Vale</button></div>`, m => el('okI', () => { closeModal(); mal.length ? router.render() : router.go('library'); }, m));
}
Pages.spotifyTodo = () => {
  if (!esp) return {
    html: `<h1>Traer todo mi Spotify</h1><p class="muted">Tus playlists, tus me gusta y todo lo que has escuchado. Funciona sin Premium.</p>
      <div class="set col"><div><b>1. Pide tus datos</b><small>Entra en Spotify y marca «Datos de la cuenta». Si quieres años de escuchas, marca también «Historial de reproducción ampliado». Luego confirma en el correo que te mandan.</small></div><a class="pill" href="https://www.spotify.com/account/privacy/" target="_blank" rel="noopener">Abrir Spotify</a></div>
      <div class="set col"><div><b>2. Espera el correo</b><small>Spotify tarda unos días en prepararlo; el ampliado, más. Descarga el ZIP y no lo descomprimas.</small></div></div>
      <div class="set col"><div><b>3. Elige el archivo</b><small>Puedes elegir los dos ZIP a la vez. Se lee en tu móvil: al servidor solo van tus listas y escuchas.</small></div><button class="pill fill" id="eA">${ic('folder')} Elegir archivo</button></div>
      <p class="muted">¿Lo quieres ya? Trae tus playlists <a data-go="spotify"><b>pegando los enlaces</b></a>.</p>`,
    bind: v => { bindCards(v); el('eA', e => { e.stopPropagation(); const i = $('#fSpot'); i.value = ''; i.click(); }, v); } };
  const r = esp.r, n = r.listas.length, on = esp.on, años = r.ev.length ? [...new Set([r.ev[0], r.ev[r.ev.length - 1]].map(e => new Date(e[0]).getFullYear()))].join(' a ') : '';
  const sw = (k, t, s, a) => `<button class="set inter ${a ? 'on' : ''}" data-w="${k}"><span><b>${esc(t)}</b><small>${s}</small></span><i></i></button>`;
  return { html: `<h1>Esto he encontrado</h1>${r.ev.length ? sw('esc', 'Tus escuchas', `${r.ev.length.toLocaleString('es-ES')} reproducciones · ${años}. Para las recomendaciones y tus estadísticas`, esp.esc) : ''}${r.gusta.length ? sw('gusta', 'Canciones que te gustan', nc(r.gusta.length) + ', a Favoritas', esp.gusta) : ''}
      ${n ? `<h2>Playlists (${on.size} de ${n}) <a id="eT">${on.size === n ? 'Ninguna' : 'Todas'}</a></h2>${r.listas.map((l, i) => sw(i, l.n, nc(l.c.length), on.has(i))).join('')}` : ''}<button class="pill fill ancho" id="eS">Traer a Surco</button><button class="lnk" id="eN">Cancelar</button>`,
    bind: v => {
      v.onclick = e => { const b = e.target.closest('[data-w]'); if (!b) return; const w = b.dataset.w; if (w === 'esc' || w === 'gusta') esp[w] = !esp[w]; else on.has(+w) ? on.delete(+w) : on.add(+w); router.render(true); };
      el('eT', () => { esp.on = new Set(on.size === n ? [] : r.listas.keys()); router.render(true); }, v); el('eN', () => { esp = null; router.render(); }, v);
      el('eS', async () => {
        toast('Guardando…'); await sleep(60);
        try { const o = aSurco(r, { listas: r.listas.filter((l, i) => esp.on.has(i)), gusta: esp.gusta, esc: esp.esc }), x = surco.dataImport(o, 'spotify'); esp = null; for (const k of ['novedades', 'descubre', 'mixnuevas']) surco.ls.set(k, null); mixes.k = null; await reload();
          modal(`<h3>Ya está todo en Surco</h3><div class="muted">${x.lists} listas y ${nc(x.added)} nuevas. Los mixes, las novedades y las recomendaciones ya parten de lo que escuchas. Las portadas van saliendo poco a poco.</div><div class="row2"><button class="pill fill" id="okI">Ir a Inicio</button></div>`, m => el('okI', () => { closeModal(); router.go('home'); }, m));
        } catch (e) { toast(e.message); } }, v);
    } };
};
$('#fSpot').onchange = async e => { const fs = [...e.target.files]; if (!fs.length) return; try { const r = await leeSpotify(fs, toast); esp = { r, on: new Set(r.listas.keys()), gusta: true, esc: true }; router.render(); } catch (x) { toast(x.message); } };

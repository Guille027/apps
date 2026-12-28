// (copiado de surco-pc/src/yt.js, adaptado al servidor)
// YouTube: búsqueda, enlace de audio (los mismos «clientes» que la app del móvil) y yt-dlp de respaldo.
const { plazo, mata } = require('./tiempos'), elige = require('./elige');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const VR_UA = 'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
const CLIENTS = [
  ['VISIONOS', '101', '1.02', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
    { deviceMake: 'Apple', deviceModel: 'RealityDevice17,1', osName: 'visionOS', osVersion: '26.5.23O471' }],
  ['IOS', '5', '21.26.4', 'com.google.ios.youtube/21.26.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    { deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' }],
  ['IOS_PRODUCER', '92', '0.147.945', 'com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    { deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' }],
  ['ANDROID_VR', '28', '1.65.10', VR_UA,
    { deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, osName: 'Android', osVersion: '12L' }],
];
const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36';

let visitor = null;
const cache = new Map();      // video → {url, ua, at}
const inflight = new Map();
const bad = new Map(); bad.add = function (k) { this.set(k, Date.now()); }; { const h = bad.has.bind(bad); bad.has = k => h(k) && (Date.now() - bad.get(k) < 6 * 3600e3 || (bad.delete(k), false)); }   // los que han fallado, unas horas
const TTL = 4 * 3600 * 1000;
const MAX_BYTES = 250e6;   // unas 4 horas de audio

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('tiempo')), ms))]);
}

async function client(video, c) {
  const [name, id, ver, ua, extra] = c;
  const headers = { 'Content-Type': 'application/json', 'User-Agent': ua, 'X-YouTube-Client-Name': id, 'X-YouTube-Client-Version': ver };
  if (visitor) headers['X-Goog-Visitor-Id'] = visitor;
  const body = { context: { client: { clientName: name, clientVersion: ver, ...extra, ...(visitor ? { visitorData: visitor } : {}), hl: 'es', gl: 'ES' } }, videoId: video, contentCheckOk: true, racyCheckOk: true };
  const r = await withTimeout(fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', { method: 'POST', headers, body: JSON.stringify(body) }), 9000);
  const o = await r.json();
  if (!visitor && o.responseContext && o.responseContext.visitorData) visitor = o.responseContext.visitorData;
  const ps = o.playabilityStatus, sd = o.streamingData;
  if (!ps || ps.status !== 'OK' || !sd) throw new Error(name + ' no');
  let best = null, rate = -1, fmt = 0;
  for (const f of sd.adaptiveFormats || []) {
    if (!String(f.mimeType || '').startsWith('audio/mp4') || !f.url) continue;
    if ((f.bitrate || 0) > rate) { rate = f.bitrate || 0; best = f.url; fmt = f.itag; }
  }
  if (!best) throw new Error(name + ' sin audio');
  // se comprueba que el enlace deja leer; lo leído ya es el principio de la canción
  const t = await withTimeout(fetch(best, { headers: { 'User-Agent': ua, Range: 'bytes=0-262143' } }), 6000);
  if (t.status !== 206) { try { await t.body.cancel(); } catch {} throw new Error(name + ' ' + t.status); }
  const cab = Buffer.from(await t.arrayBuffer()), total = +String(t.headers.get('content-range') || '').split('/').pop() || 0;
  return { url: best, ua, at: Date.now(), via: name, fmt, cab, total };
}

function ytdlpPath() { return process.env.SURCO_YTDLP || 'yt-dlp'; }
function ytdlpEnv() { return process.env; }
function ytdlpArgsBase() { return ['--no-playlist', '--no-warnings', '--js-runtimes', 'node:' + process.execPath]; }

function ytdlpLink(video) {
  const bin = ytdlpPath();
  if (!bin) return Promise.reject(new Error('sin yt-dlp'));
  return new Promise((res, rej) => {
    execFile(bin, [...ytdlpArgsBase(), '-f', 'bestaudio[ext=m4a][protocol^=http]/bestaudio[protocol^=http]/best[protocol^=http]', '-g', '--print', '%(http_headers.User-Agent)s',
      'https://www.youtube.com/watch?v=' + video], { env: ytdlpEnv(), timeout: 60000, windowsHide: true }, (err, out) => {
      if (err) return rej(err);
      const lines = String(out).trim().split(/\r?\n/).filter(Boolean);
      const url = lines.find(l => l.startsWith('http'));
      const ua = lines.find(l => !l.startsWith('http')) || WEB_UA;
      if (!url) return rej(new Error('yt-dlp sin enlace'));
      res({ url, ua, at: Date.now(), via: 'yt-dlp' });
    });
  });
}

function any(ps) {
  return new Promise((res, rej) => {
    let left = ps.length; const errs = [];
    if (!left) rej(new Error('nada'));
    ps.forEach(p => p.then(res, e => { errs.push(e); if (--left === 0) rej(errs[0]); }));
  });
}

/** Enlace directo al audio de un vídeo (carrera entre clientes; gana el primero que funcione) */
async function link(video, fresh = false) {
  const c = cache.get(video);
  if (!fresh && c && Date.now() - c.at < TTL) return c;
  if (inflight.has(video)) return inflight.get(video);
  const p = (async () => {
    const tries = CLIENTS.filter(cl => !(bad.has(video) && cl[0] === 'ANDROID_VR')).map(cl => client(video, cl));
    let ya = false; tries.push(new Promise(r => setTimeout(r, 2500)).then(() => { if (ya) throw new Error('no hace falta'); return ytdlpLink(video); }));   // respaldo
    const got = await any(tries); ya = true;
    // los demás enlaces que vayan llegando se guardan: si este se corta a mitad, se sigue con otro sin empezar de nuevo
    got.mas = []; tries.forEach(p => p.then(l => { if (l !== got) { l.cab = null; got.mas.push(l); } }, () => {}));
    cache.set(video, got);
    return got;
  })();
  inflight.set(video, p);
  try { return await p; } finally { inflight.delete(video); }
}

/** Este es el enlace que ha llegado hasta el final */
function usa(video, l) { cache.set(video, { ...l, cab: null, mas: [] }); }
function forget(video) { bad.add(video); cache.delete(video); for (const [k, f] of findCache) f.then(id => { if (id === video) findCache.delete(k); }, () => {}); }

function text(x) {
  if (!x) return '';
  if (x.simpleText) return x.simpleText;
  return (x.runs || []).map(r => r.text || '').join('');
}

function secs(len) {
  if (!len) return 0;
  let s = 0;
  for (const p of len.split(':')) { const n = parseInt(p, 10); if (isNaN(n)) return 0; s = s * 60 + n; }
  return s;
}

function videoInfo(v) {
  const title = v.title, ch = v.channel || '';
  const d = title.indexOf(' - ');
  const artist = d > 0 ? title.slice(0, d).trim() : ch.replace(' - Topic', '').replace(/VEVO$/, '').trim();
  let song = d > 0 ? title.slice(d + 3) : title;
  song = song.replace(/\s*[\(\[][^\)\]]*(official|oficial|video|vídeo|audio|lyric|letra|visuali[sz]er|hd|4k|remaster)[^\)\]]*[\)\]]/gi, '').trim() || title;
  return { ...v, artist, song, thumb: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` };
}

async function search(q) {
  const r = await withTimeout(fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': WEB_UA, Origin: 'https://www.youtube.com' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20260901.00.00', hl: 'es', gl: 'ES' } }, query: q, params: 'EgIQAQ%3D%3D' }),
  }), 12000);
  const o = await r.json();
  const out = [];
  (function walk(x) {
    if (out.length >= 20 || !x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    const vr = x.videoRenderer;
    if (vr && vr.videoId) {
      const v = { id: vr.videoId, title: text(vr.title), channel: text(vr.ownerText), length: text(vr.lengthText) };
      v.secs = secs(v.length);
      if (v.title) out.push(videoInfo(v));
      return;
    }
    for (const k of Object.keys(x)) walk(x[k]);
  })(o);
  return out;
}

/** Resultados de YouTube Music, con su tipo: ATV = audio oficial del disco, OMV = videoclip oficial, UGC = lo ha subido alguien */
async function musica(q, params) {
  const r = await withTimeout(fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': WEB_UA, Origin: 'https://music.youtube.com' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20260901.01.00', hl: 'es', gl: 'ES' } }, query: q, ...(params ? { params } : {}) }),
  }), 12000);
  const out = [];
  const pon = (x, titulo, sub) => {
    const j = JSON.stringify(x), id = (x.playlistItemData && x.playlistItemData.videoId) || (/"videoId":"([A-Za-z0-9_-]{11})"/.exec(j) || [])[1], tipo = (/"musicVideoType":"MUSIC_VIDEO_TYPE_(\w+)"/.exec(j) || [])[1];
    if (!id || !titulo || /PODCAST/.test(tipo || '') || out.some(c => c.id === id)) return;
    const d = sub.match(/\b(?:\d+:)?\d{1,2}:\d{2}\b/g); out.push({ id, titulo, sub, secs: d ? secs(d[d.length - 1]) : 0, tipo: tipo === 'ATV' || tipo === 'OMV' ? tipo : 'UGC' });
  };
  (function anda(x) {
    if (!x || typeof x !== 'object') return;
    const l = x.musicResponsiveListItemRenderer, c = x.musicCardShelfRenderer;
    if (l) { const t = (l.flexColumns || []).map(f => text(f.musicResponsiveListItemFlexColumnRenderer && f.musicResponsiveListItemFlexColumnRenderer.text)); return pon(l, t[0], [...t.slice(1), ...(l.fixedColumns || []).map(f => text(f.musicResponsiveListItemFixedColumnRenderer && f.musicResponsiveListItemFixedColumnRenderer.text))].join(' • ')); }
    if (c) { if (/"videoId"/.test(JSON.stringify(c.title || {}))) pon({ t: c.title }, text(c.title), text(c.subtitle)); return anda(c.contents); }
    for (const k of Object.keys(x)) anda(x[k]);
  })(await r.json());
  return out;
}
const SOLO_CANCIONES = 'EgWKAQIIAWoMEA4QChADEAQQCRAF';
const deVideo = v => ({ id: v.id, titulo: v.title, sub: v.channel, secs: v.secs, tipo: / - Topic$/.test(v.channel) ? 'ATV' : 'UGC', oficial: /VEVO$/i.test(v.channel) });
/** Lo que dura de verdad, según Deezer: sirve para descartar directos, mezclas y versiones largas */
async function duracion(p, title, artist) {
  const r = await withTimeout(fetch('https://api.deezer.com/search?limit=15&q=' + encodeURIComponent(((artist || '').split(',')[0] + ' ' + p.n).trim())), 3000), o = await r.json();
  for (const x of o.data || []) { const v = elige.nota({ ...p, secs: [] }, { titulo: x.title, sub: x.artist && x.artist.name, secs: 0, tipo: 'UGC' }); if (!v.mal && v.n >= 70 && elige.llano(x.title_short || x.title) === p.n) return x.duration; }
  return 0;
}

/** Candidatas para una canción, de mejor a peor. rapido = se para en cuanto hay una segura */
async function candidatas(title, artist, dura, rapido) {
  const q = ((artist || '').split(',')[0].trim() + ' ' + title).trim(), p = elige.pide(title, artist, dura), nada = () => [];
  const solo = musica(q, SOLO_CANCIONES).catch(nada), dz = duracion(p, title, artist).catch(() => 0);   // lo primero, el catálogo oficial: casi siempre basta y son la mitad de preguntas
  const une = ls => { const m = new Map(); for (const c of ls.flat()) { const y = m.get(c.id); if (!y) m.set(c.id, { ...c }); else { if (!y.secs) y.secs = c.secs; if (y.tipo === 'UGC') y.tipo = c.tipo; y.oficial = y.oficial || c.oficial; } } return [...m.values()]; };
  const [a, s] = await Promise.all([solo, dz]); if (s) p.secs.push(s);
  if (rapido) { const l = elige.ordena(p, une([a])).filter(c => !bad.has(c.id)); if (l[0] && !l[0].mal && l[0].tipo === 'ATV' && l[0].n >= 95) return l; }
  return elige.ordena(p, une([a, ...await Promise.all([musica(q).catch(nada), search(q).then(vs => vs.map(deVideo), nada)])]));
}
/** La versión normal de «artista - canción» */
const findCache = new Map();
async function find(title, artist, dura) {
  const k = ((artist || '').split(',')[0].trim() + ' ' + title).trim().toLowerCase(); if (!k) return null;
  let f = findCache.get(k);
  if (!f) { f = candidatas(title, artist, dura, true).then(l => (l.find(c => !bad.has(c.id)) || l[0] || { id: null }).id, () => null); if (findCache.size > 5000) findCache.clear(); findCache.set(k, f); f.then(id => { if (!id) findCache.delete(k); }); }
  return f;
}
/** ¿El vídeo que tenía apuntado una canción es otra versión? Devuelve el bueno, o el mismo si ya estaba bien. Si no se ha podido mirar, falla, y la app lo repite otro día */
const revisados = new Map();
async function revisa(video, title, artist, dura) {
  const k = video + '|' + (artist + '|' + title).toLowerCase(); if (revisados.has(k)) return revisados.get(k);
  const f = (async () => {
    const oe = () => withTimeout(fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + video)), 5000).then(r => r.ok ? r.json() : null).then(o => o && deVideo({ id: video, title: o.title || '', channel: o.author_name || '', secs: 0 }));
    const [mejor, info] = await Promise.all([find(title, artist, dura), search('"' + video + '"').then(vs => { const v = vs.find(x => x.id === video); return v ? deVideo(v) : oe(); })]);
    if (!mejor) throw new Error('sin resultados'); if (mejor === video || !info) return video;
    return elige.nota(elige.pide(title, artist, 0), info).mal ? mejor : video;
  })();
  if (revisados.size > 5000) revisados.clear(); revisados.set(k, f); f.catch(() => revisados.delete(k)); return f;
}
/** Para elegir a mano: las que más se parecen */
async function versiones(title, artist, dura) {
  return (await candidatas(title, artist, dura, false)).slice(0, 12).map(c => ({ id: c.id, titulo: c.titulo, canal: c.sub, secs: c.secs, oficial: c.tipo === 'ATV' || c.tipo === 'OMV' }));
}

/** Otra cuando una falla */
async function alternative(q, not, title, artist, dura) {
  if (title) try { const c = (await candidatas(title, artist, dura, false)).find(x => x.id !== not && !bad.has(x.id)); if (c) return c.id; } catch {}
  for (const s of [q, q + ' audio', q + ' lyrics']) {
    try { const vs = await search(s); const v = vs.find(x => x.id !== not && !bad.has(x.id)); if (v) return v.id; } catch {}
  }
  return null;
}

/** Descarga con yt-dlp (más lento, pero casi siempre puede) */
function ytdlp(video, dest) {
  forget(video); bad.delete(video);
  return new Promise((res, rej) => {
    const { spawn } = require('child_process');
    const p = spawn(ytdlpPath(), [...ytdlpArgsBase(), '-f', 'bestaudio[ext=m4a]/bestaudio', '--max-filesize', '250M', '-o', dest, 'https://www.youtube.com/watch?v=' + video], { env: ytdlpEnv(), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    // mientras siga llegando algo se le deja; solo se corta si se queda parado
    const pesa = () => { for (const f of [dest + '.part', dest]) try { return fs.statSync(f).size; } catch {} return 0; };
    let n = 0; const corta = () => { quita(); mata(p); rej(new Error('yt-dlp: YouTube no mandaba nada')); }, t = plazo(90000, corta), tope = plazo(900000, corta);
    const mira = setInterval(() => { const k = pesa(); if (k !== n) { n = k; t.otra(); } }, 2000);
    const quita = () => { t.para(); tope.para(); clearInterval(mira); }; p.on('close', quita); p.on('error', quita);
    let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    p.on('close', c => c === 0 && fs.existsSync(dest) ? res(dest) : rej(new Error('yt-dlp: ' + (err.split('\n').find(l => l.startsWith('ERROR')) || 'código ' + c).slice(0, 220))));
    p.on('error', rej);
  });
}
module.exports = { candidatas, revisa, versiones, ytdlp, ytdlpLink, usa, link, forget, search, find, alternative, MAX_BYTES, videoInfo, WEB_UA };

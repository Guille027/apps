// (copiado de surco-pc/src/yt.js, adaptado al servidor)
// YouTube: búsqueda, enlace de audio (los mismos «clientes» que la app del móvil) y yt-dlp de respaldo.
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
const bad = new Set();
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
  let best = null, rate = -1;
  for (const f of sd.adaptiveFormats || []) {
    if (!String(f.mimeType || '').startsWith('audio/mp4') || !f.url) continue;
    if ((f.bitrate || 0) > rate) { rate = f.bitrate || 0; best = f.url; }
  }
  if (!best) throw new Error(name + ' sin audio');
  // se comprueba que el enlace deja leer
  const t = await withTimeout(fetch(best, { headers: { 'User-Agent': ua, Range: 'bytes=0-1023' } }), 6000);
  try { await t.arrayBuffer(); } catch {}
  if (t.status !== 200 && t.status !== 206) throw new Error(name + ' ' + t.status);
  return { url: best, ua, at: Date.now(), via: name };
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
    tries.push(new Promise(r => setTimeout(r, 2500)).then(() => ytdlpLink(video)));   // respaldo
    const got = await any(tries);
    cache.set(video, got);
    return got;
  })();
  inflight.set(video, p);
  try { return await p; } finally { inflight.delete(video); }
}

function forget(video) { bad.add(video); cache.delete(video); }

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

/** La mejor versión en YouTube de «artista - canción» (primero el audio oficial de YouTube Music) */
const findCache = new Map();
async function find(title, artist) {
  const q = ((artist || '').split(',')[0].trim() + ' ' + title).trim();
  if (findCache.has(q.toLowerCase())) return findCache.get(q.toLowerCase());
  let atv = null, omv = null;
  try {
    const r = await withTimeout(fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': WEB_UA, Origin: 'https://music.youtube.com' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20260901.01.00', hl: 'es', gl: 'ES' } }, query: q }),
    }), 12000);
    const s = await r.text();
    const re = /"videoId":"([A-Za-z0-9_-]{11})"/g; let m;
    while ((m = re.exec(s)) && !atv) {
      const t = /"musicVideoType":"(MUSIC_VIDEO_TYPE_\w+)"/.exec(s.slice(m.index, m.index + 900));
      const tipo = t ? t[1] : '';
      if (tipo === 'MUSIC_VIDEO_TYPE_ATV') atv = m[1];
      else if (tipo === 'MUSIC_VIDEO_TYPE_OMV' && !omv) omv = m[1];
    }
  } catch {}
  let id = atv || omv;
  if (!id) { try { const vs = await search(q); id = vs[0] && vs[0].id; } catch {} }
  if (id) { if (findCache.size > 5000) findCache.clear(); findCache.set(q.toLowerCase(), id); }
  return id || null;
}

/** Otra versión cuando una falla */
async function alternative(q, not) {
  for (const s of [q, q + ' audio', q + ' lyrics']) {
    try { const vs = await search(s); const v = vs.find(x => x.id !== not && !bad.has(x.id)); if (v) return v.id; } catch {}
  }
  return null;
}

/** Descarga el audio a un archivo (trozos con Range; si falla, yt-dlp) */
async function download(video, dest, onProgress) {
  try {
    const l = await link(video);
    await fetchToFile(l.url, l.ua, dest, onProgress);
    return dest;
  } catch (e) {
    if (e.fatal) throw e;
    forget(video); bad.delete(video);
    const bin = ytdlpPath();
    await new Promise((res, rej) => {
      const { spawn } = require('child_process');
      const p = spawn(bin, [...ytdlpArgsBase(), '-f', 'bestaudio[ext=m4a]/bestaudio', '--max-filesize', '250M', '--newline', '-o', dest, 'https://www.youtube.com/watch?v=' + video], { env: ytdlpEnv(), windowsHide: true });
      p.stdout.on('data', d => { const m = /(\d+(?:\.\d+)?)%/.exec(String(d)); if (m && onProgress) onProgress(parseFloat(m[1]) / 100); });
      let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-2000); });
      p.on('close', c => c === 0 && fs.existsSync(dest) ? res() : rej(new Error('yt-dlp: ' + (err.split('\n').find(l => l.startsWith('ERROR')) || 'código ' + c).slice(0, 220))));
      p.on('error', rej);
    });
    return dest;
  }
}

async function fetchToFile(url, ua, dest, onProgress) {
  const chunk = 4_000_000;
  let start = 0, total = -1, fails = 0;
  const tmp = dest + '.part';
  const fh = await fs.promises.open(tmp, 'w');
  try {
    while (total < 0 || start < total) {
      try {
        const r = await withTimeout(fetch(url, { headers: { 'User-Agent': ua, Range: `bytes=${start}-${start + chunk - 1}` } }), 30000);
        if (r.status !== 206 && r.status !== 200) throw new Error('http ' + r.status);
        const cr = r.headers.get('content-range');
        if (cr && cr.includes('/')) total = parseInt(cr.split('/').pop(), 10);
        if (total > MAX_BYTES) throw Object.assign(new Error('demasiado largo'), { fatal: true });
        const b = Buffer.from(await r.arrayBuffer());
        if (r.status === 200) total = start + b.length;
        if (!b.length) break;
        await fh.write(b, 0, b.length, start);
        start += b.length; fails = 0;
        if (onProgress && total > 0) onProgress(start / total);
      } catch (e) {
        if (e.fatal || ++fails > 3) throw e;
        await new Promise(r => setTimeout(r, 1000));
      }
    }
  } finally { await fh.close(); }
  if (start < 1000) throw new Error('vacío');
  await fs.promises.rename(tmp, dest);
}

module.exports = { link, forget, search, find, alternative, download, fetchToFile, videoInfo, WEB_UA };

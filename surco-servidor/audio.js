// Audio de YouTube → archivo .m4a normal guardado en el servidor (con tope de espacio).
// YouTube da el audio troceado (DASH) y Safari le calcula mal la duración; por eso se rehace con ffmpeg sin recomprimir.
// Para no esperar a que baje entera, mientras tanto se sirve como lista HLS: cada trozo sale en cuanto llega.
const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');
const yt = require('./yt');
const { DIR, error } = require('./datos');

const CACHE = process.env.SURCO_CACHE || path.join(DIR, 'audio');
const TOPE = (parseFloat(process.env.SURCO_CACHE_GB) || 6) * 1e9;
fs.mkdirSync(CACHE, { recursive: true });
for (const f of fs.readdirSync(CACHE)) if (!f.endsWith('.m4a')) fs.rmSync(path.join(CACHE, f), { force: true });
/** Borra sin quejarse: en Windows un archivo puede seguir cogido un momento */
const quita = f => fs.rm(f, { force: true, maxRetries: 8, retryDelay: 400 }, () => {});
const espera = ms => new Promise(r => setTimeout(r, ms));
const ffmpeg = a => new Promise((res, rej) => execFile('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...a], { timeout: 600000, windowsHide: true }, (e, _o, err) => e ? rej(new Error('ffmpeg: ' + String(err).slice(0, 200))) : res()));

const crudos = new Map();   // video → { file, n (bytes ya escritos), total, hecho, error, avisos, hls }
const enCurso = new Map();
const avisa = c => { const a = c.avisos; c.avisos = []; a.forEach(f => f()); };

/** Índice de trozos (caja sidx) → [bytes iniciales, [[desde, cuántos, segundos]…]] */
function indice(b) {
  let p = 0;
  while (p + 8 <= b.length) {
    const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8);
    if (n < 8) return null;
    if (t === 'sidx') {
      if (p + n > b.length) return null;
      const v = b[p + 8], escala = b.readUInt32BE(p + 16);
      let q = p + 20, desde = p + n;
      if (v === 0) { desde += b.readUInt32BE(q + 4); q += 8; } else { desde += Number(b.readBigUInt64BE(q + 8)); q += 16; }
      const ini = p, k = b.readUInt16BE(q + 2); q += 4;
      const tr = [];
      for (let i = 0; i < k; i++, q += 12) { const c = b.readUInt32BE(q) & 0x7fffffff; tr.push([desde, c, b.readUInt32BE(q + 4) / escala]); desde += c; }
      return tr.length ? [ini, tr] : null;
    }
    if (t === 'moof' || t === 'mdat') return null;
    p += n;
  }
  return null;
}

const pideTrozo = async (l, a, b, ms) => {
  const r = await fetch(l.url, { headers: { 'User-Agent': l.ua, Range: `bytes=${a}-${b}` }, signal: AbortSignal.timeout(ms) });
  if (r.status !== 206) { try { await r.body.cancel(); } catch {} throw new Error('http ' + r.status); }
  const d = Buffer.from(await r.arrayBuffer()); if (d.length !== b - a + 1) throw new Error('trozo cortado');
  return [d, +String(r.headers.get('content-range') || '').split('/').pop() || 0];
};
/** Baja el original escribiéndolo poco a poco, para poder servirlo a la vez.
 *  YouTube a veces deja leer el principio y corta el resto: en cuanto un enlace falla, se sigue por donde iba con otro de la misma canción. */
async function bajar(video, c) {
  let l = await yt.link(video), cab = l.cab, total = l.total; const usados = new Set([l]); l.cab = null;
  if (!cab) {   // enlace guardado de antes o de yt-dlp
    try { [cab, total] = await pideTrozo(l, 0, 262143, 8000); } catch (e) { yt.forget(video); l = await yt.link(video, true); usados.add(l); cab = l.cab; total = l.total; l.cab = null; if (!cab) [cab, total] = await pideTrozo(l, 0, 262143, 10000); }
  }
  if (!(total > 1000)) throw new Error('sin tamaño');
  if (total > yt.MAX_BYTES) throw Object.assign(new Error('demasiado largo'), { fatal: true });
  const primero = l; let cambio = null, cambios = 0;
  /** Otro enlace del mismo archivo (mismo tamaño): los que ya contestaron, y si no quedan, yt-dlp */
  const otro = malo => {
    if (l !== malo) return l; if (cambio) return cambio;
    return cambio = (async () => {
      if (++cambios > 5) throw new Error('ningún enlace llega al final');
      for (let k = 0; k < 8; k++) { const o = (primero.mas || []).find(x => !usados.has(x) && x.total === total); if (o) { usados.add(o); return l = o; } if (k < 7 && (primero.mas || []).length < 3) await espera(250); else break; }
      const o = await yt.ytdlpLink(video); usados.add(o); const [, t] = await pideTrozo(o, 0, 1023, 8000); if (t !== total) throw new Error('es otro archivo'); return l = o;
    })().finally(() => { cambio = null; });
  };
  const fh = await fs.promises.open(c.file, 'w');
  try {
    await fh.write(cab, 0, cab.length, 0);
    c.total = total; c.n = cab.length; c.hls = indice(cab); avisa(c); c.listaCab();
    const TROZO = 600_000; let sig = c.n, roto = null;
    const listos = new Map();
    // cuatro trozos a la vez; se da por escrito lo que va seguido
    await Promise.all([0, 1, 2, 3].map(async () => {
      while (sig < total && !roto) {
        const a = sig, b = Math.min(a + TROZO, total) - 1; sig = b + 1;
        for (let k = 0; ; k++) {
          const este = l;
          try { const [d] = await pideTrozo(este, a, b, [3500, 6000][k] || 12000); await fh.write(d, 0, d.length, a); listos.set(a, b + 1); break; }
          catch (e) { if (roto || k > 7) { roto = roto || e; throw e; } try { await otro(este); } catch (x) { roto = x; throw x; } }
        }
        while (listos.has(c.n)) { const x = listos.get(c.n); listos.delete(c.n); c.n = x; }
        avisa(c);
      }
    }));
  } finally { await fh.close(); }
  if (l !== primero) yt.usa(video, l);
}

async function hacer(video, final, c) {
  const tmp = path.join(CACHE, video + '.tmp');
  await turno(c);
  try {
    try { await bajar(video, c); }
    catch (e) {
      c.error = e; avisa(c); c.listaCab();
      if (e.fatal) throw e;
      const f2 = c.file + '2'; quita(f2);
      await yt.ytdlp(video, f2); c.otro = f2;
    }
    const crudo = c.otro || c.file;
    const cab = Buffer.alloc(12); const fd = fs.openSync(crudo, 'r'); fs.readSync(fd, cab, 0, 12, 0); fs.closeSync(fd);
    const out = ['-movflags', '+faststart', '-f', 'mp4', tmp];
    try {
      if (cab.toString('latin1', 4, 8) !== 'ftyp') throw new Error('no es mp4');
      await ffmpeg(['-i', crudo, '-vn', '-map', '0:a:0', '-c', 'copy', ...out]);
    } catch { await ffmpeg(['-i', crudo, '-vn', '-map', '0:a:0', '-c:a', 'aac', '-b:a', '160k', ...out]); }
    fs.renameSync(tmp, final);
  } finally {
    libre(); quita(tmp); if (c.otro) quita(c.otro);
    // quien la esté oyendo por trozos los necesita un rato más
    setTimeout(() => { if (crudos.get(video) === c) crudos.delete(video); quita(c.file); }, c.error ? 0 : 3 * 3600e3).unref();
  }
  limpiar(final);
  return final;
}

// ---------- turnos: lo que alguien quiere oír ya pasa delante de lo que se prepara por si acaso
let activos = 0; const cola = [], MOVIL = process.platform === 'android', A = MOVIL ? 4 : 5, B = MOVIL ? 1 : 2;   // en un móvil, menos cosas a la vez
function turno(c) { return new Promise(r => { c.pasa = () => { activos++; c.pasa = null; r(); }; if (activos < (c.prisa ? A : B)) c.pasa(); else cola.push(c); }); }
function libre() { activos--; siguiente(); }
function siguiente() { let i = cola.findIndex(c => c.prisa); if (i < 0) i = 0; const c = cola[i]; if (c && activos < (c.prisa ? A : B)) { cola.splice(i, 1); c.pasa(); } }
let nCrudo = 0;
function empezar(video, prisa) {
  const final = path.join(CACHE, video + '.m4a');
  let e = enCurso.get(video);
  if (!e) {
    const c = { file: path.join(CACHE, `${video}.${++nCrudo}.crudo`), n: 0, total: 0, avisos: [], hls: null, prisa };
    c.cab = new Promise(r => { c.listaCab = r; });
    crudos.set(video, c);
    e = { c, prom: hacer(video, final, c).finally(() => enCurso.delete(video)) };
    e.prom.catch(() => {});
    enCurso.set(video, e);
  } else if (prisa && !e.c.prisa) { e.c.prisa = true; if (cola.includes(e.c)) { cola.splice(cola.indexOf(e.c), 1); activos < A ? e.c.pasa() : cola.unshift(e.c); } }
  return e;
}
const hay = video => { const f = path.join(CACHE, video + '.m4a'); if (!fs.existsSync(f)) return null; const t = new Date(); fs.utimes(f, t, t, () => {}); return f; };

/** Ruta del archivo listo (lo prepara si hace falta; si dos lo piden a la vez, se hace una vez) */
async function archivo(video, prisa = true, kbps) {
  const f = hay(video) || await empezar(video, prisa).prom;
  if (!kbps) return f;
  const chico = path.join(CACHE, `${video}.${kbps}.m4a`);
  if (!fs.existsSync(chico)) {
    const t = `${chico}.${++nCrudo}.tmp`;
    try { await ffmpeg(['-i', f, '-vn', '-c:a', 'aac', '-b:a', kbps + 'k', '-movflags', '+faststart', '-f', 'mp4', t]); fs.renameSync(t, chico); } finally { fs.rmSync(t, { force: true }); }
  }
  return chico;
}
/** Lo mínimo para empezar a oírla: el archivo entero si ya está, o los primeros trozos */
async function abrir(video, puedeHls) {
  if (hay(video)) return { hls: false };
  const e = empezar(video, true);
  if (puedeHls) { await Promise.race([e.c.cab, e.prom]); if (e.c.hls && !e.c.error) return { hls: true }; }
  await e.prom; return { hls: false };
}
function calentar(video) { if (hay(video) || enCurso.has(video) || cola.length > 24) return; empezar(video, false); }

async function hls(video, uri) {
  const c = crudos.get(video);
  if (!c) throw error(404, 'Ya no está');
  await c.cab; if (!c.hls || c.error) throw error(404, 'Sin trozos');
  const [ini, tr] = c.hls;
  return ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-TARGETDURATION:' + Math.ceil(Math.max(...tr.map(t => t[2]))), '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:VOD', '#EXT-X-INDEPENDENT-SEGMENTS',
    `#EXT-X-MAP:URI="${uri}",BYTERANGE="${ini}@0"`, ...tr.flatMap(([a, n, s]) => [`#EXTINF:${s.toFixed(5)},`, `#EXT-X-BYTERANGE:${n}@${a}`, uri]), '#EXT-X-ENDLIST', ''].join('\n');
}
async function mandaCrudo(req, res, video) {
  const c = crudos.get(video); if (!c) throw error(404, 'Ya no está');
  await c.cab; if (!c.total) throw error(404, 'Ya no está');
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  const a = m ? +m[1] : 0, b = m && m[2] ? Math.min(+m[2], c.total - 1) : c.total - 1;
  if (a > b) { res.writeHead(416, { 'Content-Range': `bytes */${c.total}` }); return res.end(); }
  res.writeHead(m ? 206 : 200, { 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, 'Cache-Control': 'private, max-age=3600', ...(m ? { 'Content-Range': `bytes ${a}-${b}/${c.total}` } : {}) });
  if (req.method === 'HEAD') return res.end();
  let fuera = false; res.on('close', () => { fuera = true; avisa(c); });
  const fh = await fs.promises.open(c.file, 'r').catch(() => null);
  if (!fh) return res.destroy();
  try {
    let p = a; const buf = Buffer.alloc(65536), fin = Date.now() + 90000;
    while (p <= b && !fuera) {
      if (c.n <= p) { if (c.error || Date.now() > fin) return res.destroy(); await Promise.race([new Promise(r => c.avisos.push(r)), espera(5000)]); continue; }
      const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, b - p + 1, c.n - p), p);
      if (!bytesRead) return res.destroy();
      p += bytesRead;
      if (!res.write(Buffer.from(buf.subarray(0, bytesRead)))) await new Promise(r => { const f = () => { res.off('drain', f); res.off('close', f); r(); }; res.on('drain', f); res.on('close', f); });
    }
    res.end();
  } finally { await fh.close(); }
}

/** Si se pasa del tope, se borran las que hace más que nadie escucha */
function limpiar(menos) {
  const l = fs.readdirSync(CACHE).filter(f => f.endsWith('.m4a')).map(f => { const p = path.join(CACHE, f); const s = fs.statSync(p); return { p, t: s.mtimeMs, n: s.size }; });
  let total = l.reduce((a, f) => a + f.n, 0);
  for (const f of l.sort((a, b) => a.t - b.t)) { if (total <= TOPE) break; if (f.p === menos) continue; fs.rmSync(f.p, { force: true }); total -= f.n; }
}
function ocupado() { const l = fs.readdirSync(CACHE).filter(f => f.endsWith('.m4a')); return { canciones: l.length, bytes: l.reduce((a, f) => a + fs.statSync(path.join(CACHE, f)).size, 0) }; }

module.exports = { archivo, abrir, calentar, hls, mandaCrudo, ocupado, indice };

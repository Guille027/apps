// Audio de YouTube → archivo .m4a normal guardado en el servidor (con tope de espacio).
// YouTube da el audio troceado (DASH) y Safari le calcula mal la duración; por eso se rehace con ffmpeg sin recomprimir.
const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');
const yt = require('./yt');
const { DIR } = require('./datos');

const CACHE = process.env.SURCO_CACHE || path.join(DIR, 'audio');
const TOPE = (parseFloat(process.env.SURCO_CACHE_GB) || 6) * 1e9;
fs.mkdirSync(CACHE, { recursive: true });
for (const f of fs.readdirSync(CACHE)) if (!f.endsWith('.m4a')) fs.rmSync(path.join(CACHE, f), { force: true });

const enCurso = new Map();
let activos = 0; const cola = [];
const turno = () => new Promise(r => { const go = () => { activos++; r(); }; activos < 3 ? go() : cola.push(go); });
const libre = () => { activos--; const n = cola.shift(); if (n) n(); };

const ffmpeg = a => new Promise((res, rej) => execFile('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...a], { timeout: 600000 }, (e, _o, err) => e ? rej(new Error('ffmpeg: ' + String(err).slice(0, 200))) : res()));

async function hacer(video, final) {
  const crudo = path.join(CACHE, video + '.crudo'), tmp = path.join(CACHE, video + '.tmp');
  await turno();
  try {
    await yt.download(video, crudo);
    const cab = Buffer.alloc(12); const fd = fs.openSync(crudo, 'r'); fs.readSync(fd, cab, 0, 12, 0); fs.closeSync(fd);
    const out = ['-movflags', '+faststart', '-f', 'mp4', tmp];
    try {
      if (cab.toString('latin1', 4, 8) !== 'ftyp') throw new Error('no es mp4');
      await ffmpeg(['-i', crudo, '-vn', '-map', '0:a:0', '-c', 'copy', ...out]);
    } catch { await ffmpeg(['-i', crudo, '-vn', '-map', '0:a:0', '-c:a', 'aac', '-b:a', '160k', ...out]); }
    fs.renameSync(tmp, final);
  } finally {
    libre();
    for (const f of [crudo, crudo + '.part', tmp]) fs.rmSync(f, { force: true });
  }
  limpiar(final);
  return final;
}

/** Ruta del archivo listo (lo prepara si hace falta; si dos lo piden a la vez, se hace una vez) */
async function archivo(video) {
  const final = path.join(CACHE, video + '.m4a');
  if (fs.existsSync(final)) { const t = new Date(); fs.utimes(final, t, t, () => {}); return final; }
  if (!enCurso.has(video)) enCurso.set(video, hacer(video, final).finally(() => enCurso.delete(video)));
  return enCurso.get(video);
}

/** Si se pasa del tope, se borran las que hace más que nadie escucha */
function limpiar(menos) {
  const fs2 = fs.readdirSync(CACHE).filter(f => f.endsWith('.m4a')).map(f => { const p = path.join(CACHE, f); const s = fs.statSync(p); return { p, t: s.mtimeMs, n: s.size }; });
  let total = fs2.reduce((a, f) => a + f.n, 0);
  for (const f of fs2.sort((a, b) => a.t - b.t)) { if (total <= TOPE) break; if (f.p === menos) continue; fs.rmSync(f.p, { force: true }); total -= f.n; }
}
function ocupado() { const l = fs.readdirSync(CACHE).filter(f => f.endsWith('.m4a')); return { canciones: l.length, bytes: l.reduce((a, f) => a + fs.statSync(path.join(CACHE, f)).size, 0) }; }
function olvidar(video) { fs.rmSync(path.join(CACHE, video + '.m4a'), { force: true }); }

module.exports = { archivo, ocupado, olvidar };

// Modo DJ: hace la voz y la mezcla con el principio de la canción (que baja de volumen mientras habla). La app recibe un audio normal,
// así que suena igual con la pantalla bloqueada.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFile } = require('child_process');
const D = require('./datos'), audio = require('./audio'), V = require('./voz').crea(D.DIR);
const CAJA = path.join(D.DIR, 'dj'); fs.rmSync(CAJA, { recursive: true, force: true }); fs.mkdirSync(CAJA, { recursive: true });
const ffmpeg = a => new Promise((s, x) => execFile('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...a], { timeout: 120000, windowsHide: true }, (e, _o, err) => e ? x(new Error('ffmpeg: ' + String(err).slice(0, 200))) : s()));
const hechos = new Map(), VIDEO = /^[\w-]{11}$/;
const PAUSA = 0.9;   // lo que suena la canción sola antes de que entre la voz
/** El volumen de la canción: baja en medio segundo, se queda abajo mientras habla y vuelve poco a poco */
const curva = (a, b) => `volume='if(lt(t,${a}),1-0.8*max(0,(t-${(a - 0.5).toFixed(2)})/0.5),if(lt(t,${b}),0.2,min(1,0.2+0.8*(t-${b})/1.4)))':eval=frame`;
const LIMPIA = 'aresample=44100,highpass=f=85,equalizer=f=220:t=q:w=1:g=2.5,equalizer=f=3400:t=q:w=1.2:g=2,acompressor=threshold=-20dB:ratio=3:attack=6:release=120:makeup=2';

async function hacer({ texto, video, quien }, id) {
  const wav = path.join(CAJA, id + '.wav'), tmp = path.join(CAJA, id + '.tmp'), out = path.join(CAJA, id + '.m4a');
  const [v, cancion] = await Promise.all([V.habla(texto, quien), video ? audio.archivo(video, true) : null]);
  fs.writeFileSync(wav, v.wav);
  try {
    if (cancion) await ffmpeg(['-i', cancion, '-i', wav, '-filter_complex', `[1:a]${LIMPIA},adelay=${PAUSA * 1000}:all=1,pan=stereo|c0=c0|c1=c0[v];[0:a]aresample=44100,aformat=channel_layouts=stereo,${curva(PAUSA, PAUSA + v.secs)}[m];[m][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.96:level=0[o]`, '-map', '[o]', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-f', 'mp4', tmp]);
    // sin canción debajo: un poco de aguja sobre el vinilo, para que no suene a contestador
    else await ffmpeg(['-i', wav, '-f', 'lavfi', '-t', String(v.secs + 1.2), '-i', 'anoisesrc=c=brown:a=0.02:r=44100', '-filter_complex', `[0:a]${LIMPIA},adelay=350:all=1,apad=pad_dur=0.8[v];[1:a]highpass=f=300,lowpass=f=6000,afade=t=in:d=0.3,afade=t=out:st=${(v.secs + 0.5).toFixed(2)}:d=0.7[r];[v][r]amix=inputs=2:duration=longest:normalize=0,pan=stereo|c0=c0|c1=c0[o]`, '-map', '[o]', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-f', 'mp4', tmp]);
    fs.renameSync(tmp, out);
  } finally { fs.rmSync(wav, { force: true }); fs.rmSync(tmp, { force: true }); }
  return { id, habla: +(v.secs + (cancion ? PAUSA : 0.35)).toFixed(2), desde: cancion ? PAUSA : 0.35 };
}
function prepara(b) {
  const texto = String(b.texto || '').replace(/[\u0000-\u001f<>{}\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 420), video = VIDEO.test(b.video || '') ? b.video : null, quien = +b.quien === 0 ? 0 : 1;
  if (texto.length < 2) throw D.error(400, 'No hay nada que decir'); if (!V.hay()) throw D.error(409, 'El servidor aún no tiene la voz del DJ');
  const id = crypto.createHash('sha256').update(quien + '|' + video + '|' + texto).digest('hex').slice(0, 24); let h = hechos.get(id);
  if (!h) { h = { t: Date.now(), p: hacer({ texto, video, quien }, id) }; hechos.set(id, h); h.p.catch(e => { console.error('DJ: ' + e.message); hechos.delete(id); }); }
  h.t = Date.now(); return h.p.catch(() => { throw D.error(502, 'No se ha podido preparar la voz'); });
}
// lo que tiene más de seis horas se tira
setInterval(() => { for (const [id, h] of hechos) if (Date.now() - h.t > 6 * 3600e3) { hechos.delete(id); fs.rm(path.join(CAJA, id + '.m4a'), { force: true }, () => {}); } }, 30 * 60000).unref();
const archivo = id => { const f = path.join(CAJA, id + '.m4a'); if (!/^[0-9a-f]{24}$/.test(id) || !hechos.has(id) || !fs.existsSync(f)) throw D.error(404, 'Eso ya no está'); return f; };

async function rutas(p, post, yo, cuerpo, frena) {
  if (p === '/api/dj' && !post) return V.estado();
  if (!post) return null;
  if (p === '/api/dj/instala') { if (!yo.admin) throw D.error(403, 'Solo el administrador puede bajar la voz al servidor'); V.instala(); return { ok: true }; }
  if (p === '/api/dj/prepara') { frena('dj:' + yo.id, 60, 10 * 60000); return prepara(await cuerpo(4000)); }
  return null;
}
module.exports = { rutas, archivo, cierra: V.cierra };

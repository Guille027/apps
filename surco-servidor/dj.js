// Modo DJ: hace la voz y la mezcla con el principio de la canción (que baja de volumen mientras habla). La app recibe un audio normal,
// así que suena igual con la pantalla bloqueada.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFile } = require('child_process'), os = require('os'), { MOVIL } = require('./tiempos');
const D = require('./datos'), audio = require('./audio'), yt = require('./yt'), X = require('./djmezcla'), V = require('./voz').crea(D.DIR);
const CAJA = path.join(D.DIR, 'dj'); fs.rmSync(CAJA, { recursive: true, force: true }); fs.mkdirSync(CAJA, { recursive: true });
const ffmpeg = a => new Promise((s, x) => execFile('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...a], { timeout: 120000, windowsHide: true }, (e, _o, err) => e ? x(new Error('ffmpeg: ' + String(err).slice(0, 200))) : s()));
const hechos = new Map(), VIDEO = /^[\w-]{11}$/;
let calor = 0;   // al entrar en el modo DJ se va cargando la voz, para que el saludo no espere
const PAUSA = 0.9;   // lo que suena la canción sola antes de que entre la voz
/** El volumen de la canción: baja en medio segundo, se queda abajo mientras habla y vuelve poco a poco */
const curva = (a, b) => `volume='if(lt(t,${a}),1-0.8*max(0,(t-${(a - 0.5).toFixed(2)})/0.5),if(lt(t,${b}),0.2,min(1,0.2+0.8*(t-${b})/1.4)))':eval=frame`;
// quien ya tenía la voz de antes pasa a la buena sola, en cuanto se enciende el servidor (avisa en la ventana)
if (V.puede && V.hay() && !V.buena()) setTimeout(() => V.instala(), 15000).unref();
const LIMPIA_ = 'aresample=44100,highpass=f=85,equalizer=f=220:t=q:w=1:g=2.5,equalizer=f=3400:t=q:w=1.2:g=2,acompressor=threshold=-20dB:ratio=3:attack=6:release=120:makeup=2', BUENA = 'aresample=44100,highpass=f=70,equalizer=f=180:t=q:w=1:g=1.5,equalizer=f=5200:t=q:w=1.2:g=1.5,acompressor=threshold=-18dB:ratio=2.2:attack=8:release=140:makeup=1.6', limpia = () => V.buena() ? BUENA : LIMPIA_;

// ---------- que el DJ nunca tumbe el servidor: lo pesado va de uno en uno, y si Android cierra Surco en mitad, ese trabajo se deja de hacer un día entero
const MARCA = path.join(D.DIR, 'dj.enmarcha'), PRUDENTE = path.join(D.DIR, 'dj.prudente'), lee = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, prud = lee(PRUDENTE) || {};
const castiga = que => { prud[que] = Date.now(); try { fs.writeFileSync(PRUDENTE, JSON.stringify(prud)); } catch {} console.log(`OJO: el móvil ha cerrado Surco mientras hacía ${que === 'voz' ? 'la voz' : 'una mezcla'} del DJ. Hasta mañana el DJ va ${que === 'voz' ? 'sin voz' : 'sin mezclas'}, para que no se caiga`); };
{ const m = lee(MARCA); if (m && MOVIL && Date.now() - m.t < 30 * 60000) castiga(m.que); fs.rmSync(MARCA, { force: true }); }
if (MOVIL) process.once('SIGTERM', () => { fs.rmSync(MARCA, { force: true }); process.exit(0); });
const deja = que => !(Date.now() - (prud[que] || 0) < 24 * 3600e3);
let fila = Promise.resolve();
function pesado(que, f) {
  if (!MOVIL) return f();
  const p = fila.then(async () => {
    if (!deja(que)) throw new Error('hoy no: ' + que); const libre = Math.round(os.freemem() / 1e6); if (libre < 700) throw new Error(`queda poca memoria (${libre} MB)`);
    fs.writeFileSync(MARCA, JSON.stringify({ que, t: Date.now() })); const t = Date.now(); try { return await f(); } catch (e) { if (/se ha parado/.test(e.message) && Date.now() - t > 1000 && !/tardaba/.test(e.message)) castiga(que); throw e; } finally { fs.rmSync(MARCA, { force: true }); }
  });
  fila = p.catch(() => {}); return p;
}
/** Con lo que tarda apuntado, para el diagnóstico */
const habla = (t, q) => pesado('voz', () => habla_(t, q));
const habla_ = async (t, q) => { const a = Date.now(), v = await V.habla(t, q); console.log(`DJ: voz de ${v.secs.toFixed(0)} s hecha en ${((Date.now() - a) / 1000).toFixed(1)} s`); return v; };
async function hacer({ texto, video, quien }, id) {
  const wav = path.join(CAJA, id + '.wav'), tmp = path.join(CAJA, id + '.tmp'), out = path.join(CAJA, id + '.m4a');
  const [v, cancion] = await Promise.all([habla(texto, quien), video ? audio.archivo(video, true) : null]);
  fs.writeFileSync(wav, v.wav);
  try {
    if (cancion) await ffmpeg(['-i', cancion, '-i', wav, '-filter_complex', `[1:a]${limpia()},adelay=${PAUSA * 1000}:all=1,pan=stereo|c0=c0|c1=c0[v];[0:a]aresample=44100,aformat=channel_layouts=stereo,${curva(PAUSA, PAUSA + v.secs)}[m];[m][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.96:level=0[o]`, '-map', '[o]', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-f', 'mp4', tmp]);
    // sin canción debajo: un poco de aguja sobre el vinilo, para que no suene a contestador
    else await ffmpeg(['-i', wav, '-f', 'lavfi', '-t', String(v.secs + 1.2), '-i', 'anoisesrc=c=brown:a=0.02:r=44100', '-filter_complex', `[0:a]${limpia()},adelay=350:all=1,apad=pad_dur=0.8[v];[1:a]highpass=f=300,lowpass=f=6000,afade=t=in:d=0.3,afade=t=out:st=${(v.secs + 0.5).toFixed(2)}:d=0.7[r];[v][r]amix=inputs=2:duration=longest:normalize=0,pan=stereo|c0=c0|c1=c0[o]`, '-map', '[o]', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-f', 'mp4', tmp]);
    fs.renameSync(tmp, out);
  } finally { fs.rmSync(wav, { force: true }); fs.rmSync(tmp, { force: true }); }
  return { id, habla: +(v.secs + (cancion ? PAUSA : 0.35)).toFixed(2), desde: cancion ? PAUSA : 0.35 };
}
function prepara(b) {
  const texto = String(b.texto || '').replace(/[\u0000-\u001f<>{}\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 420), video = VIDEO.test(b.video || '') ? b.video : null, quien = Math.max(0, Math.min(9, Math.round(+b.quien || 0)));
  if (texto.length < 2) throw D.error(400, 'No hay nada que decir'); if (!V.hay()) throw D.error(409, 'El servidor aún no tiene la voz del DJ');
  const id = crypto.createHash('sha256').update(quien + '|' + video + '|' + texto).digest('hex').slice(0, 24); let h = hechos.get(id);
  if (!h) { h = { t: Date.now(), p: hacer({ texto, video, quien }, id) }; hechos.set(id, h); h.p.catch(e => { console.error('DJ: ' + e.message); hechos.delete(id); }); }
  h.t = Date.now(); return h.p.catch(() => { throw D.error(502, 'No se ha podido preparar la voz'); });
}
// ---------- una tanda entera ya mezclada: se encarga, se pregunta de vez en cuando y, cuando está, es un audio más
function tanda(b) {
  const cs = (Array.isArray(b.canciones) ? b.canciones : []).slice(0, 12).map(c => ({ k: String(c.k || '').slice(0, 80), video: VIDEO.test(c.video || '') ? c.video : null, song: String(c.song || '').slice(0, 200), artist: String(c.artist || '').slice(0, 200) })).filter(c => c.k); if (cs.length < 2) throw D.error(400, 'Hacen falta al menos dos canciones'); if (MOVIL) { if (!deja('mezcla')) throw D.error(502, 'Hoy el DJ va sin mezclas'); cs.length = Math.min(cs.length, 5); }
  const texto = String(b.texto || '').replace(/[\u0000-\u001f<>{}\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 420), quien = Math.max(0, Math.min(9, Math.round(+b.quien || 0))), cuantas = Math.max(2, Math.min(MOVIL ? 3 : 7, +b.cuantas || cs.length)), fija = +b.fija === 2 ? 2 : 1, puente = b.puente && +b.puente.en >= 0 ? { en: Math.round(+b.puente.en * 1000) / 1000 } : null, id = crypto.createHash('sha256').update(JSON.stringify([3, puente, fija, cs.map(c => c.video || c.artist + '|' + c.song), texto, quien, cuantas])).digest('hex').slice(0, 24); let h = hechos.get(id);
  if (!h) {
    h = { t: Date.now(), set: true, k: cs.map(c => c.k) }; hechos.set(id, h); const wav = path.join(CAJA, id + '.wav'), tmp = path.join(CAJA, id + '.tmp');
    h.p = (async () => {
      // se piden más de las que hacen falta para poder elegir las que casan; por las que tarden no se espera
      let listas = 0; const basta = cs.length > cuantas ? cuantas + (MOVIL ? 1 : 3) : 99, todas = cs.map(async c => { try { c.video = c.video || await yt.find(c.song, c.artist, c.secs); const f = await Promise.race([audio.archivo(c.video, true), new Promise((_, x) => setTimeout(() => x(new Error('tarda')), 40000).unref())]); if (fs.statSync(f).size <= 16e6) { c.file = f; listas++; } } catch {} });
      const [voz] = await Promise.all([texto && V.hay() ? habla(texto, quien).then(v => { fs.writeFileSync(wav, v.wav); return { file: wav, filtro: limpia() }; }).catch(() => null) : null,
        Promise.race([Promise.all(todas), (async () => { await Promise.all(todas.slice(0, fija)); const t = Date.now(); while (listas < basta && (listas < cuantas || Date.now() - t < 12000)) await new Promise(r => setTimeout(r, 300)); })()])]);
      const tm = Date.now(), r = await pesado('mezcla', () => { if (MOVIL) V.cierra(); return X.mezcla({ canciones: cs.filter(c => c.file).slice(0, MOVIL ? 4 : 99).map(c => ({ k: c.k, file: c.file })), voz: cs[0].file ? voz : null, cuantas, puente, fija, sale: tmp }); }); fs.renameSync(tmp, path.join(CAJA, id + '.m4a')); console.log(`DJ: mezcla de ${(r.secs / 60).toFixed(0)} min hecha en ${((Date.now() - tm) / 1000).toFixed(0)} s`); h.r = { id, secs: r.secs, marcas: r.marcas, habla: r.habla, desde: r.desde, videos: Object.fromEntries(cs.filter(c => c.video).map(c => [c.k, c.video])) };
    })().catch(e => { console.error('DJ, tanda: ' + e.message); h.mal = true; setTimeout(() => { if (hechos.get(id) === h) hechos.delete(id); }, 60000).unref(); }).finally(() => { fs.rmSync(wav, { force: true }); fs.rmSync(tmp, { force: true }); });
  }
  h.t = Date.now(); return h.r || { id, falta: true };
}
async function mira(id) { const h = hechos.get(id); if (!h || !h.set) throw D.error(404, 'Eso ya no está'); if (!h.r && !h.mal) await Promise.race([h.p, new Promise(r => setTimeout(r, 20000))]); h.t = Date.now(); if (h.mal) throw D.error(502, 'No se ha podido mezclar'); return h.r || { id, falta: true }; }
// lo que tiene más de seis horas se tira
setInterval(() => { for (const [id, h] of hechos) if (Date.now() - h.t > 6 * 3600e3) { hechos.delete(id); fs.rm(path.join(CAJA, id + '.m4a'), { force: true }, () => {}); } }, 30 * 60000).unref();
const archivo = id => { const f = path.join(CAJA, id + '.m4a'); if (!/^[0-9a-f]{24}$/.test(id) || !hechos.has(id) || !fs.existsSync(f)) throw D.error(404, 'Eso ya no está'); return f; };

async function rutas(p, post, yo, cuerpo, frena, q) {
  if (p === '/api/dj/set' && !post) return mira(String((q && q.get('id')) || ''));
  if (p === '/api/dj' && !post) { if (!V.hay()) V.instala(); else if (Date.now() - calor > 3 * 60000) { calor = Date.now(); pesado('voz', () => V.habla('Hola.', 1)).catch(() => {}); } const e = V.estado(); return deja('voz') ? e : { ...e, voz: 'no' }; }   // en un servidor nuevo, la voz se baja sola
  if (!post) return null;
  if (p === '/api/dj/instala') { if (!yo.admin) throw D.error(403, 'Solo el administrador puede bajar la voz al servidor'); V.instala(); return { ok: true }; }
  if (p === '/api/dj/set') { frena('djs:' + yo.id, 40, 10 * 60000); return tanda(await cuerpo(20000)); }
  if (p === '/api/dj/prepara') { frena('dj:' + yo.id, 60, 10 * 60000); return prepara(await cuerpo(4000)); }
  return null;
}
module.exports = { rutas, archivo, cierra: () => { X.cierra(); return V.cierra(); } };

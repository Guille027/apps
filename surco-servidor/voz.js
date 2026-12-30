// La voz del DJ. Se hace en este mismo servidor, sin mandar nada fuera, con sherpa-onnx. Hay dos:
//  - la buena, Supertonic 3 (diez voces, 44,1 kHz), con el motor propio de cada sistema: ordenadores con Windows, Linux o Mac.
//  - la de antes, Piper (WebAssembly), donde no hay motor propio (Android con Termux) o mientras se baja la buena.
// La primera vez hay que bajar el motor y la voz (unos 85 MB); solo se hace si lo pide el administrador desde la app.
const { plazo, MOVIL } = require('./tiempos');
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'), { fork } = require('child_process');

const VER = '1.13.8', SIS = { 'win32-x64': 'win-x64', 'linux-x64': 'linux-x64', 'linux-arm64': 'linux-arm64', 'darwin-arm64': 'darwin-arm64', 'darwin-x64': 'darwin-x64' }[process.platform + '-' + process.arch], NPM = n => `https://registry.npmjs.org/${n}/-/${n}-${VER}.tgz`, BUENA = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2';
const MOTOR = 'https://registry.npmjs.org/sherpa-onnx/-/sherpa-onnx-1.13.8.tgz', VOZ = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-es_ES-sharvard-medium.tar.bz2';

// ============================================================ en un proceso aparte: sacar el audio bloquea unos segundos, y si el motor falla no se lleva por delante al servidor
const tarea = process.env.SURCO_VOZ && require.main === module ? JSON.parse(process.env.SURCO_VOZ) : null;
if (tarea) {
  process.on('disconnect', () => process.exit(0));
  let genera; const v = path.join(tarea.dir, 'voz');
  if (tarea.buena) {
    const so = require(path.join(tarea.dir, 'node_modules', 'sherpa-onnx-node')), f = n => path.join(v, n);
    const tts = new so.OfflineTts({ model: { supertonic: { durationPredictor: f('duration_predictor.int8.onnx'), textEncoder: f('text_encoder.int8.onnx'), vectorEstimator: f('vector_estimator.int8.onnx'), vocoder: f('vocoder.int8.onnx'), ttsJson: f('tts.json'), unicodeIndexer: f('unicode_indexer.bin'), voiceStyle: f('voice.bin') }, numThreads: 2, debug: 0, provider: 'cpu' }, maxNumSentences: 1 });
    genera = (texto, quien) => tts.generate({ text: texto, enableExternalBuffer: false, generationConfig: new so.GenerationConfig({ sid: quien, speed: 1.06, numSteps: 10, silenceScale: 0.25, extra: { lang: 'es' } }) });
  } else {
  const so = require(path.join(tarea.dir, 'motor', 'index.js')), onnx = fs.readdirSync(v).find(f => f.endsWith('.onnx'));
  const tts = so.createOfflineTts({ offlineTtsModelConfig: { offlineTtsVitsModelConfig: { model: path.join(v, onnx), tokens: path.join(v, 'tokens.txt'), dataDir: path.join(v, 'espeak-ng-data'), noiseScale: 0.6, noiseScaleW: 0.75, lengthScale: 1 }, numThreads: 1, debug: 0, provider: 'cpu' }, maxNumSentences: 1 });
  genera = (texto, quien) => tts.generate({ text: texto, sid: quien, speed: 1.04 });
  }
  process.on('message', ({ n, texto, quien }) => {
    try {
      const a = genera(texto, quien), s = Float32Array.from(a.samples);
      // mismo volumen siempre: se sube hasta una media fija sin que los picos se pasen
      let e = 0, p = 0, c = 0; for (const x of s) { const y = Math.abs(x); if (y > 0.01) { e += x * x; c++; } if (y > p) p = y; } const g = Math.min(0.15 / Math.sqrt(e / Math.max(1, c)), 1.6 / (p || 1));
      const w = Buffer.alloc(44 + s.length * 2); w.write('RIFF', 0); w.writeUInt32LE(36 + s.length * 2, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(a.sampleRate, 24); w.writeUInt32LE(a.sampleRate * 2, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(s.length * 2, 40);
      for (let i = 0; i < s.length; i++) w.writeInt16LE(Math.round(Math.tanh(s[i] * g) * 32000), 44 + i * 2);
      process.send({ n, wav: w, secs: s.length / a.sampleRate });
    } catch (x) { process.send({ n, error: x.message }); }
  });
  process.send({ listo: true });
} else if (!isMainThread && workerData && workerData.saca) {
  // descomprimir la voz (bzip2) también se hace aparte
  try { destar(bunzip2(fs.readFileSync(workerData.saca)), workerData.a); parentPort.postMessage({ listo: true }); } catch (e) { parentPort.postMessage({ error: e.message }); }
}

/** Saca los archivos de un .tar, quitando la primera carpeta */
function destar(b, a) {
  let p = 0, largo = null;
  while (p + 512 <= b.length) {
    const t = (i, n) => b.toString('utf8', p + i, p + i + n).replace(/\0[^]*$/, ''), nom = largo || (t(345, 155) ? t(345, 155) + '/' : '') + t(0, 100), n = parseInt(t(124, 12).trim() || '0', 8), tipo = t(156, 1);
    if (!nom) break; p += 512; const d = b.subarray(p, p + n); p += Math.ceil(n / 512) * 512;
    if (tipo === 'L') { largo = d.toString('utf8').replace(/\0+$/, ''); continue; } largo = null;
    const r = nom.split('/').slice(1).filter(x => x && x !== '.'); if (!r.length || r.includes('..') || /[\\:]/.test(r.join(''))) continue;
    const f = path.join(a, ...r); if (tipo === '5') fs.mkdirSync(f, { recursive: true }); else if (tipo === '0' || tipo === '') { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); }
  }
}
/** bzip2, para no depender de lo que traiga cada sistema */
function bunzip2(b) {
  let pos = 0, bit = 0; const sal = []; let total = 0;
  const lee = n => { let r = 0; while (n > 0) { const q = 8 - bit, k = Math.min(q, n); r = r * 2 ** k + ((b[pos] >> (q - k)) & ((1 << k) - 1)); bit += k; n -= k; if (bit === 8) { bit = 0; pos++; } } return r; };
  if (b.toString('latin1', 0, 3) !== 'BZh') throw new Error('no es bzip2'); pos = 3; const MAX = (lee(8) - 48) * 100000, tt = new Uint32Array(MAX);
  for (;;) {
    const m1 = lee(24), m2 = lee(24);
    if (m1 === 0x177245 && m2 === 0x385090) { lee(32); if (bit) { bit = 0; pos++; } if (pos + 4 < b.length && b.toString('latin1', pos, pos + 3) === 'BZh') { pos += 4; continue; } break; }
    if (m1 !== 0x314159 || m2 !== 0x265359) throw new Error('bzip2 dañado');
    lee(32); lee(1); const orig = lee(24), us = lee(16), simb = []; for (let i = 0; i < 16; i++) if (us & (1 << (15 - i))) { const x = lee(16); for (let j = 0; j < 16; j++) if (x & (1 << (15 - j))) simb.push(i * 16 + j); }
    const nT = lee(3), nS = lee(15), mt = [...Array(nT).keys()], sel = new Uint8Array(nS); for (let i = 0; i < nS; i++) { let j = 0; while (lee(1)) j++; const x = mt.splice(j, 1)[0]; mt.unshift(x); sel[i] = x; }
    const nA = simb.length + 2, tabs = [];
    for (let t = 0; t < nT; t++) {
      const L = new Uint8Array(nA); let l = lee(5); for (let i = 0; i < nA; i++) { for (;;) { if (!lee(1)) break; l += lee(1) ? -1 : 1; } L[i] = l; }
      let mn = 32, mx = 0; for (const x of L) { if (x < mn) mn = x; if (x > mx) mx = x; } const perm = [], base = [], lim = []; for (let i = mn; i <= mx; i++) for (let j = 0; j < nA; j++) if (L[j] === i) perm.push(j);
      const cu = Array(mx + 2).fill(0); for (const x of L) cu[x]++; let cod = 0, idx = 0; for (let i = mn; i <= mx; i++) { base[i] = idx - cod; cod += cu[i]; idx += cu[i]; lim[i] = cod - 1; cod *= 2; } tabs.push({ mn, mx, perm, base, lim });
    }
    const mtf = simb.slice(), cnt = new Uint32Array(256); let n = 0, g = 0, si = 0, T = null, run = 0, rb = 1; const EOB = nA - 1;
    for (;;) {
      if (g === 0) { g = 50; T = tabs[sel[si++]]; } g--;
      let l = T.mn, v = lee(l); while (v > T.lim[l]) { l++; if (l > T.mx) throw new Error('bzip2 dañado'); v = v * 2 + lee(1); } const s = T.perm[v + T.base[l]];
      if (s < 2) { run += rb << s; rb *= 2; continue; }
      if (run) { const x = mtf[0]; cnt[x] += run; while (run--) tt[n++] = x; run = 0; rb = 1; }
      if (s === EOB) break; const x = mtf.splice(s - 1, 1)[0]; mtf.unshift(x); cnt[x]++; tt[n++] = x;
    }
    let su = 0; const c = new Uint32Array(256); for (let i = 0; i < 256; i++) { c[i] = su; su += cnt[i]; } for (let i = 0; i < n; i++) { const x = tt[i] & 255; tt[c[x]++] |= i << 8; }
    let t = tt[orig] >>> 8, rep = 0, ant = -1; const o = Buffer.allocUnsafe(n * 2 + 1024); let k = 0; let buf = o; const mete = x => { if (k >= buf.length) { const z = Buffer.allocUnsafe(buf.length * 2); buf.copy(z); buf = z; } buf[k++] = x; };
    for (let i = 0; i < n; i++) { const e = tt[t], x = e & 255; t = e >>> 8; if (rep === 4) { for (let j = 0; j < x; j++) mete(ant); rep = 0; ant = -1; continue; } mete(x); if (x === ant) rep++; else { rep = 1; ant = x; } }
    sal.push(buf.subarray(0, k)); total += k;
  }
  return Buffer.concat(sal, total);
}

// ============================================================ lo que usa el servidor
function crea(DIR) {
  const vieja = path.join(DIR, 'voz'), nueva = path.join(DIR, 'voz2'), esta = d => fs.existsSync(path.join(d, 'lista')), buena = () => esta(nueva), hay = () => buena() || esta(vieja);
  const E = { p: 0, bajando: false, fallo: null }; let hilo = null, espera = new Map(), n = 0, ocio = null, conBuena = false;
  async function baja(url, f, a, b) {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20 * 60000) }); if (!r.ok) throw new Error('No se pudo bajar (' + r.status + ')'); const total = +r.headers.get('content-length') || 0, w = fs.createWriteStream(f); let k = 0;
    for await (const t of r.body) { k += t.length; if (total) E.p = a + (b - a) * k / total; if (!w.write(t)) await new Promise(s => w.once('drain', s)); } await new Promise((s, x) => w.end(e => e ? x(e) : s()));
  }
  async function instala() {
    if (E.bajando || (SIS ? buena() : hay())) return; E.bajando = true; E.fallo = null; E.p = 0; const dir = SIS ? nueva : vieja, tmp = dir + '.tmp', paquete = async (url, a, p, q) => { const f = path.join(tmp, 'm.tgz'); await baja(url, f, p, q); destar(zlib.gunzipSync(fs.readFileSync(f)), path.join(tmp, a)); fs.rmSync(f); };
    try {
      fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true }); console.log('Voz del DJ: bajándola (unos ' + (SIS ? 140 : 85) + ' MB). Se queda en la carpeta de datos');
      if (SIS) { await paquete(NPM('sherpa-onnx-node'), 'node_modules/sherpa-onnx-node', 0, 0.01); await paquete(NPM('sherpa-onnx-' + SIS), 'node_modules/sherpa-onnx-' + SIS, 0.01, 0.1); } else await paquete(MOTOR, 'motor', 0, 0.1);
      await baja(SIS ? BUENA : VOZ, path.join(tmp, 'v.bz2'), 0.1, 0.8);
      await new Promise((s, x) => { const w = new Worker(__filename, { workerData: { saca: path.join(tmp, 'v.bz2'), a: path.join(tmp, 'voz') } }); w.on('message', m => m.error ? x(new Error(m.error)) : s()); w.on('error', x); }); fs.rmSync(path.join(tmp, 'v.bz2'));
      if (SIS) await prueba(tmp);   // si en este ordenador no arranca, no se cambia
      fs.writeFileSync(path.join(tmp, 'lista'), '1'); fs.rmSync(dir, { recursive: true, force: true }); await mueve(tmp, dir); E.p = 1; console.log('Voz del DJ: lista');
    } catch (e) { E.fallo = e.message; console.error('Voz del DJ: ' + e.message); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} } finally { E.bajando = false; }
  }
  /** Windows a veces tarda un momento en soltar los archivos recién usados */
  const mueve = async (a, b) => { for (let k = 0; ; k++) try { return fs.renameSync(a, b); } catch (e) { if (k > 20) throw e; await new Promise(r => setTimeout(r, 500)); } };
  const proceso = (d, b) => { const h = fork(__filename, [], { env: { ...process.env, SURCO_VOZ: JSON.stringify({ dir: d, buena: b }) }, serialization: 'advanced', windowsHide: true, execArgv: [] }); try { require('os').setPriority(h.pid, 5); } catch {} return h; };
  const prueba = d => new Promise((s, x) => { const w = proceso(d, true), t = setTimeout(() => w.kill(), 90000); let bien = false; w.on('message', m => { if (m.listo) return w.send({ n: 1, texto: 'Hola.', quien: 1 }); bien = !m.error; w.kill(); }); w.on('error', () => {}); w.on('exit', () => { clearTimeout(t); bien ? s() : x(new Error('la voz nueva no arranca en este ordenador')); }); });
  const cierra = lenta => { if (hilo) { const h = hilo; hilo = null; h.kill(); } for (const [, x] of espera) x.x(Object.assign(new Error('la voz se ha parado'), { lenta: lenta === true })); espera = new Map(); };
  function abre() {
    if (hilo && conBuena !== buena()) cierra(); if (hilo) return; conBuena = buena(); const h = hilo = proceso(conBuena ? nueva : vieja, conBuena); h.unref(); h.channel?.unref(); h.on('exit', () => { if (hilo === h) cierra(); });
    hilo.on('message', m => { const x = espera.get(m.n); if (!x) return; espera.delete(m.n); for (const y of espera.values()) y.otra(); m.error ? x.x(new Error(m.error)) : x.s({ wav: Buffer.from(m.wav), secs: m.secs }); }); hilo.on('error', e => { console.error('Voz del DJ: ' + e.message); cierra(); });
  }
  /** Texto → { wav, secs }. El motor se queda en memoria unos minutos por si viene otra frase, y luego se quita */
  const habla = (texto, quien) => dice(texto, quien).catch(e => { if (!e.lenta) throw e; return dice(texto, quien); });   // si se atasca, se abre otra vez y se repite
  function dice(texto, quien = 1) {
    if (!hay()) return Promise.reject(new Error('sin voz')); abre(); clearTimeout(ocio); ocio = setTimeout(() => cierra(), MOVIL ? 60000 : 15 * 60000); ocio.unref();
    return new Promise((s, x) => { const k = ++n, h = hilo, t = plazo(90000, () => { espera.delete(k); if (hilo === h) cierra(true); x(Object.assign(new Error('la voz tarda demasiado'), { lenta: true })); }); espera.set(k, { otra: t.otra, s: v => { t.para(); s(v); }, x: e => { t.para(); x(e); } }); hilo.send({ n: k, texto: conBuena ? natural(texto) : pronuncia(texto), quien: conBuena ? quien : quien >= 5 ? 0 : 1 }); });
  }
  return { hay, instala, habla, cierra, buena, puede: !!SIS, estado: () => ({ buena: buena(), voz: hay() ? 'lista' : E.bajando ? 'bajando' : 'falta', p: +E.p.toFixed(2), fallo: E.fallo }) };
}

// ---------- los títulos en inglés, escritos como los diría alguien de aquí
const ING = Object.fromEntries(`the=de of=of you=yu i=ai im=aim me=mi my=mai your=yor love=lav lover=láver to=tu and=and it=it its=its is=is on=on dont=dount we=güi all=ol be=bi for=for no=nou one=uan out=aut up=ap so=sou what=uat whats=uats this=dis that=dat with=uiz heart=jart hearts=jarts life=laif night=nait nights=naits time=taim times=taims baby=beibi girl=guerl girls=guerls boy=boi boys=bois world=uorld want=uont wanna=uana know=nou like=laik go=gou going=gouin down=daun get=guet good=gud feel=fil feeling=filin make=meik way=uei back=bak away=euei come=kam home=joum dance=dans dancing=dansin light=lait lights=laits fire=faier day=dei days=deis sun=san sunday=sandei monday=mandei friday=fraidei moon=mun dream=drim dreams=drims blue=blu black=blak white=uait red=red rock=rok heaven=jeven eyes=ais eye=ai hey=jei hello=jelou goodbye=gudbai stay=stei still=stil gone=gon here=jier there=der where=uer who=ju why=uai how=jau when=uen money=mani summer=samer winter=uinter are=ar talking=tokin talk=tok adults=adalts less=les better=beter than=dan think=zink about=abaut never=never ever=ever always=olueis again=eguen real=riol old=ould young=yang wild=uaild free=fri high=jai low=lou new=niu last=last first=ferst nite=nait late=leit lately=leitli alone=eloun lonely=lounli only=ounli crazy=creisi beautiful=biutiful perfect=perfect sweet=suit sugar=shuga honey=jani angel=einyel devil=devil hell=jel god=god water=uoter river=river rain=rein sky=skai star=star stars=stars high=jai house=jaus street=strit city=siti car=car drive=draiv road=roud run=ran running=ranin walk=uok jump=yamp fly=flai fall=fol break=breik broken=broukn cry=crai kiss=kis touch=tach hold=jould hand=jand hands=jands body=bodi mind=maind soul=soul king=kin queen=kuin prince=prins man=man woman=uman people=pipol friend=frend friends=frends mother=mader father=fader brother=brader sister=sister strokes=strouks smiths=smiz killers=kilers cure=kiur monkeys=mankis arctic=artik radiohead=reidiojed coldplay=couldplei drake=dreik queen=kuin beatles=bitels stones=stouns pixies=pixis division=division joy=yoi fleetwood=flituud mac=mac eagles=igols police=polis who=ju door=dor doors=dors white=uait stripes=straips tame=teim impala=impala kanye=kanye west=uest travis=travis scott=scot weeknd=uikend billie=bili eilish=ailish taylor=teilor swift=suift harry=jarri styles=stails ed=ed sheeran=shiran bruno=bruno mars=mars lady=leidi gaga=gaga michael=maikel jackson=yakson david=deivid bowie=boui blur=blar oasis=oasis nirvana=nirvana metallica=metalica guns=gans roses=rouses daft=daft punk=pank justice=yastis gorillaz=gorilas bunny=bani bad=bad club=clab floor=flor future=fiucher mike=maik towers=tauers creep=crip karma=karma wonderwall=uonderuol change=cheinch changes=cheinches shape=sheip space=speis place=pleis face=feis side=said wish=uish were=uer was=uos will=uil would=uud could=cud should=shud can=can cant=cant give=guiv take=teik need=nid says=ses say=sei see=si look=luk watch=uoch wait=ueit right=rait left=left wrong=ron true=tru lie=lai lies=lais song=son music=miusik play=plei game=gueim games=gueims party=parti freestyle=fristail remix=rimix feat=con ft=con feel=fil`.split(/\s+/).map(x => x.split('=')));
const INGLES = /\b(the|you|love|of|and|my|your|is|are|to|for|with|dont|don't|girl|night|time|what|this|that|in the|on the|i'm|i|we|it|be|heart|baby|down|up|out|back|better|than|never|friday|monday|blue|black|white|strokes|smiths|killers|monkeys|queen|drake|travis|weeknd|radiohead|coldplay|justice|pixies|tame|taylor|billie|harry)\b/i;
/** La voz buena ya sabe decir el inglés: solo se quitan adornos que no se leen */
const natural = t => String(t).replace(/[«»]/g, '').replace(/&/g, ' y ').replace(/\s*[\(\[][^)\]]*[\)\]]/g, '').replace(/\s+/g, ' ').trim();
/** Solo se toca lo que va entre «comillas» o señalado como nombre, que es donde sale el inglés */
function pronuncia(t) {
  const dice = s => !INGLES.test(s) ? s : s.replace(/[A-Za-z']+/g, w => { const k = w.toLowerCase().replace(/'/g, ''); return Object.hasOwn(ING, k) ? ING[k] : w; });
  return String(t).replace(/«([^»]*)»/g, (_, s) => dice(s)).replace(/[&]/g, ' y ').replace(/\s*[\(\[][^)\]]*[\)\]]/g, '').replace(/\s+/g, ' ').trim();
}
module.exports = { crea, bunzip2, destar, pronuncia };

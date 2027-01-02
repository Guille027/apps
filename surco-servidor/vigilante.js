// Mantiene todo en marcha: servidor, túnel, dirección, certificado, copias y yt-dlp al día.
const { fork } = require('child_process'), fs = require('fs'), path = require('path');
const { red, publicar, tunel, certificado, corre, log } = require('./red');
const DIR = process.env.SURCO_DATOS || path.join(process.env.HOME, '.surco');
const cfg = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
const PUERTO = cfg.puerto || 8080;
const PID = path.join(DIR, 'vigilante.pid');
fs.writeFileSync(PID, String(process.pid));
const seguro = async (que, f) => { try { return await f(); } catch (e) { log(que + ': ' + e.message); } };

let srv = null, parando = false, caidas = 0;
function servidor() {
  const desde = Date.now();
  srv = fork(path.join(__dirname, 'servidor.js'), [], { env: { ...process.env, SURCO_PUERTO: String(PUERTO) } });
  srv.on('exit', (c, s2) => {
    if (parando) return;
    caidas = Date.now() - desde > 60000 ? 0 : caidas + 1;
    const s = Math.min(30, 2 ** Math.min(5, caidas));
    log(`El servidor se ha parado (${c === null ? 'lo ha cerrado el móvil: ' + s2 : c}); se reinicia en ${s} s`); setTimeout(servidor, s * 1000);
  });
}
servidor();

const pub = () => seguro('Dirección', () => publicar(cfg));
const tun = cfg.tunel === false ? null : tunel(cfg, PUERTO, pub);
const cert = async () => { const n = await seguro('Certificado', () => certificado(cfg, DIR)); if (n && srv) srv.send('certificado'); red.txtPuesto = null; pub(); };
pub(); setTimeout(cert, 6 * 60000);   // el certificado ocupa un par de minutos el sitio donde se apunta la dirección: primero, que la app nos encuentre
setInterval(pub, 5 * 60000);

// el túnel puede quedarse colgado sin cerrarse: cada 3 min se comprueba y, si falla dos veces, se reabre
let mal = 0, fuera = 0;   // «fuera»: la última vez que se entró bien desde internet
const mira = async () => {
  if (!tun || !red.tunel) return;
  try { const r = await fetch(red.tunel + '/api/hola', { signal: AbortSignal.timeout(20000) }); mal = r.ok ? 0 : mal + 1; if (r.ok) fuera = Date.now(); } catch { mal++; }
  if (mal >= 2) { mal = 0; log('El túnel no responde: se abre otro'); tun.reabrir(); }
};
setInterval(mira, 3 * 60000);

// Android puede dormir el móvil entero aunque se le pida que no (pasa de noche): los relojes se paran y se va la red. Se nota porque el tiempo salta.
// Al despertar se vuelve a pedir que no se duerma y se recupera la conexión al momento, sin esperar turno
const despierto = () => { if (process.platform === 'android') try { require('child_process').spawn('termux-wake-lock', { stdio: 'ignore' }).on('error', () => {}); } catch {} };
setInterval(despierto, 15 * 60000);
const TIC = +process.env.SURCO_TIC || 20000; let tic = Date.now();
setInterval(async () => {
  const s = Date.now() - tic - TIC; tic = Date.now(); if (s < 4 * TIC) return;
  log(`El móvil se ha dormido ${Math.max(1, Math.round(s / 60000))} min`); despierto(); if (!tun) return; tun.ya();
  for (let i = 0; i < 2; i++) { const t = red.tunel; await new Promise(r => setTimeout(r, 5000)); if (red.tunel === t) await mira(); } pub();
}, TIC);

// latido: mientras se pueda entrar desde fuera se avisa a un vigilante de internet; cuando deja de llegarle, es él quien manda el aviso (este móvil, dormido o sin red, no podría)
if (cfg.latido) { setTimeout(mira, 45000); setInterval(() => { if (Date.now() - fuera < 7 * 60000) fetch(cfg.latido, { signal: AbortSignal.timeout(15000) }).catch(() => {}); }, 60000); }

async function diario() {
  await cert();
  await seguro('Copia', async () => {
    const o = await require('./local')('GET', '/api/admin/copia');
    const nombre = 'surco-copia-' + new Date().toISOString().slice(0, 10) + '.json';
    const sitios = [path.join(DIR, 'copias')];
    const fuera = path.join(process.env.HOME, 'storage', 'downloads');
    if (fs.existsSync(fuera)) sitios.push(path.join(fuera, 'Surco-copias'));
    for (const d of sitios) {
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, nombre), JSON.stringify(o), { mode: 0o600 });
      for (const f of fs.readdirSync(d).filter(f => /^surco-copia-.*\.json$/.test(f)).sort().slice(0, -7)) fs.rmSync(path.join(d, f));
    }
  });
  await seguro('yt-dlp', () => corre('pip', ['install', '-q', '-U', '--no-deps', 'yt-dlp', 'yt-dlp-ejs']));
}
// a las 5:15 de la mañana
let hecho = '';
setInterval(() => { const n = new Date(), d = n.toDateString(); if (n.getHours() === 5 && n.getMinutes() >= 15 && hecho !== d) { hecho = d; diario(); } }, 60000);

const fin = () => { parando = true; try { fs.unlinkSync(PID); } catch {} tun && tun.parar(); srv && srv.kill(); setTimeout(() => process.exit(0), 500); };
process.on('SIGTERM', fin); process.on('SIGINT', fin); process.on('SIGHUP', () => {});

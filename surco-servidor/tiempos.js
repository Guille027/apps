// Límites de tiempo que no saltan porque el ordenador se haya dormido, y cierre de programas de verdad.
const { spawn } = require('child_process');
/** Llama a f cuando pasan ms segundos despierto. para() lo quita; otra() empieza a contar de nuevo */
function plazo(ms, f, cada = 1000) {
  let antes = Date.now(), van = 0;
  const i = setInterval(() => { const a = Date.now(); van += Math.min(a - antes, cada * 5); antes = a; if (van >= ms) { clearInterval(i); f(); } }, cada);
  return { para: () => clearInterval(i), otra: () => { van = 0; } };
}
/** En Windows yt-dlp.exe abre otro proceso, que seguía vivo y con el archivo cogido si solo se cerraba el primero */
function mata(p) {
  if (process.platform !== 'win32' || !p.pid) return p.kill('SIGKILL');
  spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => p.kill());
}
/** En un móvil todo va más justo: menos memoria, menos cosas a la vez y con pausas */
const MOVIL = process.platform === 'android' || !!process.env.SURCO_MOVIL;
module.exports = { MOVIL, plazo, mata };

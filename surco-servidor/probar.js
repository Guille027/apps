// Servidor en el ordenador: funciona mientras la ventana esté abierta.
const { fork, spawn } = require('child_process'), path = require('path'), fs = require('fs');
const { red, tunel, espera, publicar, duck } = require('./red'), local = require('./local');
const P = 8080, DIR = process.env.SURCO_DATOS || path.join(process.env.HOME || '.', '.surco'), CFG = path.join(DIR, 'config.json');
let fin = false, srv = null, t = null, reloj = null;
const cierra = () => { if (fin) return; fin = true; clearInterval(reloj); t && t.parar(); srv && srv.kill(); setTimeout(() => process.exit(0), 400); };
process.on('SIGINT', cierra); process.on('SIGTERM', cierra); process.on('SIGHUP', cierra);

/** Una pregunta que se contesta sola con «nada» si no hay nadie delante */
function pregunta(p, seg) {
  if (!process.stdin.isTTY) return Promise.resolve('');
  return new Promise(res => {
    const r = require('readline').createInterface({ input: process.stdin, output: process.stdout }); let ya = false;
    const fuera = x => { if (ya) return; ya = true; clearTimeout(k); r.close(); process.stdin.pause(); res(x.trim()); };
    const k = seg ? setTimeout(() => { console.log(); fuera(''); }, seg * 1000) : null;
    r.on('SIGINT', () => { fuera(''); cierra(); }); r.question(p, fuera);
  });
}
async function dominio() {
  let c = {}; try { c = JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch {}
  if (c.dominio) return c;
  console.log('\nPara que la direccion NO cambie cada vez hace falta un nombre gratis de duckdns.org.');
  const n = (await pregunta('Nombre de DuckDNS (o Intro para seguir sin el): ', 60)).toLowerCase().replace(/^https?:\/\//, '').replace(/\.duckdns\.org.*$/, '');
  if (!n || fin) return c;
  const k = await pregunta('Token de DuckDNS (se queda solo en este ordenador): ');
  try {
    if (!/^[a-z0-9-]{1,63}$/.test(n) || !/^[a-f0-9-]{36}$/i.test(k)) throw new Error('El nombre o el token no tienen buena pinta');
    await duck({ dominio: n, token: k }, '&txt=surco'); c = { ...c, dominio: n, token: k };
    fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(CFG, JSON.stringify(c), { mode: 0o600 }); console.log('Guardado: ' + n + '.duckdns.org');
  } catch (e) { console.log(e.message + '. Sigo sin nombre; la proxima vez te lo pregunto otra vez.'); }
  return c;
}

(async () => {
  const cfg = await dominio(); if (fin) return;
  srv = fork(path.join(__dirname, 'servidor.js'), [], { env: { ...process.env, SURCO_PUERTO: String(P) } });
  srv.on('exit', () => { if (!fin) { console.log('El servidor se ha parado. Cierra la ventana y vuelve a empezar.'); cierra(); } });
  const publica = async () => { if (cfg.dominio && red.tunel) try { await publicar(cfg); return true; } catch (e) { console.log(e.message); } return false; };
  let dicho = null, admin = null;
  t = tunel({}, P, async () => {
    if (dicho === red.tunel) return; dicho = red.tunel;
    const con = await publica();
    for (let i = 0; i < 20; i++) { try { if ((await fetch(red.tunel + '/api/hola', { signal: AbortSignal.timeout(8000) })).ok) break; } catch {} await espera(2000); }
    let cod = '';
    try { const o = await local('GET', '/api/admin/todo'); if (!o.usuarios.length) cod = '#' + (admin = admin || (await local('POST', '/api/admin/invitar', { admin: true })).codigo); } catch (e) { console.log(e.message); }
    const dir = (con ? cfg.dominio + '.duckdns.org' : red.tunel) + cod;
    console.log('\n==================================================\n SURCO EN MARCHA. Tu direccion:\n\n ' + dir + '\n\n En la app: Configuracion > abajo del todo > Direccion del servidor.\n' + (con ? ' Esta direccion no cambia: solo hay que ponerla una vez.\n' : ' Cambia cada vez que se enciende.\n') + ' Para invitar amigos: Configuracion > Invitar a un amigo.\n Para apagarlo, cierra esta ventana.\n==================================================\n');
    if (process.platform === 'win32') { const c = spawn('clip', { stdio: ['pipe', 'ignore', 'ignore'] }); c.on('error', () => {}); c.stdin.end(dir); console.log('(Ya esta copiada en el portapapeles)'); }
  });
  reloj = setInterval(publica, 10 * 60000);
})();

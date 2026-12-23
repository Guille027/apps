// Servidor de prueba en el ordenador: funciona mientras la ventana esté abierta.
const { fork, spawn } = require('child_process'), path = require('path');
const { red, tunel, espera } = require('./red'), local = require('./local');
const P = 8080;
const srv = fork(path.join(__dirname, 'servidor.js'), [], { env: { ...process.env, SURCO_PUERTO: String(P) } });
let fin = false;
const cierra = () => { if (fin) return; fin = true; t && t.parar(); srv.kill(); setTimeout(() => process.exit(0), 400); };
srv.on('exit', () => { if (!fin) { console.log('El servidor se ha parado. Cierra la ventana y vuelve a empezar.'); cierra(); } });
let dicho = null, admin = null;
const t = tunel({}, P, async () => {
  if (dicho === red.tunel) return; dicho = red.tunel;
  for (let i = 0; i < 20; i++) { try { if ((await fetch(red.tunel + '/api/hola', { signal: AbortSignal.timeout(8000) })).ok) break; } catch {} await espera(2000); }
  let cod = '';
  try { const o = await local('GET', '/api/admin/todo'); if (!o.usuarios.length) cod = '#' + (admin = admin || (await local('POST', '/api/admin/invitar', { admin: true })).codigo); } catch (e) { console.log(e.message); }
  const dir = red.tunel + cod;
  console.log('\n==================================================\n SURCO EN MARCHA. Pasate esto al iPhone:\n\n ' + dir + '\n\n En la app: Tu > Servidor > Direccion, y pegalo.\n No lo compartas. Para apagarlo, cierra esta ventana.\n==================================================\n');
  if (process.platform === 'win32') { const c = spawn('clip', { stdio: ['pipe', 'ignore', 'ignore'] }); c.on('error', () => {}); c.stdin.end(dir); console.log('(Ya esta copiado en el portapapeles)'); }
});
process.on('SIGINT', cierra); process.on('SIGTERM', cierra); process.on('SIGHUP', cierra);

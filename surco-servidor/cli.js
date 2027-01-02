// La orden «surco»
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const local = require('./local');
const DIR = process.env.SURCO_DATOS || path.join(process.env.HOME, '.surco');
const LOG = path.join(DIR, 'registro.txt'), CFG = path.join(DIR, 'config.json'), PID = path.join(DIR, 'vigilante.pid');
const cfg = () => { try { return JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch { return {}; } };
const pid = () => { try { const p = +fs.readFileSync(PID, 'utf8'); if (!(p > 1)) return 0; process.kill(p, 0); return p; } catch { return 0; } };
const espera = ms => new Promise(r => setTimeout(r, ms));
const [orden, ...a] = process.argv.slice(2);

const O = {
  async encender() {
    if (pid()) { for (let i = 0; i < 4; i++) { try { await local('GET', '/api/admin/todo'); return console.log('Surco ya está encendido.'); } catch { await espera(1200); } } const p = pid(); if (p > 1) try { process.kill(p, 'SIGKILL'); } catch {} }   // apuntado pero sin contestar: se empieza de cero
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
    if (!fs.existsSync(CFG)) fs.writeFileSync(CFG, '{}', { mode: 0o600 });
    try { if (fs.statSync(LOG).size > 5e6) fs.renameSync(LOG, LOG + '.viejo'); } catch {}
    // restos de otra vez (Android puede cerrar solo una parte): ocuparían el puerto o la dirección
    if (process.platform !== 'win32' && !process.env.SURCO_DATOS) { for (const x of [path.join(__dirname, 'servidor.js'), path.join(__dirname, 'vigilante.js'), 'cloudflared tunnel --no-autoupdate']) await new Promise(r => spawn('pkill', ['-f', x], { stdio: 'ignore' }).on('close', r).on('error', r)); await espera(700); }
    const f = fs.openSync(LOG, 'a', 0o600);
    try { spawn('termux-wake-lock', { stdio: 'ignore' }).on('error', () => {}); } catch {}
    spawn(process.execPath, [path.join(__dirname, 'vigilante.js')], { detached: true, stdio: ['ignore', f, f] }).unref();
    for (let i = 0; i < 20; i++) { await espera(500); try { await local('GET', '/api/admin/todo'); return console.log('Surco encendido.'); } catch {} }
    throw new Error('No ha arrancado. Mira qué dice: surco registro');
  },
  async apagar() { const p = pid(); if (!p) return console.log('Surco ya estaba apagado.'); process.kill(p, 'SIGTERM'); for (let i = 0; i < 10 && pid(); i++) await espera(300); console.log('Surco apagado.'); },
  async reiniciar() { await O.apagar(); await espera(1000); await O.encender(); },
  async estado() {
    const c = cfg();
    let o; try { o = await local('GET', '/api/admin/todo'); } catch { return console.log('Servidor: APAGADO (enciéndelo con: surco encender)'); }
    console.log(`Servidor: encendido (${o.version})\nCuentas: ${o.usuarios.map(u => u.nombre + (u.admin ? ' (admin)' : '')).join(', ') || 'ninguna'}\nCanciones preparadas: ${o.audio.canciones} (${(o.audio.bytes / 1e9).toFixed(2)} GB)`);
    const t = /https:\/\/[a-z0-9-]+\.trycloudflare\.com(?![\s\S]*(?:Túnel: https|túnel se ha cortado))/.exec(fs.readFileSync(LOG, 'utf8'));
    console.log('Túnel: ' + (t ? t[0] : 'sin abrir todavía'));
    if (!c.dominio) return console.log('Dominio: sin configurar (surco dominio NOMBRE CLAVE)');
    console.log(`Dominio: ${c.dominio}.duckdns.org\nCertificado: ${fs.existsSync(path.join(DIR, 'cert', 'cadena.pem')) ? 'listo' : 'todavía no'}`);
    console.log('Para saber si entra directo, abre esto con el WiFi APAGADO:\n  https://' + c.dominio + '.duckdns.org:8443/api/hola');
  },
  async dominio(nombre, clave) {
    nombre = String(nombre || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\.duckdns\.org.*$/, '');
    if (!/^[a-z0-9-]{1,63}$/.test(nombre) || !/^[a-f0-9-]{36}$/i.test(clave || '')) throw new Error('Uso: surco dominio NOMBRE CLAVE  (los dos salen en duckdns.org)');
    await require('./red').duck({ dominio: nombre, token: clave }, '&ip=');
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(CFG, JSON.stringify({ ...cfg(), dominio: nombre, token: clave }), { mode: 0o600 });
    console.log('Dominio guardado: ' + nombre + '.duckdns.org');
    if (pid()) await O.reiniciar();
  },
  async avisos(u) {
    if (u === 'quitar') u = ''; else if (!/^https:\/\/hc-ping\.com\/[\w-]+(\/[\w-]+)?$/.test(u || '')) throw new Error('Uso: surco avisos DIRECCIÓN   (la que te da healthchecks.io, empieza por https://hc-ping.com/)   o: surco avisos quitar');
    if (u) { let r; try { r = await fetch(u, { signal: AbortSignal.timeout(15000) }); } catch { throw new Error('No he podido llegar a healthchecks.io. Prueba otra vez.'); } if (!r.ok) throw new Error('healthchecks.io no reconoce esa dirección. Cópiala otra vez.'); }
    const c = cfg(); c.latido = u || undefined; fs.writeFileSync(CFG, JSON.stringify(c, null, 2), { mode: 0o600 }); console.log(u ? 'Avisos puestos.' : 'Avisos quitados.'); if (pid()) await O.reiniciar();
  },
  async invitar(x) { const admin = x === 'admin'; const o = await local('POST', '/api/admin/invitar', { usos: admin ? 1 : +x || 1, admin }); console.log(`Código de invitación${admin ? ' de ADMINISTRADOR' : ''}: ${o.codigo}   (vale 14 días)`); },
  async clave(u, nueva) { if (!u || !nueva) throw new Error('Uso: surco clave USUARIO CONTRASEÑA_NUEVA'); await local('POST', '/api/admin/clave', { id: u, nueva }); console.log('Contraseña cambiada.'); },
  async borrar(u) { await local('POST', '/api/admin/borrar', { id: u }); console.log('Cuenta borrada.'); },
  async restaurar(f) { if (!f) throw new Error('Uso: surco restaurar ARCHIVO'); const o = JSON.parse(fs.readFileSync(f, 'utf8')); if (o.surcoCopia !== 1) throw new Error('Ese archivo no es una copia de Surco'); const era = pid(); if (era) await O.apagar(); require('./datos').restaurar(o); console.log('Copia restaurada. Cada uno tendrá que volver a entrar.'); if (era) await O.encender(); },
  async diagnostico() { try { console.log((await local('GET', '/api/admin/diagnostico')).texto); } catch { console.log(await require('./diagnostico')('apagado')); } },
  async registro() { let t = ''; try { t = fs.readFileSync(LOG, 'utf8'); } catch {} console.log(t.split('\n').slice(-40).join('\n')); },
  async actualizar() { await require('./red').corre('bash', [path.join(__dirname, 'instalar.sh'), '--solo-actualizar']).then(o => console.log(o)); if (pid()) await O.reiniciar(); },
};
(async () => {
  if (!orden || !Object.hasOwn(O, orden)) {
    console.log(`Órdenes:
  surco encender | apagar | reiniciar | estado | registro
  surco diagnostico      todo lo que hace falta para saber qué falla
  surco invitar          código para un amigo (surco invitar 5 = vale para 5)
  surco invitar admin    código para tu cuenta de administrador
  surco clave USUARIO NUEVA    si alguien olvida su contraseña
  surco borrar USUARIO
  surco dominio NOMBRE CLAVE   tu dominio de duckdns.org
  surco avisos DIRECCIÓN       que te avisen si se para (healthchecks.io)
  surco restaurar ARCHIVO      recuperar una copia
  surco actualizar`); return;
  }
  const vivo = setInterval(() => {}, 1000);   // que no se cierre callado a mitad de una espera
  try { await O[orden](...a); } catch (e) { console.error('Error: ' + e.message); process.exitCode = 1; } clearInterval(vivo);
})();

// Servidor de Surco: cuentas, listas sincronizadas y audio para la app web.
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path');
const D = require('./datos'), social = require('./social'), audio = require('./audio'), yt = require('./yt'), juntos = require('./juntos'), dj = require('./dj');
const VERSION = require('./package.json').version;

const ORIGENES = (process.env.SURCO_ORIGENES || 'https://guille027.github.io,http://127.0.0.1:47822').split(',').map(s => s.trim());
const VIDEO = /^[A-Za-z0-9_-]{11}$/;

// ---------- freno: demasiados intentos seguidos → a esperar
const cubos = new Map();
function frena(clave, max, ms) {
  const now = Date.now(); let c = cubos.get(clave);
  if (!c || c.hasta < now) { c = { n: 0, hasta: now + ms }; cubos.set(clave, c); }
  if (++c.n > max) throw D.error(429, 'Demasiados intentos. Espera un poco y prueba otra vez');
}
setInterval(() => { const n = Date.now(); for (const [k, c] of cubos) if (c.hasta < n) cubos.delete(k); }, 60000).unref();

const ipDe = req => {
  const r = req.socket.remoteAddress || '';
  // por el túnel todo llega desde este mismo aparato: ahí sí vale la IP que indica Cloudflare
  return (!req.socket.encrypted && /^(::1|(::ffff:)?127\.)/.test(r) && req.headers['cf-connecting-ip']) || r;
};

function cuerpo(req, max = 2e7) {
  return new Promise((res, rej) => {
    let n = 0; const b = [];
    req.on('data', d => { n += d.length; if (n > max) { rej(D.error(413, 'Demasiados datos')); req.destroy(); } else b.push(d); });
    req.on('end', () => { try { res(b.length ? JSON.parse(Buffer.concat(b)) : {}); } catch { rej(D.error(400, 'Datos incorrectos')); } });
    req.on('error', rej);
  });
}
function json(res, o, codigo = 200) {
  const b = Buffer.from(JSON.stringify(o));
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(b);
}

function manda(req, res, file) {
  const n = fs.statSync(file).size;
  const h = { 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400' };
  let a = 0, b = n - 1, codigo = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(+m[2], n - 1); } else a = Math.max(0, n - +m[2]);
    if (a > b || a >= n) { res.writeHead(416, { 'Content-Range': `bytes */${n}` }); return res.end(); }
    codigo = 206; h['Content-Range'] = `bytes ${a}-${b}/${n}`;
  }
  h['Content-Length'] = b - a + 1;
  res.writeHead(codigo, h);
  if (req.method === 'HEAD') return res.end();
  const s = fs.createReadStream(file, { start: a, end: b });
  s.on('error', () => res.destroy()); res.on('close', () => s.destroy());
  s.pipe(res);
}

// Deezer (carátulas, artistas…): solo consultas de lectura y con memoria corta
const dzMem = new Map();
async function deezer(ruta) {
  if (!/^[a-z0-9/_-]+(\?[^\s#]*)?$/i.test(ruta) || ruta.includes('//')) throw D.error(400, 'Consulta incorrecta');
  const m = dzMem.get(ruta);
  if (m && Date.now() - m.t < 3600e3) return m.o;
  const r = await fetch('https://api.deezer.com/' + ruta, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) return null;
  const o = await r.json();
  if (!o.error) { if (dzMem.size > 800) dzMem.clear(); dzMem.set(ruta, { t: Date.now(), o }); }
  return o;
}

async function rutas(req, res) {
  const u = new URL(req.url, 'http://x'), p = u.pathname, q = u.searchParams;
  const o = req.headers.origin;
  if (o && ORIGENES.includes(o)) {
    res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (p === '/api/hola') return json(res, { surco: 1, version: VERSION, sabe: ['juntos', 'jam', 'jam2', 'dj', 'djmezcla', 'djelige', 'djpuente', 'versiones', 'reconoce'], t: Date.now() });

  const ip = ipDe(req);
  if (p.startsWith('/api/audio/') && ['GET', 'HEAD'].includes(req.method)) {
    if (!D.validaPase(q.get('k'))) throw D.error(401, 'El pase ha caducado');
    const v = p.slice(11); if (!VIDEO.test(v)) throw D.error(400, 'Vídeo incorrecto');
    frena('au:' + q.get('k'), 600, 60000);
    return manda(req, res, await audio.archivo(v, true, { 96: 96, 64: 64 }[q.get('c')]));
  }
  if (p.startsWith('/api/dj/audio/') && ['GET', 'HEAD'].includes(req.method)) { if (!D.validaPase(q.get('k'))) throw D.error(401, 'El pase ha caducado'); frena('au:' + q.get('k'), 600, 60000); return manda(req, res, dj.archivo(p.slice(14).replace(/\.m4a$/, ''))); }
  // la canción mientras se baja: lista HLS (Safari la entiende) y sus trozos
  if ((p.startsWith('/api/hls/') || p.startsWith('/api/crudo/')) && ['GET', 'HEAD'].includes(req.method)) {
    if (!D.validaPase(q.get('k'))) throw D.error(401, 'El pase ha caducado');
    const v = p.split('/').pop().replace(/\.(m3u8|m4s)$/, ''); if (!VIDEO.test(v)) throw D.error(400, 'Vídeo incorrecto');
    frena('au:' + q.get('k'), 600, 60000);
    if (p.startsWith('/api/crudo/')) return audio.mandaCrudo(req, res, v);
    const l = Buffer.from(await audio.hls(v, `../crudo/${v}.m4s?k=${encodeURIComponent(q.get('k'))}`));
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Content-Length': l.length, 'Cache-Control': 'no-store' });
    return res.end(req.method === 'HEAD' ? undefined : l);
  }
  if (req.method === 'POST' && (p === '/api/entrar' || p === '/api/registrar')) {
    frena('ip:' + ip, 12, 10 * 60000);
    const b = await cuerpo(req, 5000);
    if (p === '/api/entrar') { frena('us:' + String(b.nombre).toLowerCase().slice(0, 40), 10, 10 * 60000); return json(res, await D.entrar(b.nombre, b.pass)); }
    return json(res, await D.registrar(b.nombre, b.pass, b.invitacion));
  }

  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  // órdenes del propio móvil («surco invitar»…): desde aquí mismo y con el secreto del servidor
  const local = !req.socket.encrypted && !req.headers['cf-connecting-ip'] && /^(::1|(::ffff:)?127\.)/.test(ip) && req.headers['x-surco-local'];
  const yo = local && D.esSecreto(local) ? { id: '', nombre: 'local', admin: true } : D.quien(token);
  if (!yo) throw D.error(401, 'Tienes que entrar otra vez');
  frena('api:' + yo.id, 900, 60000);
  const post = req.method === 'POST';

  if (p === '/api/yo') return json(res, { nombre: yo.nombre, admin: !!yo.admin, pase: D.pase(yo.id) });
  if (p === '/api/salir' && post) { D.salir(token); return json(res, { ok: true }); }
  if (p === '/api/clave' && post) {
    frena('cl:' + yo.id, 8, 10 * 60000);
    const b = await cuerpo(req, 5000);
    await D.entrar(yo.id, b.vieja).catch(() => { throw D.error(403, 'La contraseña actual no es esa'); });
    await D.cambiarPass(yo.id, b.nueva);
    return json(res, await D.entrar(yo.id, b.nueva));
  }
  if (p === '/api/sinc' && post) { const b = await cuerpo(req); return json(res, D.sincronizar(yo.id, b.cambios, +b.desde || 0, b.id)); }
  if (p === '/api/deezer') return json(res, await deezer(q.get('r') || ''));
  const txt = k => String(q.get(k) || '').slice(0, 200), dura = +q.get('s') || 0;
  if (p === '/api/yt/buscar') return json(res, await yt.search(String(q.get('q') || '').slice(0, 200)));
  if (p === '/api/yt/encontrar') return json(res, { id: await yt.find(txt('t'), txt('a'), dura) });
  if (p === '/api/yt/otra') { const no = q.get('no'); if (VIDEO.test(no || '')) yt.forget(no); return json(res, { id: await yt.alternative(txt('q'), no, txt('t'), txt('a'), dura) }); }
  if (p === '/api/yt/versiones') return json(res, await yt.versiones(txt('t'), txt('a'), dura));
  // poner una canción: buscarla, empezar a bajarla y decir cómo se escucha, todo en una sola pregunta
  if (p === '/api/yt/abrir') {
    let v = VIDEO.test(q.get('v') || '') ? q.get('v') : await yt.find(txt('t'), txt('a'), dura);
    // si YouTube no deja con uno (bloqueado, con edad mínima…), se prueba con el siguiente que sea la misma canción
    for (let k = 0; v; k++) {
      try { return json(res, { id: v, ...(await audio.abrir(v, q.get('hls') === '1')) }); }
      catch (e) { console.error(new Date().toISOString(), `«${txt('t')}» no se puede con ${v}: ${e.message}`.slice(0, 260)); if (k > 1 || !txt('t') || res.destroyed) throw e; yt.forget(v); v = await yt.alternative((txt('a') + ' ' + txt('t')).trim(), v, txt('t'), txt('a'), dura); }
    }
    return json(res, { id: null });
  }
  // las que se ven en pantalla: se buscan y se van dejando listas sin prisa
  if (p === '/api/yt/calentar' && post) {
    const b = await cuerpo(req, 40000), cs = (Array.isArray(b.canciones) ? b.canciones : []).slice(0, 12);
    const ids = await Promise.all(cs.map(async c => { const t = String(c.t || '').slice(0, 200), a = String(c.a || '').slice(0, 200), s = +c.s || 0; try { return VIDEO.test(c.v || '') ? (c.r ? await yt.revisa(c.v, t, a, s) : c.v) : await yt.find(t, a, s); } catch { return null; } }));
    if (b.audio !== false) for (const v of new Set(ids.filter(Boolean))) audio.calentar(v);
    return json(res, { ids });
  }
  if (p === '/api/reconoce' && post) { frena('oye:' + yo.id, 60, 10 * 60000); const b = await cuerpo(req, 60000); return json(res, await require('./reconoce')(b.h, +b.ms)); }
  if (p === '/api/spotify') return json(res, await require('./spotify')(q.get('u') || ''));
  if (p === '/api/yt/preparar') { const v = q.get('v'); if (!VIDEO.test(v || '')) throw D.error(400, 'Vídeo incorrecto'); await audio.archivo(v); return json(res, { ok: true }); }

  if (yo.id && /^\/api\/(amigos|mensajes)/.test(p)) { const r = await social.rutas(p, post, q, yo.id, max => cuerpo(req, max), frena); if (r) return json(res, r); }

  if (yo.id && /^\/api\/(juntos|jam)/.test(p)) { const r = await juntos.rutas(p, post, q, yo.id, max => cuerpo(req, max), frena); if (r) return json(res, r); }

  if (yo.id && p.startsWith('/api/dj')) { const r = await dj.rutas(p, post, yo, max => cuerpo(req, max), frena, q); if (r) return json(res, r); }

  if (p.startsWith('/api/admin/')) {
    if (!yo.admin) throw D.error(403, 'Solo para el administrador');
    if (p === '/api/admin/todo') return json(res, { usuarios: D.usuarios(), audio: audio.ocupado(), version: VERSION });
    if (p === '/api/admin/invitar' && post) { const b = await cuerpo(req, 1000); return json(res, { codigo: D.invitar(Math.min(20, Math.max(1, +b.usos || 1)), 14, !!b.admin && yo.id === '', yo.id || null), direccion: D.leer(path.join(D.DIR, 'config.json'), {}).dominio || null }); }
    if (p === '/api/admin/borrar' && post) { const b = await cuerpo(req, 1000); if (b.id === yo.id) throw D.error(400, 'No puedes borrarte a ti mismo'); D.borrar(b.id); return json(res, { ok: true }); }
    if (p === '/api/admin/clave' && post) { const b = await cuerpo(req, 5000); await D.cambiarPass(b.id, b.nueva); return json(res, { ok: true }); }
    if (p === '/api/admin/copia') return json(res, D.copia());
    if (p === '/api/admin/diagnostico') return json(res, { texto: await require('./diagnostico')(VERSION) });
  }
  throw D.error(404, 'No existe');
}

const atiende = (req, res) => rutas(req, res).catch(e => {
  if (!e.codigo) console.error(new Date().toISOString(), req.url.split('?')[0], e.message);
  if (res.headersSent) return res.destroy();
  json(res, { error: e.codigo ? e.message : 'Fallo del servidor: no se pudo completar' }, e.codigo || 502);
});

function arrancar({ puerto = 8080, puertoSeguro = 8443, cert } = {}) {
  const s = http.createServer(atiende).listen(puerto, '127.0.0.1', () => console.log('Surco escuchando en 127.0.0.1:' + puerto));
  s.on('error', e => { console.error('No se pudo abrir el puerto ' + puerto + ': ' + e.message); process.exit(1); });
  let seguro = null;
  const leeCert = () => ({ key: fs.readFileSync(path.join(cert, 'clave.pem')), cert: fs.readFileSync(path.join(cert, 'cadena.pem')) });
  /** Abre la entrada directa (HTTPS) o renueva su certificado sin cortar */
  const conCertificado = () => {
    if (!cert || !fs.existsSync(path.join(cert, 'cadena.pem'))) return false;
    if (seguro) seguro.setSecureContext(leeCert());
    else {
      seguro = https.createServer(leeCert(), atiende).listen(puertoSeguro, '0.0.0.0', () => console.log('Entrada directa (HTTPS) en el puerto ' + puertoSeguro));
      seguro.on('error', e => { console.error('Entrada directa: ' + e.message); seguro = null; });
    }
    return true;
  };
  conCertificado();
  return { conCertificado, cerrar: () => { s.close(); seguro && seguro.close(); } };
}
module.exports = { arrancar, VERSION };
if (require.main === module) {
  if (process.send) process.on('disconnect', () => process.exit(0));   // si se cierra quien lo encendió, no se queda suelto ocupando el puerto
  const s = arrancar({ puerto: +process.env.SURCO_PUERTO || 8080, puertoSeguro: +process.env.SURCO_PUERTO_SEGURO || 8443, cert: path.join(D.DIR, 'cert') });
  process.on('message', m => { if (m === 'certificado') { try { s.conCertificado(); } catch (e) { console.error('Certificado: ' + e.message); } } });
}

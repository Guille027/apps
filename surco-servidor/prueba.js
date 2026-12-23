// Pruebas del servidor (sin YouTube): node prueba.js
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
process.env.SURCO_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'surco-'));
const D = require('./datos'), { arrancar } = require('./servidor');
const V = 'aaaaaaaaaaa'; fs.writeFileSync(path.join(D.DIR, 'audio', V + '.m4a'), Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256)));
const P = 18080, B = 'http://127.0.0.1:' + P;
const s = arrancar({ puerto: P });
const pide = async (r, o = {}) => { const x = await fetch(B + r, { method: o.b ? 'POST' : 'GET', headers: { ...(o.t ? { Authorization: 'Bearer ' + o.t } : {}), ...o.h }, body: o.b ? JSON.stringify(o.b) : undefined }); let j = null; try { j = await x.clone().json(); } catch {} return { c: x.status, j, x }; };
(async () => {
  await new Promise(r => setTimeout(r, 200));
  assert.equal((await pide('/api/yo')).c, 401);
  assert.equal((await pide('/api/registrar', { b: { nombre: 'ana', pass: '12345678', invitacion: 'MALA' } })).c, 403);
  const a = (await pide('/api/registrar', { b: { nombre: 'Gille', pass: '12345678', invitacion: D.invitar(1, 1, true).toLowerCase() } })).j; assert(a.admin);
  const inv = (await pide('/api/admin/invitar', { t: a.token, b: { usos: 1, admin: true } })).j.codigo;
  // dos a la vez con una invitación de un solo uso: entra uno, y no como administrador
  const dos = await Promise.all(['ana', 'eva'].map(n => pide('/api/registrar', { b: { nombre: n, pass: 'abcdefgh', invitacion: inv } })));
  assert.deepEqual(dos.map(x => x.c).sort(), [200, 403]); const e = dos.find(x => x.c === 200).j; assert(!e.admin);
  assert.equal((await pide('/api/admin/todo', { t: e.token })).c, 403);
  assert.equal((await pide('/api/admin/todo', { h: { 'x-surco-local': 'no' } })).c, 401);
  assert.equal((await pide('/api/admin/todo', { h: { 'x-surco-local': D.secreto() } })).c, 200);
  assert.equal((await pide('/api/admin/todo', { h: { 'x-surco-local': D.secreto(), 'cf-connecting-ip': '1.2.3.4' } })).c, 401, 'por el túnel no valen las órdenes locales');
  // sincronizar: gana lo más nuevo, y cada cuenta ve solo lo suyo
  let r = (await pide('/api/sinc', { t: a.token, b: { cambios: { songs: { x: { song: 'A', u: 5 } }, plays: { d1: { x: 3 } } } } })).j; assert.equal(r.rev, 1);
  r = (await pide('/api/sinc', { t: a.token, b: { id: r.id, desde: 1, cambios: { songs: { x: { song: 'vieja', u: 2 } } } } })).j; assert.equal(r.rev, 1); assert.deepEqual(r.cambios.songs, {});
  assert.equal((await pide('/api/sinc', { t: a.token, b: { id: 'otra', desde: 9 } })).j.cambios.songs.x.song, 'A');
  assert.deepEqual((await pide('/api/sinc', { t: e.token, b: {} })).j.cambios.songs, {});
  await pide('/api/sinc', { t: a.token, b: JSON.parse('{"cambios":{"songs":{"__proto__":{"u":9}},"plays":{"__proto__":{"zz":1}}}}') }); assert.equal(({}).zz, undefined);
  // audio con pase y trozos
  const k = (await pide('/api/yo', { t: a.token })).j.pase;
  assert.equal((await pide('/api/audio/' + V)).c, 401); assert.equal((await pide('/api/audio/' + V + '?k=' + k.slice(0, -1) + (k.endsWith('A') ? 'B' : 'A'))).c, 401);
  for (const [h, c, n, cr] of [['bytes=0-1', 206, 2, 'bytes 0-1/1000'], ['bytes=990-', 206, 10, 'bytes 990-999/1000'], ['bytes=-5', 206, 5, 'bytes 995-999/1000'], ['bytes=2000-', 416, 0, 'bytes */1000'], ['', 200, 1000, null]]) {
    const x = await pide('/api/audio/' + V + '?k=' + k, { h: h ? { range: h } : {} }); assert.equal(x.c, c); assert.equal(x.x.headers.get('content-range'), cr); assert.equal((await x.x.arrayBuffer()).byteLength, n);
  }
  assert.equal((await pide('/api/audio/..%2Fcuentas?k=' + k)).c, 400);
  assert.equal((await pide('/api/deezer?r=' + encodeURIComponent('//evil.com/x'), { t: a.token })).c, 400);
  assert.equal((await pide('/api/hola', { h: { origin: 'https://malo.com' } })).x.headers.get('access-control-allow-origin'), null);
  assert(D.quien(e.token));
  // amigos: quien entra con una invitación ya es amigo de quien le invita
  const S = async (t, r, b) => (await pide(r, { t, b })), id = e.nombre.toLowerCase();
  assert.equal((await S(a.token, '/api/amigos')).j.amigos[0].id, id);
  await S(e.token, '/api/amigos/ahora', { suena: true, s: { song: 'Hola', artist: 'Yo', cover: "https://x.com/a')b" } });
  let am = (await S(a.token, '/api/amigos')).j.amigos[0]; assert.equal(am.ult[0].song, 'Hola'); assert(am.suena); assert(!am.ult[0].cover);
  assert.equal((await S(a.token, '/api/mensajes', { con: id, x: 'hey', s: { song: 'S' } })).c, 200);
  am = (await S(e.token, '/api/amigos')).j.amigos[0]; assert.equal(am.sinLeer, 1);
  assert.equal((await S(e.token, '/api/mensajes?con=gille')).j.mensajes[0].mio, false); assert.equal((await S(e.token, '/api/amigos')).j.amigos[0].sinLeer, 0);
  const o3 = (await pide('/api/registrar', { b: { nombre: 'leo', pass: 'abcdefgh', invitacion: D.invitar() } })).j;
  assert.equal((await S(o3.token, '/api/mensajes', { con: 'gille', x: 'no' })).c, 403); assert.equal((await S(o3.token, '/api/mensajes?con=gille')).c, 403);
  assert.equal((await S(o3.token, '/api/amigos/aceptar', { id: 'gille' })).c, 404); assert.equal((await S(o3.token, '/api/amigos/pedir', { nombre: '__proto__' })).c, 404);
  assert((await S(o3.token, '/api/amigos/pedir', { nombre: 'Gille' })).j.pedido); assert.equal((await S(o3.token, '/api/amigos')).j.amigos.length, 0);
  assert.equal((await S(a.token, '/api/amigos')).j.tePiden[0].id, 'leo'); await S(a.token, '/api/amigos/aceptar', { id: 'leo' }); assert.equal((await S(o3.token, '/api/amigos')).j.amigos[0].id, 'gille');
  await S(e.token, '/api/amigos/ajustes', { comparte: false }); assert.equal((await S(a.token, '/api/amigos')).j.amigos.find(x => x.id === id).ult, undefined);
  await S(o3.token, '/api/amigos/quitar', { id: 'gille' }); assert.equal((await S(a.token, '/api/amigos')).j.amigos.length, 1);
  assert.equal(D.copia().social.S.am.gille[id] > 0, true); assert.equal(Object.keys(D.copia().social.mensajes).length, 1);
  // freno de contraseñas
  let c; for (let i = 0; i < 14; i++) c = (await pide('/api/entrar', { b: { nombre: 'gille', pass: 'mal' } })).c; assert.equal(c, 429);
  const copia = JSON.parse(JSON.stringify(D.copia())); assert(copia.bibliotecas.gille.st.songs.x); D.restaurar(copia);
  s.cerrar(); console.log('Servidor: todo bien'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

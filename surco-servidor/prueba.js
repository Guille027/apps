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
  // ---------- listas entre varios
  const J = (t, x) => S(t, '/api/juntos', { tengo: x || {} }).then(r => r.j);
  let l = (await S(a.token, '/api/juntos/lista', { nombre: 'Viaje', con: [id, 'leo', '__proto__'], canciones: [{ song: 'Uno', artist: 'A' }, { song: 'uno', artist: 'a' }, { song: 'Dos', artist: 'B' }] })).j;
  assert.equal(l.canciones.length, 2, 'sin repetidas'); assert.deepEqual(l.esperan.map(x => x.id), [id], 'solo se invita a amigos');
  assert.equal((await S(e.token, '/api/juntos/cambia', { id: l.id, mas: [{ song: 'X' }] })).c, 404, 'sin aceptar no se toca');
  let t = await J(e.token); assert.equal(t.listas.length, 0); assert.equal(t.invitan[0].nombre, 'Viaje');
  await S(e.token, '/api/juntos/responde', { id: l.id, si: true }); t = await J(e.token); assert.equal(t.listas[0].canciones.length, 2);
  const [k1, k2] = t.listas[0].canciones.map(x => x.k);
  l = (await S(e.token, '/api/juntos/cambia', { id: l.id, mas: [{ song: 'Tres', artist: 'C', cover: 'javascript:1' }], quita: [k1], orden: ['c|tres', k2] })).j;
  assert.deepEqual(l.canciones.map(x => x.k), ['c|tres', k2]); assert.equal(l.canciones[0].de, id); assert(!l.canciones[0].cover);
  t = await J(a.token, { [l.id]: l.v }); assert.deepEqual(t.listas[0], { id: l.id, v: l.v }, 'si no ha cambiado, no se manda entera');
  assert.equal((await S(o3.token, '/api/juntos/cambia', { id: l.id, nombre: 'Mía' })).c, 404);
  await S(e.token, '/api/juntos/sal', { id: l.id }); assert.equal((await J(e.token)).listas.length, 0); assert.equal((await J(a.token)).listas[0].miembros.length, 1);
  // ---------- fusión
  const bib = (n, d) => ({ cambios: { songs: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [n + i, { song: i < 10 ? 'Común ' + i : `${n} ${i}`, artist: i < 20 ? 'Los Dos ' + (i % 5) : `${n} grupo ${i % 9}`, u: 9 }])), plays: { [d]: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [n + i, 50 - i])) } } });
  await S(a.token, '/api/sinc', bib('ga', 'd1')); await S(e.token, '/api/sinc', bib('ev', 'd2'));
  assert.equal((await S(a.token, '/api/juntos/fusion', { con: ['leo'] })).c, 400);
  let f = (await S(a.token, '/api/juntos/fusion', { con: [id] })).j; assert.equal(f.canciones.length, 0, 'hasta que no acepta, no se mezcla nada');
  assert.equal((await S(a.token, '/api/juntos/fusion', { con: [id] })).j.id, f.id, 'con la misma gente, la misma fusión');
  t = await J(e.token); assert.equal(t.invitan[0].t, 'fusion'); await S(e.token, '/api/juntos/responde', { id: f.id, si: true });
  f = (await J(a.token)).fusiones[0]; assert(f.canciones.length > 30); assert(f.n > 20 && f.n <= 100, 'parecido ' + f.n); assert(f.canciones.filter(c => c.de.length === 2).length >= 8); assert(['gille', id].every(u => f.canciones.some(c => c.de.length === 1 && c.de[0] === u))); assert(f.parejas[0].comun[0].startsWith('Los Dos'));
  // ---------- jam
  require('./yt').find = async (x) => x === 'Mala' ? null : V;
  const jm = (tk, b) => S(tk, '/api/jam/orden', b).then(r => ({ ...r.j, c: r.c })), mira = (tk, i, v) => S(tk, `/api/jam?id=${i}&v=${v}`).then(r => r.j);
  let j = (await S(a.token, '/api/jam/nueva', { con: [id], canciones: [{ song: 'Mala' }, { song: 'S1', secs: 200 }, { song: 'S2' }] })).j; assert.equal(j.cola.length, 3);
  assert.equal((await S(o3.token, '/api/jam/entra', { id: j.id })).c, 403, 'sin ser amigo hace falta el código');
  assert.equal((await S(o3.token, '/api/jam/entra', { codigo: j.codigo.toLowerCase() })).j.gente.length, 2);
  assert.equal((await J(e.token)).invitan.find(x => x.t === 'jam').de.id, 'gille'); await S(e.token, '/api/jam/entra', { id: j.id });
  await new Promise(r => setTimeout(r, 150)); j = await mira(e.token, j.id, 0); assert.equal(j.cola[j.pos].song, 'S1', 'la que no se encuentra se salta'); assert(j.suena && !j.prepara && j.cola[1].video === V);
  const esp = mira(o3.token, j.id, j.v), t0 = Date.now(); await new Promise(r => setTimeout(r, 120)); await jm(e.token, { id: j.id, a: 'pausa' }); const vio = await esp; assert(!vio.suena && Date.now() - t0 < 2000, 'los demás se enteran al momento');
  await jm(a.token, { id: j.id, a: 'solo', solo: true }); assert.equal((await jm(e.token, { id: j.id, a: 'sigue' })).c, 403); j = await jm(e.token, { id: j.id, a: 'mete', canciones: [{ song: 'De Eva' }], ya: true }); assert.equal(j.cola[2].song, 'De Eva');
  await jm(a.token, { id: j.id, a: 'pasa', n: 1 }); await new Promise(r => setTimeout(r, 60)); j = await mira(a.token, j.id, 0); assert.equal(j.cola[j.pos].song, 'De Eva');
  await Promise.all([1, 2].map(() => jm(o3.token, { id: j.id, a: 'acaba', i: j.cola[j.pos].i }))); await new Promise(r => setTimeout(r, 60)); j = await mira(a.token, j.id, 0); assert.equal(j.cola[j.pos].song, 'S2', 'aunque avisen dos a la vez, solo pasa una');
  await jm(a.token, { id: j.id, a: 'acaba', i: j.cola[j.pos].i }); j = await mira(a.token, j.id, 0); assert(!j.suena); await jm(e.token, { id: j.id, a: 'mete', canciones: [{ song: 'Otra' }] }); await new Promise(r => setTimeout(r, 60)); j = await mira(a.token, j.id, 0); assert(j.suena && j.cola[j.pos].song === 'Otra', 'al añadir tras acabarse, sigue');
  await jm(a.token, { id: j.id, a: 'echa', u: 'leo' }); assert((await mira(o3.token, j.id, 0)).fuera); const ult = mira(e.token, j.id, (await mira(e.token, j.id, 0)).v); await jm(a.token, { id: j.id, a: 'sal' }); assert((await ult).fuera, 'si se va quien la empezó, se acaba');
  assert.equal(Object.keys(D.copia().juntos.fusiones).length, 1);
  // ---------- DJ: dos canciones hechas a mano (se sabe su pulso) salen en un solo audio, con los golpes a la vez
  const X = require('./djmezcla'), cj = fs.mkdtempSync(path.join(os.tmpdir(), 'surcodj')), wav = (n, bpm, tono) => {
    const fs_ = 22050, per = 60 / bpm, N = fs_ * 100, d = Buffer.alloc(44 + N * 2); d.write('RIFF'); d.writeUInt32LE(36 + N * 2, 4); d.write('WAVEfmt ', 8); [[16, 16, 4], [1, 20, 2], [1, 22, 2], [fs_, 24, 4], [fs_ * 2, 28, 4], [2, 32, 2], [16, 34, 2]].forEach(([v, o, l]) => l === 4 ? d.writeUInt32LE(v, o) : d.writeUInt16LE(v, o)); d.write('data', 36); d.writeUInt32LE(N * 2, 40);
    for (let i = 0; i < N; i++) { const t = i / fs_, g = t % per, b = Math.floor(t / per), c = Math.floor(b / 4), h = c < 8 || c >= 32 ? 0.4 : 1; d.writeInt16LE(Math.round(24000 * h * (0.6 * Math.sin(2 * Math.PI * 55 * g) * Math.exp(-g * 14) * (b % 4 ? 0.8 : 1.1) + 0.16 * Math.sin(2 * Math.PI * tono * [1, 1.335, 1.5, 1.2][c % 4] * t) + (b % 2 ? 0.2 * (Math.random() * 2 - 1) * Math.exp(-g * 40) : 0))), 44 + i * 2); } const f = path.join(cj, n + '.wav'); fs.writeFileSync(f, d); return { k: n, file: f };
  };
  const sale = path.join(cj, 'set.m4a'), st = await X.mezcla({ canciones: [wav('uno', 100, 220), { k: 'rota', file: path.join(cj, 'nada.wav') }, wav('dos', 103, 220)], sale }); assert.deepEqual(st.marcas.map(m => m.k), ['uno', 'dos'], 'la que no se puede leer se queda fuera'); assert(/^mezcla/.test(st.marcas[1].tipo) && Math.abs(st.marcas[1].bpm[0] - 100) < 0.1 && Math.abs(st.marcas[1].bpm[1] - 103) < 0.1, JSON.stringify(st.marcas));
  const oido = await X.pcm(sale, 11025, 1), za = X.analiza(oido.slice(st.marcas[0].sale * 11025 - 11025 * 15, st.marcas[1].limpio * 11025 + 11025 * 2), 11025); assert(Math.abs(za.bpm - 100) < 0.3 && za.firme > 0.8, 'en la mezcla los golpes van a la vez: ' + za.bpm + ' ' + za.firme); assert(Math.abs(oido.length / 11025 - st.secs) < 0.2); X.cierra(); fs.rmSync(cj, { recursive: true, force: true });
  // freno de contraseñas
  let c; for (let i = 0; i < 14; i++) c = (await pide('/api/entrar', { b: { nombre: 'gille', pass: 'mal' } })).c; assert.equal(c, 429);
  const copia = JSON.parse(JSON.stringify(D.copia())); assert(copia.bibliotecas.gille.st.songs.x); D.restaurar(copia);
  s.cerrar(); console.log('Servidor: todo bien'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

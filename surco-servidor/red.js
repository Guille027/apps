// Cómo se llega al servidor desde fuera de casa:
//  1) directo: tu dominio de DuckDNS apunta a tu router (HTTPS con certificado de Let's Encrypt). No pasa por Cloudflare.
//  2) túnel de Cloudflare de reserva: su dirección cambia, así que se apunta en el registro TXT de tu dominio
//     y la app la lee de ahí.
const fs = require('fs'), path = require('path');
const { spawn, execFile } = require('child_process');
const log = t => console.log(new Date().toISOString().slice(0, 19) + ' ' + t);

const espera = ms => new Promise(r => setTimeout(r, ms));
async function duck(cfg, extra) {
  const u = `https://www.duckdns.org/update?domains=${encodeURIComponent(cfg.dominio)}&token=${encodeURIComponent(cfg.token)}${extra}`;
  let t;
  try { t = (await (await fetch(u, { signal: AbortSignal.timeout(15000) })).text()).trim(); }
  catch { throw new Error('No se pudo hablar con DuckDNS'); }   // sin poner la dirección: lleva tu clave
  if (!t.startsWith('OK')) throw new Error('DuckDNS no acepta el dominio o la clave');
}

const red = { tunel: null, txtPuesto: null, conCert: false, mios: new Set(), otro: null };

/** ¿Hay otro Surco encendido (p. ej. en el ordenador) con el mismo nombre? Los dos se pisarían la dirección y la app iría de uno a otro */
async function hayOtro(cfg) {
  try {
    const o = await (await fetch('https://dns.google/resolve?type=TXT&name=' + cfg.dominio + '.duckdns.org', { signal: AbortSignal.timeout(8000) })).json();
    const t = (o.Answer || []).map(a => String(a.data).replace(/"/g, '')).find(x => x.startsWith('t=')); if (!t || red.mios.has(t.slice(2))) { red.otro = null; return; }
    const j = await (await fetch(t.slice(2) + '/api/hola', { signal: AbortSignal.timeout(10000) })).json(); if (j.surco !== 1 || red.mios.has(t.slice(2))) return;
    red.otro = Date.now(); log('OJO: hay otro servidor de Surco encendido con el mismo nombre (¿el ordenador?). Apágalo: se pisan la dirección y la app se corta');
  } catch { red.otro = null; }
}

async function publicar(cfg) {
  if (!cfg.dominio || red.conCert) return;   // mientras se pide el certificado, el TXT es de Let's Encrypt
  await hayOtro(cfg);
  await duck(cfg, '&ip=');
  const v = red.tunel ? 't=' + red.tunel : 'surco';
  await duck(cfg, '&txt=' + encodeURIComponent(v));
  if (red.txtPuesto !== v) { red.txtPuesto = v; log('Dirección publicada en ' + cfg.dominio + '.duckdns.org'); }
}

function tunel(cfg, puerto, avisa) {
  let hijo = null, parado = false, falla = 0, turno = null;
  const abre = () => {
    turno = null; if (parado) return;
    const desde = Date.now();
    hijo = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', 'http://127.0.0.1:' + puerto], { stdio: ['ignore', 'ignore', 'pipe'] });
    hijo.stderr.on('data', d => {
      const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(d));
      if (m && m[0] !== red.tunel && !m[0].includes('//api.')) { red.tunel = m[0]; red.mios.add(m[0]); log('Túnel: ' + red.tunel); avisa(); }
    });
    hijo.on('error', e => log('Túnel: ' + e.message));
    hijo.on('close', () => {
      red.tunel = null; if (parado) return;
      falla = Date.now() - desde > 600000 ? 0 : falla + 1;
      const s = Math.min(60, 2 * 2 ** Math.min(5, falla));
      log(`El túnel se ha cortado; se reabre en ${s} s`); turno = setTimeout(abre, s * 1000);
    });
  };
  abre();
  return { reabrir: () => hijo && hijo.kill(), ya: () => { if (turno) { clearTimeout(turno); falla = 0; abre(); } }, parar: () => { parado = true; hijo && hijo.kill(); } };
}

const corre = (cmd, a, opt) => new Promise((res, rej) => execFile(cmd, a, { timeout: 15 * 60000, maxBuffer: 1e7, ...opt }, (e, o, er) => e ? rej(Object.assign(e, { salida: String(o) + er })) : res(o)));

/** Pide o renueva el certificado (acme.sh solo lo renueva cuando toca) */
async function certificado(cfg, dir) {
  const acme = path.join(dir, 'acme'), sh = path.join(acme, 'acme.sh');
  if (!cfg.dominio || !fs.existsSync(sh)) return false;
  const dom = cfg.dominio + '.duckdns.org', cert = path.join(dir, 'cert');
  fs.mkdirSync(cert, { recursive: true, mode: 0o700 });
  const env = { ...process.env, DuckDNS_Token: cfg.token }, base = ['--home', path.join(dir, 'acme-datos'), '--config-home', path.join(dir, 'acme-datos')];
  red.conCert = true;
  let nuevo = true;
  try {
    await corre('bash', [sh, ...base, '--issue', '--dns', 'dns_duckdns', '-d', dom, '--server', 'letsencrypt', '--keylength', 'ec-256'], { env, cwd: acme });
  } catch (e) {
    if (e.code !== 2) throw new Error('No se pudo sacar el certificado: ' + String(e.salida || e.message).replaceAll(cfg.token, '***').split('\n').filter(l => /error|invalid|fail/i.test(l)).slice(0, 2).join(' '));
    nuevo = !fs.existsSync(path.join(cert, 'cadena.pem'));   // 2 = todavía vale
  } finally { red.conCert = false; }
  if (nuevo) {
    await corre('bash', [sh, ...base, '--install-cert', '--ecc', '-d', dom, '--key-file', path.join(cert, 'clave.pem'), '--fullchain-file', path.join(cert, 'cadena.pem')], { env, cwd: acme });
    fs.chmodSync(path.join(cert, 'clave.pem'), 0o600);
    log('Certificado listo para ' + dom);
  }
  return nuevo;
}

module.exports = { red, publicar, tunel, certificado, duck, corre, espera, log };

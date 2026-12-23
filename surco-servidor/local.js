// Órdenes de este mismo aparato al servidor en marcha.
const fs = require('fs'), path = require('path');
const DIR = process.env.SURCO_DATOS || path.join(process.env.HOME, '.surco');
module.exports = async (metodo, ruta, cuerpo) => {
  let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8')); } catch {}
  const { secreto } = JSON.parse(fs.readFileSync(path.join(DIR, 'cuentas.json'), 'utf8'));
  let r;
  try { r = await fetch('http://127.0.0.1:' + (cfg.puerto || 8080) + ruta, { method: metodo, headers: { 'x-surco-local': secreto, 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(15000) }); }
  catch { throw new Error('El servidor no está encendido. Enciéndelo con: surco encender'); }
  const o = await r.json(); if (!r.ok) throw new Error(o.error || r.status); return o;
};

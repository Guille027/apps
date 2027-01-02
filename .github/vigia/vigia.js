// Vigía de Surco: ¿contesta el servidor desde fuera de casa? El último estado se guarda en la rama «vigia», y solo cambia cuando hay algo que contar.
const fs = require('fs'), path = require('path'), E = process.env;
const { dominio, puerto } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'surco', 'servidor.json'), 'utf8')), DOM = dominio + '.duckdns.org';
const GH = E.GITHUB_API_URL || 'https://api.github.com', TG = E.TG_URL || 'https://api.telegram.org', PAUSA = +(E.PAUSA || 50000);
const pide = async (u, o = {}) => (await fetch(u, { ...o, signal: AbortSignal.timeout(15000) })).json(), espera = ms => new Promise(r => setTimeout(r, ms));
const hola = async u => { const j = await pide(u + '/api/hola'); if (j.surco !== 1) throw 0; return true; };

/** La app lo busca igual: la dirección del túnel está apuntada en el dominio; si no, directo a casa */
async function contesta() {
  if (E.HOLA_URL) return hola(E.HOLA_URL).catch(() => false);
  for (const u of [`https://dns.google/resolve?name=${DOM}&type=TXT`, `https://cloudflare-dns.com/dns-query?name=${DOM}&type=TXT`]) try {
    const j = await pide(u, { headers: { accept: 'application/dns-json' } }), t = (j.Answer || []).map(a => String(a.data).replace(/"/g, '')).find(x => x.startsWith('t=https://')); if (t && await hola(t.slice(2))) return true;
  } catch {}
  return hola(`https://${DOM}:${puerto}`).catch(() => false);
}

const CAB = { authorization: 'Bearer ' + E.GITHUB_TOKEN, accept: 'application/vnd.github+json', 'user-agent': 'vigia-surco' }, FICHA = `${GH}/repos/${E.GITHUB_REPOSITORY}/contents/estado.json`;
async function lee() { const r = await fetch(FICHA + '?ref=vigia', { headers: CAB }); if (r.status === 404) return { sha: undefined, e: {} }; if (!r.ok) throw new Error('GitHub ' + r.status); const j = await r.json(); return { sha: j.sha, e: JSON.parse(Buffer.from(j.content, 'base64').toString()) }; }
async function escribe(e, sha) { const r = await fetch(FICHA, { method: 'PUT', headers: CAB, body: JSON.stringify({ message: e.caido ? 'Surco no contesta' : 'Surco contesta', branch: 'vigia', sha, content: Buffer.from(JSON.stringify(e, null, 1)).toString('base64') }) }); if (!r.ok) throw new Error('GitHub ' + r.status); }

const tg = async (m, b) => { const j = await pide(`${TG}/bot${E.TELEGRAM.trim()}/${m}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b || {}) }); if (!j.ok) throw new Error('Telegram: ' + j.description); return j.result; };
/** El canal donde han hecho administrador al bot: así no hay que buscar su número */
let visto = null;
async function canal() {
  const us = (await tg('getUpdates')).reverse(); visto = [...new Set(us.map(u => { const k = Object.keys(u).find(x => x !== 'update_id'), c = (u[k] || {}).chat || {}; return `${k}:${c.type}${u.my_chat_member ? ':' + u.my_chat_member.new_chat_member.status : ''}`; }))].slice(0, 6);   // solo de qué tipo es, para saber qué falta
  for (const tipos of [['channel'], ['group', 'supergroup']]) for (const u of us) {
    const m = u.my_chat_member, c = m ? (m.new_chat_member.status === 'administrator' || (m.new_chat_member.status === 'member' && m.chat.type !== 'channel')) && m.chat : (u.channel_post || u.message || {}).chat; if (c && tipos.includes(c.type)) return c.id;
  }
  return null;
}

const hora = t => new Date(t).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
const rato = ms => { const m = Math.max(1, Math.round(ms / 60000)), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };

(async () => {
  let va = false; for (let i = 0; i < 4 && !(va = await contesta()); i++) if (i < 3) await espera(PAUSA);   // un corte de un momento no cuenta
  const { sha, e } = await lee(), antes = JSON.stringify(e), ahora = Date.now(), textos = [];
  if (E.TELEGRAM && !e.canal) { e.canal = await canal(); if (e.canal) delete e.visto; else e.visto = visto; if (e.canal) textos.push(`✅ Avisos de Surco activados. Ahora mismo el servidor ${va ? 'funciona' : 'no contesta'}.`); else console.log('Falta hacer administrador de un canal al bot'); }
  if (!va && !e.caido) { e.caido = ahora; textos.push(`🔴 Surco no contesta (visto a las ${hora(ahora)}).\n\nLo normal es que el Oppo se haya dormido o esté sin WiFi: desbloquéalo y mira si vuelve. Si no, abre Termux y escribe:\nsurco encender`); }
  if (va && e.caido) { textos.push(`🟢 Surco ya funciona otra vez. Ha estado parado unos ${rato(ahora - e.caido)}.`); e.caido = null; }
  if (E.PRUEBA === 'true' && !textos.length) textos.push(`🔔 Prueba. El servidor de Surco ${va ? 'funciona' : 'no contesta'}.`);
  console.log(va ? 'Contesta' : 'No contesta', textos.length ? '· ' + textos.length + ' avisos' : '');
  if (E.TELEGRAM && e.canal) for (const text of textos) await tg('sendMessage', { chat_id: e.canal, text });   // primero se avisa; si falla, la próxima vez se reintenta
  if (JSON.stringify(e) !== antes) await escribe(e, sha);
})().catch(x => { console.error(String(x.message || x).replaceAll(E.TELEGRAM || '\0', '***')); process.exit(1); });

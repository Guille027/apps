// ¿Qué canción es?: pregunta a Shazam con la huella que calcula la app (picos de sonido, no la grabación). No es un servicio público: si un día cambia, deja de ir solo esto.
const crypto = require('crypto');
module.exports = async (h, ms) => {
  if (typeof h !== 'string' || !/^[A-Za-z0-9+/]{80,50000}={0,2}$/.test(h) || !(ms > 1000 && ms < 20000)) throw Object.assign(new Error('Huella incorrecta'), { codigo: 400 });
  const u = () => crypto.randomUUID().toUpperCase();
  const r = await fetch(`https://amp.shazam.com/discovery/v5/es/ES/iphone/-/tag/${u()}/${u()}?sync=true&webv3=true&sampling=true&connected=&shazamapiversion=v3&sharehub=true&hubv5minorversion=v5.1&hidelb=true&video=v3`, {
    method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json', 'X-Shazam-Platform': 'IPHONE', 'X-Shazam-AppVersion': '14.1.0', 'Accept-Language': 'es-ES' },
    body: JSON.stringify({ timezone: 'Europe/Madrid', signature: { uri: 'data:audio/vnd.shazam.sig;base64,' + h, samplems: Math.round(ms) }, timestamp: Date.now(), context: {}, geolocation: {} }),
  });
  if (!r.ok) throw new Error('El reconocimiento no responde (' + r.status + ')');
  const t = ((await r.json()) || {}).track; return t && t.title ? { song: String(t.title), artist: String(t.subtitle || ''), cover: (t.images || {}).coverart || null } : { song: null };
};

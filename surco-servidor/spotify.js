// Lee una playlist, álbum o canción pública de Spotify (la página del enlace) para pasarla a una lista de Surco.
const { error } = require('./datos');
module.exports = async link => {
  const m = /(playlist|album|track)[/:]([A-Za-z0-9]{10,40})/.exec(String(link).slice(0, 500));
  if (!m) throw error(400, 'Ese enlace no es de una playlist o un álbum');
  const no = () => error(422, 'No pude leer ese enlace. Comprueba que la playlist es pública');
  const r = await fetch(`https://open.spotify.com/embed/${m[1]}/${m[2]}`, { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', 'Accept-Language': 'es-ES,es' }, signal: AbortSignal.timeout(15000) });
  const x = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(await r.text());
  let e; try { e = JSON.parse(x[1]).props.pageProps.state.data.entity; } catch { throw no(); }
  if (!e) throw no();
  const quien = s => String(s || '').replace(/\u00a0/g, ' ').split(',')[0].trim(), nombre = e.name || e.title || 'Spotify';
  const fotos = ((e.coverArt || {}).sources || []).sort((a, b) => (b.width || 0) - (a.width || 0)), otras = (e.visualIdentity || {}).image || [];
  const canciones = m[1] === 'track' ? [{ song: nombre, artist: (e.artists && e.artists[0] && e.artists[0].name) || quien(e.subtitle), secs: Math.round((e.duration || 0) / 1000) }]
    : (e.trackList || []).filter(t => t.title).map(t => ({ song: t.title, artist: quien(t.subtitle), secs: Math.round((t.duration || 0) / 1000) }));
  if (!canciones.length) throw no();
  return { nombre, cover: (fotos[0] || otras[otras.length - 1] || {}).url || null, album: m[1] === 'album', canciones, cortada: m[1] === 'playlist' && canciones.length >= 100 };
};

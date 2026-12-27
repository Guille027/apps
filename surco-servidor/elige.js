// Cuál de los resultados de YouTube es de verdad la canción que se pide: misma canción, mismo artista y versión normal.
// (La misma lógica está en surco-android/…/Elige.java: si se cambia una, se cambia la otra.)
const llano = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'´`]/g, '').replace(/&/g, ' and ').replace(/\$/g, 's').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Lo que no cambia la canción: remasterizaciones, mezclas del disco, avisos de vídeo, colaboraciones */
const NEUTRO = /\b((19|20)\d\d )?(digital )?remaster(ed|izad[oa]|izacion)?( version)?( (19|20)\d\d)?\b|\b(19|20)\d\d (stereo |mono )?(mix|version)\b|\b(stereo|mono|original|album|single|radio|explicit|clean|main) (mix|version|edit)\b|\b(official|oficial|video|videoclip|clip|audio|lyrics?|letra|visuali[sz]er|hd|hq|4k|mv|m v|explicit|topic|vevo|from|deluxe|edition|bonus track)\b/g;
const TIPOS = {
  sinvoz: /\b(instrumental(es)?|karaoke|backing track|sin voz|pista|no vocals?|without vocals|off vocal|minus one|beat|type beat|isolated|stems?|multitracks?|playback)\b/,
  vivo: /\b(live|en vivo|en directo|directo|ao vivo|concierto|concert|unplugged|tour|festival|sessions?|sesion|bbc|tiny desk|glastonbury|lollapalooza|coachella|pro ?shot|soundcheck|rooftop|snl|letterman|jools|actuacion|performance|tve|gala|awards|premios)\b/,
  remix: /\b(remix(es)?|rmx|bootleg|mash ?up|mix|megamix|rework|flip|extended|club|dub|vip|medley|mixed|transicion|transition|dj set|edit)\b/,
  rara: /\b(sped up|speed up|spedup|nightcore|slowed|reverb|8d|16d|bass ?boosted|lo ?fi|daycore|pitch(ed)?|\d{3} ?hz|muffled|1 hour|1 hora|10 hours?|10 horas|una hora|one hour|loop(ed)?|ai cover|ia cover|suno)\b/,
  acustica: /\b(acoustic|acustic[oa]|piano|orchestral|orquesta(l)?|symphon\w+|sinfonic[oa]|strings|string quartet|guitar|guitarra|violin|cello|sax|a ?cappella|acapella|stripped|music box|ukulele|harp)\b/,
  toma: /\b(demo|take \d+|take|outtakes?|early version|rehearsal|ensayo|alternat\w+|reprise|unreleased|leak(ed)?|snippet|preview|teaser|adelanto|intro|outro|interlude|esher)\b/,
  otros: /\b(covers?|version de|tribute|tributo|homenaje|in the style of|made famous|originally|choir|coro|reaction|reaccion|reacciona|reacting|tutorial|lesson|clase|how to|como tocar|chords|acordes|tabs?|drum|bass|parod(y|ia)|explained|explicacion|analysis|analisis|making of|behind the|interview|entrevista|trailer|full album|full ep|ep completo|long version|version larga|album completo|disco completo|playlist|podcast|episodio|review|cantando|canta|sings|singing|kids|lullaby|nanas?|cartoon|simlish)\b/,
};
const tipos = t => { const o = new Set(); t = t.replace(NEUTRO, ' '); for (const [k, r] of Object.entries(TIPOS)) if (r.test(t)) o.add(k); return o; };
const FEAT = /\b(feat|ft|featuring|con|with)\b.*$/;
/** «Título (lo que sea) - lo que sea» → [título, lo demás] */
function parte(t) {
  const d = String(t || ''), m = /^(.{2,}?)(\s*[\(\[].*|\s+[-–—]\s+.*|\s+(?:feat|ft)\.?\s.*)$/i.exec(d);
  return m ? [llano(m[1]) || llano(d), llano(m[2])] : [llano(d), ''];
}
const artistas = a => String(a || '').split(/\s*(?:,|;|&|\/|\bfeat\.?|\bft\.?|\bfeaturing\b|\s[xy]\s|\sand\s|\bcon\b)\s*/i).map(llano).filter(Boolean);
const tiene = (t, x) => x && (' ' + t + ' ').includes(' ' + x + ' ');
const junto = t => t.replace(/ /g, '');

function pide(titulo, artista, segundos) {
  const [n, resto] = parte(titulo); const as = artistas(artista), ent = llano(artista); if (ent && !as.includes(ent)) as.push(ent);
  return { n, tipos: tipos(resto), as, secs: (Array.isArray(segundos) ? segundos : [segundos]).map(Number).filter(s => s > 20) };
}
/** c: { titulo, sub (artista, disco, canal…), secs, tipo: 'ATV' | 'OMV' | 'UGC', oficial }. Devuelve puntos y si es claramente otra cosa */
function nota(p, c) {
  let t = llano(c.titulo); const sub = llano(c.sub), todo = t + ' ' + sub; let n = 0, mal = false;
  const da = p.as.length ? p.as.some(a => tiene(todo, a) || (a.length > 3 && junto(todo).includes(junto(a)))) : null;
  if (da === true) n += 35; else if (da === false) { n -= 50; mal = true; }
  // el nombre
  let resto = t;
  if (tiene(t, p.n)) { n += 45; const i = (' ' + t + ' ').lastIndexOf(' ' + p.n + ' '); resto = (t.slice(0, i) + ' ' + t.slice(i + p.n.length)).trim(); }
  else if (junto(p.n).length > 3 && junto(t).includes(junto(p.n))) { n += 40; resto = ''; for (const x of t.split(' ')) if (!junto(p.n).includes(x)) resto += ' ' + x; }
  else { const w = p.n.split(' '), k = w.filter(x => tiene(t, x)).length / w.length; n += k * 60 - 45; if (k < 0.6) mal = true; resto = t.split(' ').filter(x => !w.includes(x)).join(' '); }
  for (const a of p.as) resto = (' ' + resto + ' ').replace(' ' + a + ' ', ' ').trim();
  // qué versión es
  const tc = tipos(resto), album = c.tipo === 'ATV' ? tipos(sub) : new Set();
  for (const k of tc) if (!p.tipos.has(k)) { n -= k === 'acustica' ? 55 : 70; mal = true; }
  for (const k of p.tipos) if (!tc.has(k) && !album.has(k)) n -= 45;
  for (const k of album) if (!p.tipos.has(k) && !tc.has(k) && k !== 'remix' && k !== 'toma') n -= k === 'sinvoz' || k === 'otros' ? 60 : 15;
  n -= Math.min(15, 3 * resto.replace(NEUTRO, ' ').replace(FEAT, '').split(' ').filter(x => x.length > 1).length);
  if (c.tipo === 'UGC') for (const k of tipos(sub)) if (!p.tipos.has(k) && ['sinvoz', 'otros', 'rara'].includes(k)) n -= 30;
  // lo que dura
  if (c.secs && p.secs.length) { const d = Math.min(...p.secs.map(s => Math.abs(s - c.secs))); n += d <= 3 ? 25 : d <= 8 ? 15 : d <= 20 ? 0 : d <= 45 ? -15 : -40; if (d > 45 && c.tipo !== 'OMV') mal = true; }
  else if (c.secs > 1200) { n -= 60; mal = true; }
  const suyo = c.oficial || String(c.sub || '').split('•').some(x => p.as.includes(llano(x).replace(/ (oficial|official|vevo|topic)$/, '')));   // subida por el propio artista
  n += c.tipo === 'ATV' ? 25 : c.tipo === 'OMV' || suyo ? 10 : 0;
  return { n, mal };
}
/** Ordena de mejor a peor (en empate, como venían) */
const ordena = (p, cs) => cs.map((c, i) => ({ ...c, ...nota(p, c), i })).map(c => ({ ...c, n: c.n - Math.min(8, c.i * 0.5) })).sort((a, b) => b.n - a.n);
module.exports = { pide, nota, ordena, llano, parte, tipos };

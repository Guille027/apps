// Letras sincronizadas de LRCLIB (por palabra si la canción lo trae; si no, por línea).
const Lyrics = (() => {
  const mem = new Map();
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const cleanArtist = a => String(a || '').split(/\s*(?:,|&| x | X | feat\.? | ft\.? | y )\s*/)[0].replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').replace(/\b(official|oficial|music|tv|channel)\b/gi, '').trim();
  const cleanTitle = t => String(t || '').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(official|video|audio|lyrics?|letra|videoclip|visualizer)\b/gi, ' ').replace(/\s(feat|ft)\.?\s.*$/i, '').replace(/\s+/g, ' ').trim();
  const same = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };
  const has = o => o && ['syncedLyrics', 'plainLyrics', 'lyricsfile'].some(k => o[k]);
  const q = encodeURIComponent;

  function spread(text, a, b) {
    const ws = text.trim().split(/\s+/).filter(Boolean);
    const total = ws.reduce((s, w) => s + w.length + 1, 0);
    let t = a; const out = [];
    for (const w of ws) { out.push({ text: w, start: t }); t += (b - a) * (w.length + 1) / Math.max(1, total); }
    return out;
  }
  function unq(v) {
    let x = v.trim();
    if (x.length >= 2 && x[0] === "'" && x.endsWith("'")) x = x.slice(1, -1).replace(/''/g, "'");
    else if (x.length >= 2 && x[0] === '"' && x.endsWith('"')) x = x.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    return x;
  }
  function parseLyricsfile(s) {
    const out = []; let cur = null, inLines = false, inWords = false, wt = null, txt = '';
    const fin = () => { if (!cur) return; if (cur.end <= cur.start) cur.end = cur.start + 3; if (!cur.words.length && cur.start >= 0) cur.words = spread(txt, cur.start, cur.end); out.push(cur); };
    for (const raw of s.split('\n')) {
      const ind = raw.length - raw.replace(/^ +/, '').length, line = raw.trim();
      if (!line) continue;
      if (ind === 0 && line === 'lines:') { inLines = true; continue; }
      if (ind === 0 && !line.startsWith('-') && line.endsWith(':')) { inLines = false; continue; }
      if (!inLines) continue;
      if (ind === 0 && line.startsWith('- ')) { fin(); cur = { start: -1, end: -1, words: [] }; inWords = false; wt = null; txt = ''; const r = line.slice(2); if (r.startsWith('text:')) txt = unq(r.slice(5)); continue; }
      if (!cur) continue;
      if (ind === 2 && line === 'words:') { inWords = true; continue; }
      if (ind === 2 && line.startsWith('- ') && inWords) { const r = line.slice(2); if (r.startsWith('text:')) wt = unq(r.slice(5)); continue; }
      const c = line.indexOf(':'); if (c < 0) continue;
      const k = line.slice(0, c), v = line.slice(c + 1).trim();
      if (ind >= 4 && inWords) { if (k === 'start_ms' && wt != null) { if (wt.trim()) cur.words.push({ text: wt.trim(), start: +v / 1000 }); wt = null; } else if (k === 'text') wt = unq(v); }
      else if (ind === 2) { if (k === 'text') txt = unq(v); else if (k === 'start_ms') cur.start = +v / 1000; else if (k === 'end_ms') cur.end = +v / 1000; else inWords = false; }
    }
    fin();
    return out.filter(l => l.start >= 0 && l.words.length).sort((a, b) => a.start - b.start).map((l, i) => ({ ...l, id: i }));
  }
  function parseLRC(s) {
    const raw = [];
    for (const line of s.split('\n')) {
      const re = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g; let m, end = -1; const ts = [];
      while ((m = re.exec(line))) { ts.push(+m[1] * 60 + parseFloat(m[2].replace(':', '.'))); end = re.lastIndex; }
      if (end < 0) continue;
      const text = line.slice(end).trim();
      for (const t of ts) raw.push([t, text]);
    }
    raw.sort((a, b) => a[0] - b[0]);
    const out = [];
    raw.forEach(([st, text], i) => {
      if (!text) return;
      const next = i + 1 < raw.length ? raw[i + 1][0] : st + 5;
      const sing = Math.min(next - st, Math.max(1.2, text.length * 0.075 + 0.6));
      out.push({ id: out.length, start: st, end: st + sing, words: spread(text, st, st + sing) });
    });
    return out;
  }
  function parse(o) {
    const d = { lines: [], synced: false, wordSync: false, plain: o.plainLyrics || '' };
    if (o.lyricsfile) { const l = parseLyricsfile(o.lyricsfile); if (l.length >= 2) return { ...d, lines: l, synced: true, wordSync: true }; }
    if (o.syncedLyrics) { const l = parseLRC(o.syncedLyrics); if (l.length >= 2) return { ...d, lines: l, synced: true }; }
    return d;
  }
  /** Una pregunta a LRCLIB: null si no la tiene; si no se puede preguntar, falla */
  async function pide(ruta) {
    const c = new AbortController(), r = setTimeout(() => c.abort(), 9000);
    try { const x = await fetch('https://lrclib.net/api/' + ruta, { signal: c.signal }); if (x.status === 404) return null; if (!x.ok) throw new Error('LRCLIB ' + x.status); return await x.json(); } finally { clearTimeout(r); }
  }
  /** De todo lo encontrado, la que mejor encaja: mismo artista y título, duración parecida y, si se puede, sincronizada */
  function elige(l, a, t, dur) {
    const con = dur > 20, igual = o => norm(cleanTitle(o.trackName)) === norm(t), dif = o => Math.abs((o.duration || 0) - dur);
    const suyas = l.filter(o => has(o) && same(o.artistName, a) && same(cleanTitle(o.trackName), t)), pool = suyas.length ? suyas : l.filter(o => has(o) && igual(o) && (!con || dif(o) < 4));
    const nota = o => (con ? Math.min(45, dif(o)) : 0) + (o.syncedLyrics || o.lyricsfile ? 0 : 30) + (o.lyricsfile ? 0 : 3) + (igual(o) ? 0 : 12);
    return pool.sort((x, y) => nota(x) - nota(y))[0] || null;
  }
  async function query(artist, title, dur) {
    const t = cleanTitle(title) || title, a = cleanArtist(artist) || artist, na = q(a), nt = q(t);
    // se pregunta de varias formas a la vez; si la exacta ya viene sincronizada, no se espera al resto
    const exacta = pide(`get?artist_name=${na}&track_name=${nt}${dur > 20 ? '&duration=' + Math.round(dur) : ''}`), resto = [pide(`search?track_name=${nt}&artist_name=${na}`), pide(`search?q=${q(a + ' ' + t)}`)];
    resto.forEach(p => p.catch(() => {}));
    const x = await exacta.catch(() => undefined); if (x && has(x) && (x.syncedLyrics || x.lyricsfile)) return x;
    const r = await Promise.allSettled(resto), l = [...(x ? [x] : []), ...r.flatMap(y => Array.isArray(y.value) ? y.value : [])];
    const m = elige(l, a, t, dur); if (m) return m;
    if (x === undefined && r.every(y => y.status === 'rejected')) throw new Error('Sin conexión');
    // último intento: solo por el título, o por el trozo de antes del guion
    const corto = t.split(/\s+[-–|]\s+/), otros = [...new Set([t, corto[0], corto[corto.length - 1]])].filter(y => y.length > 1);
    for (const y of otros) { const z = await pide(`search?track_name=${q(y)}`).catch(() => null), n = Array.isArray(z) ? elige(z, a, y, dur) : null; if (n) return n; }
    return null;
  }
  /** La letra de una canción, o null si no existe. Lo encontrado se queda en el móvil */
  function fetchDoc(artist, title, dur) {
    const k = norm(artist) + '|' + norm(title); if (mem.has(k)) return mem.get(k);
    const p = (async () => {
      const g = await surco.kvGet('letra:' + k).catch(() => null); let o = g || null;
      if (!o) { o = await query(artist, title, dur); if (o) { o = { syncedLyrics: o.syncedLyrics, plainLyrics: o.plainLyrics, lyricsfile: o.lyricsfile }; surco.kvSet('letra:' + k, o).catch(() => {}); } }
      const d = o ? parse(o) : null; return d && !d.lines.length && !d.plain ? null : d;
    })();
    mem.set(k, p); p.catch(() => mem.delete(k)); return p;
  }
  function lineAt(d, t) {
    if (!d || !d.synced) return -1;
    let lo = 0, hi = d.lines.length - 1, best = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (d.lines[m].start <= t) { best = m; lo = m + 1; } else hi = m - 1; }
    return best;
  }
  return { fetch: fetchDoc, lineAt, norm, cleanArtist, cleanTitle, same, parseLyricsfile };
})();

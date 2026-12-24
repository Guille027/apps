// Surco web — postales: un verso o tu semana en una imagen con pinta de cartel, para mandarla o subirla a Stories.
'use strict';
const Postal = (() => {
  const W = 1080, H = 1920, M = 84;
  const letra = (px, w = 850, a = 'E') => `${w} ${px}px ${a === 'E' ? 'SurcoE' : 'Surco'}`;
  const trae = u => new Promise(ok => { if (!u) return ok(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = u; });
  const dibujo = svg => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" ')); });
  const color = (e, v) => getComputedStyle(e).getPropertyValue(v);
  /** Parte un texto en renglones que quepan */
  function renglones(x, t, ancho) {
    if (t.includes('\n')) return t.split('\n').flatMap(y => renglones(x, y, ancho));
    const out = []; let l = ''; for (const p of t.split(/\s+/)) { const n = l ? l + ' ' + p : p; if (x.measureText(n).width > ancho && l) { out.push(l); l = p; } else l = n; } if (l) out.push(l);
    // una «a», un «de» o un «que» no se quedan colgando al final del renglón
    for (let i = 0; i < out.length - 1; i++) { const m = /^(.+ .+) (\p{L}{1,3})$/u.exec(out[i]); if (m && x.measureText(m[2] + ' ' + out[i + 1]).width <= ancho) { out[i] = m[1]; out[i + 1] = m[2] + ' ' + out[i + 1]; } }
    return out;
  }
  /** El tamaño más grande al que el texto cabe en su hueco */
  function encaja(x, t, ancho, alto, max, min = 60) { for (let s = max; s >= min; s -= 6) { x.font = letra(s); const r = renglones(x, t, ancho); if (r.length * s * 0.98 <= alto && r.every(l => x.measureText(l).width <= ancho)) return [s, r]; } x.font = letra(min); return [min, renglones(x, t, ancho).slice(0, Math.floor(alto / min))]; }
  const una = (x, t, ancho) => { if (x.measureText(t).width <= ancho) return t; while (t.length > 1 && x.measureText(t + '…').width > ancho) t = t.slice(0, -1); return t.trimEnd() + '…'; };
  /** Un disco grande que se sale por una esquina, con la portada de galleta */
  function vinilo(x, cx, cy, r, im, tapa) {
    const c = document.createElement('canvas'); Disco.surcos(c, Math.round(r * 2)); x.drawImage(c, cx - r, cy - r); x.save(); x.beginPath(); x.arc(cx, cy, r * 0.5, 0, 7); x.clip(); x.fillStyle = tapa; x.fillRect(cx - r, cy - r, r * 2, r * 2); if (im) x.drawImage(im, cx - r * 0.5, cy - r * 0.5, r, r); x.restore();
    x.fillStyle = '#f7e7ce'; x.beginPath(); x.arc(cx, cy, r * 0.028, 0, 7); x.fill();
  }
  function firma(x, tinta) { x.fillStyle = tinta; x.font = letra(74, 880); x.textBaseline = 'alphabetic'; x.fillText('Surco', M, H - M); }
  async function lienzo(fondo) { await Promise.all([document.fonts.load(letra(100), 'Aa'), document.fonts.load('560 40px Surco', 'Aa')]).catch(() => {}); const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = fondo; x.fillRect(0, 0, W, H); x.textBaseline = 'alphabetic'; return [c, x]; }
  /** Se enseña antes de mandarla: iOS solo deja compartir justo después de un toque */
  async function ensena(c, nombre, titulo) {
    const b = await new Promise(ok => c.toBlob(ok, 'image/png')); if (!b) return toast('No se ha podido hacer la imagen'); const f = new File([b], nombre + '.png', { type: 'image/png' }), u = URL.createObjectURL(b);
    modal(`<h3>${titulo}</h3><img id="poI" class="postal" src="${u}" alt=""><button class="bt pri ancho" id="poS">${ic('share')}Compartir</button>`, () => el('poS', async () => {
      if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); closeModal(); } catch (e) { if (e.name !== 'AbortError') toast('No se ha podido compartir'); } return; }
      const a = document.createElement('a'); a.href = u; a.download = f.name; a.click(); toast('Imagen guardada');
    }));
  }
  return {
    /** Un verso (si es corto, con el siguiente) sobre el color del disco */
    async verso(i) {
      const q = P.cur, ls = Now.doc?.lines; if (!q || !ls?.[i]) return; let t = frase(ls[i]); if (t.length < 26 && ls[i + 1] && ls[i + 1].start - ls[i].end < 6) t += '\n' + frase(ls[i + 1]);
      const n = $('#now'), [c, x] = await lienzo(color(n, '--campo')), im = await trae(hd(q.cover)), { t: ti, a } = partes(q);
      vinilo(x, W - 130, H - 290, 420, im || await dibujo(Arte.svg(q.song)), '#ee5530'); x.fillStyle = '#fff4e6'; const [s, r] = encaja(x, t, W - M * 2, 900, 176); const n1 = renglones(x, t.split('\n')[0], W - M * 2).length, sep = t.includes('\n') ? s * 0.36 : 0; r.forEach((l, k) => x.fillText(l, M, M + 60 + s * 0.8 + k * s * 0.98 + (k >= n1 ? sep : 0)));
      const y = M + 60 + r.length * s * 0.98 + sep + 60; x.font = letra(46, 640, 'normal'); const cr = renglones(x, ti, y > H - 900 ? W * 0.42 : W - M * 2).slice(0, 2); cr.forEach((l, k) => x.fillText(l, M, y + 40 + k * 54)); const ya = y + 40 + (cr.length - 1) * 54 + 54; x.font = letra(40, 480, 'normal'); x.globalAlpha = 0.82; x.fillText(una(x, a, y > H - 900 ? W * 0.42 : W - M * 2), M, ya); x.globalAlpha = 1; firma(x, '#fff4e6'); ensena(c, 'verso', 'Compartir este verso');
    },
    /** Tu semana: las horas, lo que más y con quién */
    async semana({ num, uni, d, top, ar }) {
      toast('Preparando la imagen…'); const [c, x] = await lienzo('#ee5530'), im = await trae(hd(top[0].cover)); vinilo(x, W + 24, 590, 450, im || await dibujo(Arte.svg(top[0].song)), '#f7e7ce'); x.fillStyle = '#1a0f0d';
      x.font = letra(48, 620, 'normal'); x.fillText('En siete días he escuchado', M, 250); x.font = letra(430, 880); x.fillText(num, M - 14, 640); x.font = letra(120, 850); x.fillText(uni === 'h' ? (num === '1' ? 'hora' : 'horas') : 'minutos', M, 770); if (d != null && Math.abs(d) >= 5) { x.font = letra(42, 560, 'normal'); x.fillText(`Un ${Math.round(Math.abs(d))} % ${d > 0 ? 'más' : 'menos'} que la anterior`, M, 842); }
      x.fillStyle = '#1a0f0d'; x.fillRect(0, 1010, W, H - 1010); const col = (t, l, cx) => { x.fillStyle = '#f3b33e'; x.font = letra(44, 640, 'normal'); x.fillText(t, cx, 1110); x.fillStyle = '#fff4e6'; l.forEach((n, i) => { x.font = letra(62, 830); x.fillText(una(x, n, W / 2 - M - 30), cx, 1200 + i * 86); }); };
      col('Mis canciones', top.slice(0, 5).map(i => partes(i).t), M); col('Mis artistas', ar.slice(0, 5).map(a => a.n), W / 2 + 20); firma(x, '#ee5530'); ensena(c, 'mi-semana', 'Compartir tu semana');
    },
  };
})();

// Surco web — color y dibujo. Cada disco tiñe la app con el color de su portada, y lo que no tiene portada lleva una funda dibujada.
'use strict';

/** Fundas dibujadas con círculos, arcos y surcos. Colores planos; el mismo nombre da siempre el mismo dibujo. */
const Arte = (() => {
  // [fondo, forma, contraste, detalle]
  const PAL = [
    ['#E9512E', '#F7E7CE', '#1F2A44', '#F6A623'], ['#F3B23C', '#1E3D59', '#F7EFE0', '#E4572E'], ['#1F4E3D', '#F2D9A0', '#E8683F', '#F7EFE0'],
    ['#2B3FA8', '#F9C5D1', '#F7EFE0', '#F3B23C'], ['#6B1F3A', '#F5B9A6', '#F3B23C', '#F7EFE0'], ['#F2C4CE', '#7A1E33', '#2C5C8A', '#F7EFE0'],
    ['#17243D', '#E8D9B8', '#E9512E', '#6FA8B8'], ['#B9A5E8', '#2D1B52', '#F7EFE0', '#F3B23C'], ['#EDE3CF', '#D3412B', '#1C2B3A', '#E9A93A'],
    ['#0F6B6E', '#F4D58D', '#F08A5D', '#F7EFE0'], ['#8C4A1E', '#F6D9A8', '#1F3B39', '#E9A93A'], ['#C9D9B6', '#22492F', '#E8683F', '#F7EFE0'],
  ];
  const num = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h ^ h >>> 13) >>> 0; };
  const C = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
  const aros = (x, y, rs, col, w) => rs.map(r => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${col}" stroke-width="${w}"/>`).join('');
  const FIG = [
    ([a, b, c]) => aros(0, 100, [30, 44, 58, 72, 86], b, 7) + C(0, 100, 20, c),   // surcos desde una esquina
    ([a, b, c]) => C(50, 50, 34, b) + `<path d="M0 50h100v50H0z" fill="${c}"/><path d="M16 50a34 34 0 0 0 68 0z" fill="${a}"/>`,   // sol partido
    ([a, b, c]) => `<path d="M0 0a50 50 0 0 0 100 0z" fill="${b}"/><path d="M0 50a50 50 0 0 0 100 0z" fill="${c}"/><path d="M25 50a25 25 0 0 0 50 0z" fill="${a}"/>`,   // medias lunas
    ([a, b, c]) => C(50, 50, 42, c) + aros(50, 50, [36, 31, 26], a, 1.4) + C(50, 50, 17, b) + C(50, 50, 3, a),   // disco y galleta
    ([a, b, c, d]) => `<path d="M0 0h50v50A50 50 0 0 1 0 0z" fill="${b}"/><path d="M50 50h50A50 50 0 0 1 50 100z" fill="${b}"/><path d="M100 0v50H50A50 50 0 0 1 100 0z" fill="${c}"/><path d="M0 100V50h50A50 50 0 0 1 0 100z" fill="${d}"/>`,   // cuatro cuartos
    ([a, b, c], h) => [0, 1, 2, 3, 4].map(i => { const al = 24 + (h >> (i * 3) & 7) * 7; return `<rect x="${9 + i * 17}" y="${50 - al / 2}" width="11" height="${al}" rx="5.5" fill="${i === (h >> 5) % 5 ? c : b}"/>`; }).join(''),   // barras de sonido
    ([a, b, c, d]) => C(37, 50, 27, b) + C(63, 50, 27, c) + `<path d="M50 26.3a27 27 0 0 1 0 47.4a27 27 0 0 1 0-47.4z" fill="${d}"/>`,   // dos discos que se cruzan
    ([a, b, c]) => `<g transform="rotate(-45 50 50)">${aros(50, 50, [44, 34, 24, 14], b, 5.5)}<path d="M50 -20h80v140H50z" fill="${a}"/>${[44, 34, 24, 14].map(r => `<path d="M50 ${58 - r}a${r} ${r} 0 0 1 0 ${2 * r}" fill="none" stroke="${c}" stroke-width="5.5"/>`).join('')}</g>`,   // surcos cortados
    ([a, b, c]) => { let s = ''; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const q = Math.hypot(i - 1.2, j - 3); s += C(14 + i * 18, 14 + j * 18, Math.max(1.6, 8 - q * 1.5).toFixed(1), q < 1.3 ? c : b); } return s; },   // puntos de estroboscopio
    ([a, b, c, d]) => C(38, 62, 46, c) + aros(38, 62, [40, 33], a, 1.2) + C(38, 62, 16, b) + `<path d="M86 8 74 58 60 72" fill="none" stroke="${d}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>` + C(86, 8, 7, d),   // aguja
  ];
  const pal = (s, o = {}) => PAL[(o.pal ?? num(s)) % PAL.length];
  function svg(semilla, o = {}) {
    const h = num(semilla), p = pal(semilla, o);
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="100" fill="${p[0]}"/>${FIG[(o.fig ?? (h >>> 8)) % FIG.length](p, h)}</svg>`;
  }
  /** Losas de los géneros y carteles: el dibujo entra por arriba a la derecha y se sale por el borde; abajo a la izquierda queda sitio para el nombre */
  const ESQ = [
    ([a, b, c]) => C(140, 40, 56, c) + aros(140, 40, [50, 44, 38, 32], a, 1.6) + C(140, 40, 23, b) + C(140, 40, 4, a),
    ([a, b, c]) => aros(170, 0, [22, 37, 52, 67, 82], b, 7.500) + C(170, 0, 14, c),
    ([a, b, c, d]) => C(120, 32, 31, b) + C(153, 32, 31, c) + `<path d="M136.500 5.750a31 31 0 0 1 0 52.500a31 31 0 0 1 0-52.500z" fill="${d}"/>`,
    ([a, b, c]) => [26, 54, 72, 40, 60, 22].map((h, i) => `<rect x="${90 + i * 14}" y="${42 - h / 2}" width="9" height="${h}" rx="4.500" fill="${i === 2 ? c : b}"/>`).join(''),
    ([a, b, c, d]) => `<path d="M86 0a42 42 0 0 0 84 0z" fill="${b}"/><path d="M107 0a21 21 0 0 0 42 0z" fill="${d}"/><path d="M170 46v58h-29a29 29 0 0 1 29-58z" fill="${c}"/>`,
    ([a, b, c]) => { let s = ''; for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { const q = Math.hypot(i - 4.4, j - 0.8); s += C(90 + i * 16, 9 + j * 16, Math.max(1.3, 7.4 - q * 1.65).toFixed(1), q < 1.3 ? c : b); } return s; },
  ];
  const esquina = (i, vb) => `<svg viewBox="${vb}" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">${ESQ[(i + Math.floor(i / 6)) % ESQ.length](PAL[i % 12])}</svg>`;
  const losa = i => esquina(i, '0 0 170 104'), cartel = i => esquina(i, '62 0 108 108');
  return { svg, losa, cartel, PAL, FIG, num, pal };
})();

/** Color de una portada: tono (h) y viveza (k, de 0 a 1). Con eso salen todos los colores de la página (style.css). */
const Tinte = (() => {
  const memo = new Map(), BASE = { h: 38, k: 1 };
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  function oklch(r, g, b) {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
  }
  /** Los amarillos y olivas, en oscuro, quedan sucios: se llevan al ámbar o al verde */
  const arregla = h => h > 78 && h < 106 ? 70 : h >= 106 && h < 134 ? 140 : h;
  function deImagen(im) {
    const n = 28, c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data, H = 24, peso = Array(H).fill(0), cuantos = Array(H).fill(0), cro = Array(H).fill(0), vx = Array(H).fill(0), vy = Array(H).fill(0);
    for (let i = 0; i < d.length; i += 4) {
      const [L, C, h] = oklch(d[i], d[i + 1], d[i + 2]); if (C < 0.035) continue;
      // la piel, la madera y el sepia salen en casi todas las fotos: pesan menos, para que gane un color con más gracia
      const b = Math.floor(h / 360 * H) % H, w = C * (L > 0.22 && L < 0.93 ? 1 : 0.25) * (h > 34 && h < 104 && C < 0.125 ? 0.3 : 1);
      peso[b] += w; cuantos[b]++; cro[b] += C; vx[b] += w * Math.cos(h * Math.PI / 180); vy[b] += w * Math.sin(h * Math.PI / 180);
    }
    let mejor = 0, mv = -1; for (let b = 0; b < H; b++) { const v = peso[b] + 0.6 * (peso[(b + 1) % H] + peso[(b + H - 1) % H]); if (v > mv) { mv = v; mejor = b; } }
    const g = [mejor, (mejor + 1) % H, (mejor + H - 1) % H], suma = a => g.reduce((s, b) => s + a[b], 0), N = suma(cuantos);
    if (!N) return { h: BASE.h, k: 0 };
    const h = arregla((Math.atan2(suma(vy), suma(vx)) * 180 / Math.PI + 360) % 360), C = suma(cro) / N, parte = N / (n * n);
    let k = Math.min(1, C / 0.085) * Math.min(1, Math.max(0.12, parte / 0.11)); if (h > 46 && h < 100 && k > 0.3) k = Math.max(k, 0.92);   // un marrón apagado se lleva a ocre
    return { h: Math.round(h), k: +k.toFixed(2) };
  }
  function deUrl(url) {
    if (!url) return Promise.resolve(null);
    if (!memo.has(url)) memo.set(url, new Promise(res => {
      const im = new Image(); if (!url.startsWith('data:')) im.crossOrigin = 'anonymous';
      im.onerror = () => { memo.delete(url); res(null); };
      im.onload = () => { try { res(deImagen(im)); } catch { res(null); } };
      im.src = url;
    }));
    return memo.get(url);
  }
  const hex = c => { const n = parseInt(c.slice(1), 16), [, C, h] = oklch(n >> 16, n >> 8 & 255, n & 255); return { h: Math.round(arregla(h)), k: +Math.min(1, C / 0.1).toFixed(2) }; };
  /** Pinta un elemento (y todo lo que cuelga de él). El tono viaja por el camino corto del círculo de color. */
  function pon(el, t) {
    t = t || BASE; const a = parseFloat(el.style.getPropertyValue('--h')); let h = t.h;
    if (!isNaN(a)) { while (h - a > 180) h -= 360; while (a - h > 180) h += 360; }
    // los amarillos oscuros se ven marrones: a esos se les da más luz
    const y = ((h % 360) + 360) % 360, luz = Math.max(0, 1 - Math.abs(y - 74) / 34) * 0.115 * Math.min(1, t.k);
    el.style.setProperty('--h', h); el.style.setProperty('--k', t.k); el.style.setProperty('--dl', luz.toFixed(3));
  }
  return { deUrl, hex, pon, BASE, oklch };
})();
